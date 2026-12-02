/**
 * /blog/[category]
 *
 * This segment is hit when someone visits an OLD URL like /blog/my-slug
 * (the previous route was /blog/[id]).
 *
 * We try to find the blog by slug (or ObjectId) and redirect to the
 * new canonical URL: /blog/[category]/[country]/[slug]
 * If not found, return 404.
 */
import { notFound, permanentRedirect } from "next/navigation";
import connectDB from "@/lib/db";
import Blog from "@/models/Blog";

export const dynamic = "force-dynamic";

function slugifyCategory(cat) {
  return cat.toLowerCase().replace(/\s+&\s+/g, "-").replace(/\s+/g, "-");
}

async function findBlogByLegacyId(id) {
  await connectDB();

  // Try slug first
  let blog = await Blog.findOne({ slug: id, status: "published" })
    .select("slug category country")
    .lean();

  // Fallback to ObjectId
  if (!blog && /^[0-9a-fA-F]{24}$/.test(id)) {
    blog = await Blog.findOne({ _id: id, status: "published" })
      .select("slug category country")
      .lean();
  }

  return blog;
}

export default async function BlogLegacyRedirect({ params }) {
  const { category } = await params;

  try {
    const blog = await findBlogByLegacyId(category);
    if (!blog) notFound();

    const catSlug     = slugifyCategory(blog.category);
    const countrySlug = blog.country || "global";
    permanentRedirect(`/blog/${catSlug}/${countrySlug}/${blog.slug}`);
  } catch (err) {
    if (err?.digest?.startsWith("NEXT_REDIRECT")) throw err;
    notFound();
  }
}
