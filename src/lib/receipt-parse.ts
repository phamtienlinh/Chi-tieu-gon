/**
 * Fixed rules (not AI) that turn OCR text from a receipt into expense fields.
 * Handles Japanese, Vietnamese and English receipts: totals, dates, shop names and item lines.
 */

export type ReceiptCurrency = "JPY" | "VND" | "USD";
export type OcrLine = { text: string; conf: number };
export type ReceiptGuess = {
  amount?: number;
  date?: string; // YYYY-MM-DD
  merchant?: string;
  items: string[];
  currency?: ReceiptCurrency;
  /** Phone numbers / invoice registration numbers printed on the receipt — stable "fingerprints" of the shop. */
  ids?: string[];
};

const CJK = "\\u3000-\\u30ff\\u3400-\\u9fff\\uff00-\\uffef";
const KANA = /[\u3040-\u30ff]/g;
const VI_MARKS = /[ăâđêôơưàáảãạằắẳẵặầấẩẫậèéẻẽẹềếểễệìíỉĩịòóỏõọồốổỗộờớởỡợùúủũụừứửữựỳýỷỹỵ]/gi;

/** Lowercase, strip Vietnamese accents (OCR often drops them anyway), đ → d. */
export const fold = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").normalize("NFC");

const BRANDS: [RegExp, string][] = [
  // Japan
  [/ナチュラルローソン/, "ナチュラルローソン"],
  [/ローソンストア100/, "ローソンストア100"],
  [/ローソン|lawson/i, "ローソン"],
  [/セブン.?イレブン|7.?eleven|seven.?eleven/i, "セブン-イレブン"],
  [/ファミリーマート|ファミマ|familymart|family mart/i, "ファミリーマート"],
  [/ミニストップ|ministop/i, "ミニストップ"],
  [/まいばすけっと/, "まいばすけっと"],
  [/業務スーパー/, "業務スーパー"],
  [/コストコ|costco/i, "Costco"],
  [/ドン.?キホーテ|ドンキ/, "ドン・キホーテ"],
  [/イオン|aeon/i, "AEON"],
  [/西友|seiyu/i, "西友"],
  [/ライフ/, "ライフ"],
  [/マルエツ/, "マルエツ"],
  [/オーケー/, "オーケー"],
  [/すき家/, "すき家"],
  [/吉野家/, "吉野家"],
  [/松屋/, "松屋"],
  [/サイゼリヤ/, "サイゼリヤ"],
  [/ガスト/, "ガスト"],
  [/スシロー/, "スシロー"],
  [/くら寿司/, "くら寿司"],
  [/マクドナルド|mcdonald/i, "McDonald's"],
  [/ケンタッキー|\bkfc\b/i, "KFC"],
  [/スターバックス|starbucks/i, "Starbucks"],
  [/ドトール/, "ドトール"],
  [/ダイソー|daiso/i, "ダイソー"],
  [/セリア/, "セリア"],
  [/ニトリ|nitori/i, "ニトリ"],
  [/無印良品|muji/i, "無印良品"],
  [/マツモトキヨシ|マツキヨ/, "マツモトキヨシ"],
  [/ウエルシア/, "ウエルシア"],
  [/スギ薬局/, "スギ薬局"],
  [/ツルハ/, "ツルハドラッグ"],
  [/サンドラッグ/, "サンドラッグ"],
  [/ユニクロ|uniqlo/i, "ユニクロ"],
  [/レジャ.{0,2}フ[ァア]ク.?ト|トレファク|treasure\s?factory/i, "トレジャーファクトリー"],
  [/ブックオフ|bookoff|book\s?off/i, "ブックオフ"],
  [/セカンドストリート|2nd\s?street/i, "セカンドストリート"],
  [/ハードオフ|hard\s?off/i, "ハードオフ"],
  [/ヨドバシ/, "ヨドバシカメラ"],
  [/ビックカメラ/, "ビックカメラ"],
  [/東京電力/, "東京電力"],
  [/東京ガス/, "東京ガス"],
  // Vietnam (matched on accent-free text)
  [/circle\s?k/i, "Circle K"],
  [/gs25/i, "GS25"],
  [/win\s?mart|vin\s?mart/i, "WinMart"],
  [/co\.?\s?op\s?(mart|food|xtra)/i, "Co.opmart"],
  [/bach\s?hoa\s?xanh/i, "Bách Hóa Xanh"],
  [/lotte\s?mart/i, "Lotte Mart"],
  [/mm\s?mega\s?market/i, "MM Mega Market"],
  [/highlands/i, "Highlands Coffee"],
  [/phuc\s?long/i, "Phúc Long"],
  [/the\s?coffee\s?house/i, "The Coffee House"],
  [/cong\s?ca\s?phe/i, "Cộng Cà Phê"],
  [/lotteria/i, "Lotteria"],
  [/jollibee/i, "Jollibee"],
  [/pharmacity/i, "Pharmacity"],
  [/long\s?chau/i, "Long Châu"],
  [/dien\s?may\s?xanh/i, "Điện Máy Xanh"],
  [/the\s?gioi\s?di\s?dong/i, "Thế Giới Di Động"],
  [/grab/i, "Grab"],
  // International
  [/walmart/i, "Walmart"],
  [/\btarget\b/i, "Target"],
  [/whole\s?foods/i, "Whole Foods"],
  [/trader\s?joe/i, "Trader Joe's"],
  [/tesco/i, "Tesco"],
  [/\baldi\b/i, "ALDI"],
  [/\blidl\b/i, "Lidl"],
  [/ikea/i, "IKEA"],
  [/subway/i, "Subway"],
  [/walgreens/i, "Walgreens"],
  [/cvs\s?pharmacy/i, "CVS Pharmacy"],
];

/* ---------- Keywords ---------- */
const TOTAL_JA = /合計|台計|今計|総合計|お買上げ?計|お買い?上げ?金額|ご請求|ご利用金額|お会計|総額|税込計|お支払い?金額|領収金額/;
const TOTAL_LATIN =
  /\b(grand\s*total|total\s*(amount|due|payable|sale)?|amount\s*(due|paid|payable)|balance\s*due|tong\s*cong|tong\s*(so\s*)?tien(\s*thanh\s*toan)?|tong\s*thanh\s*toan|can\s*thanh\s*toan|phai\s*thanh\s*toan|khach\s*(can|phai)\s*tra|tong\s*hoa\s*don|thanh\s*tien|tong)\b/;
const NOT_TOTAL_JA = /小計|対象|消費税|内税|外税|税率|預り|預かり|お預|釣|つり|ポイント|値引|割引|点数/;
const NOT_TOTAL_LATIN =
  /sub\s*-?\s*total|\btax\b|\bvat\b|\bgst\b|\bhst\b|change|tender|cash\s*(paid|received|back)|saving|discount|you\s*saved|\btip\b|tam\s*tinh|khach\s*dua|tien\s*(khach|nhan|thua|mat\s*nhan)|tra\s*lai|thoi\s*lai|giam\s*gia|chiet\s*khau|thue|so\s*luong|\bitems?\b|\bqty\b|truoc\s*thue|chua\s*(gom|bao\s*gom)\s*vat/;
const NOT_ITEM_JA =
  /合計|小計|対象|消費税|税|預り|預かり|お預|釣|つり|ポイント|値引|割引|点数|現金|クレジット|カード|電子マネー|残高|領収|レシート|電話|登録番号|レジ(?![ャュョ])|担当|責|会員|都|道|府|県|市|区|町|丁目|番地|営業|時間/;
const NOT_ITEM_LATIN =
  /total|tong|tax|vat|cash|change|card|visa|master|amex|tender|balance|paypay|suica|tam\s*tinh|thanh\s*toan|khach|tien\s*thua|giam\s*gia|thue|dia\s*chi|\bdc\b|\bdt\b|tel\b|phone|hotline|\bmst\b|so\s*hd|hoa\s*don|thu\s*ngan|nhan\s*vien|\bban\s*\d|quay|www|http|thank|cam\s*on|cashier|receipt|invoice|store\s*#|auth|approval|ref\b|no\.\s*\d|member|\bpoints?\b|saving/;
const NOT_MERCHANT_JA = /明細|お買上|お買い上げ|開催|セール|キャンペーン|ポイント|会員|メンバー|印紙|税務署|商品名|金額|領収|レシート|電話|〒|様|登録番号|レジ(?![ャュョ])|担当|ありがとう|いらっしゃいませ|営業時間|お問い?合わせ/;
const NOT_MERCHANT_LATIN =
  /\breg\s?[\do?]|receipt|invoice|tel\b|phone|fax|http|www|\.com|address|cashier|server|table|order|guest|dia\s*chi|\bdc\b|\bdt\b|hotline|\bmst\b|hoa\s*don|phieu|thu\s*ngan|nhan\s*vien|so\s*hd|ngay|gio\b|\bban\b|thank|cam\s*on|welcome\s*$|xin\s*chao|lien\s*he/;

/* ---------- Normalising ---------- */

type Line = { text: string; f: string; conf: number };

function normalizeLine(raw: string): string {
  const joinCjk = new RegExp(`(?<=[${CJK}])[ \\t]+(?=[${CJK}])`, "g");
  return raw
    .normalize("NFKC")
    .replace(/\\(?=\s*\d)/g, "¥")
    .replace(joinCjk, "")
    // Tesseract reads the katakana long mark ー as the kanji 一 or a dash.
    .replace(/(?<=[\u30a1-\u30fa])[一—―‐\-−](?=[\u30a1-\u30fa]|\s|$|[\u3400-\u9fff])/g, "ー")
    // Tesseract often reads the yen sign as 半 / 羊 / Y.
    .replace(/(?<![A-Za-z])[半羊Y](?=\s?\d{1,3}(?:,\d{3})*(?!\d))/g, "¥")
    .replace(/(?<=\d)[oO](?=[\d.,]*\d)/g, "0") // OCR reads 0 as O inside numbers
    .replace(/(?<=\d)\s*([,.])\s*(?=\d{3}\b)/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim();
}

export function normalizeReceiptText(raw: string): string[] {
  return raw.split(/\r?\n/).map(normalizeLine).filter(Boolean);
}

function toLines(input: string | OcrLine[]): Line[] {
  const src: OcrLine[] = typeof input === "string" ? input.split(/\r?\n/).map((text) => ({ text, conf: 90 })) : input;
  const out: Line[] = [];
  for (const l of src)
    for (const part of l.text.split(/\r?\n/)) {
      const text = normalizeLine(part);
      if (text) out.push({ text, f: fold(text), conf: l.conf });
    }
  return out;
}

/* ---------- Currency ---------- */

export function detectCurrency(lines: Line[]): ReceiptCurrency | undefined {
  const text = lines.map((l) => l.text).join("\n");
  const f = lines.map((l) => l.f).join("\n");
  if (/[¥￥円]/.test(text) || TOTAL_JA.test(text)) return "JPY";
  if (/₫|\bvn[dđ]\b|(?<=\d)\s?đ\b|\bdong\b/i.test(text) || /tong\s*cong|tam\s*tinh|thanh\s*tien|tien\s*thua|khach\s*dua/.test(f))
    return "VND";
  if (/\$|\busd\b/i.test(text)) return "USD";
  if ((text.match(KANA) ?? []).length >= 6) return "JPY";
  if ((text.match(VI_MARKS) ?? []).length >= 6) return "VND";
  if ((text.match(/\b\d+[.,]\d{2}\b/g) ?? []).length >= 3) return "USD";
  return undefined;
}

/* ---------- Amounts ---------- */

function cleanForAmounts(line: string): string {
  return line
    .replace(/\d+\s*(点|個|items?|pcs|sp)\b/gi, " ") // item counts
    .replace(/(?<![a-z])[@x×]\s*\d[\d.,]*/gi, " ") // unit price after "@" / "x"
    .replace(/\d+(\.\d+)?\s*%/g, " ") // tax rates
    .replace(/\d{1,4}[/.\-年]\d{1,2}[/.\-月]\d{1,4}日?/g, " ") // dates
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, " ") // times
    .replace(/(?:\+?\d{1,3}[\s-])?\(?\d{2,4}\)?[\s-]\d{3,4}[\s-]\d{3,4}/g, " ") // phone numbers
    .replace(/\b\d{10,}\b/g, " "); // card / barcode / tax codes
}

type Amt = { value: number; end: number; start: number };

function amountsWithPos(line: string, cur: ReceiptCurrency | undefined): Amt[] {
  const clean = cleanForAmounts(line);
  const out: Amt[] = [];
  const re =
    cur === "USD"
      ? /(\d{1,3}(?:,\d{3})+\.\d{2}|\d+[.,]\d{2})(?![\d])/g
      : cur === "VND"
        ? /(\d{1,3}(?:[.,]\d{3})+|\d{3,10})(?![\d.,]*\d)/g
        : /(\d{1,3}(?:[.,]\d{3})+|\d{2,7})(?![\d.,]*\d)/g;
  for (const m of clean.matchAll(re)) {
    let s = m[1];
    let n: number;
    if (cur === "USD") {
      s = s.replace(/,(?=\d{3})/g, "");
      n = Number(s.replace(",", "."));
    } else {
      n = Number(s.replace(/[.,]/g, ""));
    }
    const max = cur === "VND" ? 10_000_000_000 : cur === "USD" ? 1_000_000 : 10_000_000;
    if (n > 0 && n < max) out.push({ value: n, start: m.index ?? 0, end: (m.index ?? 0) + m[0].length });
  }
  return out;
}

const amountsIn = (line: string, cur: ReceiptCurrency | undefined) => amountsWithPos(line, cur).map((a) => a.value);

const isTotalLine = (l: Line) => (TOTAL_JA.test(l.text) || TOTAL_LATIN.test(l.f)) && !NOT_TOTAL_JA.test(l.text) && !NOT_TOTAL_LATIN.test(l.f);

function findTotal(lines: Line[], cur: ReceiptCurrency | undefined): number | undefined {
  const strong: number[] = [];
  const weak: number[] = [];
  lines.forEach((l, i) => {
    let bucket: number[] | null = null;
    if (isTotalLine(l)) bucket = /^tong$/.test(l.f.replace(/[^a-z]/g, "")) || /\btong\b(?!\s*(cong|tien|thanh|hoa|so))/.test(l.f) ? weak : strong;
    else if (/(?<!小)計(?!算)/.test(l.text) && !NOT_TOTAL_JA.test(l.text)) bucket = weak; // "合計" misread, only "計" left
    if (!bucket) return;
    let a = amountsIn(l.text.replace(TOTAL_JA, " "), cur);
    if (!a.length && lines[i + 1] && !NOT_TOTAL_JA.test(lines[i + 1].text) && !NOT_TOTAL_LATIN.test(lines[i + 1].f))
      a = amountsIn(lines[i + 1].text, cur);
    if (a.length) bucket.push(a[a.length - 1]); // the amount on the right is the total
  });
  if (strong.length) return Math.max(...strong);
  if (weak.length) return Math.max(...weak);
  const sym = cur === "VND" ? /₫|vn[dđ]|\dđ|\d\sđ/i : cur === "USD" ? /\$/ : /¥|円/;
  const marked = lines.filter((l) => sym.test(l.text) && !NOT_TOTAL_JA.test(l.text) && !NOT_TOTAL_LATIN.test(l.f)).flatMap((l) => amountsIn(l.text, cur));
  if (!marked.length) return undefined;
  // The total is usually printed several times (対象計, 合計, 預り): take the most repeated, then the largest.
  const count = new Map<number, number>();
  marked.forEach((v) => count.set(v, (count.get(v) ?? 0) + 1));
  return [...count.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
}

/* ---------- Dates ---------- */

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

function validDate(y: number, m: number, d: number): string | undefined {
  if (y < 2000 || y > 2100 || m < 1 || m > 12 || d < 1) return undefined;
  if (d > new Date(y, m, 0).getDate()) return undefined;
  const iso = `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  // Ignore dates far in the future (expiry dates, misreads).
  if (new Date(y, m - 1, d).getTime() > Date.now() + 3 * 86_400_000) return undefined;
  return iso;
}

/** a/b/year where order is ambiguous: day > 12 decides; else US receipts are M/D, others D/M. */
function ambiguous(a: number, b: number, y: number, cur: ReceiptCurrency | undefined) {
  if (a > 12) return validDate(y, b, a);
  if (b > 12) return validDate(y, a, b);
  return cur === "USD" ? validDate(y, a, b) : validDate(y, b, a);
}

export function findDate(lines: Line[] | string[], cur?: ReceiptCurrency): string | undefined {
  const texts = lines.map((l) => (typeof l === "string" ? l : l.text));
  for (const text of texts) {
    const f = fold(text);
    let m = text.match(/(20\d{2})\s*[年/.\-]\s*(\d{1,2})\s*[月/.\-]\s*(\d{1,2})/);
    if (m) {
      const r = validDate(+m[1], +m[2], +m[3]);
      if (r) return r;
    }
    m = text.match(/(?:令和|R)\s*(\d{1,2})\s*[年/.]\s*(\d{1,2})\s*[月/.]\s*(\d{1,2})/);
    if (m) {
      const r = validDate(2018 + +m[1], +m[2], +m[3]);
      if (r) return r;
    }
    m = f.match(/ngay\s*(\d{1,2})\s*thang\s*(\d{1,2})\s*nam\s*(20\d{2})/);
    if (m) {
      const r = validDate(+m[3], +m[2], +m[1]);
      if (r) return r;
    }
    m = f.match(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?\s*(\d{1,2})(?:st|nd|rd|th)?,?\s*(20\d{2})\b/);
    if (m) {
      const r = validDate(+m[3], MONTHS.indexOf(m[1]) + 1, +m[2]);
      if (r) return r;
    }
    m = f.match(/\b(\d{1,2})(?:st|nd|rd|th)?[\s\-]*(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?[\s\-,]*(20\d{2})\b/);
    if (m) {
      const r = validDate(+m[3], MONTHS.indexOf(m[2]) + 1, +m[1]);
      if (r) return r;
    }
    m = text.match(/(?<!\d)(\d{1,2})\s*[/.\-]\s*(\d{1,2})\s*[/.\-]\s*(20\d{2})(?!\d)/);
    if (m) {
      const r = ambiguous(+m[1], +m[2], +m[3], cur);
      if (r) return r;
    }
  }
  // Loose: OCR garbled 年/月 ("2026生11日21日"): 20xx, then 1–2 junk chars between numbers.
  for (const text of texts) {
    const m = text.match(/(?<!\d)(20\d{2})\s*[^\d\s]{1,2}\s*(\d{1,2})\s*[^\d\s]{1,2}\s*(\d{1,2})(?!\d)/);
    if (m && !/\d{2,4}-\d{2,4}-\d{3,4}/.test(text)) {
      const r = validDate(+m[1], +m[2], +m[3]);
      if (r) return r;
    }
  }
  // 年 misread as a digit: "2026511 B21 B(土)" = 2026 [年] 11 [月] 21 [日].
  for (const text of texts) {
    const m = text.match(/^\s*(20\d{2})\d(\d{1,2})\s*[^\d\s]{1,2}\s*(\d{1,2})\s*[^\d\s]/);
    if (m) {
      const r = validDate(+m[1], +m[2], +m[3]);
      if (r) return r;
    }
  }
  // Two-digit years: Japanese 26/11/27 (yy/mm/dd), others 27/11/26 (dd/mm/yy).
  for (const text of texts) {
    const m = text.match(/(?<![\d/.\-])(\d{2})[/.\-](\d{1,2})[/.\-](\d{2})(?![\d/])/);
    if (!m) continue;
    const [a, b, c] = [+m[1], +m[2], +m[3]];
    const jp = cur === "JPY" || cur === undefined ? (a >= 20 && a <= 40 ? validDate(2000 + a, b, c) : undefined) : undefined;
    const r = jp ?? (c >= 20 && c <= 40 ? ambiguous(a, b, 2000 + c, cur) : undefined);
    if (r) return r;
  }
  return undefined;
}

/* ---------- Shop name ---------- */

/** Rejects OCR noise such as "D% SH UX W" or "、いっ東京都トー". */
export function looksLikeText(s: string, minLetters = 3, minRatio = 0.7): boolean {
  const t = s.trim();
  if (t.length < 2 || t.length > 42) return false;
  if (/[%=@#|_~^<>{}[\]\\;?!]/.test(t)) return false;
  const nonSpace = t.replace(/\s/g, "");
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  const cjk = (t.match(/[\u3040-\u30ff\u3400-\u9fff]/g) ?? []).length;
  if (letters < (cjk >= 2 ? 2 : minLetters)) return false;
  if (letters / nonSpace.length < minRatio) return false;
  const tokens = t.split(/\s+/);
  const latinShort = tokens.filter((w) => /^[a-z]{1,2}$/i.test(w)).length;
  if (tokens.length >= 3 && latinShort / tokens.length > 0.4) return false;
  if (/^[、。・ー\-\s]/.test(t)) return false;
  return true;
}

function findMerchant(lines: Line[]): string | undefined {
  const head = lines.slice(0, 14);
  const branch = (l: Line) => {
    const s = l.text.replace(/[*★☆◆◇■□●○※「」【】()（）]/g, " ").replace(/\s+/g, " ").trim();
    return l.conf >= 55 && /\p{L}{2,}店$/u.test(s.replace(/\s/g, "")) && !NOT_MERCHANT_JA.test(s) && looksLikeText(s, 2) && !kanaNoise(s)
      ? s
      : undefined;
  };
  for (const [re, name] of BRANDS) {
    const hit = head.find((l) => re.test(l.text) || re.test(l.f));
    if (!hit) continue;
    // Prefer the full branch line ("トレジャーファクトリー足立扇店") when it carries the brand.
    const withBranch = head.map((l) => (re.test(l.text) ? branch(l) : undefined)).find(Boolean);
    return withBranch ?? name;
  }
  for (const [re, name] of BRANDS) if (lines.some((l) => re.test(l.text) || re.test(l.f))) return name;
  const clean = (s: string) => s.replace(/[*★☆◆◇■□●○※「」【】()（）]/g, " ").replace(/\s+/g, " ").trim();
  for (const l of lines.slice(0, 10)) {
    const s = clean(l.text);
    if (l.conf >= 55 && /\p{L}{2,}店$/u.test(s.replace(/\s/g, "")) && !NOT_MERCHANT_JA.test(s) && looksLikeText(s, 2) && !kanaNoise(s)) return s;
  }
  // Company line: "(株)トレジャー・ファクトリー", "株式会社〇〇" → the name without the company type.
  for (const l of lines.slice(0, 14)) {
    if (l.conf < 50 || !/株式会社|\(株\)|㈱|有限会社|合同会社|.?会社|công ty|cong ty|co\.,? ?ltd|inc\.|corp/i.test(l.text)) continue;
    const s = l.text
      .replace(/株式会社|\(株\)|㈱|有限会社|合同会社|^.{0,2}会社|công ty (tnhh|cổ phần|cp)?|cong ty (tnhh|co phan|cp)?|co\.,? ?ltd\.?|inc\.|corp\.?/gi, " ")
      .replace(/[・･]\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (looksLikeText(s, 2) && !kanaNoise(s) && !NOT_MERCHANT_JA.test(s)) return s;
  }
  // Japanese receipts put the shop near the top but also print headings there; without a
  // 店 / company / brand line, a random heading is worse than an empty field.
  const japanese = (lines.map((l) => l.text).join("").match(KANA) ?? []).length >= 15;
  for (const l of lines.slice(0, japanese ? 4 : 8)) {
    if (l.conf < 55) continue;
    let s = l.text.replace(/[*★☆◆◇■□●○※「」【】()（）]/g, " ").replace(/\s+/g, " ").trim();
    s = s.replace(/^(welcome\s*to|chao\s*mung\s*(quy\s*khach\s*)?(den\s*(voi)?)?)\s*/i, "");
    const f = fold(s);
    if (NOT_MERCHANT_JA.test(s) || NOT_MERCHANT_LATIN.test(f)) continue;
    if (findDate([s]) || /\d{1,2}:\d{2}/.test(s) || /\d{3,}/.test(s)) continue;
    if (japanese && !/[\u3040-\u30ff\u3400-\u9fff]/.test(s)) continue; // "men," on a Japanese receipt is noise
    if (looksLikeText(s) && !kanaNoise(s)) return s;
  }
  return undefined;
}

/* ---------- Item lines (for the note) ---------- */

/** Short kana-only fragments ("いい", "アン") are what OCR makes of smudges, not product names. */
const kanaNoise = (name: string) => {
  const n = name.replace(/\s/g, "");
  if (/^[A-Za-z0-9.\-]+$/.test(n) && (n.match(/[A-Za-z]/g) ?? []).length < 3) return true; // "RE", "M6"
  return /^[\u3040-\u30ff]+$/.test(n) && (n.length < 3 || new Set(n).size < 2);
};

function findItems(lines: Line[], cur: ReceiptCurrency | undefined): string[] {
  const items: string[] = [];
  const totalAt = lines.findIndex(isTotalLine);
  const body = totalAt > 0 ? lines.slice(0, totalAt) : lines;
  const minPrice = cur === "VND" ? 1000 : cur === "USD" ? 0.1 : 10;
  // Only the name matters for the note, so the price part may be garbled ("1,650.2", "10732" for "107込").
  const barcodePrice = /^\d{8,}\s+[¥$₫]?\s*\d[\d.,]{0,9}\s*\S{0,3}\s*$/;
  const used = new Set<number>();
  // Layout "name" / "barcode  price込" (resale shops, drugstores): pair the two lines.
  body.forEach((l, i) => {
    const next = body[i + 1];
    if (!next || !barcodePrice.test(next.text) || l.conf < 50) return;
    if (NOT_ITEM_JA.test(l.text) || NOT_ITEM_LATIN.test(l.f) || /^\d{8,}/.test(l.text) || barcodePrice.test(l.text)) return;
    const name = l.text.replace(/^[*※#\s]+/, "").trim();
    if (looksLikeText(name, 2, 0.3) && !kanaNoise(name)) {
      items.push(name);
      used.add(i).add(i + 1);
    }
  });
  for (const [i, l] of body.entries()) {
    if (used.has(i) || l.conf < 50) continue;
    if (isTotalLine(l) || NOT_ITEM_JA.test(l.text) || NOT_ITEM_LATIN.test(l.f)) continue;
    if (findDate([l.text]) || /\d{1,2}:\d{2}/.test(l.text)) continue;
    const amts = amountsWithPos(l.text, cur);
    if (!amts.length) continue;
    const last = amts[amts.length - 1];
    const priceText = cleanForAmounts(l.text).slice(last.start, last.end).trim();
    if (last.value < minPrice || /^0\d/.test(priceText)) continue; // "06", "00056" are codes, not prices
    const tail = cleanForAmounts(l.text).slice(last.end).replace(/[\s¥$₫đ円軽※*外内込税TtAaBb]/gi, "");
    if (tail.length > 2) continue;
    const name = cleanForAmounts(l.text)
      .slice(0, last.start)
      .replace(/[¥$₫]\s*$/, "")
      .replace(/^[\d\s*※#.]+/, "")
      .replace(/[*※軽]+$/, "")
      .replace(/\s+\d+$/, "")
      .trim();
    if (looksLikeText(name, 2, 0.5) && !kanaNoise(name) && !findDate([name])) items.push(name);
  }
  return [...new Set(items)].slice(0, 8);
}

/** Phone numbers and Japanese invoice numbers (T + 13 digits), digits only. */
export function findIds(lines: Line[]): string[] {
  const ids = new Set<string>();
  for (const l of lines) {
    const t = l.text.replace(/\s+/g, " ");
    for (const m of t.matchAll(/T\s?(\d[\d\s]{12,16})/g)) {
      const d = m[1].replace(/\s/g, "");
      if (d.length === 13) ids.add("T" + d);
    }
    // "T3011801014408" with the T read as 7 → 14 digits starting with 7.
    for (const m of t.matchAll(/(?<![\d.])7(\d{13})(?!\d)/g)) ids.add("T" + m[1]);
    for (const m of t.matchAll(/(?<!\d)(\(?0\d{1,4}\)?[\s\-‐−]?\d{1,4}[\s\-‐−]\d{3,4})(?![\d\-])/g)) {
      const d = m[1].replace(/\D/g, "");
      if (d.length >= 10 && d.length <= 11) ids.add("tel:" + d);
    }
    for (const m of t.matchAll(/\(?(\d{3})\)?[\s.\-](\d{3})[\s.\-](\d{4})(?!\d)/g)) ids.add("tel:" + m[1] + m[2] + m[3]);
  }
  return [...ids];
}

export function parseReceipt(input: string | OcrLine[]): ReceiptGuess {
  const lines = toLines(input);
  const currency = detectCurrency(lines);
  return {
    ids: findIds(lines),
    amount: findTotal(lines, currency),
    date: findDate(lines, currency),
    merchant: findMerchant(lines),
    items: findItems(lines, currency),
    currency,
  };
}

/** Field-by-field merge: keeps what the first read found, fills gaps from the second. */
export function mergeGuesses(a: ReceiptGuess, b: ReceiptGuess): ReceiptGuess {
  return {
    amount: a.amount ?? b.amount,
    date: a.date ?? b.date,
    merchant: a.merchant ?? b.merchant,
    items: a.items.length ? a.items : b.items,
    currency: a.currency ?? b.currency,
    ids: [...new Set([...(a.ids ?? []), ...(b.ids ?? [])])],
  };
}
