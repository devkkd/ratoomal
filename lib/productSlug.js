import mongoose from "mongoose";

/**
 * Sanitize arbitrary text (name or code) into a clean URL-safe slug segment.
 */
export function slugifySegment(value) {
  if (!value) return "";
  return value
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Generate a canonical SEO slug from product name and code.
 * Example: ("Wooden Camel With White Flower", "C-9159") -> "wooden-camel-with-white-flower-c-9159"
 */
export function generateProductSlug(name, code) {
  const base = slugifySegment(name);
  const codeSlug = slugifySegment(code);

  if (!base && !codeSlug) return "";
  if (!base) return codeSlug;
  if (!codeSlug) return base;
  if (base === codeSlug || base.endsWith(`-${codeSlug}`)) return base;

  return `${base}-${codeSlug}`;
}

/**
 * Safely decode a route segment without throwing on malformed percent sequences.
 */
export function safeDecodeParam(rawId) {
  if (!rawId) return "";
  const str = String(rawId).trim();
  try {
    return decodeURIComponent(str).trim();
  } catch {
    return str;
  }
}

/**
 * Resolve a Product document from any identifier:
 * 1. Exact current slug (or space-to-hyphen normalized form)
 * 2. Historical slug in `previousSlugs`
 * 3. MongoDB ObjectId (24-hex chars)
 * 4. Exact product `code` (case-insensitive or hyphen/space normalized)
 * 5. Trailing product code extracted from an old/renamed slug (e.g. `old-name-c-9159`)
 */
export async function findProductByIdentifier(
  ProductModel,
  rawId,
  { populate = false, lean = false } = {}
) {
  const decoded = safeDecodeParam(rawId).replace(/\/+$/, "");
  if (!decoded) return null;

  const lower = decoded.toLowerCase();
  const hyphenated = lower.replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-+|-+$/g, "");
  const slugCandidates = Array.from(new Set([decoded, lower, hyphenated].filter(Boolean)));

  const execQuery = (query) => {
    if (populate) {
      query = query.populate("category", "name _id").populate("subCategory", "name _id");
    }
    if (lean) {
      query = query.lean();
    }
    return query;
  };

  // 1. Exact match on current slug
  let product = await execQuery(ProductModel.findOne({ slug: { $in: slugCandidates } }));
  if (product) return product;

  // 2. Match against previousSlugs (for 308 redirect from old URLs)
  product = await execQuery(ProductModel.findOne({ previousSlugs: { $in: slugCandidates } }));
  if (product) return product;

  // 3. Fallback to MongoDB ObjectId
  if (/^[0-9a-fA-F]{24}$/.test(decoded) && mongoose.Types.ObjectId.isValid(decoded)) {
    product = await execQuery(ProductModel.findById(decoded));
    if (product) return product;
  }

  // 4. Direct product code match (e.g., /product/c-9159 or /product/C-7911%20ST)
  const upperDecoded = decoded.toUpperCase();
  const upperSpaced = hyphenated.toUpperCase().replace(/-/g, " ");
  const codeCandidates = Array.from(
    new Set([upperDecoded, hyphenated.toUpperCase(), upperSpaced].filter(Boolean))
  );
  product = await execQuery(ProductModel.findOne({ code: { $in: codeCandidates } }));
  if (product) return product;

  // 5. Fallback: extract trailing product code from slug (longest suffix first, e.g. c-7911-st -> alm-203 -> c-28)
  const parts = hyphenated.split("-").filter(Boolean);
  if (parts.length >= 2) {
    const suffixCandidates = [];
    for (let len = Math.min(4, parts.length); len >= 1; len--) {
      const slice = parts.slice(-len).join("-");
      // Require at least one digit so generic descriptive words never false-match
      if (/\d/.test(slice)) {
        suffixCandidates.push(slice.toUpperCase());
        suffixCandidates.push(slice.replace(/-/g, " ").toUpperCase());
      }
    }

    if (suffixCandidates.length > 0) {
      const uniqueSuffixes = Array.from(new Set(suffixCandidates));
      const matched = await execQuery(ProductModel.find({ code: { $in: uniqueSuffixes } }));
      if (matched && matched.length > 0) {
        // Pick the match with the longest code (most specific suffix)
        matched.sort((a, b) => (b.code?.length || 0) - (a.code?.length || 0));
        return matched[0];
      }
    }
  }

  return null;
}
