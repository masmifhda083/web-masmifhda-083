// Compress images to WebP in the browser before Tina uploads them, so the
// repository only ever receives the optimized file. Wraps the default
// repo-based media store; listing/deleting keep using the original store.

const MAX_DIMENSION = 1920;
const QUALITY = 0.82;

function webpName(name: string): string {
  const base = name
    .replace(/\.[^.]+$/, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
  return `${base || "image"}.webp`;
}

async function compressToWebp(file: File): Promise<File> {
  if (!file.type.startsWith("image/")) return file;
  // Vector and animated formats lose data when rasterized to a still WebP.
  if (file.type === "image/svg+xml" || file.type === "image/gif") return file;

  try {
    const bitmap = await createImageBitmap(file, {
      imageOrientation: "from-image",
    });
    const scale = Math.min(
      1,
      MAX_DIMENSION / Math.max(bitmap.width, bitmap.height),
    );
    // Already a reasonably sized WebP: leave it alone.
    if (file.type === "image/webp" && scale === 1 && file.size < 400_000) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", QUALITY),
    );
    if (!blob) return file;
    // Never make the upload bigger than the original.
    if (blob.size >= file.size && scale === 1) return file;

    return new File([blob], webpName(file.name), {
      type: "image/webp",
      lastModified: Date.now(),
    });
  } catch {
    // Undecodable format (e.g. HEIC in some browsers): upload as-is.
    return file;
  }
}

function formatSize(bytes: number): string {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1).replace(".", ",")} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

export function installWebpCompression(cms: any): void {
  const store = cms?.media?.store;
  if (!store || store.__webpCompressionInstalled) return;
  const originalPersist = store.persist.bind(store);
  store.persist = async (files: { directory: string; file: File }[]) => {
    const compressed = await Promise.all(
      files.map(async (item) => {
        const file = await compressToWebp(item.file);
        // Tina's media manager never shows file sizes, so report the
        // before/after here where the user can actually see it.
        if (file !== item.file) {
          cms?.alerts?.success(
            `${file.name}: ${formatSize(item.file.size)} → ${formatSize(file.size)} (WebP)`,
            8000,
          );
        }
        return { directory: item.directory, file };
      }),
    );
    return originalPersist(compressed);
  };
  store.__webpCompressionInstalled = true;
}
