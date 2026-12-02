import { NextResponse } from "next/server";
import * as XLSX from "xlsx";
import connectDB from "@/lib/db";
import Product from "@/models/Product";
import Category from "@/models/Category";
import SubCategory from "@/models/SubCategory";
import { generateProductSlug } from "@/lib/productSlug";

export const maxDuration = 180; // 3 minutes timeout for large bulk uploads
export const dynamic = "force-dynamic";

// Helper to normalize product codes for flexible matching
const normalizeCode = (code) => {
  if (!code) return "";
  return code.toString().trim().toUpperCase().replace(/[\s_-]+/g, "");
};

// Helper to parse comma-separated lists
const parseArray = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(v => v.toString().trim()).filter(Boolean);
  return value
    .toString()
    .split(",")
    .map(item => item.trim())
    .filter(item => item.length > 0);
};

// Helper to parse sizes (handles dimensions and inches)
const parseSizes = (value) => {
  if (!value) return [];
  if (Array.isArray(value)) return value.map(v => v.toString().trim()).filter(Boolean);
  let str = value.toString().trim();
  str = str.replace(/[""]/g, '"');
  const byComma = str.split(/[,/]/).map(s => s.trim()).filter(Boolean);
  const result = [];
  for (const chunk of byComma) {
    if (/\d+x\d+/i.test(chunk)) {
      result.push(chunk);
      continue;
    }
    const tokens = chunk.match(/\d+(?:\.\d+)?(?:"|''|inch| inch)?/gi);
    if (tokens && tokens.length > 1) {
      tokens.forEach(t => result.push(t.trim()));
    } else {
      result.push(chunk);
    }
  }
  return result.filter(Boolean);
};

export async function POST(request) {
  console.log("📥 Bulk upload API called");
  
  try {
    await connectDB();
    console.log("✅ Database connected");

    const contentType = request.headers.get("content-type") || "";
    let rawItems = [];
    let mediaMap = {};
    let updateExisting = true;

    // Mode 1: JSON payload (frontend already parsed or matched products)
    if (contentType.includes("application/json")) {
      const body = await request.json();
      rawItems = body.products || [];
      mediaMap = body.mediaMap || {};
      if (body.updateExisting !== undefined) updateExisting = Boolean(body.updateExisting);
    } else {
      // Mode 2: FormData with Excel file
      const formData = await request.formData();
      const file = formData.get("file");
      const mediaMapStr = formData.get("mediaMap");
      if (mediaMapStr) {
        try {
          mediaMap = JSON.parse(mediaMapStr);
        } catch (e) {
          console.warn("Could not parse mediaMap string:", e.message);
        }
      }
      if (formData.has("updateExisting")) {
        updateExisting = formData.get("updateExisting") === "true";
      }

      if (!file) {
        return NextResponse.json(
          { success: false, message: "Please provide an Excel file or products list" },
          { status: 400 }
        );
      }

      console.log(`📄 Processing file: ${file.name} (${file.size} bytes)`);
      const buffer = Buffer.from(await file.arrayBuffer());
      const workbook = XLSX.read(buffer, { type: "buffer" });
      const sheetName = workbook.SheetNames[0];
      const sheet = workbook.Sheets[sheetName];
      rawItems = XLSX.utils.sheet_to_json(sheet, { defval: "" });
    }

    if (!Array.isArray(rawItems) || rawItems.length === 0) {
      return NextResponse.json(
        { success: false, message: "No rows found to process" },
        { status: 400 }
      );
    }

    console.log(`📊 Processing ${rawItems.length} rows...`);

    // Cache categories and subcategories in memory to avoid repeated DB lookups
    const categoriesCache = new Map();
    const subCategoriesCache = new Map();

    const allCategories = await Category.find({});
    for (const cat of allCategories) {
      categoriesCache.set(cat.name.trim().toLowerCase(), cat);
    }

    const allSubCategories = await SubCategory.find({});
    for (const sub of allSubCategories) {
      const key = `${sub.category.toString()}_${sub.name.trim().toLowerCase()}`;
      subCategoriesCache.set(key, sub);
    }

    // Build normalized media lookup map
    const normalizedMediaMap = new Map();
    if (mediaMap && typeof mediaMap === "object") {
      for (const [codeKey, mediaData] of Object.entries(mediaMap)) {
        normalizedMediaMap.set(normalizeCode(codeKey), mediaData);
      }
    }

    const results = {
      created: 0,
      updated: 0,
      failed: [],
      items: [],
      total: rawItems.length
    };

    for (let i = 0; i < rawItems.length; i++) {
      const row = rawItems[i];
      const rowNumber = i + 2;

      try {
        const productCodeRaw = (row["Product Code*"] || row["Product Code"] || row.code || "").toString().trim();
        if (!productCodeRaw) {
          throw new Error("Missing required field: Product Code");
        }
        const productCode = productCodeRaw.toUpperCase();
        const normCode = normalizeCode(productCode);

        const productName = (row["Product Name*"] || row["Product Name"] || row.name || productCode).toString().trim();
        const categoryName = (row["Category*"] || row["Category"] || row.categoryName || row.category || "General").toString().trim();
        const price = parseFloat(row["Price*"] || row["Price"] || row.price || 0) || 0;
        const moq = parseInt(row["MOQ"] || row.moq || 1, 10) || 1;

        // Find or create Category
        const catKey = categoryName.toLowerCase();
        let categoryDoc = categoriesCache.get(catKey);
        if (!categoryDoc) {
          categoryDoc = await Category.findOne({ name: new RegExp(`^${categoryName}$`, "i") });
          if (!categoryDoc) {
            categoryDoc = await Category.create({ name: categoryName, isActive: true });
          }
          categoriesCache.set(catKey, categoryDoc);
        }

        // Find or create SubCategory if specified
        let subCategoryDoc = null;
        const subCatNameRaw = (row["Sub Category"] || row["SubCategory"] || row.subCategoryName || row.subCategory || "").toString().trim();
        if (subCatNameRaw) {
          const subKey = `${categoryDoc._id.toString()}_${subCatNameRaw.toLowerCase()}`;
          subCategoryDoc = subCategoriesCache.get(subKey);
          if (!subCategoryDoc) {
            subCategoryDoc = await SubCategory.findOne({
              name: new RegExp(`^${subCatNameRaw}$`, "i"),
              category: categoryDoc._id,
            });
            if (!subCategoryDoc) {
              subCategoryDoc = await SubCategory.create({
                name: subCatNameRaw,
                category: categoryDoc._id,
              });
            }
            subCategoriesCache.set(subKey, subCategoryDoc);
          }
        }

        // Auto-match media from mediaMap if available
        const matchedMedia = normalizedMediaMap.get(normCode) || {};

        // Thumbnail priority: direct row field -> matched media thumbnail -> first image in matched media -> empty
        let thumbnail = (row.thumbnail || row["Thumbnail URL*"] || row["Thumbnail URL"] || "").toString().trim();
        if (thumbnail.includes("your-cloud")) {
          thumbnail = "";
        }
        if (!thumbnail && matchedMedia.thumbnail) {
          thumbnail = matchedMedia.thumbnail;
        }

        // Gallery Images priority: direct row field + matched media images
        let images = parseArray(row.images || row["Image URLs (comma separated)"] || row["Image URLs"]);
        images = images.filter(url => !url.includes("your-cloud"));
        if (Array.isArray(matchedMedia.images) && matchedMedia.images.length > 0) {
          const combined = new Set([...images, ...matchedMedia.images]);
          images = Array.from(combined);
        }

        // If no thumbnail yet, use the first image from gallery
        if (!thumbnail && images.length > 0) {
          thumbnail = images[0];
        }

        // Video URL priority: direct row field -> matched media video
        let video360 = (row.video360 || row["Video URL"] || "").toString().trim();
        if (video360.includes("your-cloud")) {
          video360 = "";
        }
        if (!video360 && matchedMedia.video360) {
          video360 = matchedMedia.video360;
        }

        // Slug generation (URL-safe, avoids code duplication)
        const slug = generateProductSlug(productName, productCode);

        const productData = {
          name: productName,
          code: productCode,
          slug,
          price,
          moq,
          category: categoryDoc._id,
          subCategory: subCategoryDoc?._id || null,
          thumbnail,
          images,
          video360,
          services: parseArray(row["Services (comma separated)"] || row["Services"] || row.services),
          features: parseArray(row["Features (comma separated)"] || row["Features"] || row.features),
          sizes: parseSizes(row["Sizes (comma separated)"] || row["Sizes"] || row.sizes),
          material: (row["Material"] || row.material || "Wood").toString().trim(),
          availability: (row["Availability"] || row.availability || "In Stock").toString().trim(),
          description: (row["Description"] || row.description || "").toString().trim(),
          shortDescription: (row["Short Description"] || row.shortDescription || "").toString().trim(),
          godName: (row["God Name"] || row.godName || "").toString().trim(),
          color: (row["Color"] || row.color || "").toString().trim(),
          suitableFor: (row["Suitable For"] || row.suitableFor || "").toString().trim(),
          usage: (row["Usage"] || row.usage || "").toString().trim(),
          posture: (row["Posture"] || row.posture || "").toString().trim(),
          baseShape: (row["Base Shape"] || row.baseShape || "").toString().trim(),
          finish: (row["Finish"] || row.finish || "").toString().trim(),
          appearance: (row["Appearance"] || row.appearance || "").toString().trim(),
          careInstruction: (row["Care Instruction"] || row.careInstruction || "").toString().trim(),
          assemblyRequired: (row["Assembly Required"] || row.assemblyRequired || "").toString().trim(),
          productType: (row["Product Type"] || row.productType || "").toString().trim(),
        };

        // Check if product already exists
        const existing = await Product.findOne({ code: productCode });

        if (existing) {
          if (updateExisting) {
            // Keep existing images/video if new ones weren't provided
            if (!productData.thumbnail && existing.thumbnail) {
              productData.thumbnail = existing.thumbnail;
            }
            if (productData.images.length === 0 && Array.isArray(existing.images) && existing.images.length > 0) {
              productData.images = existing.images;
            }
            if (!productData.video360 && existing.video360) {
              productData.video360 = existing.video360;
            }

            // Preserve old slug in previousSlugs if slug changed
            const prevSlugs = new Set(Array.isArray(existing.previousSlugs) ? existing.previousSlugs : []);
            if (existing.slug && existing.slug !== productData.slug) {
              prevSlugs.add(existing.slug);
            }
            productData.previousSlugs = Array.from(prevSlugs);

            await Product.updateOne({ _id: existing._id }, { $set: productData });
            results.updated++;
            results.items.push({ row: rowNumber, code: productCode, action: "updated", id: existing._id });
          } else {
            throw new Error(`Product with code "${productCode}" already exists.`);
          }
        } else {
          const newDoc = await Product.create(productData);
          results.created++;
          results.items.push({ row: rowNumber, code: productCode, action: "created", id: newDoc._id });
        }

      } catch (err) {
        const errorMsg = `Row ${rowNumber}: ${err.message}`;
        results.failed.push(errorMsg);
        console.error(`❌ ${errorMsg}`);
      }
    }

    const response = {
      success: results.created > 0 || results.updated > 0,
      created: results.created,
      updated: results.updated,
      failed: results.failed,
      total: results.total,
      message: `Processed ${results.total} products: ${results.created} created, ${results.updated} updated, ${results.failed.length} failed.`
    };

    console.log("📊 Bulk upload response:", response);
    return NextResponse.json(response);

  } catch (error) {
    console.error("💥 Bulk upload error:", error);
    return NextResponse.json(
      { success: false, message: "Failed to process bulk upload", error: error.message },
      { status: 500 }
    );
  }
}

export async function GET() {
  return NextResponse.json({
    message: "Smart Bulk Product Upload API",
    status: "active",
    features: [
      "Auto-matching media by Product Code",
      "Folder & multi-file media upload",
      "Presigned direct Cloudflare R2 uploads",
      "Automatic category/subcategory creation",
      "Safe upsert/update for existing products"
    ]
  });
}
