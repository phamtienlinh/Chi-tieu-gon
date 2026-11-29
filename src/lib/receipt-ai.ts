/**
 * Direct client-side receipt reading via Google Gemini API.
 * The API key is stored only in this browser's localStorage and sent directly to
 * generativelanguage.googleapis.com over HTTPS. No intermediary server is required.
 */
import type { CategoryId, Payment } from "./expenses";
import type { Lang } from "./i18n";
import type { ReceiptCurrency } from "./receipt-parse";

export type AiResult = {
  isReceipt: boolean;
  merchant: string | null;
  amount: number | null;
  currency: ReceiptCurrency | null;
  date: string | null;
  items: { name: string; price: number | null }[];
  category: CategoryId;
  payment: Payment | null;
  note: string;
  ids: string[];
};

export type AiErrorCode =
  | "no-key"
  | "network"
  | "bad-key"
  | "bad-model"
  | "ai-busy"
  | "timeout"
  | "failed";

export class AiError extends Error {
  code: AiErrorCode;
  constructor(code: AiErrorCode) {
    super(code);
    this.code = code;
  }
}

export const DEFAULT_GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
export const DEFAULT_GEMINI_MODELS =
  "gemini-3.5-flash-lite,gemini-flash-lite-latest,gemini-3-flash-preview,gemini-3.1-flash-lite";

const CATEGORY_IDS: CategoryId[] = [
  "grocery",
  "food",
  "konbini",
  "utility",
  "transport",
  "shopping",
  "household",
  "health",
  "fun",
  "other",
];
const PAYMENT_IDS: Payment[] = ["cash", "card", "ic", "qr"];
const LANG_NAME: Record<Lang, string> = { vi: "Vietnamese", ja: "Japanese", en: "English" };

const GEMINI_TOTAL_MS = 65_000;
const GEMINI_PER_MODEL_MS = 20_000;
const GEMINI_FALLBACK_STATUS = new Set([404, 429, 500, 503, 504]);

const GEMINI_SCHEMA = {
  type: "OBJECT",
  required: [
    "is_receipt",
    "merchant",
    "branch",
    "total",
    "currency",
    "date",
    "items",
    "category",
    "payment",
    "note",
    "phone",
    "invoice_no",
  ],
  propertyOrdering: [
    "is_receipt",
    "merchant",
    "branch",
    "total",
    "currency",
    "date",
    "items",
    "category",
    "payment",
    "note",
    "phone",
    "invoice_no",
  ],
  properties: {
    is_receipt: { type: "BOOLEAN" },
    merchant: { type: "STRING", nullable: true },
    branch: { type: "STRING", nullable: true },
    total: { type: "NUMBER", nullable: true },
    currency: { type: "STRING", nullable: true, enum: ["JPY", "VND", "USD"] },
    date: { type: "STRING", nullable: true },
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["name", "price"],
        propertyOrdering: ["name", "price"],
        properties: {
          name: { type: "STRING" },
          price: { type: "NUMBER", nullable: true },
        },
      },
    },
    category: { type: "STRING", enum: CATEGORY_IDS },
    payment: { type: "STRING", nullable: true, enum: PAYMENT_IDS },
    note: { type: "STRING" },
    phone: { type: "STRING", nullable: true },
    invoice_no: { type: "STRING", nullable: true },
  },
};

export function buildPrompt(lang: Lang, today: string): string {
  const L = LANG_NAME[lang] || "Vietnamese";
  return [
    "You read photos of shop receipts (Japanese, Vietnamese or English) for a personal expense app.",
    "Return only what is printed on the receipt. If a field is not readable, use null; never guess numbers.",
    "Rules:",
    "- merchant: the shop or brand name as printed (e.g. 'トレジャーファクトリー', 'Highlands Coffee'), without the legal form (株式会社, Công ty TNHH, Inc.).",
    "- branch: the branch name if printed (e.g. '足立扇店'), else null.",
    "- total: the final amount paid (合計 / お会計 / Tổng cộng / Thanh toán / Total), tax included, as a plain number. Not the change (お釣り / Tiền thối), not the cash handed over (お預り / Tiền khách đưa), not a subtotal.",
    "- currency: JPY for ¥/円, VND for đ/₫/VND, USD for $.",
    `- date: the purchase date as YYYY-MM-DD. Convert Japanese eras (令和8年 = 2026). Today is ${today}; a receipt date is never in the future.`,
    "- items: purchased lines with their price as printed (max 15). Skip tax, discount, point and total lines.",
    "- category, one of: grocery (supermarket food), food (restaurant, café, take-out), konbini (convenience store), utility (electricity, gas, water, phone, internet), transport (train, bus, taxi, fuel, parking), shopping (clothes, electronics, second-hand, general goods), household (daily goods, drugstore toiletries, 100-yen shop), health (clinic, pharmacy medicine), fun (cinema, games, travel, hobbies), other.",
    "- payment: cash, card (credit/debit), ic (Suica, PASMO, ICOCA, transit IC), qr (スマホ決済, PayPay, LINE Pay, MoMo, ZaloPay...), or null if not printed.",
    `- note: at most 80 characters in ${L}: a short summary of what was bought, naming the main items (translate item names into ${L}).`,
    "- phone: the shop phone number digits only, else null. invoice_no: a Japanese invoice registration number like T1234567890123, else null.",
    "- is_receipt: false if the photo is not a receipt or bill.",
  ].join("\n");
}

const num = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v > 0 && v < 1e11 ? v : null;
const str = (v: unknown, max = 120): string | null =>
  typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null;

export function cleanResult(r: Record<string, unknown> | null | undefined, today: string): AiResult {
  const rawDate = r?.date;
  const date =
    typeof rawDate === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawDate) &&
    !Number.isNaN(Date.parse(rawDate)) &&
    rawDate <= today
      ? rawDate
      : null;
  const currency =
    r?.currency === "JPY" || r?.currency === "VND" || r?.currency === "USD" ? r.currency : null;
  let total = num(r?.total);
  if (total !== null && currency !== "USD") total = Math.round(total);
  const phone = typeof r?.phone === "string" ? r.phone.replace(/\D/g, "") : "";
  const inv = typeof r?.invoice_no === "string" ? r.invoice_no.replace(/[\s-]/g, "").toUpperCase() : "";
  const ids: string[] = [];
  if (phone.length >= 9 && phone.length <= 12) ids.push(`tel:${phone}`);
  if (/^T\d{13}$/.test(inv)) ids.push(inv);
  const merchant = str(r?.merchant, 60);
  const branch = str(r?.branch, 40);
  const rawItems = Array.isArray(r?.items) ? r.items : [];
  return {
    isReceipt: r?.is_receipt !== false,
    merchant: merchant && branch && !merchant.includes(branch) ? `${merchant} ${branch}` : merchant,
    amount: total,
    currency,
    date,
    items: rawItems
      .map((i: unknown) => {
        const obj = (i && typeof i === "object" ? i : {}) as Record<string, unknown>;
        return { name: str(obj.name, 60) ?? "", price: num(obj.price) };
      })
      .filter((i) => i.name.length > 0)
      .slice(0, 15),
    category: CATEGORY_IDS.includes(r?.category as CategoryId) ? (r?.category as CategoryId) : "other",
    payment: PAYMENT_IDS.includes(r?.payment as Payment) ? (r?.payment as Payment) : null,
    note: str(r?.note, 120) || "",
    ids,
  };
}

function todayStr(): string {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60_000;
  // Add 1 day of slack in case the shop clock is slightly ahead of local time
  return new Date(d.getTime() - tz + 86_400_000).toISOString().slice(0, 10);
}

function shrink(dataUrl: string, maxSide = 1600): Promise<string> {
  if (typeof Image === "undefined" || typeof document === "undefined") return Promise.resolve(dataUrl);
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
      const c = document.createElement("canvas");
      c.width = Math.max(1, Math.round(img.width * scale));
      c.height = Math.max(1, Math.round(img.height * scale));
      const ctx = c.getContext("2d");
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

type InternalErr = Error & { status?: number; code?: AiErrorCode };

async function geminiOnce(opts: {
  base: string;
  key: string;
  model: string;
  prompt: string;
  mime: string;
  data: string;
  ms: number;
}): Promise<string> {
  const generationConfig: Record<string, unknown> = {
    temperature: 0,
    maxOutputTokens: 2048,
    responseMimeType: "application/json",
    responseSchema: GEMINI_SCHEMA,
  };
  if (/^gemini-2\.5-flash/.test(opts.model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };

  let res: Response;
  try {
    res = await fetch(`${opts.base}/models/${encodeURIComponent(opts.model)}:generateContent`, {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": opts.key },
      signal: AbortSignal.timeout(opts.ms),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: opts.prompt }] },
        contents: [
          {
            role: "user",
            parts: [{ text: "Read this receipt." }, { inlineData: { mimeType: opts.mime, data: opts.data } }],
          },
        ],
        generationConfig,
      }),
    });
  } catch (e) {
    const isTimeout = (e as Error)?.name === "TimeoutError";
    const err: InternalErr = new Error(isTimeout ? "timeout" : "network");
    err.name = (e as Error)?.name || "Error";
    err.code = isTimeout ? "timeout" : "network";
    throw err;
  }

  if (!res.ok) {
    const body = await res.text().catch(() => "");
    const badKey =
      res.status === 401 ||
      res.status === 403 ||
      (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(body));
    const err: InternalErr = new Error(`ai-${res.status}`);
    err.status = badKey ? 401 : res.status;
    err.code = badKey
      ? "bad-key"
      : res.status === 404
        ? "bad-model"
        : res.status === 429 || res.status === 503
          ? "ai-busy"
          : "failed";
    throw err;
  }

  const json = (await res.json()) as {
    candidates?: { content?: { parts?: { text?: string }[] } }[];
  };
  const text = json?.candidates?.[0]?.content?.parts?.map((p) => p.text || "").join("") ?? "";
  if (!text) {
    const err: InternalErr = new Error("ai-empty");
    err.code = "failed";
    throw err;
  }
  return text;
}

export async function readReceiptAI(
  dataUrl: string,
  opts: { apiKey: string; model?: string; lang: Lang; baseUrl?: string },
): Promise<AiResult> {
  const key = opts.apiKey.trim();
  if (!key) throw new AiError("no-key");

  const shrunk = await shrink(dataUrl);
  const m = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/s.exec(shrunk);
  if (!m) throw new AiError("failed");

  const base = (opts.baseUrl || DEFAULT_GEMINI_BASE).replace(/\/+$/, "");
  const modelSpec = (opts.model || "").trim() || DEFAULT_GEMINI_MODELS;
  const models = modelSpec
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const today = todayStr();
  const prompt = buildPrompt(opts.lang, today);
  const started = Date.now();
  let lastErr: InternalErr | undefined;

  for (const name of models) {
    const left = GEMINI_TOTAL_MS - (Date.now() - started);
    if (left < 5_000) break;
    try {
      const text = await geminiOnce({
        base,
        key,
        model: name,
        prompt,
        mime: m[1],
        data: m[2],
        ms: Math.min(GEMINI_PER_MODEL_MS, left),
      });
      return cleanResult(JSON.parse(text) as Record<string, unknown>, today);
    } catch (e) {
      const ie = e as InternalErr;
      lastErr = ie;
      const canFallback =
        (ie.status !== undefined && GEMINI_FALLBACK_STATUS.has(ie.status)) || ie.name === "TimeoutError";
      if (!canFallback) break;
    }
  }

  throw new AiError(lastErr?.code ?? "timeout");
}

/** Checks that the Gemini API key and first configured model are accepted by Google. */
export async function checkGeminiKey(
  apiKey: string,
  model?: string,
  baseUrl?: string,
): Promise<{ model: string }> {
  const key = apiKey.trim();
  if (!key) throw new AiError("no-key");
  const base = (baseUrl || DEFAULT_GEMINI_BASE).replace(/\/+$/, "");
  const firstModel = ((model || "").trim() || DEFAULT_GEMINI_MODELS).split(",")[0].trim();

  let res: Response;
  try {
    res = await fetch(`${base}/models/${encodeURIComponent(firstModel)}`, {
      method: "GET",
      headers: { "x-goog-api-key": key },
      signal: AbortSignal.timeout(15_000),
    });
  } catch (e) {
    throw new AiError((e as Error)?.name === "TimeoutError" ? "timeout" : "network");
  }

  if (res.ok) return { model: firstModel };
  const text = await res.text().catch(() => "");
  if (
    res.status === 401 ||
    res.status === 403 ||
    (res.status === 400 && /API_KEY_INVALID|API key not valid/i.test(text))
  ) {
    throw new AiError("bad-key");
  }
  if (res.status === 404) throw new AiError("bad-model");
  if (res.status === 429 || res.status === 503) throw new AiError("ai-busy");
  throw new AiError("failed");
}
