import mongoose from 'mongoose';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '../.env.local') });

await mongoose.connect(process.env.MONGODB_URI);
console.log('✅ Connected to MongoDB');

const Product = mongoose.model('Product', new mongoose.Schema({
  name: String,
  code: String,
  slug: String,
  previousSlugs: [String],
}, { strict: false }));

function slugifySegment(value) {
  if (!value) return '';
  return value
    .toString()
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-+|-+$/g, '');
}

function generateSlug(name, code) {
  const base = slugifySegment(name);
  const codeSlug = slugifySegment(code);
  if (!base && !codeSlug) return '';
  if (!base) return codeSlug;
  if (!codeSlug) return base;
  if (base === codeSlug || base.endsWith('-' + codeSlug)) return base;
  return base + '-' + codeSlug;
}

const products = await Product.find({
  $or: [
    { slug: { $exists: false } },
    { slug: null },
    { slug: '' },
    { slug: /[^a-z0-9-]/ }
  ]
});
console.log(`Found ${products.length} products needing slug generation/repair`);

let updated = 0;
let skipped = 0;

for (const p of products) {
  if (!p.name || !p.code) { skipped++; continue; }

  let slug = generateSlug(p.name, p.code);

  // Ensure uniqueness
  const existing = await Product.findOne({ slug, _id: { $ne: p._id } });
  if (existing) slug = slug + '-' + p._id.toString().slice(-4);

  const prevSet = new Set(Array.isArray(p.previousSlugs) ? p.previousSlugs : []);
  if (p.slug && p.slug !== slug) prevSet.add(p.slug);

  await Product.updateOne(
    { _id: p._id },
    { $set: { slug, previousSlugs: Array.from(prevSet) } }
  );
  updated++;
  if (updated % 50 === 0) console.log(`Updated ${updated}...`);
}

console.log(`✅ Done! Updated: ${updated}, Skipped: ${skipped}`);
await mongoose.disconnect();
