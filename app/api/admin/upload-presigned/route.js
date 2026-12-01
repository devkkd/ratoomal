import { generatePresignedUrl } from "@/lib/cloudflare-r2";
import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// Step 1: Client requests a presigned URL for direct R2 upload
export async function POST(request) {
  try {
    if (
      !process.env.CLOUDFLARE_R2_ENDPOINT ||
      !process.env.CLOUDFLARE_R2_ACCESS_KEY_ID ||
      !process.env.CLOUDFLARE_R2_SECRET_ACCESS_KEY ||
      !process.env.CLOUDFLARE_R2_BUCKET_NAME
    ) {
      return NextResponse.json(
        { success: false, error: "Storage not configured on server." },
        { status: 500 }
      );
    }

    const body = await request.json();

    // Support batch presigned URL generation for fast multi-file uploads
    if (Array.isArray(body.files) && body.files.length > 0) {
      const results = await Promise.all(
        body.files.map(async (f) => {
          const folder = f.folder || "products";
          const timestamp = Date.now();
          const randomSuffix = Math.random().toString(36).substring(2, 7);
          const safeName = (f.fileName || "file").replace(/[^a-zA-Z0-9._-]/g, "_");
          const uniqueName = `${timestamp}_${randomSuffix}_${safeName}`;
          const presignedUrl = await generatePresignedUrl(uniqueName, f.fileType || "application/octet-stream", folder);
          const publicUrl = `${process.env.CLOUDFLARE_R2_PUBLIC_URL}/${folder}/${uniqueName}`;
          return {
            id: f.id || f.fileName,
            fileName: f.fileName,
            fileType: f.fileType,
            uniqueName,
            presignedUrl,
            publicUrl,
          };
        })
      );

      return NextResponse.json({
        success: true,
        items: results,
      });
    }

    const { fileName, fileType, folder = "products" } = body;

    if (!fileName || !fileType) {
      return NextResponse.json(
        { success: false, error: "fileName and fileType are required" },
        { status: 400 }
      );
    }

    const timestamp = Date.now();
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
    const uniqueName = `${timestamp}-${safeName}`;

    const presignedUrl = await generatePresignedUrl(uniqueName, fileType, folder);

    const publicUrl = `${process.env.CLOUDFLARE_R2_PUBLIC_URL}/${folder}/${uniqueName}`;

    return NextResponse.json({
      success: true,
      presignedUrl,
      publicUrl,
    });
  } catch (error) {
    console.error("Presigned URL error:", error);
    return NextResponse.json(
      { success: false, error: error.message },
      { status: 500 }
    );
  }
}
