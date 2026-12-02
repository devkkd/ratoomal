import { NextResponse } from 'next/server';
import connectDB from '@/lib/db';
import Product from '@/models/Product';
import { adminAuth } from '../middleware/adminAuth';
import { generateProductSlug } from '@/lib/productSlug';

// Admin-only: backfill & repair invalid/stale slugs while preserving previousSlugs for 308 redirects
export async function POST(request) {
  try {
    const authResult = await adminAuth();
    if (authResult.error) {
      return authResult.error;
    }

    await connectDB();

    const { searchParams } = new URL(request.url);
    const fixAll = searchParams.get('fixAll') === 'true';

    const products = await Product.find({})
      .select('_id name code slug previousSlugs')
      .lean();

    let updated = 0;
    let skipped = 0;
    const errors = [];

    for (const product of products) {
      try {
        if (!product.name || !product.code) {
          skipped++;
          continue;
        }

        const expectedSlug = generateProductSlug(product.name, product.code);
        const currentSlug = product.slug || '';
        const needsFix =
          !currentSlug ||
          /[^a-z0-9-]/.test(currentSlug) ||
          (fixAll && currentSlug !== expectedSlug);

        if (!needsFix) {
          skipped++;
          continue;
        }

        const existing = await Product.findOne({
          slug: expectedSlug,
          _id: { $ne: product._id },
        })
          .select('_id')
          .lean();

        const finalSlug = existing
          ? `${expectedSlug}-${product._id.toString().slice(-6)}`
          : expectedSlug;

        const prevSet = new Set(Array.isArray(product.previousSlugs) ? product.previousSlugs : []);
        if (currentSlug && currentSlug !== finalSlug) {
          prevSet.add(currentSlug);
        }

        await Product.updateOne(
          { _id: product._id },
          { $set: { slug: finalSlug, previousSlugs: Array.from(prevSet) } }
        );
        updated++;
      } catch (err) {
        errors.push({ id: product._id, code: product.code, error: err.message });
        skipped++;
      }
    }

    return NextResponse.json({
      success: true,
      message: 'Slug migration complete.',
      total: products.length,
      updated,
      skipped,
      errors,
    });
  } catch (error) {
    return NextResponse.json(
      { success: false, message: 'Migration failed', error: error.message },
      { status: 500 }
    );
  }
}
