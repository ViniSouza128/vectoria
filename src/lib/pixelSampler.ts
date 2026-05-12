/**
 * Amostra a cor RGB de um pixel da imagem-fonte. Usado pelo
 * conta-gotas da Paleta (modos "somar" e "pescar swatch X").
 *
 * O `<img>` da página é amostrado via um canvas off-screen — a imagem
 * vem do disco através do asset protocol do Tauri, então o canvas
 * fica taint-free e o `getImageData` funciona.
 *
 * Cache pequeno: a mesma URL costuma ser amostrada muitas vezes em
 * sequência (sessão de conta-gotas), e re-baixar/decode a cada clique
 * derrubaria os ~120 fps que o canvas vetorial precisa. Guardamos o
 * último decode num WeakRef-style slot.
 */

let cache: { url: string; img: HTMLImageElement; canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null = null;

async function ensureLoaded(url: string) {
  if (cache && cache.url === url && cache.img.complete && cache.img.naturalWidth > 0) {
    return cache;
  }
  const img = new Image();
  img.crossOrigin = "anonymous";
  img.src = url;
  await img.decode();
  const canvas = document.createElement("canvas");
  canvas.width = img.naturalWidth;
  canvas.height = img.naturalHeight;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("2d context unavailable");
  ctx.drawImage(img, 0, 0);
  cache = { url, img, canvas, ctx };
  return cache;
}

/**
 * Lê o pixel (ix, iy) em image-space. Retorna `null` quando fora dos
 * limites ou se o decode falhar (URL inválida, asset protocol
 * bloqueado, etc.).
 */
export async function sampleImagePixel(
  url: string,
  ix: number,
  iy: number,
): Promise<[number, number, number] | null> {
  try {
    const c = await ensureLoaded(url);
    const w = c.img.naturalWidth;
    const h = c.img.naturalHeight;
    if (ix < 0 || iy < 0 || ix >= w || iy >= h) return null;
    const d = c.ctx.getImageData(Math.floor(ix), Math.floor(iy), 1, 1).data;
    return [d[0]!, d[1]!, d[2]!];
  } catch (e) {
    console.warn("sampleImagePixel failed", e);
    return null;
  }
}

/** Limpa o cache — útil quando a fonte de imagem muda. */
export function clearPixelSamplerCache() {
  cache = null;
}
