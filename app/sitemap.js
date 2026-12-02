import connectDB from "@/lib/db";
import Product from "@/models/Product";
import Blog from "@/models/Blog";
import { generateProductSlug } from "@/lib/productSlug";

export const dynamic = "force-dynamic";

const BASE_URL = "https://www.ratoomals.com";

function slugifyCategory(cat) {
  return (cat || "craftsmanship")
    .toString()
    .toLowerCase()
    .replace(/\s+&\s+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

const staticRoutes = [
  { url: "/", changeFrequency: "daily", priority: 1.0 },
  { url: "/about", changeFrequency: "monthly", priority: 0.8 },
  { url: "/category", changeFrequency: "daily", priority: 0.9 },
  { url: "/animal", changeFrequency: "weekly", priority: 0.8 },
  { url: "/god-figure", changeFrequency: "weekly", priority: 0.8 },
  { url: "/utility-decor", changeFrequency: "weekly", priority: 0.8 },
  { url: "/custom-orders", changeFrequency: "monthly", priority: 0.8 },
  { url: "/exhibitions", changeFrequency: "weekly", priority: 0.7 },
  { url: "/contact-us", changeFrequency: "monthly", priority: 0.8 },
  { url: "/faq", changeFrequency: "monthly", priority: 0.7 },
  { url: "/testimonials", changeFrequency: "weekly", priority: 0.6 },
  { url: "/blog", changeFrequency: "daily", priority: 0.8 },
];

export default async function sitemap() {
  const lastModified = new Date();

  const staticEntries = staticRoutes.map(({ url, changeFrequency, priority }) => ({
    url: `${BASE_URL}${url}`,
    lastModified,
    changeFrequency,
    priority,
  }));

  let productEntries = [];
  let blogEntries = [];

  try {
    await connectDB();

    // Products — always emit clean URL-safe SEO slugs
    const products = await Product.find({}, "_id name code slug updatedAt").lean();
    productEntries = products.map((product) => {
      const cleanSlug =
        product.slug && !/[^a-z0-9-]/.test(product.slug)
          ? product.slug
          : generateProductSlug(product.name, product.code) || product._id.toString();

      return {
        url: `${BASE_URL}/product/${cleanSlug}`,
        lastModified: product.updatedAt || lastModified,
        changeFrequency: "weekly",
        priority: 0.7,
      };
    });

    // Blogs — emit canonical /blog/[category]/[country]/[slug] URLs
    const blogs = await Blog.find({ status: "published" }, "slug category country updatedAt").lean();
    blogEntries = blogs.map((blog) => ({
      url: `${BASE_URL}/blog/${slugifyCategory(blog.category)}/${(blog.country || "global").toLowerCase()}/${blog.slug}`,
      lastModified: blog.updatedAt || lastModified,
      changeFrequency: "monthly",
      priority: 0.6,
    }));
  } catch (err) {
    console.error("Sitemap: failed to fetch data", err);
  }

  return [...staticEntries, ...productEntries, ...blogEntries];
}
