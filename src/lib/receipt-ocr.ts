/**
 * On-device text reading (OCR) with Tesseract.js. The library and the language data download
 * once from cdn.jsdelivr.net on first use; the browser caches them. The photo never leaves the phone.
 *
 * Image clean-up before reading: find the paper (largest bright area) and crop to it, scale so the
 * text is large enough, then adaptive black/white thresholding for uneven light. If that pass finds
 * no total, a second pass reads the plain grayscale image and fills the gaps.
 */
import type { OcrLang } from "./i18n";
import { mergeGuesses, parseReceipt, type OcrLine, type ReceiptGuess } from "./receipt-parse";

type Worker = {
  setParameters: (p: Record<string, string>) => Promise<unknown>;
  recognize: (
    img: HTMLCanvasElement | string,
    opts?: { rotateAuto?: boolean },
  ) => Promise<{ data: { text: string; lines?: { text: string; confidence: number }[] } }>;
  terminate: () => Promise<unknown>;
};
type TesseractLib = {
  createWorker: (
    langs: string[],
    oem?: number,
    options?: { logger?: (m: { status: string; progress: number }) => void },
  ) => Promise<Worker>;
};
declare global {
  interface Window {
    Tesseract?: TesseractLib;
  }
}

const LIB_URL = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
export type OcrProgress = { stage: "download" | "read" | "retry"; progress: number };

export const OCR_LANGS: Record<OcrLang, string[]> = {
  auto: ["jpn", "vie", "eng"],
  jpn: ["jpn", "eng"],
  vie: ["vie", "eng"],
  eng: ["eng"],
};

let libPromise: Promise<TesseractLib> | null = null;
function loadLib(): Promise<TesseractLib> {
  if (window.Tesseract) return Promise.resolve(window.Tesseract);
  if (!libPromise) {
    libPromise = new Promise<TesseractLib>((resolve, reject) => {
      const s = document.createElement("script");
      s.src = LIB_URL;
      s.async = true;
      s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error("lib-missing")));
      s.onerror = () => reject(new Error("network"));
      document.head.appendChild(s);
    }).catch((e) => {
      libPromise = null;
      throw e;
    });
  }
  return libPromise;
}

let onProgress: ((p: { status: string; progress: number }) => void) | null = null;
let workerPromise: Promise<Worker> | null = null;
let workerLangs = "";
function getWorker(langs: string[]) {
  const key = langs.join("+");
  if (workerPromise && workerLangs !== key) {
    const old = workerPromise;
    workerPromise = null;
    void old.then((w) => w.terminate()).catch(() => undefined);
  }
  if (!workerPromise) {
    workerLangs = key;
    workerPromise = loadLib()
      .then((T) => T.createWorker(langs, 1, { logger: (m) => onProgress?.(m) }))
      .then(async (w) => {
        // PSM 4 = one column of text lines of different sizes — the shape of a receipt.
        await w.setParameters({ tessedit_pageseg_mode: "4", preserve_interword_spaces: "1" });
        return w;
      })
      .catch((e) => {
        workerPromise = null;
        throw e;
      });
  }
  return workerPromise;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function gray(px: Uint8ClampedArray, n: number): Float32Array {
  const g = new Float32Array(n);
  for (let i = 0; i < n; i++) g[i] = 0.299 * px[i * 4] + 0.587 * px[i * 4 + 1] + 0.114 * px[i * 4 + 2];
  return g;
}

function otsu(g: Float32Array): number {
  const hist = new Array<number>(256).fill(0);
  for (const v of g) hist[Math.min(255, Math.max(0, Math.round(v)))]++;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, thr = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t];
    if (!wB) continue;
    const wF = g.length - wB;
    if (!wF) break;
    sumB += t * hist[t];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best) { best = between; thr = t; }
  }
  return thr;
}

/** Bounding box (0–1 fractions) of the largest bright region = the receipt paper. */
function findPaper(img: HTMLImageElement): { x: number; y: number; w: number; h: number } | null {
  const S = 220;
  const scale = S / Math.max(img.width, img.height);
  const w = Math.max(8, Math.round(img.width * scale));
  const h = Math.max(8, Math.round(img.height * scale));
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.drawImage(img, 0, 0, w, h);
  const g = gray(ctx.getImageData(0, 0, w, h).data, w * h);
  const thr = otsu(g);
  const seen = new Uint8Array(w * h);
  let best = { n: 0, x0: 0, y0: 0, x1: w - 1, y1: h - 1 };
  const stack: number[] = [];
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || g[s] <= thr) continue;
    let n = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
    seen[s] = 1;
    stack.push(s);
    while (stack.length) {
      const p = stack.pop()!;
      const x = p % w, y = (p - x) / w;
      n++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1])
        if (q >= 0 && !seen[q] && g[q] > thr) { seen[q] = 1; stack.push(q); }
    }
    if (n > best.n) best = { n, x0, y0, x1, y1 };
  }
  const bw = best.x1 - best.x0 + 1, bh = best.y1 - best.y0 + 1;
  // Only crop when the paper is clearly a sub-area of the photo.
  if (best.n < w * h * 0.06 || bw * bh > w * h * 0.9) return null;
  const pad = 0.03;
  const x = Math.max(0, best.x0 / w - pad), y = Math.max(0, best.y0 / h - pad);
  return { x, y, w: Math.min(1 - x, bw / w + 2 * pad), h: Math.min(1 - y, bh / h + 2 * pad) };
}

/** Crop to the paper, scale text to a readable size, grayscale + contrast; optionally adaptive threshold. */
function prepare(img: HTMLImageElement, binarize: boolean): HTMLCanvasElement | null {
  const box = findPaper(img) ?? { x: 0, y: 0, w: 1, h: 1 };
  const sx = box.x * img.width, sy = box.y * img.height, sw = box.w * img.width, sh = box.h * img.height;
  // Aim for ~1500 px across the receipt (≈ 25–35 px tall characters), at most 4000 px tall.
  const scale = Math.min(2.5, 1500 / sw, 4000 / sh);
  const W = Math.max(1, Math.round(sw * scale));
  const H = Math.max(1, Math.round(sh * scale));
  const c = document.createElement("canvas");
  c.width = W;
  c.height = H;
  const ctx = c.getContext("2d");
  if (!ctx) return null;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(img, sx, sy, sw, sh, 0, 0, W, H);
  const d = ctx.getImageData(0, 0, W, H);
  const px = d.data;
  const g = gray(px, W * H);
  // Contrast stretch between the 2nd and 98th percentile.
  const hist = new Array<number>(256).fill(0);
  for (const v of g) hist[Math.round(v)]++;
  let acc = 0, lo = 0, hi = 255;
  for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc >= g.length * 0.02) { lo = i; break; } }
  acc = 0;
  for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc >= g.length * 0.02) { hi = i; break; } }
  const span = Math.max(1, hi - lo);
  for (let i = 0; i < g.length; i++) g[i] = Math.min(255, Math.max(0, ((g[i] - lo) / span) * 255));

  if (binarize) {
    // Bradley adaptive threshold with an integral image (handles shadows and uneven light).
    const integral = new Float64Array((W + 1) * (H + 1));
    for (let y = 0; y < H; y++) {
      let row = 0;
      for (let x = 0; x < W; x++) {
        row += g[y * W + x];
        integral[(y + 1) * (W + 1) + x + 1] = integral[y * (W + 1) + x + 1] + row;
      }
    }
    const r = Math.max(8, Math.round(W / 24));
    const T = 0.14;
    const out = new Uint8ClampedArray(W * H);
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - r), y1 = Math.min(H - 1, y + r);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - r), x1 = Math.min(W - 1, x + r);
        const count = (x1 - x0 + 1) * (y1 - y0 + 1);
        const sum =
          integral[(y1 + 1) * (W + 1) + x1 + 1] - integral[y0 * (W + 1) + x1 + 1] - integral[(y1 + 1) * (W + 1) + x0] + integral[y0 * (W + 1) + x0];
        out[y * W + x] = g[y * W + x] * count < sum * (1 - T) ? 0 : 255;
      }
    }
    for (let i = 0; i < out.length; i++) g[i] = out[i];
  }
  for (let i = 0; i < g.length; i++) px[i * 4] = px[i * 4 + 1] = px[i * 4 + 2] = g[i];
  ctx.putImageData(d, 0, 0);
  return c;
}

function linesOf(data: { text: string; lines?: { text: string; confidence: number }[] }): OcrLine[] {
  if (data.lines?.length) return data.lines.map((l) => ({ text: l.text, conf: l.confidence }));
  return (data.text ?? "").split(/\r?\n/).map((text) => ({ text, conf: 70 }));
}

export async function readReceipt(
  dataUrl: string,
  lang: OcrLang,
  progress: (p: OcrProgress) => void,
): Promise<ReceiptGuess & { text: string }> {
  let stage: OcrProgress["stage"] = "download";
  onProgress = (m) =>
    progress({ stage: m.status === "recognizing text" ? stage : "download", progress: m.progress ?? 0 });
  try {
    progress({ stage: "download", progress: 0 });
    const [worker, img] = await Promise.all([getWorker(OCR_LANGS[lang]), loadImage(dataUrl)]);
    stage = "read";
    progress({ stage, progress: 0 });
    const first = await worker.recognize((img && prepare(img, true)) || dataUrl, { rotateAuto: true });
    let guess = parseReceipt(linesOf(first.data));
    let text = first.data.text ?? "";
    if ((!guess.amount || (!guess.merchant && !guess.items.length)) && img) {
      stage = "retry";
      progress({ stage, progress: 0 });
      const second = await worker.recognize(prepare(img, false) || dataUrl, { rotateAuto: true });
      guess = mergeGuesses(guess, parseReceipt(linesOf(second.data)));
      text = `${text}\n—\n${second.data.text ?? ""}`;
    }
    return { ...guess, text };
  } finally {
    onProgress = null;
  }
}
