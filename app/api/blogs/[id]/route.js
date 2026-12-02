import connectDB from "@/lib/db";
import Blog from "@/models/Blog";
import { NextResponse } from "next/server";

export async function GET(req, { params }) {
  await connectDB();

  try {
    const { id } = await params;
    const { searchParams } = new URL(req.url);
    const country = searchParams.get("country");

    let blog = null;

    if (/^[0-9a-fA-F]{24}$/.test(id)) {
      // ObjectId lookup
      blog = await Blog.findOne({ _id: id, status: "published" }).lean();
    } else {
      // Slug lookup — prefer exact country match if provided
      if (country) {
        blog = await Blog.findOne({ slug: id, country: country.toLowerCase(), status: "published" }).lean();
      }
      // Fallback: any country
      if (!blog) {
        blog = await Blog.findOne({ slug: id, status: "published" }).lean();
      }
    }

    if (!blog) {
      return NextResponse.json({ success: false, error: "Blog not found" }, { status: 404 });
    }

    // Increment views
    Blog.findByIdAndUpdate(blog._id, { $inc: { views: 1 } }).exec();

    // Related: same category, prefer same country
    const related = await Blog.find({
      status: "published",
      category: blog.category,
      _id: { $ne: blog._id },
    })
      .sort({ publishedAt: -1 })
      .limit(3)
      .select("-content")
      .lean();

    return NextResponse.json({ success: true, data: blog, related });
  } catch (error) {
    console.error("Error fetching blog:", error);
    return NextResponse.json({ success: false, error: "Failed to fetch blog" }, { status: 500 });
  }
}
