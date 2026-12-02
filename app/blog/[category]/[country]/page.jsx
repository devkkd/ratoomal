/**
 * /blog/[category]/[country]
 *
 * Shows blog listing filtered by both category and country.
 * e.g. /blog/craftsmanship/india
 */
import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

// Just redirect to the main blog page with query params — the BlogClient
// handles filtering via ?category=&country= params already.
export default async function BlogByCategoryCountry({ params }) {
  const { category, country } = await params;

  // Map slug back to category display name
  const CAT_MAP = {
    "craftsmanship":      "Craftsmanship",
    "culture-heritage":   "Culture & Heritage",
    "decor-tips":         "Decor Tips",
    "behind-the-scenes":  "Behind the Scenes",
    "exhibitions":        "Exhibitions",
    "news-updates":       "News & Updates",
    "spiritual":          "Spiritual",
  };

  const catName = CAT_MAP[category.toLowerCase()] || category;

  redirect(`/blog?category=${encodeURIComponent(catName)}&country=${encodeURIComponent(country)}`);
}
