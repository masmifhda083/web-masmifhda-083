// Runs after `astro build`: compresses uploads in dist/ and generates the
// card thumbnails that src/utils/thumb.ts points to. Source files in
// public/uploads stay untouched, so Tina uploads keep working as before.
import { readdir, mkdir, stat, writeFile, rename } from "node:fs/promises";
import { join, extname, basename } from "node:path";
import sharp from "sharp";

const uploadsDir = join(process.cwd(), "dist", "uploads");
const thumbsDir = join(uploadsDir, "thumbs");
const IMAGE_EXT = new Set([".jpg", ".jpeg", ".png", ".webp"]);

await mkdir(thumbsDir, { recursive: true });

let optimized = 0;
let savedBytes = 0;
let thumbs = 0;

for (const name of await readdir(uploadsDir)) {
  const ext = extname(name).toLowerCase();
  if (!IMAGE_EXT.has(ext)) continue;
  const file = join(uploadsDir, name);
  if (!(await stat(file)).isFile()) continue;

  try {
    const meta = await sharp(file).metadata();
    if (!meta.width) continue;
    const base = basename(name, extname(name));

    // Card thumbnails (480 for compact cards, 960 for featured/gallery).
    for (const width of [480, 960]) {
      const out = join(thumbsDir, `${base}-${width}.webp`);
      await sharp(file)
        .rotate()
        .resize({ width: Math.min(width, meta.width), withoutEnlargement: true })
        .webp({ quality: 72 })
        .toFile(out);
      thumbs++;
    }

    // In-place compression of the full-size file served on article pages.
    const maxWidth = name === "logo.webp" ? 256 : name === "cover.webp" ? 1600 : 1280;
    const quality = name === "cover.webp" ? 70 : 78;
    let pipeline = sharp(file).rotate().resize({ width: maxWidth, withoutEnlargement: true });
    if (ext === ".webp") pipeline = pipeline.webp({ quality });
    else if (ext === ".png") pipeline = pipeline.png({ compressionLevel: 9 });
    else pipeline = pipeline.jpeg({ quality, mozjpeg: true });

    const buffer = await pipeline.toBuffer();
    const before = (await stat(file)).size;
    if (buffer.length < before * 0.9) {
      const tmp = `${file}.opt`;
      await writeFile(tmp, buffer);
      await rename(tmp, file);
      optimized++;
      savedBytes += before - buffer.length;
    }
  } catch (error) {
    console.warn(`optimize-dist-images: skipped ${name}: ${error.message}`);
  }
}

console.log(
  `optimize-dist-images: ${optimized} files compressed (saved ${(savedBytes / 1024).toFixed(0)} KiB), ${thumbs} thumbnails generated`,
);
