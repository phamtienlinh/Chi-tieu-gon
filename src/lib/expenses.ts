import {
  ArrowRightLeft,
  Briefcase,
  Bus,
  Coins,
  CreditCard,
  Film,
  Gift,
  Heart,
  HeartPulse,
  Home as HomeIcon,
  Landmark,
  MoreHorizontal,
  PlusCircle,
  QrCode,
  ShoppingBag,
  ShoppingBasket,
  Sparkles,
  Store,
  TrendingUp,
  UtensilsCrossed,
  Wallet as WalletIcon,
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

export type IncomeCategoryId =
  | "salary"
  | "bonus"
  | "allowance"
  | "sidejob"
  | "gift"
  | "invest"
  | "other_in";

export type TransactionType = "expense" | "income" | "transfer";
export type ExpenseScope = "shared" | "personal";
export type PeriodMode = "month" | "year";

export interface Category {
  id: CategoryId;
  label: string;
  icon: LucideIcon;
  /** Literal Tailwind classes (fill for marks, tint for icon chips). */
  dot: string;
  chip: string;
  color: string;
}

export interface IncomeCategory {
  id: IncomeCategoryId;
  label: string;
  icon: LucideIcon;
  dot: string;
  chip: string;
  color: string;
}

const CAT_LABELS: Record<Lang, Record<CategoryId, string>> = {
  vi: {
    grocery: "Siêu thị",
    food: "Ăn uống",
    konbini: "Cửa hàng tiện lợi",
    utility: "Điện · gas · nước",
    transport: "Đi lại",
    shopping: "Mua sắm",
    household: "Gia dụng",
    health: "Sức khỏe",
    fun: "Giải trí",
    other: "Khác",
  },
  ja: {
    grocery: "スーパー",
    food: "外食",
    konbini: "コンビニ",
    utility: "光熱費",
    transport: "交通",
    shopping: "買い物",
    household: "日用品",
    health: "医療・健康",
    fun: "娯楽",
    other: "その他",
  },
  en: {
    grocery: "Groceries",
    food: "Eating out",
    konbini: "Convenience store",
    utility: "Utilities",
    transport: "Transport",
    shopping: "Shopping",
    household: "Household",
    health: "Health",
    fun: "Fun",
    other: "Other",
  },
};

const INCOME_LABELS: Record<Lang, Record<IncomeCategoryId, string>> = {
  vi: {
    salary: "Lương",
    bonus: "Thưởng",
    allowance: "Phụ cấp · Trợ cấp",
    sidejob: "Làm thêm (Baito)",
    gift: "Được tặng · Lì xì",
    invest: "Lãi · Đầu tư",
    other_in: "Thu khác",
  },
  ja: {
    salary: "給料",
    bonus: "ボーナス",
    allowance: "手当・補助",
    sidejob: "バイト・副業",
    gift: "お祝い・臨時収入",
    invest: "利息・投資",
    other_in: "その他収入",
  },
  en: {
    salary: "Salary",
    bonus: "Bonus",
    allowance: "Allowance",
    sidejob: "Part-time / Side job",
    gift: "Gift",
    invest: "Interest / Invest",
    other_in: "Other income",
  },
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

export const INCOME_CATEGORIES: IncomeCategory[] = [
  { id: "salary", get label() { return INCOME_LABELS[getLang()].salary; }, icon: Briefcase, dot: "bg-emerald-600", chip: "bg-emerald-100 text-emerald-900", color: "#059669" },
  { id: "bonus", get label() { return INCOME_LABELS[getLang()].bonus; }, icon: Gift, dot: "bg-amber-500", chip: "bg-amber-100 text-amber-900", color: "#d97706" },
  { id: "allowance", get label() { return INCOME_LABELS[getLang()].allowance; }, icon: Coins, dot: "bg-sky-600", chip: "bg-sky-100 text-sky-900", color: "#0284c7" },
  { id: "sidejob", get label() { return INCOME_LABELS[getLang()].sidejob; }, icon: Sparkles, dot: "bg-violet-600", chip: "bg-violet-100 text-violet-900", color: "#7c3aed" },
  { id: "gift", get label() { return INCOME_LABELS[getLang()].gift; }, icon: Heart, dot: "bg-pink-600", chip: "bg-pink-100 text-pink-900", color: "#db2777" },
  { id: "invest", get label() { return INCOME_LABELS[getLang()].invest; }, icon: TrendingUp, dot: "bg-teal-600", chip: "bg-teal-100 text-teal-900", color: "#0d9488" },
  { id: "other_in", get label() { return INCOME_LABELS[getLang()].other_in; }, icon: PlusCircle, dot: "bg-lime-700", chip: "bg-lime-100 text-lime-900", color: "#4d7c0f" },
];

export const CATEGORY_BY_ID = Object.fromEntries(CATEGORIES.map((c) => [c.id, c])) as Record<CategoryId, Category>;
export const INCOME_CATEGORY_BY_ID = Object.fromEntries(INCOME_CATEGORIES.map((c) => [c.id, c])) as Record<
  IncomeCategoryId,
  IncomeCategory
>;

export const TRANSFER_VISUAL = {
  icon: ArrowRightLeft,
  chip: "bg-indigo-100 text-indigo-900",
  dot: "bg-indigo-600",
  color: "#4f46e5",
};

export type Payment = "cash" | "card" | "ic" | "qr";
const PAY_LABELS: Record<Lang, Record<Payment, string>> = {
  vi: { cash: "Tiền mặt", card: "Ngân hàng / Thẻ", ic: "Thẻ giao thông (IC)", qr: "Ví QR (PayPay…)" },
  ja: { cash: "現金", card: "銀行・カード", ic: "交通系IC", qr: "QR決済（PayPay…）" },
  en: { cash: "Cash", card: "Bank / Card", ic: "Transit IC", qr: "QR Wallet (PayPay…)" },
};
export const PAYMENTS: { id: Payment; label: string }[] = (["cash", "card", "ic", "qr"] as Payment[]).map((id) => ({
  id,
  get label() {
    return PAY_LABELS[getLang()][id];
  },
}));

/* ---------- Wallets / Accounts (MISA Sổ Ví) ---------- */

export type WalletKind = "cash" | "bank" | "ic" | "ewallet" | "shared";
export const SHARED_WALLET_OWNER = "shared";

export interface Wallet {
  id: string;
  name: string;
  kind: WalletKind;
  initialBalance: number;
  color: string;
  /** "shared" (default) for Chung's shared pool wallets, or member name (e.g. "Anh bé", "Em bé") for personal wallets. */
  owner?: string;
  /** Base payment slot ("cash" | "card" | "ic" | "qr") for the 4 standard wallets of each owner. */
  paymentSlot?: Payment;
}

export const WALLET_KIND_ICON: Record<WalletKind, LucideIcon> = {
  cash: WalletIcon,
  bank: Landmark,
  ic: CreditCard,
  ewallet: QrCode,
  shared: HomeIcon,
};

export function walletOwnerKey(owner?: string): string {
  const clean = (owner ?? "").trim().toLowerCase();
  return !clean || clean === "shared" || clean === "chung" ? SHARED_WALLET_OWNER : clean;
}

export function memberBaseWalletId(member: string, slot: Payment): string {
  return `u:${member.trim().toLowerCase()}:${slot}`;
}

export function getDefaultWalletsForOwner(owner: string = SHARED_WALLET_OWNER): Wallet[] {
  const l = getLang();
  const isShared = walletOwnerKey(owner) === SHARED_WALLET_OWNER;
  const ownerVal = isShared ? SHARED_WALLET_OWNER : owner.trim();
  const idFor = (slot: Payment) => (isShared ? slot : memberBaseWalletId(ownerVal, slot));
  return [
    { id: idFor("cash"), name: PAY_LABELS[l].cash, kind: "cash", initialBalance: 0, color: "#4d7c0f", owner: ownerVal, paymentSlot: "cash" },
    { id: idFor("card"), name: PAY_LABELS[l].card, kind: "bank", initialBalance: 0, color: "#1d4ed8", owner: ownerVal, paymentSlot: "card" },
    { id: idFor("ic"), name: PAY_LABELS[l].ic, kind: "ic", initialBalance: 0, color: "#0e7490", owner: ownerVal, paymentSlot: "ic" },
    { id: idFor("qr"), name: PAY_LABELS[l].qr, kind: "ewallet", initialBalance: 0, color: "#be185d", owner: ownerVal, paymentSlot: "qr" },
  ];
}

export function getDefaultWallets(): Wallet[] {
  return getDefaultWalletsForOwner(SHARED_WALLET_OWNER);
}

const BASE_SLOTS: Payment[] = ["cash", "card", "ic", "qr"];

export function ensureWallets(saved: Wallet[] | undefined): Wallet[] {
  if (!saved || saved.length === 0) return getDefaultWallets();
  return saved.map((w) => {
    const id = String(w.id).trim() || newId();
    let owner = typeof w.owner === "string" && w.owner.trim() ? w.owner.trim() : SHARED_WALLET_OWNER;
    let slot: Payment | undefined =
      w.paymentSlot && BASE_SLOTS.includes(w.paymentSlot) ? w.paymentSlot : undefined;
    if (!slot && BASE_SLOTS.includes(id as Payment)) {
      slot = id as Payment;
      owner = SHARED_WALLET_OWNER;
    } else if (!slot && id.startsWith("u:")) {
      const parts = id.split(":");
      const maybeSlot = parts[parts.length - 1] as Payment;
      if (BASE_SLOTS.includes(maybeSlot)) slot = maybeSlot;
    }
    return {
      id,
      name: String(w.name || "").trim() || "Ví",
      kind: (["cash", "bank", "ic", "ewallet", "shared"] as WalletKind[]).includes(w.kind) ? w.kind : "cash",
      initialBalance: Number.isFinite(w.initialBalance) ? w.initialBalance : 0,
      color: typeof w.color === "string" && w.color ? w.color : "#4d7c0f",
      owner: walletOwnerKey(owner) === SHARED_WALLET_OWNER ? SHARED_WALLET_OWNER : owner,
      paymentSlot: slot,
    };
  });
}

/** Ensures `Chung` ("shared") AND every member in `members` has their 4 standard wallets + preserves all custom wallets. */
export function ensureOwnerWallets(saved: Wallet[] | undefined, members: string[] = []): Wallet[] {
  const base = ensureWallets(saved);
  const byId = new Map<string, Wallet>(base.map((w) => [w.id, w]));

  // Ensure 4 shared default wallets exist
  for (const def of getDefaultWalletsForOwner(SHARED_WALLET_OWNER)) {
    if (!byId.has(def.id)) byId.set(def.id, def);
  }

  // Ensure 4 personal default wallets exist for each member (e.g. "Anh bé", "Em bé")
  for (const rawMember of members) {
    const clean = rawMember.trim();
    if (!clean || walletOwnerKey(clean) === SHARED_WALLET_OWNER) continue;
    for (const def of getDefaultWalletsForOwner(clean)) {
      const existing = byId.get(def.id);
      if (!existing) {
        byId.set(def.id, def);
      } else if (existing.owner !== clean) {
        // Keep casing synced if member casing changed
        byId.set(def.id, { ...existing, owner: clean });
      }
    }
  }

  return [...byId.values()];
}

export function walletsForOwner(allWallets: Wallet[], owner: string): Wallet[] {
  const targetKey = walletOwnerKey(owner);
  return allWallets.filter((w) => walletOwnerKey(w.owner) === targetKey);
}

/** Maps a wallet ID or payment slot ("cash"|"card"|"ic"|"qr") into the matching wallet belonging to `owner`. */
export function resolveWalletIdForOwner(
  slotOrId: string | undefined,
  owner: string,
  allWallets: Wallet[],
): string {
  const targetKey = walletOwnerKey(owner);
  const ownerList = allWallets.filter((w) => walletOwnerKey(w.owner) === targetKey);
  if (slotOrId) {
    const exactInOwner = ownerList.find((w) => w.id === slotOrId);
    if (exactInOwner) return exactInOwner.id;

    // Infer payment slot from `slotOrId` (e.g. "qr" or "u:anh bé:qr")
    const srcWallet = allWallets.find((w) => w.id === slotOrId);
    const slot: Payment | undefined =
      srcWallet?.paymentSlot ??
      (BASE_SLOTS.includes(slotOrId as Payment) ? (slotOrId as Payment) : undefined);
    if (slot) {
      const slotHit = ownerList.find((w) => w.paymentSlot === slot);
      if (slotHit) return slotHit.id;
    }
  }
  return ownerList[0]?.id ?? (targetKey === SHARED_WALLET_OWNER ? "cash" : memberBaseWalletId(owner, "cash"));
}

/** Resolves the true source wallet ID for an expense/income/transfer, routing personal items to that member's wallet! */
export function resolveExpenseWalletId(e: Expense, allWallets: Wallet[]): string {
  const txType = e.type ?? "expense";
  if (txType === "transfer") {
    if (e.walletId && allWallets.some((w) => w.id === e.walletId)) return e.walletId;
    return resolveWalletIdForOwner(e.payment, SHARED_WALLET_OWNER, allWallets);
  }
  const owner =
    e.scope === "personal" && (e.userName ?? "").trim() ? e.userName!.trim() : SHARED_WALLET_OWNER;
  return resolveWalletIdForOwner(e.walletId ?? e.payment, owner, allWallets);
}

/* ---------- Recurring Rules (Khoản Thu / Chi định kỳ MISA) ---------- */

export type RecurringFreq = "monthly" | "weekly";

export interface RecurringRule {
  id: string;
  title: string;
  type: "expense" | "income";
  amount: number;
  category: CategoryId;
  incomeCategory?: IncomeCategoryId;
  walletId: string;
  scope: ExpenseScope;
  userName?: string;
  freq: RecurringFreq;
  /** 1..31 for monthly */
  dayOfMonth: number;
  /** 0 (Sun)..6 (Sat) for weekly */
  dayOfWeek?: number;
  note?: string;
  active: boolean;
}

export interface Expense {
  id: string;
  /** yyyy-MM-dd */
  date: string;
  merchant: string;
  amount: number;
  category: CategoryId;
  /** Transaction type: "expense" (default), "income", or "transfer" between wallets. */
  type?: TransactionType;
  /** Income category when type === "income". */
  incomeCategory?: IncomeCategoryId;
  payment: Payment;
  /** Source wallet ID (defaults to `payment` for backward compatibility). */
  walletId?: string;
  /** Destination wallet ID when `type === "transfer"`. */
  toWalletId?: string;
  note: string;
  source: "receipt" | "manual";
  /** Whether this item belongs to the shared pool ("shared" / Chung) or personal ("personal" / Riêng). */
  scope?: ExpenseScope;
  /** Member display name (used for personal items or optional tag). */
  userName?: string;
  /** Period marker `<ruleId>:<periodKey>` when generated from a recurring rule. */
  recurringKey?: string;
  /** Downscaled JPEG data URL of the receipt, when one was captured. */
  photo?: string;
}

export type Budgets = Partial<Record<CategoryId, number>>;

/* ---------- Merchant → category rules (fixed dictionary, not AI) ---------- */

const MERCHANT_RULES: { match: RegExp; category: CategoryId }[] = [
  { match: /lawson|ローソン|セブン|7-eleven|seven|ファミリーマート|familymart|ファミマ|ミニストップ|ministop|circle ?k|gs25|ministop|b.?s mart|cvs/i, category: "konbini" },
  { match: /ライフ|イオン|aeon|西友|seiyu|業務スーパー|まいばすけっと|オーケー|コープ|マルエツ|supermarket|スーパー|コストコ|costco|winmart|vinmart|co\.?op ?mart|bach hoa xanh|bách hóa xanh|lotte ?mart|big ?c|\bgo!|mega market|walmart|tesco|whole foods|trader joe|aldi|lidl|kroger|safeway/i, category: "grocery" },
  { match: /すき家|吉野家|松屋|サイゼリヤ|マクドナルド|mcdonald|スターバックス|starbucks|ガスト|くら寿司|スシロー|ドトール|restaurant|cafe|カフェ|coffee|highlands|phúc long|phuc long|cộng cà phê|kfc|ケンタッキー|lotteria|jollibee|pizza|subway|burger|nhà hàng|nha hang|quán|quan an|bún|phở|pho\b|cơm/i, category: "food" },
  { match: /電力|ガス|水道|electric|gas|water|evn|điện lực|dien luc|cấp nước|cap nuoc|internet|viettel|vnpt|fpt telecom/i, category: "utility" },
  { match: /suica|pasmo|icoca|jr|メトロ|metro|鉄道|バス|タクシー|taxi|grab|xanh sm|be group|uber|lyft|petrolimex|xăng|shell/i, category: "transport" },
  { match: /ダイソー|daiso|セリア|ニトリ|nitori|無印|muji|ホームセンター|カインズ|ikea|điện máy xanh|dien may xanh|home depot|家賃|tiền nhà|tien nha/i, category: "household" },
  { match: /マツモトキヨシ|マツキヨ|ウエルシア|スギ薬局|ツルハ|薬局|クリニック|病院|pharmacy|pharmacity|long châu|long chau|an khang|nhà thuốc|nha thuoc|bệnh viện|benh vien|cvs pharmacy|walgreens|boots|サンドラッグ|ココカラ/i, category: "health" },
  { match: /ユニクロ|uniqlo|gu|zara|h&m|amazon|アマゾン|楽天|ヨドバシ|ビックカメラ|ドン.?キホーテ|ドンキ|トレジャー.?ファクトリー|トレファク|ブックオフ|セカンドストリート|2nd ?street|ハードオフ|shopee|lazada|tiki|thế giới di động|the gioi di dong|target|best buy/i, category: "shopping" },
  { match: /映画|cinema|カラオケ|karaoke|netflix|spotify|ゲーム|cgv|lotte cinema|galaxy|amc|steam/i, category: "fun" },
];

export type Suggestion = { category: CategoryId; reason: "history" | "dictionary" };

/** Your own last saved category for this merchant wins; else the fixed dictionary. */
export function suggestCategory(merchant: string, history: Expense[]): Suggestion | null {
  const m = merchant.trim().toLowerCase();
  if (m.length < 2) return null;
  const past = history.find((e) => (e.type ?? "expense") === "expense" && e.merchant.trim().toLowerCase() === m);
  if (past) return { category: past.category, reason: "history" };
  const rule = MERCHANT_RULES.find((r) => r.match.test(merchant));
  if (rule) return { category: rule.category, reason: "dictionary" };
  return null;
}

/* ---------- Equal 1/N Shared Pool Split & Wallet Balance Engine ---------- */

/**
 * Splits `total` equally across `count` members so the sum across `index = 0..count-1`
 * always equals `total` without rounding drift (e.g. 5000 / 2 -> 2500 & 2500; 5001 / 2 -> 2501 & 2500).
 */
export function splitShare(total: number, index: number, count: number): number {
  if (count <= 0 || total === 0) return 0;
  if (count === 1) return total;
  if (currency === "USD") {
    const cents = Math.round(total * 100);
    const prev = Math.round((cents * index) / count);
    const curr = Math.round((cents * (index + 1)) / count);
    return (curr - prev) / 100;
  }
  const rounded = Math.round(total);
  const prev = Math.round((rounded * index) / count);
  const curr = Math.round((rounded * (index + 1)) / count);
  return curr - prev;
}

export interface WalletSummary {
  wallet: Wallet;
  income: number;
  expense: number;
  transferIn: number;
  transferOut: number;
  balance: number;
}

export function computeWalletSummaries(
  wallets: Wallet[],
  expenses: Expense[],
  members: string[] = [],
): WalletSummary[] {
  // Collect any personal expense member names so their wallets are guaranteed to exist
  const extraMembers = new Set<string>(members);
  for (const e of expenses) {
    if (e.scope === "personal" && (e.userName ?? "").trim()) extraMembers.add(e.userName!.trim());
  }
  const list = ensureOwnerWallets(wallets, [...extraMembers]);
  const map = new Map<string, WalletSummary>(
    list.map((w) => [
      w.id,
      { wallet: w, income: 0, expense: 0, transferIn: 0, transferOut: 0, balance: w.initialBalance },
    ]),
  );

  for (const e of expenses) {
    const txType = e.type ?? "expense";
    const wId = resolveExpenseWalletId(e, list);
    const entry = map.get(wId);
    if (txType === "income") {
      if (entry) {
        entry.income += e.amount;
        entry.balance += e.amount;
      }
    } else if (txType === "transfer") {
      if (entry) {
        entry.transferOut += e.amount;
        entry.balance -= e.amount;
      }
      if (e.toWalletId && map.has(e.toWalletId)) {
        const dest = map.get(e.toWalletId)!;
        dest.transferIn += e.amount;
        dest.balance += e.amount;
      }
    } else {
      if (entry) {
        entry.expense += e.amount;
        entry.balance -= e.amount;
      }
    }
  }
  return [...map.values()];
}

/** Checks active recurring rules and creates any due items for the current month/week not yet generated. */
export function generateDueRecurringExpenses(
  rules: RecurringRule[],
  existing: Expense[],
  todayIso: string,
): Expense[] {
  if (!rules.length) return [];
  const existingKeys = new Set(existing.map((e) => e.recurringKey).filter(Boolean));
  const [ty, tm, td] = todayIso.split("-").map(Number);
  const created: Expense[] = [];

  for (const r of rules) {
    if (!r.active || r.amount <= 0) continue;
    if (r.freq === "monthly") {
      const daysInMonth = new Date(ty, tm, 0).getDate();
      const dueDay = Math.min(Math.max(1, r.dayOfMonth || 1), daysInMonth);
      if (td < dueDay) continue;
      const periodKey = `${ty}-${String(tm).padStart(2, "0")}`;
      const recKey = `${r.id}:${periodKey}`;
      if (existingKeys.has(recKey)) continue;
      const dueIso = `${periodKey}-${String(dueDay).padStart(2, "0")}`;
      const paymentFallback: Payment = (["cash", "card", "ic", "qr"] as Payment[]).includes(r.walletId as Payment)
        ? (r.walletId as Payment)
        : "card";
      created.push({
        id: newId(),
        date: dueIso,
        merchant: r.title.trim(),
        amount: r.amount,
        type: r.type,
        category: r.category in CATEGORY_BY_ID ? r.category : "other",
        incomeCategory: r.type === "income" ? (r.incomeCategory ?? "salary") : undefined,
        payment: paymentFallback,
        walletId: r.walletId || "card",
        note: r.note ? `${r.note} (Định kỳ)` : "Tự động ghi định kỳ",
        source: "manual",
        scope: r.scope,
        userName: r.userName?.trim() || undefined,
        recurringKey: recKey,
      });
      existingKeys.add(recKey);
    } else if (r.freq === "weekly") {
      const todayDate = new Date(ty, tm - 1, td);
      const targetDow = r.dayOfWeek ?? 1; // Monday default
      const diff = (todayDate.getDay() - targetDow + 7) % 7;
      const dueDate = new Date(ty, tm - 1, td - diff);
      const dueIso = `${dueDate.getFullYear()}-${String(dueDate.getMonth() + 1).padStart(2, "0")}-${String(dueDate.getDate()).padStart(2, "0")}`;
      const recKey = `${r.id}:w:${dueIso}`;
      if (existingKeys.has(recKey)) continue;
      const paymentFallback: Payment = (["cash", "card", "ic", "qr"] as Payment[]).includes(r.walletId as Payment)
        ? (r.walletId as Payment)
        : "cash";
      created.push({
        id: newId(),
        date: dueIso,
        merchant: r.title.trim(),
        amount: r.amount,
        type: r.type,
        category: r.category in CATEGORY_BY_ID ? r.category : "other",
        incomeCategory: r.type === "income" ? (r.incomeCategory ?? "salary") : undefined,
        payment: paymentFallback,
        walletId: r.walletId || "cash",
        note: r.note ? `${r.note} (Định kỳ tuần)` : "Tự động ghi định kỳ tuần",
        source: "manual",
        scope: r.scope,
        userName: r.userName?.trim() || undefined,
        recurringKey: recKey,
      });
      existingKeys.add(recKey);
    }
  }
  return created;
}

/** Exports transactions as a UTF-8 BOM CSV file that opens cleanly in Excel & Google Sheets. */
export function exportTransactionsCsv(expenses: Expense[], wallets: Wallet[]): string {
  const extraMembers = Array.from(
    new Set(expenses.filter((e) => e.scope === "personal" && e.userName).map((e) => e.userName!.trim())),
  );
  const fullWallets = ensureOwnerWallets(wallets, extraMembers);
  const wMap = new Map(fullWallets.map((w) => [w.id, w]));
  const fmtW = (w: Wallet | undefined, fallback: string) => {
    if (!w) return fallback;
    const ownerTag = walletOwnerKey(w.owner) === SHARED_WALLET_OWNER ? "Chung" : w.owner;
    return `${ownerTag} · ${w.name}`;
  };
  const esc = (val: string | number | undefined) => {
    const s = String(val ?? "");
    return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const header = [
    "Ngày",
    "Loại giao dịch",
    "Phạm vi",
    "Thành viên",
    "Danh mục",
    "Nội dung / Cửa hàng",
    "Số tiền",
    "Ví / Tài khoản",
    "Ghi chú",
  ].join(",");

  const rows = [...expenses]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((e) => {
      const txType = e.type ?? "expense";
      const typeLabel = txType === "income" ? "Thu tiền" : txType === "transfer" ? "Chuyển ví" : "Chi tiền";
      const scopeLabel = txType === "transfer" ? "Nội bộ" : e.scope === "personal" ? "Riêng" : "Chung";
      const catLabel =
        txType === "income"
          ? INCOME_CATEGORY_BY_ID[e.incomeCategory ?? "other_in"]?.label ?? "Thu khác"
          : txType === "transfer"
            ? "Chuyển khoản"
            : CATEGORY_BY_ID[e.category]?.label ?? e.category;
      const resolvedFromId = resolveExpenseWalletId(e, fullWallets);
      const fromName = fmtW(wMap.get(resolvedFromId), e.payment);
      const walletLabel =
        txType === "transfer" && e.toWalletId
          ? `${fromName} → ${fmtW(wMap.get(e.toWalletId), e.toWalletId)}`
          : fromName;
      const signedAmt = txType === "expense" ? -e.amount : e.amount;
      return [
        esc(e.date),
        esc(typeLabel),
        esc(scopeLabel),
        esc(e.userName ?? ""),
        esc(catLabel),
        esc(e.merchant),
        esc(signedAmt),
        esc(walletLabel),
        esc(e.note),
      ].join(",");
    });

  return "\uFEFF" + [header, ...rows].join("\r\n");
}

/* ---------- Persistence (this browser + JSON backup + Supabase metadata) ---------- */

const STORAGE_KEY = "chi-tieu-gon:records";
const VERSION = 2;

interface Payload {
  version: number;
  expenses: Expense[];
  budgets: Budgets;
  wallets?: Wallet[];
  recurring?: RecurringRule[];
}

export interface RoomExtraMeta {
  wallets: Wallet[];
  recurring: RecurringRule[];
}

export type LoadResult =
  | {
      ok: true;
      expenses: Expense[];
      budgets: Budgets;
      wallets: Wallet[];
      recurring: RecurringRule[];
      fromSample: boolean;
    }
  | {
      ok: false;
      reason: "unavailable" | "unreadable";
      expenses: Expense[];
      budgets: Budgets;
      wallets: Wallet[];
      recurring: RecurringRule[];
    };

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
  const txType: TransactionType =
    e.type === "income" || e.type === "transfer" ? e.type : "expense";
  const incCat: IncomeCategoryId | undefined =
    txType === "income"
      ? e.incomeCategory && e.incomeCategory in INCOME_CATEGORY_BY_ID
        ? e.incomeCategory
        : "other_in"
      : undefined;
  const pay: Payment = PAYMENTS.some((p) => p.id === e.payment) ? e.payment : "cash";
  const cleanWallet = typeof e.walletId === "string" && e.walletId.trim() ? e.walletId.trim() : pay;
  const cleanToWallet =
    txType === "transfer" && typeof e.toWalletId === "string" && e.toWalletId.trim()
      ? e.toWalletId.trim()
      : undefined;
  return {
    ...e,
    type: txType,
    incomeCategory: incCat,
    payment: pay,
    walletId: cleanWallet,
    toWalletId: cleanToWallet,
    note: typeof e.note === "string" ? e.note : "",
    source: e.source === "receipt" ? "receipt" : "manual",
    scope: e.scope === "personal" ? "personal" : "shared",
    userName: cleanUser || undefined,
    recurringKey: typeof e.recurringKey === "string" && e.recurringKey ? e.recurringKey : undefined,
    photo: typeof e.photo === "string" && e.photo.startsWith("data:image/") ? e.photo : undefined,
  };
}

function parseRecurringList(raw: unknown): RecurringRule[] {
  if (!Array.isArray(raw)) return [];
  const out: RecurringRule[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.title !== "string" || typeof r.amount !== "number") continue;
    out.push({
      id: r.id,
      title: r.title.trim() || "Định kỳ",
      type: r.type === "income" ? "income" : "expense",
      amount: r.amount,
      category: typeof r.category === "string" && r.category in CATEGORY_BY_ID ? (r.category as CategoryId) : "other",
      incomeCategory:
        typeof r.incomeCategory === "string" && r.incomeCategory in INCOME_CATEGORY_BY_ID
          ? (r.incomeCategory as IncomeCategoryId)
          : undefined,
      walletId: typeof r.walletId === "string" && r.walletId ? r.walletId : "card",
      scope: r.scope === "personal" ? "personal" : "shared",
      userName: typeof r.userName === "string" && r.userName.trim() ? r.userName.trim() : undefined,
      freq: r.freq === "weekly" ? "weekly" : "monthly",
      dayOfMonth: typeof r.dayOfMonth === "number" ? Math.min(31, Math.max(1, Math.round(r.dayOfMonth))) : 1,
      dayOfWeek: typeof r.dayOfWeek === "number" ? Math.min(6, Math.max(0, Math.round(r.dayOfWeek))) : 1,
      note: typeof r.note === "string" ? r.note : undefined,
      active: r.active !== false,
    });
  }
  return out;
}

export function extractBudgetsAndMeta(rawBudgets: unknown): {
  budgets: Budgets;
  wallets?: Wallet[];
  recurring?: RecurringRule[];
} {
  const budgets: Budgets = {};
  let wallets: Wallet[] | undefined;
  let recurring: RecurringRule[] | undefined;
  if (rawBudgets && typeof rawBudgets === "object" && !Array.isArray(rawBudgets)) {
    const obj = rawBudgets as Record<string, unknown>;
    for (const [k, v] of Object.entries(obj)) {
      if (k in CATEGORY_BY_ID && typeof v === "number" && v > 0) budgets[k as CategoryId] = v;
    }
    if (Array.isArray(obj._wallets) && obj._wallets.length > 0) {
      wallets = ensureWallets(obj._wallets as Wallet[]);
    }
    if (Array.isArray(obj._recurring)) {
      recurring = parseRecurringList(obj._recurring);
    }
  }
  return { budgets, wallets, recurring };
}

export function packBudgetsWithMeta(
  budgets: Budgets,
  wallets?: Wallet[],
  recurring?: RecurringRule[],
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...budgets };
  if (wallets && wallets.length > 0) out._wallets = wallets;
  if (recurring) out._recurring = recurring;
  return out;
}

export function loadData(): LoadResult {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(STORAGE_KEY);
  } catch {
    return { ok: false, reason: "unavailable", expenses: [], budgets: {}, wallets: getDefaultWallets(), recurring: [] };
  }
  if (raw === null) {
    return { ok: true, expenses: [], budgets: {}, wallets: getDefaultWallets(), recurring: [], fromSample: false };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    const p: Partial<Payload> = Array.isArray(parsed) ? { version: 0, expenses: parsed, budgets: {} } : (parsed as Partial<Payload>);
    if (!p || !Array.isArray(p.expenses) || !p.expenses.every(isExpense)) throw new Error("invalid");
    const extracted = extractBudgetsAndMeta(p.budgets);
    const wallets = p.wallets && p.wallets.length > 0 ? ensureWallets(p.wallets) : (extracted.wallets ?? getDefaultWallets());
    const recurring = Array.isArray(p.recurring) ? parseRecurringList(p.recurring) : (extracted.recurring ?? []);
    return {
      ok: true,
      expenses: p.expenses.map(normalize),
      budgets: extracted.budgets,
      wallets,
      recurring,
      fromSample: false,
    };
  } catch {
    return { ok: false, reason: "unreadable", expenses: [], budgets: {}, wallets: getDefaultWallets(), recurring: [] };
  }
}

export function saveData(
  expenses: Expense[],
  budgets: Budgets,
  wallets?: Wallet[],
  recurring?: RecurringRule[],
): boolean {
  try {
    const payload: Payload = {
      version: VERSION,
      expenses,
      budgets,
      wallets: wallets ? ensureWallets(wallets) : undefined,
      recurring: recurring ?? undefined,
    };
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    return true;
  } catch {
    return false;
  }
}

export function serializeBackup(
  expenses: Expense[],
  budgets: Budgets,
  wallets?: Wallet[],
  recurring?: RecurringRule[],
): string {
  const payload: Payload = {
    version: VERSION,
    expenses,
    budgets,
    wallets: wallets ? ensureWallets(wallets) : undefined,
    recurring: recurring ?? undefined,
  };
  return JSON.stringify(payload, null, 2);
}

export function parseBackup(raw: string): {
  expenses: Expense[];
  budgets: Budgets;
  wallets?: Wallet[];
  recurring?: RecurringRule[];
} | null {
  try {
    const parsed = JSON.parse(raw) as unknown;
    const p: Partial<Payload> = Array.isArray(parsed) ? { version: 0, expenses: parsed, budgets: {} } : (parsed as Partial<Payload>);
    if (!p || !Array.isArray(p.expenses) || !p.expenses.every(isExpense)) return null;
    const extracted = extractBudgetsAndMeta(p.budgets);
    const wallets = Array.isArray(p.wallets) && p.wallets.length > 0 ? ensureWallets(p.wallets) : extracted.wallets;
    const recurring = Array.isArray(p.recurring) ? parseRecurringList(p.recurring) : extracted.recurring;
    return { expenses: p.expenses.map(normalize), budgets: extracted.budgets, wallets, recurring };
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
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n);
  if (currency === "VND") return sign + Math.round(abs).toLocaleString("vi-VN") + " ₫";
  if (currency === "USD") {
    return (
      sign +
      "$" +
      abs.toLocaleString("en-US", {
        minimumFractionDigits: Number.isInteger(abs) ? 0 : 2,
        maximumFractionDigits: 2,
      })
    );
  }
  return sign + "¥" + Math.round(abs).toLocaleString("ja-JP");
};

/** Compact amount for calendar cells (e.g. 12.5k, 1.2tr). */
export function compactAmount(n: number): string {
  const abs = Math.abs(n);
  if (abs >= 1_000_000) return `${Math.round((abs / 1_000_000) * 10) / 10}M`;
  if (abs >= 10_000) return `${Math.round(abs / 1_000)}k`;
  if (abs >= 1_000) return `${Math.round((abs / 1_000) * 10) / 10}k`;
  return String(Math.round(abs));
}

/** Reads a typed amount; cents are kept only for USD (supports negative for initial wallet balances if needed). */
export function parseAmountInput(s: string, allowNegative = false): number {
  const neg = allowNegative && s.trim().startsWith("-");
  if (currency === "USD") {
    const m = s.replace(/,/g, "").match(/\d+(?:\.\d{1,2})?/);
    const v = m ? Math.round(Number(m[0]) * 100) / 100 : 0;
    return neg ? -v : v;
  }
  const v = Number(s.replace(/[^\d]/g, ""));
  return neg ? -v : v;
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
