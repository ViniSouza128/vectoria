import { ipc } from "~/lib/ipc";

/**
 * Process-wide thumbnail cache. Keyed by absolute path so a single
 * `<Thumbnail>` mount per Recent Files entry is enough — re-mounts and
 * navigation back to the page get the URL instantly from memory.
 *
 * URLs come from `URL.createObjectURL` and are leaked intentionally for
 * the lifetime of the renderer process. The total payload is small
 * (≤ 256² PNG × N recents) so we trade revocation precision for code
 * simplicity.
 */
const cache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

export async function thumbnailUrl(path: string): Promise<string> {
  const cached = cache.get(path);
  if (cached) return cached;
  const pending = inflight.get(path);
  if (pending) return pending;

  const p = (async () => {
    try {
      const bytes = await ipc.getThumbnail(path);
      const blob = new Blob([new Uint8Array(bytes)], { type: "image/png" });
      const url = URL.createObjectURL(blob);
      cache.set(path, url);
      return url;
    } finally {
      inflight.delete(path);
    }
  })();
  inflight.set(path, p);
  return p;
}

export function invalidateThumbnail(path: string) {
  const url = cache.get(path);
  if (url) URL.revokeObjectURL(url);
  cache.delete(path);
}
