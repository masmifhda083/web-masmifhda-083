// Thumbnail variants are generated into dist/uploads/thumbs at build time
// by scripts/optimize-dist-images.mjs. Cards should load these instead of
// the full-size upload; onerror handlers fall back to the original.
export function thumb(src: string | undefined, width: 480 | 960 = 480): string {
  if (!src || !src.startsWith("/uploads/")) return src || "";
  const file = src.slice("/uploads/".length);
  if (file.includes("/")) return src;
  const base = file.replace(/\.[^.]+$/, "");
  return `/uploads/thumbs/${base}-${width}.webp`;
}
