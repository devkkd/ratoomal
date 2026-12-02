import { notFound, permanentRedirect } from "next/navigation";
import ProductDetailClient from "./ProductDetailClient";
import connectDB from "@/lib/db";
import Product from "@/models/Product";
import { findProductByIdentifier, safeDecodeParam } from "@/lib/productSlug";

// Force dynamic rendering — product data changes frequently, never cache statically
export const dynamic = "force-dynamic";

// Helper: find product by current slug, previous slug, ObjectId, or code
async function getProduct(id) {
  await connectDB();
  return findProductByIdentifier(Product, id, { lean: true });
}

export async function generateMetadata({ params }) {
  try {
    const { id } = await params;
    const product = await getProduct(id);

    if (!product) {
      return {
        title: "Product Not Found - Ratoomal's",
        description: "Handcrafted wooden handicraft from Jaipur, India.",
        robots: { index: false },
      };
    }

    // Always use slug for canonical if available — prevents duplicate canonical
    // between /product/some-slug and /product/68abc...objectid
    const canonicalId = product.slug || product._id.toString();

    const title = `${product.name} - Ratoomal's | Handcrafted Wooden Handicraft`;
    const description =
      product.shortDescription ||
      product.description ||
      `Buy ${product.name} — handcrafted wooden handicraft from Jaipur, India. B2B bulk orders available.`;
    const image =
      product.thumbnail || "https://www.ratoomals.com/images/og-home.jpg";

    return {
      title,
      description,
      alternates: {
        canonical: `https://www.ratoomals.com/product/${canonicalId}`,
      },
      openGraph: {
        title,
        description,
        type: "website",
        url: `https://www.ratoomals.com/product/${canonicalId}`,
        siteName: "Ratoomals",
        images: [{ url: image, width: 1200, height: 630, alt: product.name }],
      },
    };
  } catch {
    return {
      title: "Product - Ratoomal's",
      description: "Handcrafted wooden handicraft from Jaipur, India.",
    };
  }
}

export default async function ProductPage({ params }) {
  const { id } = await params;
  const decodedId = safeDecodeParam(id);

  let product = null;
  let dbError = false;

  try {
    product = await getProduct(id);
  } catch {
    dbError = true;
  }

  // Genuine 404 — executed outside try/catch so NEXT_NOT_FOUND is never swallowed
  if (!dbError && !product) {
    notFound();
  }

  // If visited via ObjectId, old slug, code, or non-canonical URL, 308 permanent redirect
  // to the canonical slug URL. Executed outside try/catch so NEXT_REDIRECT is never swallowed.
  if (product?.slug && decodedId !== product.slug) {
    permanentRedirect(`/product/${product.slug}`);
  }

  return <ProductDetailClient />;
}
