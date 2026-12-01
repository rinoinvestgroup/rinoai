// Listing photos are fetched once and converted to JPEG data URIs before rendering:
// Satori can't read every format (e.g. WebP) and big originals make renders slow.
import sharp from "sharp";

const cache = new Map<string, Promise<string | null>>();

export function photoForCreative(url: string, maxWidth = 1600): Promise<string | null> {
  if (url.startsWith("data:")) return Promise.resolve(url);
  const key = `${maxWidth}:${url}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
        if (!res.ok) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        const out = await sharp(buf).rotate().resize({ width: maxWidth, withoutEnlargement: true }).jpeg({ quality: 84 }).toBuffer();
        return `data:image/jpeg;base64,${out.toString("base64")}`;
      } catch {
        return null;
      }
    })());
    if (cache.size > 200) cache.delete(cache.keys().next().value!);
  }
  return cache.get(key)!;
}

/** Converts the first `max` photos; drops any that fail to load. */
export async function preparePhotos(urls: string[], max = 7) {
  const out = await Promise.all(urls.slice(0, max).map((u) => photoForCreative(u)));
  return out.filter((x): x is string => !!x);
}
