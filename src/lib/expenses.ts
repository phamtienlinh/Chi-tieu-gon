import {
  Bus,
  Film,
  HeartPulse,
  Home as HomeIcon,
  MoreHorizontal,
  ShoppingBag,
  ShoppingBasket,
  Store,
  UtensilsCrossed,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { getLang, type Currency, type Lang } from "./i18n.ts";

export type CategoryId =
  | "grocery"
  | "food"
  | "konbini"
  | "utility"
  | "transport"
  | "shopping"
  | "household"
  | "health"
  | "fun"
  | "other";

export interface Category {
  id: CategoryId;
  label: string;
  icon: LucideIcon;
  /** Literal Tailwind classes (fill for marks, tint for icon chips). */
  dot: string;
  chip: string;
  color: string;
}

const CAT_LABELS: Record<Lang, Record<CategoryId, string>> = {
  vi: { grocery: "Siêu thị", food: "Ăn uống", konbini: "Cửa hàng tiện lợi", utility: "Điện · gas · nước", transport: "Đi lại", shopping: "Mua sắm", household: "Gia dụng", health: "Sức khỏe", fun: "Giải trí", other: "Khác" },
  ja: { grocery: "スーパー", food: "外食", konbini: "コンビニ", utility: "光熱費", transport: "交通", shopping: "買い物", household: "日用品", health: "医療・健康", fun: "娯楽", other: "その他" },
  en: { grocery: "Groceries", food: "Eating out", konbini: "Convenience store", utility: "Utilities", transport: "Transport", shopping: "Shopping", household: "Household", health: "Health", fun: "Fun", other: "Other" },
};

export const CATEGORIES: Category[] = [
  { id: "grocery", get label() { return CAT_LABELS[getLang()].grocery; }, icon: ShoppingBasket, dot: "bg-emerald-700", chip: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200", color: "#047857" },
  { id: "food", get label() { return CAT_LABELS[getLang()].food; }, icon: UtensilsCrossed, dot: "bg-orange-700", chip: "bg-orange-100 text-orange-800 dark:bg-orange-950 dark:text-orange-200", color: "#c2410c" },
  { id: "konbini", get label() { return CAT_LABELS[getLang()].konbini; }, icon: Store, dot: "bg-amber-600", chip: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-200", color: "#d97706" },
  { id: "utility", get label() { return CAT_LABELS[getLang()].utility; }, icon: Zap, dot: "bg-blue-700", chip: "bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-200", color: "#1d4ed8" },
  { id: "transport", get label() { return CAT_LABELS[getLang()].transport; }, icon: Bus, dot: "bg-cyan-700", chip: "bg-cyan-100 text-cyan-800 dark:bg-cyan-950 dark:text-cyan-200", color: "#0e7490" },
  { id: "shopping", get label() { return CAT_LABELS[getLang()].shopping; }, icon: ShoppingBag, dot: "bg-pink-700", chip: "bg-pink-100 text-pink-800 dark:bg-pink-950 dark:text-pink-200", color: "#be185d" },
  { id: "household", get label() { return CAT_LABELS[getLang()].household; }, icon: HomeIcon, dot: "bg-violet-700", chip: "bg-violet-100 text-violet-800 dark:bg-violet-950 dark:text-violet-200", color: "#6d28d9" },
  { id: "health", get label() { return CAT_LABELS[getLang()].health; }, icon: HeartPulse, dot: "bg-rose-700", chip: "bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-200", color: "#be123c" },
  { id: "fun", get label() { return CAT_LABELS[getLang()].fun; }, icon: Film, dot: "bg-indigo-700", chip: "bg-indigo-100 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200", color: "#4338ca" },
  { id: "other", get label() { return CAT_LABELS[getLang()].other; }, icon: MoreHorizontal, dot: "bg-slate-600", chip: "bg-slate-100 text-slate-800 dark:bg-slate-800 dark:text-slate-100", color: "#475569" },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, Category>;

export type Payment = "cash" | "card" | "ic" | "qr";
const PAY_LABELS: Record<Lang, Record<Payment, string>> = {
  vi: { cash: "Tiền mặt", card: "Thẻ", ic: "Thẻ giao thông", qr: "QR (PayPay…)" },
  ja: { cash: "現金", card: "カード", ic: "交通系IC", qr: "QR（PayPay…）" },
  en: { cash: "Cash", card: "Card", ic: "Transit card", qr: "QR (PayPay…)" },
};
export const PAYMENTS: { id: Payment; label: string }[] = (["cash", "card", "ic", "qr"] as Payment[]).map((id) => ({
  id,
  get label() {
    return PAY_LABELS[getLang()][id];
  },
}));

export type ExpenseScope = "shared" | "personal";
export type PeriodMode = "month" | "year";

export interface Expense {
  id: string;
  /** yyyy-MM-dd */
  date: string;
  merchant: string;
  amount: number;
  category: CategoryId;
  payment: Payment;
  note: string;
  source: "receipt" | "manual";
  /** Whether this expense is part of the shared pool ("shared" / Chung) or personal ("personal" / Riêng). */
  scope?: ExpenseScope;
  /** Display name of the person who paid/recorded this expense. */
  userName?: string;
  /** Downscaled JPEG data URL of the receipt, when one was captured. */
  photo?: string;
}

export type Budgets = Partial<Record<CategoryId, number>>;

const SAMPLE: Expense[] = [
  { id: "s1", date: "2026-11-27", merchant: "ライフ 敷津店", amount: 1592, category: "grocery", payment: "card", note: "Sữa, trứng, ức gà, bắp cải, nước rửa bát", source: "receipt" },
  { id: "s2", date: "2026-11-27", merchant: "Lawson", amount: 210, category: "konbini", payment: "ic", note: "Cà phê MACHI (L)", source: "receipt" },
  { id: "s3", date: "2026-11-24", merchant: "すき家", amount: 890, category: "food", payment: "cash", note: "Ăn trưa", source: "receipt" },
  { id: "s4", date: "2026-11-22", merchant: "セブン-イレブン", amount: 648, category: "konbini", payment: "qr", note: "Cơm nắm, trà", source: "receipt" },
  { id: "s5", date: "2026-11-20", merchant: "東京電力", amount: 6820, category: "utility", payment: "card", note: "Tiền điện tháng 10", source: "manual" },
  { id: "s6", date: "2026-11-19", merchant: "Suica nạp tiền", amount: 3000, category: "transport", payment: "cash", note: "", source: "manual" },
  { id: "s7", date: "2026-11-18", merchant: "ライフ 敷津店", amount: 6311, category: "grocery", payment: "card", note: "Đi chợ cuối tuần", source: "receipt" },
  { id: "s8", date: "2026-11-16", merchant: "ダイソー", amount: 770, category: "household", payment: "cash", note: "Hộp đựng, móc treo", source: "receipt" },
  { id: "s9", date: "2026-11-15", merchant: "東京ガス", amount: 3450, category: "utility", payment: "card", note: "Tiền gas", source: "manual" },
  { id: "s10", date: "2026-11-12", merchant: "マツモトキヨシ", amount: 1480, category: "health", payment: "card", note: "Thuốc cảm", source: "receipt" },
  { id: "s11", date: "2026-11-09", merchant: "ユニクロ", amount: 3990, category: "shopping", payment: "card", note: "Áo giữ nhiệt", source: "receipt" },
  { id: "s12", date: "2026-11-05", merchant: "水道局", amount: 2980, category: "utility", payment: "card", note: "Tiền nước 2 tháng", source: "manual" },
  { id: "s13", date: "2026-10-28", merchant: "イオン", amount: 8240, category: "grocery", payment: "card", note: "", source: "receipt" },
  { id: "s14", date: "2026-10-20", merchant: "東京電力", amount: 5930, category: "utility", payment: "card", note: "Tiền điện tháng 9", source: "manual" },
  { id: "s15", date: "2026-10-11", merchant: "サイゼリヤ", amount: 1870, category: "food", payment: "cash", note: "Ăn tối với bạn", source: "receipt" },
  { id: "s16", date: "2026-10-03", merchant: "Suica nạp tiền", amount: 5000, category: "transport", payment: "cash", note: "", source: "manual" },
  { id: "s17", date: "2026-09-25", merchant: "ライフ 敷津店", amount: 9415, category: "grocery", payment: "card", note: "", source: "receipt" },
  { id: "s18", date: "2026-09-18", merchant: "東京電力", amount: 7310, category: "utility", payment: "card", note: "Tiền điện tháng 8", source: "manual" },
];

const SAMPLE_BUDGETS: Budgets = { grocery: 25000, food: 8000, konbini: 3000, utility: 15000, transport: 8000, shopping: 10000 };

/* ---------- Merchant → category rules (fixed dictionary, not AI) ---------- */

const MERCHANT_RULES: { match: RegExp; category: CategoryId }[] = [
  { match: /lawson|ローソン|セブン|7-eleven|seven|ファミリーマート|familymart|ファミマ|ミニストップ|ministop|circle ?k|gs25|ministop|b.?s mart|cvs/i, category: "konbini" },
  { match: /ライフ|イオン|aeon|西友|seiyu|業務スーパー|まいばすけっと|オーケー|コープ|マルエツ|supermarket|スーパー|コストコ|costco|winmart|vinmart|co\.?op ?mart|bach hoa xanh|bách hóa xanh|lotte ?mart|big ?c|\bgo!|mega market|walmart|tesco|whole foods|trader joe|aldi|lidl|kroger|safeway/i, category: "grocery" },
  { match: /すき家|吉野家|松屋|サイゼリヤ|マクドナルド|mcdonald|スターバックス|starbucks|ガスト|くら寿司|スシロー|ドトール|restaurant|cafe|カフェ|coffee|highlands|phúc long|phuc long|cộng cà phê|kfc|ケンタッキー|lotteria|jollibee|pizza|subway|burger|nhà hàng|nha hang|quán|quan an|bún|phở|pho\b|cơm/i, category: "food" },
  { match: /電力|ガス|水道|electric|gas|water|evn|điện lực|dien luc|cấp nước|cap nuoc|internet|viettel|vnpt|fpt telecom/i, category: "utility" },
  { match: /suica|pasmo|icoca|jr|メトロ|metro|鉄道|バス|タクシー|taxi|grab|xanh sm|be group|uber|lyft|petrolimex|xăng|shell/i, category: "transport" },
  { match: /ダイソー|daiso|セリア|ニトリ|nitori|無印|muji|ホームセンター|カインズ|ikea|điện máy xanh|dien may xanh|home depot/i, category: "household" },
  { match: /マツモトキヨシ|マツキヨ|ウエルシア|スギ薬局|ツルハ|薬局|クリニック|病院|pharmacy|pharmacity|long châu|long chau|an khang|nhà thuốc|nha thuoc|bệnh viện|benh vien|cvs pharmacy|walgreens|boots|サンドラッグ|ココカラ/i, category: "health" },
  { match: /ユニクロ|uniqlo|gu|zara|h&m|amazon|アマゾン|楽天|ヨドバシ|ビックカメラ|ドン.?キホーテ|ドンキ|トレジャー.?ファクトリー|トレファク|ブックオフ|セカンドストリート|2nd ?street|ハードオフ|shopee|lazada|tiki|thế giới di động|the gioi di dong|target|best buy/i, category: "shopping" },
  { match: /映画|cinema|カラオケ|karaoke|netflix|spotify|ゲーム|cgv|lotte cinema|galaxy|amc|steam/i, category: "fun" },
];

export type Suggestion = { category: CategoryId; reason: "history" | "dictionary" };

/** Your own last saved category for this merchant wins; else the fixed dictionary. */
export function suggestCategory(merchant: string, history: Expense[]): Suggestion | null {
  const m = merchant.trim().toLowerCase();
  if (m.length < 2) return null;
  const past = history.find((e) => e.merchant.trim().toLowerCase() === m);
  if (past) return { category: past.category, reason: "history" };
  const rule = MERCHANT_RULES.find((r) => r.match.test(merchant));
  if (rule) return { category: rule.category, reason: "dictionary" };
  return null;
}

/* ---------- Persistence (this browser) ---------- */

const STORAGE_KEY = "chi-tieu-gon:records";
const VERSION = 1;

interface Payload {
  version: number;
  expenses: Expense[];
  budgets: Budgets;
}

export type LoadResult =
  | { ok: true; expenses: Expense[]; budgets: Budgets; fromSample: boolean }
  | { ok: false; reason: "unavailable" | "unreadable"; expenses: Expense[]; budgets: Budgets };

function isExpense(x: unknown): x is Expense {
  if (!x || typeof x !== "object") return false;
  const e = x as Record<string, unknown>;
  return (
    typeof e.id === "string" &&
    typeof e.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
    typeof e.merchant === "string" &&
    typeof e.amount === "number" &&
    Number.isFinite(e.amount) &&
    typeof e.category === "string" &&
    e.category in CATEGORY_BY_ID
  );
}

function normalize(e: Expense): Expense {
  const cleanUser = typeof e.userName === "string" ? e.userName.trim().slice(0, 40) : "";
  return {
    ...e,
    payment: PAYMENTS.some((p) => p.id === e.payment) ? e.payment : "cash",
    note: typeof e.note === "string" ? e.note : "",
    source: e.source === "receipt" ? "receipt" : "manual",
    scope: e.scope === "personal" ? "personal" : "shared",
    userName: cleanUser || undefined,
    photo: typeof e.photo === "string" && e.photo.startsWith("data:image/") ? e.photo : undefined,
  };
}

export function loadData(): LoadResult {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { ok: false, reason: "unavailable", expenses: [], budgets: {} };
  }
  if (raw === null) return { ok: true, expenses: [], budgets: {}, fromSample: false };
  try {
    const parsed = JSON.parse(raw) as unknown;
    // Unversioned payload = a bare array of expenses (oldest shape).
    const p: Partial<Payload> = Array.isArray(parsed) ? { version: 0, expenses: parsed, budgets: {} } : (parsed as Partial<Payload>);
    if (!p || !Array.isArray(p.expenses) || !p.expenses.every(isExpense)) throw new Error("invalid");
    const budgets: Budgets = {};
    if (p.budgets && typeof p.budgets === "object") {
      for (const [k, v] of Object.entries(p.budgets)) {
        if (k in CATEGORY_BY_ID && typeof v === "number" && v > 0) budgets[k as CategoryId] = v;
      }
    }
    return { ok: true, expenses: p.expenses.map(normalize), budgets, fromSample: false };
  } catch {
    return { ok: false, reason: "unreadable", expenses: [], budgets: {} };
  }
}

export function saveData(expenses: Expense[], budgets: Budgets): boolean {
  try {
    const payload: Payload = { version: VERSION, expenses, budgets };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function serializeBackup(expenses: Expense[], budgets: Budgets): string {
  const payload: Payload = { version: VERSION, expenses, budgets };
  return JSON.stringify(payload, null, 2);
}

export function parseBackup(raw: string): { expenses: Expense[]; budgets: Budgets } | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const p: Partial<Payload> = Array.isArray(parsed) ? { version: 0, expenses: parsed, budgets: {} } : (parsed as Partial<Payload>);
    if (!p || !Array.isArray(p.expenses) || !p.expenses.every(isExpense)) return null;
    const budgets: Budgets = {};
    if (p.budgets && typeof p.budgets === "object") {
      for (const [k, v] of Object.entries(p.budgets)) {
        if (k in CATEGORY_BY_ID && typeof v === "number" && v > 0) budgets[k as CategoryId] = v;
      }
    }
    return { expenses: p.expenses.map(normalize), budgets };
  } catch {
    return null;
  }
}

export const STORAGE_KEY_NAME = STORAGE_KEY;

/* ---------- Shop memory: receipt phone / invoice number → the shop name you saved ---------- */

const SHOP_MEMORY_KEY = "chi-tieu-gon:shop-memory";

function readShopMemory(): Record<string, string> {
  try {
    const p = JSON.parse(window.localStorage.getItem(SHOP_MEMORY_KEY) ?? "{}") as unknown;
    return p && typeof p === "object" && !Array.isArray(p) ? (p as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** The shop name saved last time for any of these receipt fingerprints. */
export function recallShop(ids: string[] | undefined): string | undefined {
  if (!ids?.length) return undefined;
  const mem = readShopMemory();
  for (const id of ids) if (typeof mem[id] === "string" && mem[id].trim()) return mem[id];
  return undefined;
}

export function rememberShop(ids: string[] | undefined, name: string): void {
  if (!ids?.length || !name.trim()) return;
  try {
    const mem = readShopMemory();
    for (const id of ids) mem[id] = name.trim();
    window.localStorage.setItem(SHOP_MEMORY_KEY, JSON.stringify(mem));
  } catch {
    /* memory is a convenience; ignore storage errors */
  }
}

/* ---------- Helpers ---------- */

let currency: Currency = "JPY";
export const setCurrency = (c: Currency) => {
  currency = c;
};
export const getCurrency = () => currency;
export const CURRENCY_SYMBOL: Record<Currency, string> = { JPY: "¥", VND: "₫", USD: "$" };

/** Formats an amount in the currency chosen in Settings (display only, no conversion). */
export const yen = (n: number) => {
  if (currency === "VND") return Math.round(n).toLocaleString("vi-VN") + " ₫";
  if (currency === "USD")
    return "$" + n.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 });
  return "¥" + Math.round(n).toLocaleString("ja-JP");
};

/** Reads a typed amount; cents are kept only for USD. */
export function parseAmountInput(s: string): number {
  if (currency === "USD") {
    const m = s.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/);
    return m ? Math.round(Number(m[0]) * 100) / 100 : 0;
  }
  return Number(s.replace(/[^\d]/g, ""));
}

export function todayISO() {
  const d = new Date();
  const tz = d.getTimezoneOffset() * 60000;
  return new Date(d.getTime() - tz).toISOString().slice(0, 10);
}

export const monthKey = (iso: string) => iso.slice(0, 7);
export const yearKey = (isoOrMonth: string) => isoOrMonth.slice(0, 4);

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export function monthLabel(key: string) {
  const [y, m] = key.split("-");
  const l = getLang();
  if (l === "ja") return `${y}年${Number(m)}月`;
  if (l === "en") return `${MON[Number(m) - 1]} ${y}`;
  return `Tháng ${Number(m)}/${y}`;
}

export function yearLabel(year: string) {
  const y = year.slice(0, 4);
  const l = getLang();
  if (l === "ja") return `${y}年`;
  if (l === "en") return `Year ${y}`;
  return `Năm ${y}`;
}

export function periodLabel(month: string, mode: PeriodMode) {
  return mode === "year" ? yearLabel(month) : monthLabel(month);
}

export function matchesPeriod(dateIso: string, month: string, mode: PeriodMode) {
  return mode === "year" ? dateIso.slice(0, 4) === month.slice(0, 4) : dateIso.slice(0, 7) === month;
}

/** Short month name for chart axes. */
export function monthShort(key: string) {
  const m = Number(key.slice(5));
  const l = getLang();
  return l === "ja" ? `${m}月` : l === "en" ? MON[m - 1] : `T${m}`;
}

export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function shiftYear(key: string, deltaYears: number) {
  const [y, m] = key.split("-").map(Number);
  return `${y + deltaYears}-${String(m || 1).padStart(2, "0")}`;
}

export function dayLabel(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  const day = new Date(y, m - 1, d).getDay();
  const l = getLang();
  const isToday = iso === todayISO();
  if (l === "ja") {
    const wd = ["日", "月", "火", "水", "木", "金", "土"][day];
    return isToday ? `今日 · ${m}/${d}` : `${m}/${d}（${wd}）`;
  }
  if (l === "en") {
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][day];
    return isToday ? `Today · ${MON[m - 1]} ${d}` : `${wd}, ${MON[m - 1]} ${d}`;
  }
  const wd = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"][day];
  return isToday ? `Hôm nay · ${d}/${m}` : `${wd}, ${d}/${m}`;
}

export function newId() {
  return `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}
