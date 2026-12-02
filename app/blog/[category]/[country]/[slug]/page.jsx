import { notFound, redirect } from "next/navigation";
import Script from "next/script";
import BlogDetailClient from "./BlogDetailClient";
import connectDB from "@/lib/db";
import Blog from "@/models/Blog";

export const dynamic = "force-dynamic";

async function getBlog(category, country, slug) {
  await connectDB();

  // Exact match: category + country + slug
  let blog = await Blog.findOne({
    slug,
    country:  country.toLowerCase(),
    category: { $regex: new RegExp(`^${category.replace(/-/g, "[\\s-]")}$`, "i") },
    status: "published",
  })
    .select("title slug excerpt coverImage metaTitle metaDescription schemaMarkup category country")
    .lean();

  return blog;
}

export async function generateMetadata({ params }) {
  try {
    const { category, country, slug } = await params;
    const blog = await getBlog(category, country, slug);

    if (!blog) {
      return {
        title: "Blog Not Found | Ratoomal's",
        description: "Read our latest articles on craftsmanship and culture.",
        robots: { index: false },
      };
    }

    const canonical = `https://www.ratoomals.com/blog/${category}/${country}/${slug}`;

    return {
      title: blog.metaTitle || `${blog.title} | Ratoomal's Blog`,
      description: blog.metaDescription || blog.excerpt,
      alternates: { canonical },
      openGraph: {
        title:       blog.metaTitle || blog.title,
        description: blog.metaDescription || blog.excerpt,
        type:        "article",
        url:         canonical,
        siteName:    "Ratoomals",
        images: blog.coverImage
          ? [{ url: blog.coverImage, width: 1200, height: 630, alt: blog.title }]
          : [],
      },
    };
  } catch {
    return { title: "Blog | Ratoomal's" };
  }
}

export default async function BlogDetailPage({ params }) {
  const { category, country, slug } = await params;

  let schemaMarkup = null;

  try {
    const blog = await getBlog(category, country, slug);

    if (!blog) notFound();

    if (blog.schemaMarkup?.trim()) {
      try {
        JSON.parse(blog.schemaMarkup);
        schemaMarkup = blog.schemaMarkup.trim();
      } catch {}
    }
  } catch {}

  return (
    <>
      {schemaMarkup && (
        <Script
          id="blog-schema-markup"
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: schemaMarkup }}
          strategy="beforeInteractive"
        />
      )}
      <BlogDetailClient category={category} country={country} slug={slug} />
    </>
  );
}
