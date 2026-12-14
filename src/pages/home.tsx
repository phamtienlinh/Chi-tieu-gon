import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRightLeft,
  BarChart3,
  CalendarDays,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  FileSpreadsheet,
  Home,
  Image as ImageIcon,
  Info,
  ListOrdered,
  PencilLine,
  Plus,
  Receipt,
  RefreshCw,
  Search,
  Settings as SettingsIcon,
  Share2,
  Sparkles,
  Trash2,
  TrendingUp,
  Upload,
  User as UserIcon,
  Users,
  Wallet as WalletIcon,
  X,
} from "lucide-react";
import { Bar, BarChart, Cell, Pie, PieChart, XAxis } from "recharts";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ChartContainer, type ChartConfig } from "@/components/ui/chart";
import { EmptyState } from "@/components/states";
import { CoinBuddy, ReceiptBuddy, Sparkle } from "@/components/mascots";
import { CategoryBuddy, SaveCelebration } from "@/components/category-buddies";
import { CalendarTransactionsView, CashflowStrip, PlanHubView } from "@/components/misa-views";
import { readReceipt, type OcrProgress } from "@/lib/receipt-ocr";
import { AiError, checkGeminiKey, DEFAULT_GEMINI_MODELS, readReceiptAI } from "@/lib/receipt-ai";
import {
  buildShareLink,
  deleteRemoteExpense,
  generateRoomCode,
  normalizeSyncConfig,
  parseShareHash,
  pullRoomState,
  pushBudgets,
  pushExpenses,
  pushRoomGeminiKey,
  registerRoomMember,
  removeRoomMember,
  subscribeRoom,
  SUPABASE_SETUP_SQL,
  SyncError,
  testSupabaseConnection,
  type SyncConfig,
} from "@/lib/supabase-sync";
import type { ReceiptCurrency } from "@/lib/receipt-parse";
import {
  getLang,
  LANG_NAMES,
  loadSettings,
  saveSettings,
  setLang,
  t,
  type Currency,
  type Lang,
  type OcrLang,
  type Settings,
  type TKey,
} from "@/lib/i18n";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  CURRENCY_SYMBOL,
  INCOME_CATEGORIES,
  INCOME_CATEGORY_BY_ID,
  PAYMENTS,
  SHARED_WALLET_OWNER,
  TRANSFER_VISUAL,
  dayLabel,
  ensureOwnerWallets,
  ensureWallets,
  exportTransactionsCsv,
  generateDueRecurringExpenses,
  getCurrency,
  loadData,
  matchesPeriod,
  monthKey,
  monthLabel,
  monthShort,
  newId,
  parseAmountInput,
  parseBackup,
  periodLabel,
  recallShop,
  rememberShop,
  resolveExpenseWalletId,
  resolveWalletIdForOwner,
  saveData,
  serializeBackup,
  setCurrency,
  shiftMonth,
  shiftYear,
  splitShare,
  suggestCategory,
  todayISO,
  walletOwnerKey,
  walletsForOwner,
  yearLabel,
  yen,
  type Budgets,
  type CategoryId,
  type Expense,
  type ExpenseScope,
  type IncomeCategoryId,
  type Payment,
  type PeriodMode,
  type RecurringRule,
  type TransactionType,
  type Wallet,
} from "@/lib/expenses";

type Tab = "home" | "list" | "stats" | "budget";
const TABS: { id: Tab; readonly label: string; icon: typeof Home }[] = [
  { id: "home", get label() { return t("tabHome"); }, icon: Home },
  { id: "list", get label() { return t("tabList"); }, icon: ListOrdered },
  { id: "stats", get label() { return t("tabStats"); }, icon: BarChart3 },
  { id: "budget", get label() { return t("tabPlan"); }, icon: WalletIcon },
];

type SaveState = "ok" | "failed" | "unreadable";
const UNASSIGNED_FILTER = "__unassigned__";

const MEMBER_COLORS = [
  "#4d7c0f",
  "#0284c7",
  "#c2410c",
  "#7c3aed",
  "#be185d",
  "#0d9488",
  "#b45309",
  "#4338ca",
];

type StoreData = {
  expenses: Expense[];
  budgets: Budgets;
  wallets: Wallet[];
  recurring: RecurringRule[];
};

/* ======================= Data hook ======================= */

function useExpenses(syncCfg: SyncConfig | null) {
  const initial = useMemo(() => loadData(), []);
  const [expenses, setExpenses] = useState<Expense[]>(initial.expenses);
  const [budgets, setBudgets] = useState<Budgets>(initial.budgets);
  const [wallets, setWallets] = useState<Wallet[]>(initial.wallets);
  const [recurring, setRecurring] = useState<RecurringRule[]>(initial.recurring);
  const [roomGeminiKey, setRoomGeminiKey] = useState("");
  const [roomMembers, setRoomMembers] = useState<string[]>([]);
  const [state, setState] = useState<SaveState>(
    initial.ok ? "ok" : initial.reason === "unreadable" ? "unreadable" : "failed",
  );
  const [syncStatus, setSyncStatus] = useState<"off" | "syncing" | "live" | "error">("off");
  const blocked = useRef(!initial.ok && initial.reason === "unreadable");

  useEffect(() => {
    const onStorage = () => {
      const r = loadData();
      if (r.ok && !r.fromSample) {
        setExpenses(r.expenses);
        setBudgets(r.budgets);
        setWallets(r.wallets);
        setRecurring(r.recurring);
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const refreshRemote = useCallback(async (cfg: SyncConfig) => {
    setSyncStatus((s) => (s === "live" ? "live" : "syncing"));
    try {
      const remote = await pullRoomState(cfg);
      setExpenses(remote.expenses);
      setBudgets(remote.budgets);
      const nextWallets = remote.wallets ? ensureWallets(remote.wallets) : undefined;
      const nextRecurring = remote.recurring ?? undefined;
      if (nextWallets) setWallets(nextWallets);
      if (nextRecurring) setRecurring(nextRecurring);
      setRoomGeminiKey(remote.geminiKey);
      setRoomMembers(remote.members);
      if (!blocked.current) {
        const cur = loadData();
        saveData(
          remote.expenses,
          remote.budgets,
          nextWallets ?? cur.wallets,
          nextRecurring ?? cur.recurring,
        );
      }
      setSyncStatus("live");
    } catch {
      setSyncStatus("error");
    }
  }, []);

  useEffect(() => {
    if (!syncCfg) {
      setSyncStatus("off");
      setRoomGeminiKey("");
      setRoomMembers([]);
      return;
    }
    void refreshRemote(syncCfg);
    const unsub = subscribeRoom(syncCfg, () => {
      void refreshRemote(syncCfg);
    });
    return unsub;
  }, [syncCfg?.url, syncCfg?.anonKey, syncCfg?.room, refreshRemote]);

  const commit = useCallback(
    (fn: (cur: StoreData) => StoreData) => {
      const fresh = loadData();
      const base: StoreData = fresh.ok
        ? { expenses: fresh.expenses, budgets: fresh.budgets, wallets: fresh.wallets, recurring: fresh.recurring }
        : { expenses, budgets, wallets, recurring };
      const next = fn(base);
      setExpenses(next.expenses);
      setBudgets(next.budgets);
      setWallets(next.wallets);
      setRecurring(next.recurring);
      if (blocked.current) return false;
      const ok = saveData(next.expenses, next.budgets, next.wallets, next.recurring);
      setState(ok ? "ok" : "failed");
      return ok;
    },
    [expenses, budgets, wallets, recurring],
  );

  // Automatically record any due monthly/weekly recurring rules
  useEffect(() => {
    if (!recurring.length) return;
    const due = generateDueRecurringExpenses(recurring, expenses, todayISO());
    if (!due.length) return;
    commit((cur) => ({
      ...cur,
      expenses: [...due, ...cur.expenses].sort((a, b) => b.date.localeCompare(a.date)),
    }));
    if (syncCfg) {
      void pushExpenses(syncCfg, due).catch(() => undefined);
    }
    toast.success(t("recAutoGeneratedToast", { n: due.length }));
  }, [recurring, expenses, commit, syncCfg]);

  return {
    expenses,
    budgets,
    wallets,
    recurring,
    roomGeminiKey,
    roomMembers,
    state,
    syncStatus,
    refreshRemote,
    commit,
  };
}

/* ======================= Page ======================= */

export function HomePage() {
  const confirm = useConfirm();
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  setLang(settings.lang);
  setCurrency(settings.currency);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const updateSettings = useCallback(
    (patch: Partial<Settings>) =>
      setSettings((s) => {
        const next = { ...s, ...patch };
        saveSettings(next);
        return next;
      }),
    [],
  );

  const activeSync = useMemo(
    () =>
      settings.syncOn
        ? normalizeSyncConfig({
            url: settings.supabaseUrl,
            anonKey: settings.supabaseAnonKey,
            room: settings.roomCode,
          })
        : null,
    [settings.syncOn, settings.supabaseUrl, settings.supabaseAnonKey, settings.roomCode],
  );

  const {
    expenses,
    budgets,
    wallets,
    recurring,
    roomGeminiKey,
    roomMembers,
    state,
    syncStatus,
    refreshRemote,
    commit,
  } = useExpenses(activeSync);
  const effectiveAiKey = settings.aiKey.trim() || roomGeminiKey.trim();
  const [selectedUser, setSelectedUser] = useState<string>("all");

  // Save/rename this device's display name explicitly
  const commitMyName = useCallback(
    async (newNameRaw: string) => {
      const prevName = settings.userName.trim();
      const clean = newNameRaw.trim().slice(0, 40);
      if (clean === prevName) return;
      const nextLocal = [...settings.localMembers];
      if (clean && !nextLocal.some((m) => m.toLowerCase() === clean.toLowerCase())) {
        const prevIdx = prevName ? nextLocal.findIndex((m) => m.toLowerCase() === prevName.toLowerCase()) : -1;
        if (prevIdx >= 0) nextLocal[prevIdx] = clean;
        else nextLocal.push(clean);
      }
      updateSettings({ userName: clean, localMembers: nextLocal });
      if (activeSync) {
        try {
          await registerRoomMember(activeSync, clean, prevName || undefined);
          await refreshRemote(activeSync);
        } catch {
          /* ignore offline; next save will sync */
        }
      }
    },
    [settings.userName, settings.localMembers, updateSettings, activeSync, refreshRemote],
  );

  useEffect(() => {
    if (settingsOpen) return;
    const myName = settings.userName.trim();
    if (!activeSync || syncStatus !== "live" || !myName) return;
    if (roomMembers.some((m) => m.toLowerCase() === myName.toLowerCase())) return;
    void registerRoomMember(activeSync, myName)
      .then(() => refreshRemote(activeSync))
      .catch(() => undefined);
  }, [settingsOpen, activeSync, syncStatus, settings.userName, roomMembers, refreshRemote]);

  useEffect(() => {
    const localKey = settings.aiKey.trim();
    if (!activeSync || syncStatus !== "live" || !localKey || localKey === roomGeminiKey) return;
    const timer = setTimeout(() => {
      void pushRoomGeminiKey(activeSync, localKey).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [activeSync, syncStatus, settings.aiKey, roomGeminiKey]);

  useEffect(() => {
    const checkHash = async () => {
      if (typeof location === "undefined" || (!location.hash.includes("room=") && !location.hash.includes("sync="))) {
        return;
      }
      const invited = parseShareHash(location.hash);
      history.replaceState(null, "", location.pathname + location.search);
      if (!invited) return;
      const ok = await confirm({
        title: t("syncJoinConfirmTitle"),
        description: t("syncJoinConfirmDesc", { r: invited.cfg.room }),
        confirmLabel: t("syncJoinAction"),
        cancelLabel: t("cancel"),
      });
      if (!ok) return;
      updateSettings({
        syncOn: true,
        supabaseUrl: invited.customServer ? invited.cfg.url : "",
        supabaseAnonKey: invited.customServer ? invited.cfg.anonKey : "",
        roomCode: invited.cfg.room,
      });
      toast.success(t("syncJoinedToast", { r: invited.cfg.room }));
    };
    void checkHash();
    window.addEventListener("hashchange", checkHash);
    return () => window.removeEventListener("hashchange", checkHash);
  }, [confirm, updateSettings]);

  const [tab, setTab] = useState<Tab>("home");
  const [month, setMonth] = useState(monthKey(todayISO()));
  const [periodMode, setPeriodMode] = useState<PeriodMode>("month");
  const [editor, setEditor] = useState<{
    mode: "scan" | "manual" | "edit";
    txType?: TransactionType;
    presetDate?: string;
    expense?: Expense;
  } | null>(null);
  const [cheer, setCheer] = useState<{ category: CategoryId; amount: number; key: number } | null>(null);
  const endCheer = useCallback(() => setCheer(null), []);

  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("light");
    root.style.colorScheme = "only light";
  }, []);

  // Canonical list of members participating in equal 1/N shared splitting + personal tabs!
  const splitMembers = useMemo(() => {
    const byLower = new Map<string, string>();
    const add = (n?: string) => {
      const clean = (n ?? "").trim();
      if (!clean || clean.toLowerCase() === "chung") return;
      const key = clean.toLowerCase();
      if (!byLower.has(key)) byLower.set(key, clean);
    };
    if (activeSync && roomMembers.length > 0) {
      for (const m of roomMembers) add(m);
      add(settings.userName);
    } else {
      for (const m of settings.localMembers) add(m);
      add(settings.userName);
      for (const m of roomMembers) add(m);
    }
    for (const e of expenses) {
      if (e.scope === "personal") add(e.userName);
    }
    return [...byLower.values()];
  }, [activeSync, roomMembers, settings.localMembers, settings.userName, expenses]);

  const hasUnassignedPersonal = useMemo(
    () => expenses.some((e) => e.scope === "personal" && (e.type ?? "expense") !== "transfer" && !(e.userName ?? "").trim()),
    [expenses],
  );

  useEffect(() => {
    if (selectedUser === "all") return;
    if (selectedUser === UNASSIGNED_FILTER) {
      if (!hasUnassignedPersonal) setSelectedUser("all");
      return;
    }
    if (!splitMembers.some((u) => u.toLowerCase() === selectedUser.toLowerCase())) {
      setSelectedUser("all");
    }
  }, [selectedUser, splitMembers, hasUnassignedPersonal]);

  const matchesUserName = useCallback((e: Expense, target: string) => {
    const u = (e.userName ?? "").trim();
    if (target === UNASSIGNED_FILTER) return !u;
    return u.toLowerCase() === target.toLowerCase();
  }, []);

  const allWallets = useMemo(
    () => ensureOwnerWallets(wallets, splitMembers),
    [wallets, splitMembers],
  );

  const walletById = useMemo(
    () => new Map(allWallets.map((w) => [w.id, w])),
    [allWallets],
  );

  const transferTouchesOwner = useCallback(
    (e: Expense, owner: string) => {
      const targetKey = walletOwnerKey(owner);
      const fromOwner = walletOwnerKey(walletById.get(e.walletId ?? e.payment)?.owner);
      const toOwner = e.toWalletId ? walletOwnerKey(walletById.get(e.toWalletId)?.owner) : "";
      return fromOwner === targetKey || toOwner === targetKey;
    },
    [walletById],
  );

  // 1) Shared pool ("Chung"): all non-personal expenses/incomes + transfers touching Chung wallets
  const sharedAllTransactions = useMemo(
    () =>
      expenses.filter((e) =>
        e.type === "transfer" ? transferTouchesOwner(e, SHARED_WALLET_OWNER) : e.scope !== "personal",
      ),
    [expenses, transferTouchesOwner],
  );
  const sharedPeriodTransactions = useMemo(
    () =>
      sharedAllTransactions
        .filter((e) => matchesPeriod(e.date, month, periodMode))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [sharedAllTransactions, month, periodMode],
  );
  const sharedPeriodExpenseTotal = useMemo(
    () =>
      sharedPeriodTransactions
        .filter((e) => (e.type ?? "expense") === "expense")
        .reduce((s, e) => s + e.amount, 0),
    [sharedPeriodTransactions],
  );
  const sharedPeriodIncomeTotal = useMemo(
    () =>
      sharedPeriodTransactions
        .filter((e) => e.type === "income")
        .reduce((s, e) => s + e.amount, 0),
    [sharedPeriodTransactions],
  );

  // Equal 1/N split of `sharedPeriodExpenseTotal` across `splitMembers` (e.g. 5000 -> 2500 Anh bé & 2500 Em bé!)
  const equalMemberShares = useMemo<MemberShare[]>(() => {
    const n = splitMembers.length;
    if (n === 0) return [];
    const pctEach = Math.round((1000 / n)) / 10;
    return splitMembers.map((u, idx) => ({
      id: u,
      label: u,
      amount: splitShare(sharedPeriodExpenseTotal, idx, n),
      color: MEMBER_COLORS[idx % MEMBER_COLORS.length],
      pct: pctEach,
    }));
  }, [splitMembers, sharedPeriodExpenseTotal]);

  // 2) Active bucket transactions (Overview / TransactionList / Stats)
  const filteredTransactions = useMemo(() => {
    if (selectedUser === "all") return sharedAllTransactions;
    return expenses.filter((e) =>
      e.type === "transfer"
        ? selectedUser !== UNASSIGNED_FILTER && transferTouchesOwner(e, selectedUser)
        : e.scope === "personal" && matchesUserName(e, selectedUser),
    );
  }, [expenses, sharedAllTransactions, selectedUser, matchesUserName, transferTouchesOwner]);

  const periodTransactions = useMemo(
    () =>
      filteredTransactions
        .filter((e) => matchesPeriod(e.date, month, periodMode))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [filteredTransactions, month, periodMode],
  );

  const periodExpenseItems = useMemo(
    () => periodTransactions.filter((e) => (e.type ?? "expense") === "expense"),
    [periodTransactions],
  );
  const periodIncomeItems = useMemo(
    () => periodTransactions.filter((e) => e.type === "income"),
    [periodTransactions],
  );

  const total = useMemo(
    () => periodExpenseItems.reduce((s, e) => s + e.amount, 0),
    [periodExpenseItems],
  );
  const periodIncomeTotal = useMemo(
    () => periodIncomeItems.reduce((s, e) => s + e.amount, 0),
    [periodIncomeItems],
  );

  const byCat = useMemo(() => {
    const m = new Map<CategoryId, number>();
    periodExpenseItems.forEach((e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount));
    return [...m.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  }, [periodExpenseItems]);

  const byIncomeCat = useMemo(() => {
    const m = new Map<IncomeCategoryId, number>();
    periodIncomeItems.forEach((e) => {
      const k = e.incomeCategory ?? "other_in";
      m.set(k, (m.get(k) ?? 0) + e.amount);
    });
    return [...m.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  }, [periodIncomeItems]);

  // Combined (Equal-Share of Chung + 100% Personal) Month & Year rollups for every member!
  const memberRollups = useMemo<MemberRollup[]>(() => {
    const n = splitMembers.length;
    if (n === 0) return [];
    const yPrefix = month.slice(0, 4);
    let sharedMonthExp = 0;
    let sharedYearExp = 0;
    for (const e of sharedAllTransactions) {
      if ((e.type ?? "expense") !== "expense") continue;
      if (e.date.slice(0, 4) === yPrefix) sharedYearExp += e.amount;
      if (e.date.slice(0, 7) === month) sharedMonthExp += e.amount;
    }

    return splitMembers.map((u, idx) => {
      let monthPersonal = 0;
      let yearPersonal = 0;
      for (const e of expenses) {
        if ((e.type ?? "expense") !== "expense" || e.scope !== "personal") continue;
        if (!matchesUserName(e, u)) continue;
        if (e.date.slice(0, 4) === yPrefix) yearPersonal += e.amount;
        if (e.date.slice(0, 7) === month) monthPersonal += e.amount;
      }
      const monthShared = splitShare(sharedMonthExp, idx, n);
      const yearShared = splitShare(sharedYearExp, idx, n);
      return {
        label: u,
        color: MEMBER_COLORS[idx % MEMBER_COLORS.length],
        monthShared,
        monthPersonal,
        monthTotal: monthShared + monthPersonal,
        yearShared,
        yearPersonal,
        yearTotal: yearShared + yearPersonal,
      };
    });
  }, [splitMembers, sharedAllTransactions, expenses, month, matchesUserName]);

  const selectedMemberIdx = useMemo(
    () =>
      selectedUser === "all"
        ? -1
        : splitMembers.findIndex((u) => u.toLowerCase() === selectedUser.toLowerCase()),
    [selectedUser, splitMembers],
  );

  const selectedMemberRollup = selectedMemberIdx >= 0 ? memberRollups[selectedMemberIdx] : null;
  const userSharedPeriodAmount =
    selectedMemberIdx >= 0
      ? splitShare(sharedPeriodExpenseTotal, selectedMemberIdx, splitMembers.length)
      : 0;

  // Combined category breakdown for a selected member = 100% personal by category + equal 1/N share of shared categories!
  const userCombinedByCat = useMemo(() => {
    if (selectedMemberIdx < 0 || splitMembers.length === 0) return byCat;
    const sharedByCat = new Map<CategoryId, number>();
    for (const e of sharedPeriodTransactions) {
      if ((e.type ?? "expense") !== "expense") continue;
      sharedByCat.set(e.category, (sharedByCat.get(e.category) ?? 0) + e.amount);
    }
    const combined = new Map<CategoryId, number>();
    for (const e of periodExpenseItems) {
      combined.set(e.category, (combined.get(e.category) ?? 0) + e.amount);
    }
    for (const [cat, amt] of sharedByCat.entries()) {
      const share = splitShare(amt, selectedMemberIdx, splitMembers.length);
      if (share > 0) combined.set(cat, (combined.get(cat) ?? 0) + share);
    }
    return [...combined.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  }, [selectedMemberIdx, splitMembers.length, byCat, sharedPeriodTransactions, periodExpenseItems]);

  const monthlyBudgetTotal = Object.values(budgets).reduce((s, v) => s + (v ?? 0), 0);
  const effectiveBudgetTotal = periodMode === "year" ? monthlyBudgetTotal * 12 : monthlyBudgetTotal;
  const selectedUserLabel =
    selectedUser === "all"
      ? null
      : selectedUser === UNASSIGNED_FILTER
        ? t("userUnassigned")
        : selectedUser;

  const editorDefaultScope: ExpenseScope = selectedUser === "all" ? "shared" : "personal";
  const editorDefaultUser =
    selectedUser !== "all" && selectedUser !== UNASSIGNED_FILTER
      ? selectedUser
      : settings.userName || splitMembers[0] || "";

  const save = (e: Expense) => {
    if (e.scope === "personal" && e.userName) {
      if (!settings.localMembers.some((m) => m.toLowerCase() === e.userName!.toLowerCase())) {
        updateSettings({ localMembers: [...settings.localMembers, e.userName] });
      }
      if (!settings.userName.trim()) {
        updateSettings({ userName: e.userName });
      }
    }
    const ok = commit((cur) => {
      const exists = cur.expenses.some((x) => x.id === e.id);
      return {
        ...cur,
        expenses: exists ? cur.expenses.map((x) => (x.id === e.id ? e : x)) : [e, ...cur.expenses],
      };
    });
    if (activeSync) {
      void pushExpenses(activeSync, [e]).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
      if (e.userName && e.scope === "personal") {
        void registerRoomMember(activeSync, e.userName).catch(() => undefined);
      }
    }
    if ((e.type ?? "expense") !== "transfer") {
      if (e.scope === "personal" && e.userName) {
        setSelectedUser(e.userName);
      } else if (e.scope !== "personal" && selectedUser !== "all") {
        setSelectedUser("all");
      }
    }
    if (ok && (e.type ?? "expense") === "expense") {
      setCheer({ category: e.category, amount: e.amount, key: Date.now() });
    } else if (ok) {
      toast.success(t("saved"));
    }
    setEditor(null);
    setMonth(monthKey(e.date));
  };

  const remove = (id: string) => {
    const ok = commit((cur) => ({ ...cur, expenses: cur.expenses.filter((x) => x.id !== id) }));
    if (activeSync) {
      void deleteRemoteExpense(activeSync, id).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
    }
    if (ok) toast.success(t("deleted"));
    setEditor(null);
  };

  const setBudget = (id: CategoryId, v: number | null) => {
    let nextBudgets: Budgets = {};
    let curWallets = wallets;
    let curRec = recurring;
    commit((cur) => {
      const nb = { ...cur.budgets };
      if (v && v > 0) nb[id] = v;
      else delete nb[id];
      nextBudgets = nb;
      curWallets = cur.wallets;
      curRec = cur.recurring;
      return { ...cur, budgets: nb };
    });
    if (activeSync) {
      void pushBudgets(activeSync, nextBudgets, curWallets, curRec).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
    }
  };

  const saveWallets = (nextWallets: Wallet[]) => {
    let curBudgets = budgets;
    let curRec = recurring;
    commit((cur) => {
      curBudgets = cur.budgets;
      curRec = cur.recurring;
      return { ...cur, wallets: ensureWallets(nextWallets) };
    });
    if (activeSync) {
      void pushBudgets(activeSync, curBudgets, ensureWallets(nextWallets), curRec).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
    }
  };

  const saveRecurring = (nextRecurring: RecurringRule[]) => {
    let curBudgets = budgets;
    let curWallets = wallets;
    commit((cur) => {
      curBudgets = cur.budgets;
      curWallets = cur.wallets;
      return { ...cur, recurring: nextRecurring };
    });
    if (activeSync) {
      void pushBudgets(activeSync, curBudgets, curWallets, nextRecurring).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
    }
  };

  const triggerRecurringNow = (r: RecurringRule) => {
    const payFallback: Payment = (["cash", "card", "ic", "qr"] as Payment[]).includes(r.walletId as Payment)
      ? (r.walletId as Payment)
      : "card";
    save({
      id: newId(),
      date: todayISO(),
      merchant: r.title,
      amount: r.amount,
      type: r.type,
      category: r.category,
      incomeCategory: r.type === "income" ? (r.incomeCategory ?? "salary") : undefined,
      payment: payFallback,
      walletId: r.walletId,
      note: r.note ?? "",
      source: "manual",
      scope: r.scope,
      userName: r.scope === "personal" ? r.userName : undefined,
    });
  };

  const handleExportCsv = () => {
    const csv = exportTransactionsCsv(expenses, allWallets);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `so-thu-chi-${todayISO()}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(t("exportedCsvOk"));
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col pb-28">
      <a href="#work" className="sr-only focus:not-sr-only focus:m-2 focus:rounded focus:bg-card focus:p-2">
        {t("skip")}
      </a>
      <header className="mb-4 space-y-2.5 overflow-hidden rounded-b-3xl bg-lime-900 px-4 pt-4 pb-4 text-lime-50 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <div className="grid size-8 shrink-0 place-items-center rounded-full bg-lime-300 text-lime-950">
              <Receipt className="size-4" aria-hidden="true" />
            </div>
            <span className="truncate text-base font-semibold tracking-tight min-[420px]:text-lg">
              Chi Tiêu Gọn
            </span>
            <span className="shrink-0 rounded-full bg-lime-300 px-2 py-0.5 text-[11px] font-extrabold text-lime-950">
              FINAL
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            {!activeSync && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 max-w-36 gap-1.5 rounded-full bg-lime-800 px-3 text-xs font-semibold text-lime-50 hover:bg-lime-700 hover:text-lime-50 focus-visible:ring-lime-300"
                onClick={() => setSettingsOpen(true)}
              >
                <Users className="size-3.5 shrink-0" aria-hidden="true" />
                <span className="truncate">{t("syncQuickBtn")}</span>
              </Button>
            )}
            <Button
              variant="ghost"
              size="icon"
              className="size-8 shrink-0 rounded-full bg-lime-800 text-lime-50 hover:bg-lime-700 hover:text-lime-50 focus-visible:ring-lime-300"
              aria-label={t("settings")}
              onClick={() => setSettingsOpen(true)}
            >
              <SettingsIcon className="size-5" aria-hidden="true" />
            </Button>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="min-w-0 flex-1">
            <PeriodSwitcher month={month} mode={periodMode} onChange={setMonth} />
          </div>
          <div className="inline-flex shrink-0 rounded-2xl bg-lime-950/75 p-0.5 text-xs font-bold" role="group">
            <button
              type="button"
              aria-pressed={periodMode === "month"}
              onClick={() => setPeriodMode("month")}
              className={cn(
                "rounded-xl px-2.5 py-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:outline-none",
                periodMode === "month" ? "bg-lime-300 text-lime-950" : "text-lime-100/85 hover:text-lime-50",
              )}
            >
              {t("modeMonth")}
            </button>
            <button
              type="button"
              aria-pressed={periodMode === "year"}
              onClick={() => setPeriodMode("year")}
              className={cn(
                "rounded-xl px-2.5 py-1.5 transition-colors focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:outline-none",
                periodMode === "year" ? "bg-lime-300 text-lime-950" : "text-lime-100/85 hover:text-lime-50",
              )}
            >
              {t("modeYear")}
            </button>
          </div>
        </div>
      </header>

      {state !== "ok" && (
        <div role="alert" className="mx-4 mb-2 rounded-lg border border-amber-600 bg-amber-50 p-3 text-sm text-amber-950">
          {state === "unreadable" ? t("storeUnreadable") : t("storeFailed")}
        </div>
      )}

      {activeSync && (
        <div className="mx-4 mb-3 flex items-center justify-between gap-2 rounded-2xl border-2 border-lime-950 bg-emerald-100 px-3 py-2 text-xs font-semibold text-emerald-950 shadow-[2px_2px_0_0_rgb(26_46_5)]">
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="flex min-w-0 items-center gap-1.5 text-left"
          >
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                syncStatus === "live"
                  ? "bg-emerald-600"
                  : syncStatus === "error"
                    ? "bg-red-600"
                    : "animate-pulse bg-amber-500",
              )}
              aria-hidden="true"
            />
            <Users className="size-3.5 shrink-0 text-emerald-800" aria-hidden="true" />
            <span className="truncate">
              {syncStatus === "syncing"
                ? t("syncBadgeSyncing")
                : syncStatus === "error"
                  ? t("syncBadgeErr")
                  : t("syncBadgeLive", { r: activeSync.room })}
            </span>
          </button>
          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              onClick={() => void refreshRemote(activeSync)}
              aria-label="Refresh"
              className="rounded-full p-1 hover:bg-emerald-200"
            >
              <RefreshCw className={cn("size-3.5", syncStatus === "syncing" && "animate-spin")} aria-hidden="true" />
            </button>
            <button
              type="button"
              onClick={() => {
                const link = buildShareLink(activeSync);
                void navigator.clipboard
                  ?.writeText(link)
                  .then(() => toast.success(t("syncShareCopied")))
                  .catch(() => undefined);
              }}
              className="inline-flex items-center gap-1 rounded-full border border-emerald-900 bg-white px-2 py-0.5 text-[11px] font-bold text-emerald-950 hover:bg-emerald-50"
            >
              <Share2 className="size-3" aria-hidden="true" />
              Share
            </button>
          </div>
        </div>
      )}

      {settings.aiOn && !effectiveAiKey && !(activeSync && syncStatus === "syncing") && (
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="mx-4 mb-3 flex items-center gap-2 rounded-2xl border-2 border-lime-950 bg-yellow-100 px-3 py-2.5 text-left text-xs font-semibold text-yellow-950 shadow-[2px_2px_0_0_rgb(26_46_5)]"
        >
          <Sparkles className="size-4 shrink-0 text-lime-800" aria-hidden="true" />
          <span>{t("aiNeedKeyBanner")}</span>
        </button>
      )}

      <UserFilterBar
        users={splitMembers}
        hasUnassigned={hasUnassignedPersonal && splitMembers.length > 0}
        selected={selectedUser}
        onSelect={setSelectedUser}
        onManageMembers={() => setSettingsOpen(true)}
      />

      <section id="work" tabIndex={-1} className="px-4 outline-none" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === "home" && (
          <Overview
            month={month}
            periodMode={periodMode}
            total={total}
            periodIncome={selectedUser === "all" ? sharedPeriodIncomeTotal : periodIncomeTotal}
            sharedTotal={sharedPeriodExpenseTotal}
            userSharedAmount={userSharedPeriodAmount}
            splitPctEach={splitMembers.length > 0 ? Math.round((1000 / splitMembers.length)) / 10 : 100}
            companionSelfTotal={
              selectedMemberRollup
                ? periodMode === "month"
                  ? selectedMemberRollup.yearTotal
                  : selectedMemberRollup.monthTotal
                : null
            }
            companionPeriodLabel={periodMode === "month" ? yearLabel(month) : monthLabel(month)}
            equalMemberShares={equalMemberShares}
            onSelectMember={setSelectedUser}
            onOpenSettings={() => setSettingsOpen(true)}
            selectedUserLabel={selectedUserLabel}
            budgetTotal={effectiveBudgetTotal}
            byCat={byCat}
            wallets={allWallets}
            recent={periodTransactions.slice(0, 6)}
            onOpen={(e) => setEditor({ mode: "edit", expense: e })}
            onAll={() => setTab("list")}
            onScan={() => setEditor({ mode: "scan", txType: "expense" })}
            onAddIncome={() => setEditor({ mode: "manual", txType: "income" })}
          />
        )}
        {tab === "list" && (
          <TransactionList
            month={month}
            periodMode={periodMode}
            items={periodTransactions}
            wallets={allWallets}
            onExportCsv={handleExportCsv}
            onAddOnDay={(dateIso) => setEditor({ mode: "manual", txType: "expense", presetDate: dateIso })}
            onOpen={(e) => setEditor({ mode: "edit", expense: e })}
          />
        )}
        {tab === "stats" && (
          <Stats
            month={month}
            periodMode={periodMode}
            filteredTransactions={filteredTransactions}
            sharedAllTransactions={sharedAllTransactions}
            memberRollups={memberRollups}
            selectedMemberIdx={selectedMemberIdx}
            splitCount={splitMembers.length}
            onSelectUser={setSelectedUser}
            equalMemberShares={equalMemberShares}
            sharedPeriodTotal={sharedPeriodExpenseTotal}
            userSharedPeriodAmount={userSharedPeriodAmount}
            userCombinedByCat={userCombinedByCat}
            byCat={byCat}
            byIncomeCat={byIncomeCat}
            periodIncomeTotal={periodIncomeTotal}
            selectedUser={selectedUser}
            selectedUserLabel={selectedUserLabel}
            total={total}
          />
        )}
        {tab === "budget" && (
          <PlanHubView
            wallets={allWallets}
            allExpenses={expenses}
            byCat={byCat}
            budgets={budgets}
            recurring={recurring}
            knownUsers={splitMembers}
            selectedUser={selectedUser}
            onSelectUser={setSelectedUser}
            periodMode={periodMode}
            onSaveWallets={saveWallets}
            onSetBudget={setBudget}
            onSaveRecurring={saveRecurring}
            onTriggerRecurringNow={triggerRecurringNow}
            onOpenTransfer={() => setEditor({ mode: "manual", txType: "transfer" })}
          />
        )}
        <StorageNote />
      </section>

      {/* Bottom bar */}
      <nav aria-label={t("nav")} className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="mx-auto flex max-w-md items-center justify-between gap-1 rounded-full border-2 border-lime-950 bg-lime-950 p-1.5 text-lime-50 shadow-[4px_4px_0_0_rgb(0_0_0/0.25)]">
          {TABS.slice(0, 2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
          <Popover>
            <PopoverTrigger asChild>
              <Button
                size="icon"
                className="size-12 shrink-0 rounded-full border-2 border-lime-950 bg-lime-400 text-lime-950 hover:bg-lime-300 focus-visible:ring-lime-300"
                aria-label={t("add")}
              >
                <Plus className="size-6" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" className="brutal w-60 rounded-2xl p-1.5">
              <Button variant="ghost" className="w-full justify-start gap-2 font-bold" onClick={() => setEditor({ mode: "scan", txType: "expense" })}>
                <Camera className="size-4 text-lime-900" aria-hidden="true" /> {t("scan")}
              </Button>
              <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => setEditor({ mode: "manual", txType: "expense" })}>
                <PencilLine className="size-4 text-rose-700" aria-hidden="true" /> {t("manual")} ({t("txExpense")})
              </Button>
              <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => setEditor({ mode: "manual", txType: "income" })}>
                <TrendingUp className="size-4 text-emerald-700" aria-hidden="true" /> {t("addIncome")}
              </Button>
              <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => setEditor({ mode: "manual", txType: "transfer" })}>
                <ArrowRightLeft className="size-4 text-indigo-700" aria-hidden="true" /> {t("addTransfer")}
              </Button>
            </PopoverContent>
          </Popover>
          {TABS.slice(2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
        </div>
      </nav>

      <ExpenseEditor
        key={
          editor
            ? `${editor.expense?.id ?? editor.mode}-${editor.txType ?? "expense"}-${editor.presetDate ?? ""}-${editorDefaultScope}-${editorDefaultUser}`
            : "closed"
        }
        open={!!editor}
        mode={editor?.mode ?? "manual"}
        defaultTxType={editor?.txType ?? "expense"}
        presetDate={editor?.presetDate}
        initial={editor?.expense}
        history={expenses}
        wallets={allWallets}
        defaultScope={editorDefaultScope}
        defaultUserName={editorDefaultUser}
        splitMembers={splitMembers}
        ocrLang={settings.ocrLang}
        ai={settings.aiOn ? { apiKey: effectiveAiKey, model: settings.aiModel } : null}
        onClose={() => setEditor(null)}
        onSave={save}
        onDelete={remove}
      />
      <SaveCelebration shown={cheer} onDone={endCheer} />
      <SettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        settings={settings}
        onChange={updateSettings}
        onCommitMyName={commitMyName}
        splitMembers={splitMembers}
        onAddMember={async (rawName) => {
          const clean = rawName.trim().slice(0, 40);
          if (!clean || clean.toLowerCase() === "chung") return;
          if (!settings.localMembers.some((m) => m.toLowerCase() === clean.toLowerCase())) {
            updateSettings({ localMembers: [...settings.localMembers, clean] });
          }
          if (activeSync) {
            await registerRoomMember(activeSync, clean);
            await refreshRemote(activeSync);
          }
          toast.success(t("savedMyNameToast", { u: clean }));
        }}
        onRemoveMember={async (member) => {
          updateSettings({
            localMembers: settings.localMembers.filter((m) => m.toLowerCase() !== member.toLowerCase()),
            ...(settings.userName.trim().toLowerCase() === member.toLowerCase() ? { userName: "" } : {}),
          });
          if (activeSync) {
            await removeRoomMember(activeSync, member);
            await refreshRemote(activeSync);
          }
          toast.success(t("removedMemberToast", { u: member }));
        }}
        roomMembers={roomMembers}
        onAssignUnassigned={async (targetUser) => {
          const clean = targetUser.trim();
          if (!clean) return;
          const updatedItems: Expense[] = [];
          commit((cur) => {
            const nextE = cur.expenses.map((e) => {
              if (e.scope === "personal" && !(e.userName ?? "").trim()) {
                const up = { ...e, userName: clean };
                updatedItems.push(up);
                return up;
              }
              return e;
            });
            return { ...cur, expenses: nextE };
          });
          if (activeSync && updatedItems.length > 0) {
            await pushExpenses(activeSync, updatedItems);
            await registerRoomMember(activeSync, clean);
            await refreshRemote(activeSync);
          }
          toast.success(t("assignedUnassignedToast", { n: updatedItems.length, u: clean }));
        }}
        roomGeminiKey={roomGeminiKey}
        activeRoom={activeSync?.room}
        expenses={expenses}
        budgets={budgets}
        wallets={allWallets}
        recurring={recurring}
        onExportCsv={handleExportCsv}
        onSyncNow={async (cfg) => {
          await refreshRemote(cfg);
        }}
        onImport={(imp) => {
          let mergedBudgets: Budgets = {};
          let mergedWallets = wallets;
          let mergedRecurring = recurring;
          commit((cur) => {
            const byId = new Map(cur.expenses.map((x) => [x.id, x]));
            for (const item of imp.expenses) byId.set(item.id, item);
            mergedBudgets = { ...cur.budgets, ...imp.budgets };
            mergedWallets = imp.wallets ? ensureWallets(imp.wallets) : cur.wallets;
            mergedRecurring = imp.recurring ?? cur.recurring;
            return {
              expenses: [...byId.values()].sort((a, b) => b.date.localeCompare(a.date)),
              budgets: mergedBudgets,
              wallets: mergedWallets,
              recurring: mergedRecurring,
            };
          });
          if (activeSync) {
            void Promise.all([
              imp.expenses.length ? pushExpenses(activeSync, imp.expenses) : Promise.resolve(),
              pushBudgets(activeSync, mergedBudgets, mergedWallets, mergedRecurring),
            ]).catch(() => toast.error(t("syncBadgeErr")));
          }
        }}
      />
    </div>
  );
}

function TabButton({ t, active, onClick }: { t: (typeof TABS)[number]; active: boolean; onClick: () => void }) {
  const Icon = t.icon;
  return (
    <button
      type="button"
      onClick={onClick}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex h-12 shrink-0 items-center justify-center gap-1.5 rounded-full text-sm font-semibold transition-all focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:outline-none",
        active ? "bg-lime-50 px-4 text-lime-950" : "w-12 bg-lime-900 text-lime-50 hover:bg-lime-800",
      )}
    >
      <Icon className="size-5" aria-hidden="true" />
      <span className={cn(!active && "sr-only")}>{t.label}</span>
    </button>
  );
}

type MemberShare = {
  id: string;
  label: string;
  amount: number;
  color: string;
  pct: number;
};

type MemberRollup = {
  label: string;
  color: string;
  monthShared: number;
  monthPersonal: number;
  monthTotal: number;
  yearShared: number;
  yearPersonal: number;
  yearTotal: number;
};

function PeriodSwitcher({
  month,
  mode,
  onChange,
}: {
  month: string;
  mode: PeriodMode;
  onChange: (m: string) => void;
}) {
  const isYear = mode === "year";
  return (
    <div className="flex items-center justify-between rounded-2xl bg-lime-800/80 px-1.5 py-0.5">
      <Button
        variant="ghost"
        size="icon"
        className="size-8 rounded-full text-lime-50 hover:bg-lime-700 hover:text-lime-50 focus-visible:ring-lime-300"
        aria-label={t(isYear ? "prevYear" : "prevMonth")}
        onClick={() => onChange(isYear ? shiftYear(month, -1) : shiftMonth(month, -1))}
      >
        <ChevronLeft className="size-4" aria-hidden="true" />
      </Button>
      <span className="px-3 py-0.5 text-center text-sm font-bold whitespace-nowrap tabular-nums" aria-live="polite">
        {periodLabel(month, mode)}
      </span>
      <Button
        variant="ghost"
        size="icon"
        className="size-8 rounded-full text-lime-50 hover:bg-lime-700 hover:text-lime-50 focus-visible:ring-lime-300"
        aria-label={t(isYear ? "nextYear" : "nextMonth")}
        onClick={() => onChange(isYear ? shiftYear(month, 1) : shiftMonth(month, 1))}
      >
        <ChevronRight className="size-4" aria-hidden="true" />
      </Button>
    </div>
  );
}

function UserFilterBar({
  users,
  hasUnassigned,
  selected,
  onSelect,
  onManageMembers,
}: {
  users: string[];
  hasUnassigned: boolean;
  selected: string;
  onSelect: (u: string) => void;
  onManageMembers: () => void;
}) {
  const pills: { id: string; label: string }[] = [
    { id: "all", label: t("userCommon") },
    ...users.map((u) => ({ id: u, label: u })),
    ...(hasUnassigned ? [{ id: UNASSIGNED_FILTER, label: t("userUnassigned") }] : []),
  ];
  return (
    <div className="mx-4 mb-3 flex items-center gap-1.5" role="group" aria-label={t("userFilterLabel")}>
      <div className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5">
        {pills.map((p) => {
          const active =
            p.id === "all" ? selected === "all" : selected.toLowerCase() === p.id.toLowerCase();
          return (
            <button
              key={p.id}
              type="button"
              aria-pressed={active}
              onClick={() => onSelect(p.id)}
              className={cn(
                "inline-flex shrink-0 items-center gap-1 rounded-full border-2 px-3 py-1 text-xs font-bold transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                active
                  ? "border-lime-950 bg-lime-900 text-lime-50 shadow-[2px_2px_0_0_rgb(26_46_5)]"
                  : "border-lime-950/30 bg-card text-foreground hover:border-lime-950",
              )}
            >
              {p.id === "all" ? (
                <Users className="size-3" aria-hidden="true" />
              ) : (
                <UserIcon className="size-3" aria-hidden="true" />
              )}
              <span>{p.label}</span>
            </button>
          );
        })}
      </div>
      <button
        type="button"
        onClick={onManageMembers}
        className="shrink-0 rounded-full border border-dashed border-lime-900 bg-lime-100 px-2 py-1 text-[11px] font-semibold text-lime-950 hover:bg-lime-200"
        title={t("membersSectionTitle")}
      >
        + TV
      </button>
    </div>
  );
}

/* ======================= Overview ======================= */

function Overview({
  month,
  periodMode,
  total,
  periodIncome,
  sharedTotal,
  userSharedAmount,
  splitPctEach,
  companionSelfTotal,
  companionPeriodLabel,
  equalMemberShares,
  onSelectMember,
  onOpenSettings,
  selectedUserLabel,
  budgetTotal,
  byCat,
  wallets,
  recent,
  onOpen,
  onAll,
  onScan,
  onAddIncome,
}: {
  month: string;
  periodMode: PeriodMode;
  total: number;
  periodIncome: number;
  sharedTotal: number;
  userSharedAmount: number;
  splitPctEach: number;
  companionSelfTotal: number | null;
  companionPeriodLabel: string;
  equalMemberShares: MemberShare[];
  onSelectMember: (u: string) => void;
  onOpenSettings: () => void;
  selectedUserLabel: string | null;
  budgetTotal: number;
  byCat: { id: CategoryId; amount: number }[];
  wallets: Wallet[];
  recent: Expense[];
  onOpen: (e: Expense) => void;
  onAll: () => void;
  onScan: () => void;
  onAddIncome: () => void;
}) {
  const pLabel = periodLabel(month, periodMode);
  const showBudgetBar = !selectedUserLabel && budgetTotal > 0;
  const pct = showBudgetBar ? Math.round((sharedTotal / budgetTotal) * 100) : null;
  const selfGrandTotal = total + userSharedAmount;

  return (
    <div className="space-y-4">
      <div className="brutal relative overflow-hidden rounded-3xl bg-lime-200 p-5 text-lime-950">
        <Sparkle className="absolute top-3 right-28 size-4 text-yellow-300" />
        <Sparkle className="absolute top-14 right-3 size-3 text-lime-50" delay={0.8} />
        <div className="relative flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-lime-900">
              {selectedUserLabel
                ? t("spentPersonalIn", { u: selectedUserLabel, m: pLabel })
                : t("spentSharedIn", { m: pLabel })}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">{yen(total)}</p>
            {pct !== null && (
              <p className="mt-1 text-sm">
                <span className={cn("font-semibold", pct > 100 && "text-red-800")}>{pct}%</span>{" "}
                {t(periodMode === "year" ? "ofAnnualBudget" : "ofBudget", { b: yen(budgetTotal) })}
              </p>
            )}
          </div>
          <CoinBuddy mood={pct !== null && pct > 100 ? "worried" : "happy"} className="-mr-1 size-24 shrink-0" />
        </div>

        {/* Personal tab summary: Chi riêng + Phần chia đều 50% từ Chung = Tổng thực chi */}
        {selectedUserLabel && (
          <div className="mt-3 space-y-1.5 rounded-2xl border-2 border-lime-950 bg-lime-50/90 p-3 text-xs text-lime-950">
            <div className="flex items-center justify-between">
              <span className="text-lime-900/80">{t("personalOnlyLabel")}</span>
              <span className="font-semibold tabular-nums">{yen(total)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-lime-900/80">+ {t("equalShareInShared", { p: splitPctEach })}</span>
              <span className="font-semibold tabular-nums">{yen(userSharedAmount)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-lime-950/20 pt-1.5 text-sm font-extrabold">
              <span>
                {t("grandTotalSelfLabel", { u: selectedUserLabel })} ({pLabel})
              </span>
              <span className="tabular-nums">{yen(selfGrandTotal)}</span>
            </div>
            {companionSelfTotal !== null && (
              <div className="flex items-center justify-between border-t border-dashed border-lime-950/20 pt-1.5 text-xs font-bold text-lime-900">
                <span>{t("alsoPeriodTotal", { p: companionPeriodLabel })}</span>
                <span className="tabular-nums">{yen(companionSelfTotal)}</span>
              </div>
            )}
          </div>
        )}

        {pct !== null && (
          <>
            <div className="mt-3 h-3 overflow-hidden rounded-full border-2 border-lime-950 bg-lime-50" aria-hidden="true">
              <div
                className={cn("h-full rounded-full", pct > 100 ? "bg-red-700" : "bg-lime-700")}
                style={{ width: `${Math.min(pct, 100)}%` }}
              />
            </div>
            <p className="mt-2 text-sm font-semibold">
              {pct > 100 ? (
                <span className="text-red-800">{t("overBudget", { x: yen(sharedTotal - budgetTotal) })}</span>
              ) : (
                <>{t(periodMode === "year" ? "budgetLeftYear" : "budgetLeft", { x: yen(budgetTotal - sharedTotal) })}</>
              )}
            </p>
          </>
        )}
      </div>

      {/* MISA Cashflow Strip: Tổng thu · Tổng chi · Còn dư */}
      <CashflowStrip income={periodIncome} expense={total} onAddIncome={onAddIncome} />

      {/* Equal 50/50 Split under Chung (e.g. ¥5,000 -> ¥2,500 Anh bé & ¥2,500 Em bé) */}
      {!selectedUserLabel && (
        <div className="brutal rounded-3xl bg-card p-3.5">
          {equalMemberShares.length >= 2 ? (
            <>
              <div className="mb-2 flex items-baseline justify-between gap-2">
                <div>
                  <h2 className="text-xs font-extrabold text-foreground">{t("autoSplitTitle")}</h2>
                  <p className="text-[11px] text-muted-foreground">
                    {t("autoSplitSub", {
                      n: equalMemberShares.length,
                      p: equalMemberShares[0]?.pct ?? 50,
                    })}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2">
                {equalMemberShares.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onSelectMember(m.id)}
                    className="flex flex-col items-start rounded-2xl border-2 border-lime-950/30 bg-lime-50/70 p-2.5 text-left transition-colors hover:border-lime-950"
                  >
                    <span className="flex w-full items-center justify-between gap-1 text-xs font-bold">
                      <span className="flex min-w-0 items-center gap-1.5">
                        <span
                          className="size-2.5 shrink-0 rounded-full"
                          style={{ backgroundColor: m.color }}
                          aria-hidden="true"
                        />
                        <span className="truncate">{m.label}</span>
                      </span>
                      <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{m.pct}%</span>
                    </span>
                    <span className="mt-1 text-base font-extrabold tabular-nums">{yen(m.amount)}</span>
                  </button>
                ))}
              </div>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-full text-left text-xs font-semibold text-lime-900 hover:underline"
            >
              {t("autoSplitNeedMembers")}
            </button>
          )}
        </div>
      )}

      <button
        type="button"
        onClick={onScan}
        className="brutal flex w-full items-center gap-3 overflow-visible rounded-3xl bg-yellow-200 p-3 pr-4 text-left text-yellow-950 transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none active:translate-x-0.5 active:translate-y-0.5"
      >
        <ReceiptBuddy className="-my-4 h-24 w-20 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold">{t("scan")}</span>
          <span className="block text-sm">{t("scanSub")}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-yellow-950 text-yellow-50">
          <Camera className="size-5" aria-hidden="true" />
        </span>
      </button>

      <div className="brutal rounded-3xl bg-card p-4">
        <h2 className="text-sm font-semibold">{t("byCategory")}</h2>
        {byCat.length > 0 && (
          <div className={cn("brutal-sm mt-3 flex items-center gap-3 rounded-2xl p-2 pr-3", CATEGORY_BY_ID[byCat[0].id].chip)}>
            <CategoryBuddy id={byCat[0].id} className="size-14 shrink-0" />
            <p className="min-w-0 text-sm">
              {t("topSpend")} <span className="font-bold">{CATEGORY_BY_ID[byCat[0].id].label}</span>
              <span className="block text-lg font-extrabold tabular-nums">{yen(byCat[0].amount)}</span>
            </p>
          </div>
        )}
        <figure className="mt-3" aria-labelledby="mix-cap">
          <figcaption id="mix-cap" className="sr-only">
            {t("mixCaption")} {byCat.map((c) => `${CATEGORY_BY_ID[c.id].label} ${yen(c.amount)}`).join(", ")}
          </figcaption>
          <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
            {byCat.map((c) => (
              <div key={c.id} className={CATEGORY_BY_ID[c.id].dot} style={{ width: `${total ? (c.amount / total) * 100 : 0}%` }} />
            ))}
          </div>
          <ul className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
            {byCat.slice(0, 6).map((c) => (
              <li key={c.id} className="flex min-w-0 items-center gap-2">
                <span className={cn("size-2.5 shrink-0 rounded-sm", CATEGORY_BY_ID[c.id].dot)} aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate">{CATEGORY_BY_ID[c.id].label}</span>
                <span className="font-medium tabular-nums">{yen(c.amount)}</span>
              </li>
            ))}
          </ul>
        </figure>
      </div>

      <div>
        <div className="mb-1 flex items-baseline justify-between">
          <h2 className="text-sm font-semibold">{t("recent")}</h2>
          {recent.length > 0 && (
            <Button variant="link" size="sm" className="h-auto p-0" onClick={onAll}>
              {t("seeAll")}
            </Button>
          )}
        </div>
        {recent.length === 0 ? (
          <div className="flex flex-col items-center pt-6">
            <ReceiptBuddy className="h-28 w-24" />
            <EmptyState
              title={
                selectedUserLabel
                  ? t("emptyPersonalMonth", { u: selectedUserLabel })
                  : t(periodMode === "year" ? "emptyYear" : "emptyMonth")
              }
              description={selectedUserLabel ? t("emptyPersonalSub") : t("emptyMonthSub")}
              className="py-4"
            />
          </div>
        ) : (
          <ul className="divide-y">
            {recent.map((e) => (
              <ExpenseRow key={e.id} e={e} wallets={wallets} onOpen={onOpen} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

function ExpenseRow({
  e,
  wallets,
  onOpen,
  showDate = true,
}: {
  e: Expense;
  wallets: Wallet[];
  onOpen: (e: Expense) => void;
  showDate?: boolean;
}) {
  const txType = e.type ?? "expense";
  const isPersonal = e.scope === "personal";
  const resolvedFromId = resolveExpenseWalletId(e, wallets);
  const fromWallet = wallets.find((w) => w.id === resolvedFromId);
  const toWallet = e.toWalletId ? wallets.find((w) => w.id === e.toWalletId) : undefined;
  const walletName = fromWallet?.name;

  const fmtTransferWallet = (w: Wallet | undefined) => {
    if (!w) return "";
    const crossOwner = walletOwnerKey(fromWallet?.owner) !== walletOwnerKey(toWallet?.owner);
    if (!crossOwner) return w.name;
    const ownerTag = walletOwnerKey(w.owner) === SHARED_WALLET_OWNER ? t("userCommon") : w.owner;
    return `${ownerTag} · ${w.name}`;
  };

  const incCat = txType === "income" ? INCOME_CATEGORY_BY_ID[e.incomeCategory ?? "other_in"] : null;
  const expCat = CATEGORY_BY_ID[e.category];
  const IncIcon = incCat?.icon ?? TrendingUp;
  const TransferIcon = TRANSFER_VISUAL.icon;

  const subLabel =
    txType === "income"
      ? incCat?.label ?? ""
      : txType === "transfer"
        ? `${fmtTransferWallet(fromWallet)} → ${fmtTransferWallet(toWallet)}`
        : expCat.label;

  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(e)}
        className="flex w-full items-center gap-3 rounded-md py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        {txType === "income" ? (
          <span className={cn("brutal-sm grid size-11 shrink-0 place-items-center rounded-full", incCat?.chip)}>
            <IncIcon className="size-5" aria-hidden="true" />
          </span>
        ) : txType === "transfer" ? (
          <span className={cn("brutal-sm grid size-11 shrink-0 place-items-center rounded-full", TRANSFER_VISUAL.chip)}>
            <TransferIcon className="size-5" aria-hidden="true" />
          </span>
        ) : (
          <span className={cn("brutal-sm grid size-11 shrink-0 place-items-center rounded-full", expCat.chip)}>
            <CategoryBuddy id={e.category} className="size-8" />
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{e.merchant}</span>
            {txType !== "transfer" && (
              isPersonal ? (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-950">
                  <UserIcon className="size-2.5" aria-hidden="true" />
                  {e.userName ? `${t("scopeTagPersonal")} · ${e.userName}` : t("scopeTagPersonal")}
                </span>
              ) : (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-lime-200/80 px-1.5 py-0.5 text-[10px] font-bold text-lime-950">
                  <Users className="size-2.5" aria-hidden="true" />
                  {t("scopeTagShared")}
                </span>
              )
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {subLabel}
            {txType !== "transfer" && walletName && ` · ${walletName}`}
            {showDate && ` · ${dayLabel(e.date)}`}
            {e.note && ` · ${e.note}`}
          </span>
        </span>
        <span className="flex flex-col items-end">
          <span
            className={cn(
              "text-sm font-bold tabular-nums",
              txType === "income"
                ? "text-emerald-700"
                : txType === "transfer"
                  ? "text-indigo-700"
                  : "text-foreground",
            )}
          >
            {txType === "income" ? `+${yen(e.amount)}` : txType === "transfer" ? yen(e.amount) : `-${yen(e.amount)}`}
          </span>
          {e.source === "receipt" && (
            <span className="flex items-center gap-0.5 text-[11px] text-muted-foreground">
              <Receipt className="size-3" aria-hidden="true" />
              {t("receiptTag")}
            </span>
          )}
        </span>
      </button>
    </li>
  );
}

/* ======================= Transactions (List + MISA Calendar + Search + CSV) ======================= */

function TransactionList({
  month,
  periodMode,
  items,
  wallets,
  onExportCsv,
  onAddOnDay,
  onOpen,
}: {
  month: string;
  periodMode: PeriodMode;
  items: Expense[];
  wallets: Wallet[];
  onExportCsv: () => void;
  onAddOnDay: (dateIso: string) => void;
  onOpen: (e: Expense) => void;
}) {
  const [viewMode, setViewMode] = useState<"list" | "calendar">("list");
  const [typeFilter, setTypeFilter] = useState<"all" | TransactionType>("all");
  const [catFilter, setCatFilter] = useState<CategoryId | "all">("all");
  const [query, setQuery] = useState("");

  const qLower = query.trim().toLowerCase();

  const searched = useMemo(
    () =>
      items.filter((e) => {
        const txType = e.type ?? "expense";
        if (typeFilter !== "all" && txType !== typeFilter) return false;
        if (catFilter !== "all" && (txType !== "expense" || e.category !== catFilter)) return false;
        if (!qLower) return true;
        return (
          e.merchant.toLowerCase().includes(qLower) ||
          e.note.toLowerCase().includes(qLower) ||
          (e.userName ?? "").toLowerCase().includes(qLower) ||
          String(e.amount).includes(qLower)
        );
      }),
    [items, typeFilter, catFilter, qLower],
  );

  const presentCats = CATEGORIES.filter((c) => items.some((e) => (e.type ?? "expense") === "expense" && e.category === c.id));
  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    searched.forEach((e) => m.set(e.date, [...(m.get(e.date) ?? []), e]));
    return [...m.entries()];
  }, [searched]);

  const effectiveView = periodMode === "year" ? "list" : viewMode;

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-lg font-semibold">{t("tabList")}</h1>
        <div className="flex flex-wrap items-center gap-1.5">
          {periodMode === "month" && (
            <div className="inline-flex rounded-full border-2 border-lime-950 bg-card p-0.5 text-xs font-bold">
              <button
                type="button"
                aria-pressed={effectiveView === "list"}
                onClick={() => setViewMode("list")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1",
                  effectiveView === "list" ? "bg-lime-900 text-lime-50" : "text-foreground",
                )}
              >
                <ListOrdered className="size-3.5" /> {t("viewList")}
              </button>
              <button
                type="button"
                aria-pressed={effectiveView === "calendar"}
                onClick={() => setViewMode("calendar")}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full px-2.5 py-1",
                  effectiveView === "calendar" ? "bg-lime-900 text-lime-50" : "text-foreground",
                )}
              >
                <CalendarDays className="size-3.5" /> {t("viewCalendar")}
              </button>
            </div>
          )}
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 gap-1 rounded-full border-lime-950 bg-card px-2.5 text-xs font-bold"
            onClick={onExportCsv}
          >
            <FileSpreadsheet className="size-3.5 text-emerald-800" aria-hidden="true" />
            CSV
          </Button>
        </div>
      </div>

      {/* Quick search */}
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder={t("searchPh")}
          className="h-9 rounded-full bg-card pl-9 text-xs"
        />
      </div>

      {/* Type filter */}
      <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4">
        {(
          [
            { id: "all", label: t("filterAllTypes") },
            { id: "expense", label: t("txExpense") },
            { id: "income", label: t("txIncome") },
            { id: "transfer", label: t("txTransfer") },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            type="button"
            aria-pressed={typeFilter === item.id}
            onClick={() => {
              setTypeFilter(item.id);
              if (item.id !== "expense" && item.id !== "all") setCatFilter("all");
            }}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs font-semibold",
              typeFilter === item.id ? "border-lime-950 bg-lime-900 text-lime-50" : "bg-card",
            )}
          >
            {item.label}
          </button>
        ))}
      </div>

      {effectiveView === "calendar" ? (
        <CalendarTransactionsView
          month={month}
          items={searched}
          onAddOnDay={onAddOnDay}
          renderRow={(e) => <ExpenseRow key={e.id} e={e} wallets={wallets} onOpen={onOpen} showDate={false} />}
        />
      ) : (
        <>
          {(typeFilter === "all" || typeFilter === "expense") && presentCats.length > 0 && (
            <div className="no-scrollbar -mx-4 flex gap-1.5 overflow-x-auto px-4" role="group" aria-label={t("filterByCat")}>
              {[{ id: "all" as const, label: t("all") }, ...presentCats].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={catFilter === c.id}
                  onClick={() => setCatFilter(c.id)}
                  className={cn(
                    "shrink-0 rounded-full border px-2.5 py-0.5 text-[11px] font-medium",
                    catFilter === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                  )}
                >
                  {c.label}
                </button>
              ))}
            </div>
          )}

          <p className="text-xs text-muted-foreground">
            {t("countSum", {
              n: searched.length,
              s: yen(
                searched
                  .filter((e) => (e.type ?? "expense") === "expense")
                  .reduce((s, e) => s + e.amount, 0),
              ),
            })}
          </p>

          {groups.length === 0 ? (
            <EmptyState icon={ListOrdered} title={t("noExpenses")} className="py-10" />
          ) : (
            groups.map(([date, list]) => {
              const dayExp = list.filter((e) => (e.type ?? "expense") === "expense").reduce((s, e) => s + e.amount, 0);
              const dayInc = list.filter((e) => e.type === "income").reduce((s, e) => s + e.amount, 0);
              return (
                <div key={date} className="mt-3">
                  <h2 className="flex justify-between text-xs font-semibold text-muted-foreground">
                    <span>{dayLabel(date)}</span>
                    <span className="tabular-nums">
                      {dayInc > 0 && <span className="mr-2 text-emerald-700">+{yen(dayInc)}</span>}
                      {dayExp > 0 && <span>-{yen(dayExp)}</span>}
                    </span>
                  </h2>
                  <ul className="divide-y">
                    {list.map((e) => (
                      <ExpenseRow key={e.id} e={e} wallets={wallets} onOpen={onOpen} showDate={false} />
                    ))}
                  </ul>
                </div>
              );
            })
          )}
        </>
      )}
    </div>
  );
}

/* ======================= Stats ======================= */

function Stats({
  month,
  periodMode,
  filteredTransactions,
  sharedAllTransactions,
  memberRollups,
  selectedMemberIdx,
  splitCount,
  onSelectUser,
  equalMemberShares,
  sharedPeriodTotal,
  userSharedPeriodAmount,
  userCombinedByCat,
  byCat,
  byIncomeCat,
  periodIncomeTotal,
  selectedUser,
  selectedUserLabel,
  total,
}: {
  month: string;
  periodMode: PeriodMode;
  filteredTransactions: Expense[];
  sharedAllTransactions: Expense[];
  memberRollups: MemberRollup[];
  selectedMemberIdx: number;
  splitCount: number;
  onSelectUser: (u: string) => void;
  equalMemberShares: MemberShare[];
  sharedPeriodTotal: number;
  userSharedPeriodAmount: number;
  userCombinedByCat: { id: CategoryId; amount: number }[];
  byCat: { id: CategoryId; amount: number }[];
  byIncomeCat: { id: IncomeCategoryId; amount: number }[];
  periodIncomeTotal: number;
  selectedUser: string;
  selectedUserLabel: string | null;
  total: number;
}) {
  const [chartKind, setChartKind] = useState<"expense" | "income">("expense");
  const [userCatMode, setUserCatMode] = useState<"combined" | "personal">("combined");

  const pLabel = periodLabel(month, periodMode);
  const yearStr = month.slice(0, 4);
  const mLabel = monthLabel(month);
  const yLabel = yearLabel(yearStr);

  const monthKeysForTrend = useMemo(() => {
    if (periodMode === "year") {
      return Array.from({ length: 12 }, (_, idx) => `${yearStr}-${String(idx + 1).padStart(2, "0")}`);
    }
    return [-5, -4, -3, -2, -1, 0].map((d) => shiftMonth(month, d));
  }, [month, periodMode, yearStr]);

  const trend = useMemo(
    () =>
      monthKeysForTrend.map((k) => {
        const persExp = filteredTransactions
          .filter((e) => (e.type ?? "expense") === "expense" && monthKey(e.date) === k)
          .reduce((s, e) => s + e.amount, 0);
        const incAmt = filteredTransactions
          .filter((e) => e.type === "income" && monthKey(e.date) === k)
          .reduce((s, e) => s + e.amount, 0);
        const sharedMonthExp =
          selectedMemberIdx >= 0 && splitCount > 0
            ? splitShare(
                sharedAllTransactions
                  .filter((e) => (e.type ?? "expense") === "expense" && monthKey(e.date) === k)
                  .reduce((s, e) => s + e.amount, 0),
                selectedMemberIdx,
                splitCount,
              )
            : 0;
        return {
          key: k,
          label: monthShort(k),
          income: incAmt,
          personal: persExp,
          sharedByUser: sharedMonthExp,
          expenseTotal: persExp + sharedMonthExp,
        };
      }),
    [monthKeysForTrend, filteredTransactions, selectedMemberIdx, splitCount, sharedAllTransactions],
  );

  const pieConfig: ChartConfig = Object.fromEntries([
    ...CATEGORIES.map((c) => [c.id, { label: c.label, color: c.color }]),
    ...INCOME_CATEGORIES.map((c) => [c.id, { label: c.label, color: c.color }]),
  ]);

  const barConfig: ChartConfig = {
    income: { label: t("totalIncome"), color: "#059669" },
    expenseTotal: { label: t("totalExpense"), color: "#e11d48" },
    sharedByUser: { label: t("scopeTagShared"), color: "#4d7c0f" },
    personal: { label: t("personalOnlyLabel"), color: "#0284c7" },
  };

  const selfGrandTotal = total + userSharedPeriodAmount;
  const activeExpByCat = selectedUserLabel && userCatMode === "combined" ? userCombinedByCat : byCat;
  const activeExpTotal = selectedUserLabel && userCatMode === "combined" ? selfGrandTotal : total;

  const personalPctOfSelf = selfGrandTotal > 0 ? Math.round((total / selfGrandTotal) * 1000) / 10 : 0;
  const sharedPctOfSelf = selfGrandTotal > 0 ? Math.round((userSharedPeriodAmount / selfGrandTotal) * 1000) / 10 : 0;
  const splitPctEach = splitCount > 0 ? Math.round((1000 / splitCount)) / 10 : 100;

  const selfMixData = useMemo(
    () =>
      [
        { id: "personal", label: t("personalOnlyLabel"), amount: total, color: "#0284c7" },
        { id: "shared", label: t("equalShareInShared", { p: splitPctEach }), amount: userSharedPeriodAmount, color: "#4d7c0f" },
      ].filter((d) => d.amount > 0),
    [total, userSharedPeriodAmount, splitPctEach],
  );
  const selfMixConfig: ChartConfig = {
    personal: { label: t("personalOnlyLabel"), color: "#0284c7" },
    shared: { label: t("scopeTagShared"), color: "#4d7c0f" },
  };
  const memberPieConfig: ChartConfig = Object.fromEntries(
    equalMemberShares.map((m) => [m.id, { label: m.label, color: m.color }]),
  );

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">{t("tabStats")}</h1>

      {/* 1. Combined Month & Year Rollup for every member (auto-split 50/50 Chung + 100% Riêng) */}
      {memberRollups.length > 0 && (
        <section aria-labelledby="all-members-rollup" className="brutal rounded-3xl bg-lime-100/90 p-4 text-lime-950">
          <h2 id="all-members-rollup" className="text-sm font-extrabold">
            {t("allMembersRollupTitle")}
          </h2>
          <p className="mt-0.5 text-xs text-lime-900/80">
            {t("allMembersRollupSub", { m: mLabel, y: yLabel })}
          </p>
          <div className="mt-3 space-y-2.5">
            {memberRollups.map((r) => {
              const isSelected = selectedUser.toLowerCase() === r.label.toLowerCase();
              const mSharedPct = r.monthTotal > 0 ? (r.monthShared / r.monthTotal) * 100 : 0;
              const ySharedPct = r.yearTotal > 0 ? (r.yearShared / r.yearTotal) * 100 : 0;
              return (
                <div
                  key={r.label}
                  className={cn(
                    "rounded-2xl border-2 bg-card p-3 transition-colors",
                    isSelected ? "border-lime-950 shadow-[2px_2px_0_0_rgb(26_46_5)]" : "border-lime-950/30",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelectUser(isSelected ? "all" : r.label)}
                    className="mb-2 flex w-full items-center justify-between text-left"
                  >
                    <span className="flex items-center gap-2 text-sm font-extrabold">
                      <span
                        className="size-3 shrink-0 rounded-full"
                        style={{ backgroundColor: r.color }}
                        aria-hidden="true"
                      />
                      <span>{r.label}</span>
                    </span>
                    <span className="rounded-full bg-lime-200/80 px-2 py-0.5 text-[10px] font-bold text-lime-950">
                      {isSelected ? t("userCommon") : `${r.label} →`}
                    </span>
                  </button>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div
                      className={cn(
                        "rounded-xl border p-2",
                        periodMode === "month" ? "border-lime-800 bg-lime-50/80" : "border-border bg-muted/30",
                      )}
                    >
                      <div className="text-[11px] font-bold text-muted-foreground">{mLabel}</div>
                      <div className="mt-0.5 text-base font-extrabold tabular-nums">{yen(r.monthTotal)}</div>
                      <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        {r.monthTotal > 0 && (
                          <>
                            <div className="h-full bg-[#4d7c0f]" style={{ width: `${mSharedPct}%` }} />
                            <div className="h-full bg-[#0284c7]" style={{ width: `${100 - mSharedPct}%` }} />
                          </>
                        )}
                      </div>
                      <div className="mt-1 text-[10.5px] leading-tight text-muted-foreground tabular-nums">
                        {t("rollupSplitLine", { s: yen(r.monthShared), p: yen(r.monthPersonal) })}
                      </div>
                    </div>

                    <div
                      className={cn(
                        "rounded-xl border p-2",
                        periodMode === "year" ? "border-lime-800 bg-lime-50/80" : "border-border bg-muted/30",
                      )}
                    >
                      <div className="text-[11px] font-bold text-muted-foreground">{yLabel}</div>
                      <div className="mt-0.5 text-base font-extrabold tabular-nums">{yen(r.yearTotal)}</div>
                      <div className="mt-1.5 flex h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                        {r.yearTotal > 0 && (
                          <>
                            <div className="h-full bg-[#4d7c0f]" style={{ width: `${ySharedPct}%` }} />
                            <div className="h-full bg-[#0284c7]" style={{ width: `${100 - ySharedPct}%` }} />
                          </>
                        )}
                      </div>
                      <div className="mt-1 text-[10.5px] leading-tight text-muted-foreground tabular-nums">
                        {t("rollupSplitLine", { s: yen(r.yearShared), p: yen(r.yearPersonal) })}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* 2. MISA Cashflow Bar Chart (Thu vs Chi) */}
      <figure aria-labelledby="cashflow-title" className="brutal rounded-3xl bg-card p-4">
        <h2 id="cashflow-title" className="text-sm font-extrabold">
          {t("cashflowTitle", { m: pLabel })}
        </h2>
        <div className="mt-2 grid grid-cols-3 gap-2 rounded-2xl bg-muted/40 p-2.5 text-xs">
          <div>
            <span className="block text-[10.5px] text-muted-foreground">{t("totalIncome")}</span>
            <span className="font-extrabold text-emerald-700 tabular-nums">+{yen(periodIncomeTotal)}</span>
          </div>
          <div>
            <span className="block text-[10.5px] text-muted-foreground">{t("totalExpense")}</span>
            <span className="font-extrabold text-rose-700 tabular-nums">-{yen(activeExpTotal)}</span>
          </div>
          <div>
            <span className="block text-[10.5px] text-muted-foreground">{t("netBalance")}</span>
            <span
              className={cn(
                "font-extrabold tabular-nums",
                periodIncomeTotal - activeExpTotal >= 0 ? "text-lime-900" : "text-red-700",
              )}
            >
              {periodIncomeTotal - activeExpTotal >= 0
                ? `+${yen(periodIncomeTotal - activeExpTotal)}`
                : yen(periodIncomeTotal - activeExpTotal)}
            </span>
          </div>
        </div>

        <div aria-hidden="true">
          <ChartContainer config={barConfig} className="mt-3 h-36 w-full">
            <BarChart data={trend} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={10} interval={0} />
              <Bar dataKey="income" fill="#059669" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              {selectedUserLabel ? (
                <>
                  <Bar dataKey="sharedByUser" stackId="exp" fill="#4d7c0f" radius={[0, 0, 4, 4]} isAnimationActive={false} />
                  <Bar dataKey="personal" stackId="exp" fill="#0284c7" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </>
              ) : (
                <Bar dataKey="expenseTotal" fill="#e11d48" radius={[4, 4, 0, 0]} isAnimationActive={false} />
              )}
            </BarChart>
          </ChartContainer>
        </div>
      </figure>

      {/* 3. Category Donut Chart & Table (Expense vs Income + Combined vs Personal) */}
      <figure aria-labelledby="pie-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-full border-2 border-lime-950 bg-card p-0.5 text-xs font-bold">
            <button
              type="button"
              aria-pressed={chartKind === "expense"}
              onClick={() => setChartKind("expense")}
              className={cn(
                "rounded-full px-3 py-0.5",
                chartKind === "expense" ? "bg-lime-900 text-lime-50" : "text-foreground",
              )}
            >
              {t("chartModeExpense")}
            </button>
            <button
              type="button"
              aria-pressed={chartKind === "income"}
              onClick={() => setChartKind("income")}
              className={cn(
                "rounded-full px-3 py-0.5",
                chartKind === "income" ? "bg-emerald-700 text-white" : "text-foreground",
              )}
            >
              {t("chartModeIncome")}
            </button>
          </div>

          {chartKind === "expense" && selectedUserLabel && (
            <div className="inline-flex rounded-full border border-lime-950/30 bg-card p-0.5 text-[11px] font-bold">
              <button
                type="button"
                aria-pressed={userCatMode === "combined"}
                onClick={() => setUserCatMode("combined")}
                className={cn(
                  "rounded-full px-2.5 py-0.5",
                  userCatMode === "combined" ? "bg-lime-900 text-lime-50" : "text-muted-foreground",
                )}
              >
                {t("catModeCombined")}
              </button>
              <button
                type="button"
                aria-pressed={userCatMode === "personal"}
                onClick={() => setUserCatMode("personal")}
                className={cn(
                  "rounded-full px-2.5 py-0.5",
                  userCatMode === "personal" ? "bg-lime-900 text-lime-50" : "text-muted-foreground",
                )}
              >
                {t("catModePersonalOnly")}
              </button>
            </div>
          )}
        </div>

        <h2 id="pie-title" className="mt-2 text-sm font-semibold">
          {chartKind === "income"
            ? `${t("byIncomeCategory")} · ${pLabel}`
            : selectedUserLabel
              ? `${selectedUserLabel} · ${pLabel}`
              : t("byCatMonth", { m: pLabel })}
        </h2>

        {chartKind === "expense" ? (
          <>
            <p className="text-xs text-muted-foreground">
              {activeExpByCat.length > 0
                ? t("statsSummary", {
                    t: yen(activeExpTotal),
                    c: CATEGORY_BY_ID[activeExpByCat[0].id].label,
                    p: Math.round((activeExpByCat[0].amount / activeExpTotal) * 100),
                  })
                : t(periodMode === "year" ? "noDataYear" : "noData")}
            </p>
            {activeExpByCat.length > 0 && (
              <>
                <div className="relative mx-auto mt-2 size-52" aria-hidden="true">
                  <ChartContainer config={pieConfig} className="aspect-square size-52">
                    <PieChart>
                      <Pie data={activeExpByCat} dataKey="amount" nameKey="id" innerRadius={62} outerRadius={96} strokeWidth={2} isAnimationActive={false}>
                        {activeExpByCat.map((c) => (
                          <Cell key={c.id} fill={CATEGORY_BY_ID[c.id].color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div>
                      <div className="text-lg font-bold tabular-nums">{yen(activeExpTotal)}</div>
                      <div className="text-xs text-muted-foreground">{t("totalLower")}</div>
                    </div>
                  </div>
                </div>
                <table className="mt-2 w-full text-sm">
                  <tbody className="divide-y">
                    {activeExpByCat.map((c) => (
                      <tr key={c.id}>
                        <th scope="row" className="py-2 text-left font-normal">
                          <span className="flex items-center gap-2">
                            <span className={cn("size-2.5 rounded-sm", CATEGORY_BY_ID[c.id].dot)} aria-hidden="true" />
                            {CATEGORY_BY_ID[c.id].label}
                          </span>
                        </th>
                        <td className="py-2 text-right font-medium tabular-nums">{yen(c.amount)}</td>
                        <td className="w-12 py-2 text-right tabular-nums">{Math.round((c.amount / activeExpTotal) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {byIncomeCat.length > 0
                ? t("statsSummary", {
                    t: yen(periodIncomeTotal),
                    c: INCOME_CATEGORY_BY_ID[byIncomeCat[0].id].label,
                    p: Math.round((byIncomeCat[0].amount / periodIncomeTotal) * 100),
                  })
                : t(periodMode === "year" ? "noDataYear" : "noData")}
            </p>
            {byIncomeCat.length > 0 && (
              <>
                <div className="relative mx-auto mt-2 size-52" aria-hidden="true">
                  <ChartContainer config={pieConfig} className="aspect-square size-52">
                    <PieChart>
                      <Pie data={byIncomeCat} dataKey="amount" nameKey="id" innerRadius={62} outerRadius={96} strokeWidth={2} isAnimationActive={false}>
                        {byIncomeCat.map((c) => (
                          <Cell key={c.id} fill={INCOME_CATEGORY_BY_ID[c.id].color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div>
                      <div className="text-lg font-bold text-emerald-700 tabular-nums">+{yen(periodIncomeTotal)}</div>
                      <div className="text-xs text-muted-foreground">{t("totalIncome")}</div>
                    </div>
                  </div>
                </div>
                <table className="mt-2 w-full text-sm">
                  <tbody className="divide-y">
                    {byIncomeCat.map((c) => (
                      <tr key={c.id}>
                        <th scope="row" className="py-2 text-left font-normal">
                          <span className="flex items-center gap-2">
                            <span className={cn("size-2.5 rounded-sm", INCOME_CATEGORY_BY_ID[c.id].dot)} aria-hidden="true" />
                            {INCOME_CATEGORY_BY_ID[c.id].label}
                          </span>
                        </th>
                        <td className="py-2 text-right font-medium text-emerald-700 tabular-nums">+{yen(c.amount)}</td>
                        <td className="w-12 py-2 text-right tabular-nums">{Math.round((c.amount / periodIncomeTotal) * 100)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
          </>
        )}
      </figure>

      {/* 4. Equal Split / Personal Mix Donut Card */}
      {(equalMemberShares.length > 0 || selectedUser !== "all") && (
        <figure aria-labelledby="member-compare-title" className="brutal rounded-3xl bg-card p-4">
          <h2 id="member-compare-title" className="text-sm font-semibold">
            {selectedUserLabel
              ? t("personalSummaryTitle", { u: selectedUserLabel, m: pLabel })
              : t("equalSharedCompareTitle", { m: pLabel })}
          </h2>

          {selectedUserLabel ? (
            selfGrandTotal <= 0 ? (
              <p className="mt-1 text-xs text-muted-foreground">{t("noMemberSpend")}</p>
            ) : (
              <>
                <div className="relative mx-auto mt-2 size-48" aria-hidden="true">
                  <ChartContainer config={selfMixConfig} className="aspect-square size-48">
                    <PieChart>
                      <Pie
                        data={selfMixData}
                        dataKey="amount"
                        nameKey="id"
                        innerRadius={56}
                        outerRadius={86}
                        strokeWidth={2}
                        isAnimationActive={false}
                      >
                        {selfMixData.map((d) => (
                          <Cell key={d.id} fill={d.color} />
                        ))}
                      </Pie>
                    </PieChart>
                  </ChartContainer>
                  <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                    <div>
                      <div className="text-base font-extrabold text-lime-950 tabular-nums">{yen(selfGrandTotal)}</div>
                      <div className="text-[11px] text-muted-foreground">
                        {t("grandTotalSelfLabel", { u: selectedUserLabel })}
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-2 space-y-1.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="size-2.5 rounded-sm bg-[#0284c7]" aria-hidden="true" />
                      {t("personalOnlyLabel")}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {yen(total)} ({personalPctOfSelf}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="flex items-center gap-2 font-medium">
                      <span className="size-2.5 rounded-sm bg-[#4d7c0f]" aria-hidden="true" />
                      {t("equalShareInShared", { p: splitPctEach })}
                    </span>
                    <span className="font-semibold tabular-nums">
                      {yen(userSharedPeriodAmount)} ({sharedPctOfSelf}%)
                    </span>
                  </div>
                  <div className="flex items-center justify-between border-t pt-1.5 text-sm font-extrabold text-lime-950">
                    <span>{t("grandTotalSelfLabel", { u: selectedUserLabel })}</span>
                    <span className="tabular-nums">{yen(selfGrandTotal)}</span>
                  </div>
                  {sharedPeriodTotal > 0 && (
                    <p className="pt-1 text-[11px] text-muted-foreground">
                      {t("inEqualSharedNote", {
                        sTotal: yen(sharedPeriodTotal),
                        u: selectedUserLabel,
                        uShared: yen(userSharedPeriodAmount),
                        sPct: splitPctEach,
                      })}
                    </p>
                  )}
                </div>
              </>
            )
          ) : sharedPeriodTotal <= 0 ? (
            <p className="mt-1 text-xs text-muted-foreground">{t("noMemberSpend")}</p>
          ) : (
            <>
              <div className="relative mx-auto mt-2 size-48" aria-hidden="true">
                <ChartContainer config={memberPieConfig} className="aspect-square size-48">
                  <PieChart>
                    <Pie
                      data={equalMemberShares.filter((m) => m.amount > 0)}
                      dataKey="amount"
                      nameKey="id"
                      innerRadius={56}
                      outerRadius={86}
                      strokeWidth={2}
                      isAnimationActive={false}
                    >
                      {equalMemberShares
                        .filter((m) => m.amount > 0)
                        .map((m) => (
                          <Cell key={m.id} fill={m.color} />
                        ))}
                    </Pie>
                  </PieChart>
                </ChartContainer>
                <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
                  <div>
                    <div className="text-base font-bold tabular-nums">{yen(sharedPeriodTotal)}</div>
                    <div className="text-[11px] text-muted-foreground">{t("userCommon")}</div>
                  </div>
                </div>
              </div>
              <ul className="mt-2 divide-y text-sm">
                {equalMemberShares.map((m) => (
                  <li key={m.id} className="flex items-center justify-between py-1.5">
                    <span className="flex min-w-0 items-center gap-2">
                      <span
                        className="size-2.5 shrink-0 rounded-sm"
                        style={{ backgroundColor: m.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate font-medium">{m.label}</span>
                    </span>
                    <span className="shrink-0 tabular-nums">
                      <span className="font-semibold">{yen(m.amount)}</span>{" "}
                      <span className="text-xs text-muted-foreground">({m.pct}%)</span>
                    </span>
                  </li>
                ))}
              </ul>
            </>
          )}
        </figure>
      )}
    </div>
  );
}

/* ======================= Editor (scan / manual / edit — Expense, Income, Transfer) ======================= */

function ExpenseEditor({
  open,
  mode,
  defaultTxType,
  presetDate,
  initial,
  history,
  wallets,
  defaultScope,
  defaultUserName,
  splitMembers,
  ocrLang,
  ai,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  mode: "scan" | "manual" | "edit";
  defaultTxType: TransactionType;
  presetDate?: string;
  initial?: Expense;
  history: Expense[];
  wallets: Wallet[];
  defaultScope: ExpenseScope;
  defaultUserName: string;
  splitMembers: string[];
  ocrLang: OcrLang;
  ai: { apiKey: string; model: string } | null;
  onClose: () => void;
  onSave: (e: Expense) => void;
  onDelete: (id: string) => void;
}) {
  const confirm = useConfirm();
  const [step, setStep] = useState<"camera" | "form">(mode === "scan" ? "camera" : "form");
  const [txType, setTxType] = useState<TransactionType>(initial?.type ?? defaultTxType);
  const [photo, setPhoto] = useState<string | undefined>(initial?.photo);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [date, setDate] = useState(initial?.date ?? presetDate ?? todayISO());
  const [category, setCategory] = useState<CategoryId | null>(initial?.category ?? null);
  const [incomeCategory, setIncomeCategory] = useState<IncomeCategoryId>(initial?.incomeCategory ?? "salary");
  const [userPicked, setUserPicked] = useState(!!initial);
  const [scope, setScope] = useState<ExpenseScope>(
    initial ? (initial.scope === "personal" ? "personal" : "shared") : defaultScope,
  );
  const [uploader, setUploader] = useState(initial ? (initial.userName ?? defaultUserName) : defaultUserName);

  const formOwner = scope === "personal" && uploader.trim() ? uploader.trim() : SHARED_WALLET_OWNER;
  const fullWallets = useMemo(
    () =>
      ensureOwnerWallets(
        wallets,
        uploader.trim() && !splitMembers.some((m) => m.toLowerCase() === uploader.trim().toLowerCase())
          ? [...splitMembers, uploader.trim()]
          : splitMembers,
      ),
    [wallets, splitMembers, uploader],
  );
  const ownerWallets = useMemo(() => walletsForOwner(fullWallets, formOwner), [fullWallets, formOwner]);

  const walletGroups = useMemo(() => {
    const groups: { key: string; label: string; list: Wallet[] }[] = [
      {
        key: SHARED_WALLET_OWNER,
        label: t("walletGroupShared"),
        list: walletsForOwner(fullWallets, SHARED_WALLET_OWNER),
      },
    ];
    const memberNames = Array.from(
      new Set([
        ...splitMembers,
        ...(uploader.trim() && walletOwnerKey(uploader) !== SHARED_WALLET_OWNER ? [uploader.trim()] : []),
      ]),
    );
    for (const u of memberNames) {
      const list = walletsForOwner(fullWallets, u);
      if (list.length > 0) {
        groups.push({ key: walletOwnerKey(u), label: t("walletGroupMember", { u }), list });
      }
    }
    return groups;
  }, [fullWallets, splitMembers, uploader]);

  const [walletId, setWalletId] = useState<string>(() => {
    if (initial) return resolveExpenseWalletId(initial, fullWallets);
    const initOwner = defaultScope === "personal" && defaultUserName.trim() ? defaultUserName.trim() : SHARED_WALLET_OWNER;
    return resolveWalletIdForOwner("cash", initOwner, fullWallets);
  });
  const [toWalletId, setToWalletId] = useState<string>(() => {
    if (initial?.toWalletId) return initial.toWalletId;
    const initOwner = defaultScope === "personal" && defaultUserName.trim() ? defaultUserName.trim() : SHARED_WALLET_OWNER;
    const initList = walletsForOwner(fullWallets, initOwner);
    return initList[1]?.id ?? fullWallets.find((w) => w.id !== initList[0]?.id)?.id ?? "card";
  });
  const [note, setNote] = useState(initial?.note ?? "");
  const [error, setError] = useState<string | null>(null);

  // Whenever `formOwner` changes on non-transfer forms (e.g. toggling Chung <-> Chi riêng or switching Anh bé <-> Em bé),
  // automatically remap `walletId` into that owner's matching wallet!
  useEffect(() => {
    if (txType === "transfer") return;
    setWalletId((prev) => resolveWalletIdForOwner(prev, formOwner, fullWallets));
  }, [formOwner, fullWallets, txType]);

  type Ocr =
    | { status: "idle" }
    | { status: "working"; p: OcrProgress }
    | { status: "ai" }
    | {
        status: "done";
        filled: string[];
        text: string;
        currency?: ReceiptCurrency;
        ids: string[];
        remembered: boolean;
        by: "ai" | "device";
        fallback?: string;
        notReceipt?: boolean;
      }
    | { status: "failed"; offline: boolean };
  const [ocr, setOcr] = useState<Ocr>({ status: "idle" });
  const [ocrSource, setOcrSource] = useState<string | null>(null);
  const [autoFilled, setAutoFilled] = useState<Set<string>>(new Set());
  const [aiFallbackNote, setAiFallbackNote] = useState<string | null>(null);

  const others = useMemo(() => history.filter((h) => h.id !== initial?.id), [history, initial]);
  const suggestion = useMemo(() => suggestCategory(merchant, others), [merchant, others]);
  useEffect(() => {
    if (!userPicked && txType === "expense") setCategory(suggestion?.category ?? null);
  }, [suggestion, userPicked, txType]);

  const runAi = async (src: string, cfg: { apiKey: string; model: string }) => {
    setOcr({ status: "ai" });
    const r = await readReceiptAI(src, { apiKey: cfg.apiKey, model: cfg.model, lang: getLang() });
    const filled: string[] = [];
    if (r.amount) {
      setAmount(String(r.amount));
      filled.push("amount");
    }
    const known = recallShop(r.ids);
    const shop = known ?? r.merchant ?? undefined;
    if (shop) {
      setMerchant(shop);
      filled.push("merchant");
    }
    if (r.date) {
      setDate(r.date);
      filled.push("date");
    }
    const nextNote = r.note || r.items.slice(0, 4).map((i) => i.name).join(", ");
    if (nextNote) {
      setNote((n) => n || nextNote);
      filled.push("note");
    }
    if (r.isReceipt) {
      const past = shop ? suggestCategory(shop, others) : null;
      setCategory(past?.reason === "history" ? past.category : r.category);
      setUserPicked(true);
      if (past?.reason !== "history") filled.push("category");
      if (r.payment) {
        setWalletId(resolveWalletIdForOwner(r.payment, formOwner, fullWallets));
        filled.push("payment");
      }
    }
    setAutoFilled(new Set(filled));
    setOcr({
      status: "done",
      filled,
      text: "",
      currency: r.currency ?? undefined,
      ids: r.ids,
      remembered: !!known,
      by: "ai",
      notReceipt: !r.isReceipt,
    });
  };

  const runOcr = async (src: string) => {
    setOcrSource(src);
    let fallback: string | undefined;
    if (ai) {
      try {
        await runAi(src, ai);
        return;
      } catch (e) {
        fallback = t(`aiErr_${e instanceof AiError ? e.code : "failed"}` as TKey);
      }
    }
    setAiFallbackNote(fallback ?? null);
    setOcr({ status: "working", p: { stage: "download", progress: 0 } });
    try {
      const g = await readReceipt(src, ocrLang, (p) => setOcr({ status: "working", p }));
      const filled: string[] = [];
      if (g.amount) {
        const cur = getCurrency();
        setAmount(String(cur === "USD" || g.currency === "USD" ? g.amount : Math.round(g.amount)));
        filled.push("amount");
      }
      const known = recallShop(g.ids);
      const shop = known ?? g.merchant;
      if (shop) {
        setMerchant(shop);
        filled.push("merchant");
      }
      if (g.date) {
        setDate(g.date);
        filled.push("date");
      }
      if (g.items.length) {
        const sep = /[\u3040-\u30ff\u3400-\u9fff]/.test(g.items.join("")) ? "、" : ", ";
        setNote((n) => n || g.items.slice(0, 4).join(sep) + (g.items.length > 4 ? "…" : ""));
        filled.push("note");
      }
      setAutoFilled(new Set(filled));
      setOcr({
        status: "done",
        filled,
        text: g.text,
        currency: g.currency,
        ids: g.ids ?? [],
        remembered: !!known,
        by: "device",
        fallback,
      });
    } catch {
      setOcr({ status: "failed", offline: typeof navigator !== "undefined" && navigator.onLine === false });
    }
  };

  const shrinkPhoto = (dataUrl: string) =>
    new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.getElementById("receipt-resize") as HTMLCanvasElement | null;
        if (!canvas) return resolve(dataUrl);
        const scale = Math.min(1, 720 / Math.max(img.width, img.height));
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(dataUrl);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL("image/jpeg", 0.6));
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });

  const onPickFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      const original = reader.result;
      setPhoto(await shrinkPhoto(original));
      setTxType("expense");
      setStep("form");
      void runOcr(original);
    };
    reader.readAsDataURL(file);
  };

  const touched = (k: string) => setAutoFilled((f) => (f.has(k) ? new Set([...f].filter((x) => x !== k)) : f));
  const tag = (k: string) =>
    autoFilled.has(k) ? (
      <span className="ml-1 rounded-full bg-lime-200 px-1.5 py-0.5 text-[10px] font-bold text-lime-900">
        {t("fromReceipt")}
      </span>
    ) : null;

  const parsedNum = parseAmountInput(amount);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = parseAmountInput(amount);
    if (!n || n <= 0) return setError(t("errAmount"));

    const pickedWallet = fullWallets.find((w) => w.id === walletId);
    const payFallback: Payment =
      pickedWallet?.paymentSlot ??
      ((["cash", "card", "ic", "qr"] as Payment[]).includes(walletId as Payment) ? (walletId as Payment) : "cash");

    if (txType === "transfer") {
      if (walletId === toWalletId) return setError(t("errSameWallet"));
      onSave({
        id: initial?.id ?? newId(),
        date,
        merchant: merchant.trim() || t("transferTitleDefault"),
        amount: n,
        type: "transfer",
        category: "other",
        payment: payFallback,
        walletId,
        toWalletId,
        note: note.trim(),
        source: "manual",
        scope: "shared",
      });
      return;
    }

    const defaultTitle =
      txType === "income" ? INCOME_CATEGORY_BY_ID[incomeCategory]?.label ?? t("txIncome") : "";
    const finalMerchant = merchant.trim() || defaultTitle;
    if (!finalMerchant) return setError(t("errMerchant"));
    if (txType === "expense" && !category) return setError(t("errCategory"));

    const cleanUploader = uploader.trim().slice(0, 40);
    if (scope === "personal" && !cleanUploader) return setError(t("errPersonalUser"));
    if (ocr.status === "done") rememberShop(ocr.ids, finalMerchant);

    onSave({
      id: initial?.id ?? newId(),
      date,
      merchant: finalMerchant,
      amount: n,
      type: txType,
      category: txType === "expense" ? category! : "other",
      incomeCategory: txType === "income" ? incomeCategory : undefined,
      payment: payFallback,
      walletId,
      note: note.trim(),
      source: photo || initial?.source === "receipt" ? "receipt" : "manual",
      scope,
      userName: scope === "personal" ? cleanUploader : undefined,
      photo,
    });
  };

  const title = mode === "edit" ? t("titleDetail") : step === "camera" ? t("scan") : t("titleAdd");

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-md overflow-y-auto rounded-t-2xl">
        <canvas id="receipt-resize" className="hidden" aria-hidden="true" />
        <SheetHeader className="pb-0">
          <SheetTitle>{title}</SheetTitle>
          <SheetDescription className="sr-only">
            {step === "camera" ? t("descCamera") : t("descForm")}
          </SheetDescription>
        </SheetHeader>

        {step === "camera" ? (
          <div className="space-y-3 px-4 pb-6">
            <div className="flex items-end gap-2">
              <ReceiptBuddy className="h-20 w-16 shrink-0" />
              <p className="brutal-sm relative mb-4 rounded-2xl rounded-bl-sm bg-yellow-100 px-3 py-2 text-sm font-medium text-yellow-950">
                {t("cameraTip")}
              </p>
            </div>
            <label className="brutal flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-lime-400 px-4 py-3 text-base font-extrabold text-lime-950 focus-within:ring-2 focus-within:ring-lime-900 focus-within:ring-offset-2 active:translate-x-0.5 active:translate-y-0.5">
              <Camera className="size-5" aria-hidden="true" />
              {t("openCamera")}
              <input type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPickFile} />
            </label>
            <label className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border-2 border-lime-950 bg-card px-4 py-3 text-sm font-bold focus-within:ring-2 focus-within:ring-lime-900 focus-within:ring-offset-2">
              <ImageIcon className="size-5" aria-hidden="true" />
              {t("orInline")}
              <input type="file" accept="image/*" className="sr-only" onChange={onPickFile} />
            </label>
            <Button variant="outline" className="w-full" onClick={() => setStep("form")}>
              {t("skipPhoto")}
            </Button>
          </div>
        ) : (
          <form onSubmit={submit} className="space-y-4 px-4 pb-6" noValidate>
            {/* Transaction Type Selector: Chi tiền | Thu tiền | Chuyển ví */}
            <div className="grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-lime-950 bg-lime-950 p-1 text-lime-50">
              {(
                [
                  { id: "expense", label: t("txExpense") },
                  { id: "income", label: t("txIncome") },
                  { id: "transfer", label: t("txTransfer") },
                ] as const
              ).map((item) => {
                const active = txType === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setTxType(item.id);
                      setError(null);
                    }}
                    className={cn(
                      "rounded-xl py-1.5 text-xs font-extrabold transition-colors",
                      active ? "bg-lime-300 text-lime-950" : "text-lime-100/80 hover:text-lime-50",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>

            {photo && txType === "expense" && (
              <div className="flex items-center gap-3 rounded-xl border p-2">
                <img src={photo} alt={t("photoAlt")} className="h-20 w-16 rounded-md object-cover" />
                <div className="min-w-0 flex-1 text-xs" aria-live="polite">
                  {ocr.status === "ai" ? (
                    <>
                      <p className="flex items-center gap-1 font-semibold">
                        <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
                        {t("aiReading")}
                      </p>
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-lime-950 bg-lime-50" aria-hidden="true">
                        <div className="h-full w-1/3 animate-pulse bg-lime-600" />
                      </div>
                    </>
                  ) : ocr.status === "working" ? (
                    <>
                      <p className="font-semibold">
                        {ocr.p.stage === "download"
                          ? t("ocrPreparing")
                          : t(ocr.p.stage === "retry" ? "ocrRetrying" : "ocrReading", { p: Math.round(ocr.p.progress * 100) })}
                      </p>
                    </>
                  ) : ocr.status === "done" ? (
                    ocr.notReceipt ? (
                      <p className="flex gap-1 font-medium text-amber-800">
                        <Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                        {t("aiNotReceipt")}
                      </p>
                    ) : ocr.filled.includes("amount") ? (
                      <p className="flex gap-1 font-medium">
                        <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                        {t(ocr.by === "ai" ? "aiDone" : "ocrDone")}
                      </p>
                    ) : (
                      <p className="flex gap-1 font-medium">{t("ocrNoTotal")}</p>
                    )
                  ) : ocr.status === "failed" ? (
                    <>
                      <p className="font-medium text-red-800">
                        {ocr.offline ? t("ocrOffline") : t("ocrFailed")} {t("fillByPhoto")}
                      </p>
                      {ocrSource && (
                        <button type="button" className="mt-1 font-semibold text-primary underline" onClick={() => void runOcr(ocrSource)}>
                          {t("retry")}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="font-medium">{t("photoAttached")}</p>
                  )}
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setStep("camera")}>
                  {t("retake")}
                </Button>
              </div>
            )}

            {/* Scope Selector for Expense & Income: Khoản chung (50/50 auto-split) vs Chi riêng */}
            {txType !== "transfer" && (
              <fieldset className="space-y-2 rounded-2xl border-2 border-lime-950/20 bg-lime-50/70 p-2.5">
                <legend className="px-1 text-xs font-bold text-lime-950">{t("scopeLegend")}</legend>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    aria-pressed={scope === "shared"}
                    onClick={() => {
                      setScope("shared");
                      setError(null);
                    }}
                    className={cn(
                      "flex flex-col items-start rounded-xl border-2 p-2.5 text-left transition-all",
                      scope === "shared"
                        ? "brutal-sm border-lime-950 bg-lime-300 text-lime-950"
                        : "border-border bg-card text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-extrabold">
                      <Users className="size-3.5 shrink-0" aria-hidden="true" />
                      {t("scopeShared")}
                    </span>
                    <span className="mt-0.5 text-[11px] opacity-80">
                      {splitMembers.length >= 2
                        ? t("autoSplitSub", {
                            n: splitMembers.length,
                            p: Math.round((1000 / splitMembers.length)) / 10,
                          })
                        : t("scopeSharedSub")}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={scope === "personal"}
                    onClick={() => {
                      setScope("personal");
                      if (!uploader.trim() && splitMembers[0]) setUploader(splitMembers[0]);
                      setError(null);
                    }}
                    className={cn(
                      "flex flex-col items-start rounded-xl border-2 p-2.5 text-left transition-all",
                      scope === "personal"
                        ? "brutal-sm border-sky-950 bg-sky-200 text-sky-950"
                        : "border-border bg-card text-foreground",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-xs font-extrabold">
                      <UserIcon className="size-3.5 shrink-0" aria-hidden="true" />
                      {t("scopePersonal")}
                    </span>
                    <span className="mt-0.5 text-[11px] opacity-80">{t("scopePersonalSub")}</span>
                  </button>
                </div>

                {/* Live 50/50 split preview when Khoản chung is active! */}
                {scope === "shared" && txType === "expense" && splitMembers.length >= 2 && parsedNum > 0 && (
                  <p className="rounded-xl bg-lime-200/80 px-2.5 py-1.5 text-xs font-bold text-lime-950 tabular-nums">
                    {t("autoSplitPreview", {
                      n: splitMembers.length,
                      detail: splitMembers
                        .map((u, i) => `${u} ${yen(splitShare(parsedNum, i, splitMembers.length))}`)
                        .join(" · "),
                    })}
                  </p>
                )}

                {scope === "personal" && (
                  <div className="space-y-1.5 pt-1">
                    <Label htmlFor="uploader" className="text-xs font-semibold">
                      {t("paidBy")}
                    </Label>
                    {splitMembers.length > 0 && (
                      <div className="flex flex-wrap gap-1.5">
                        {splitMembers.map((u) => {
                          const active = uploader.trim().toLowerCase() === u.toLowerCase();
                          return (
                            <button
                              key={u}
                              type="button"
                              aria-pressed={active}
                              onClick={() => {
                                setUploader(u);
                                setError(null);
                              }}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-bold transition-colors",
                                active
                                  ? "border-lime-950 bg-lime-900 text-lime-50"
                                  : "border-lime-950/30 bg-card text-foreground hover:border-lime-950",
                              )}
                            >
                              <UserIcon className="size-3" aria-hidden="true" />
                              {u}
                            </button>
                          );
                        })}
                      </div>
                    )}
                    <Input
                      id="uploader"
                      value={uploader}
                      onChange={(e) => {
                        setUploader(e.target.value);
                        setError(null);
                      }}
                      placeholder={t("paidByPh")}
                      className="bg-card"
                    />
                  </div>
                )}
              </fieldset>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="amt">
                {t("amount", { sym: CURRENCY_SYMBOL[getCurrency()] })}
                {tag("amount")}
              </Label>
              <Input
                id="amt"
                inputMode={getCurrency() === "USD" ? "decimal" : "numeric"}
                autoFocus={!initial}
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  touched("amount");
                }}
                placeholder="0"
                className="h-12 text-2xl font-bold tabular-nums"
              />
            </div>

            {txType === "transfer" ? (
              <div className="grid grid-cols-2 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs">{t("fromWallet")}</Label>
                  <select
                    value={walletId}
                    onChange={(e) => setWalletId(e.target.value)}
                    className="flex h-10 w-full rounded-xl border bg-card px-2 text-xs font-medium"
                  >
                    {walletGroups.map((g) => (
                      <optgroup key={g.key} label={g.label}>
                        {g.list.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs">{t("toWallet")}</Label>
                  <select
                    value={toWalletId}
                    onChange={(e) => setToWalletId(e.target.value)}
                    className="flex h-10 w-full rounded-xl border bg-card px-2 text-xs font-medium"
                  >
                    {walletGroups.map((g) => (
                      <optgroup key={g.key} label={g.label}>
                        {g.list.map((w) => (
                          <option key={w.id} value={w.id}>
                            {w.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1.5">
                  <Label htmlFor="mer">
                    {txType === "income" ? t("incomeSource") : t("merchant")}
                    {tag("merchant")}
                  </Label>
                  <Input
                    id="mer"
                    value={merchant}
                    onChange={(e) => {
                      setMerchant(e.target.value);
                      touched("merchant");
                    }}
                    placeholder={txType === "income" ? t("incomeSourcePh") : t("merchantPh")}
                  />
                </div>

                {txType === "expense" ? (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">
                      {t("category")}
                      {autoFilled.has("category") && (
                        <span className="ml-1 rounded-full bg-lime-200 px-1.5 py-0.5 text-[10px] font-bold text-lime-900">
                          {t("aiPicked")}
                        </span>
                      )}
                    </legend>
                    <div className="grid grid-cols-5 gap-1.5">
                      {CATEGORIES.map((c) => {
                        const on = category === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => {
                              setCategory(c.id);
                              setUserPicked(true);
                              touched("category");
                            }}
                            className={cn(
                              "flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[10.5px] leading-tight",
                              on ? "border-primary bg-primary/10 font-semibold ring-1 ring-primary" : "bg-card",
                            )}
                          >
                            <span className={cn("grid size-9 place-items-center rounded-full", c.chip, on && "brutal-sm")}>
                              <CategoryBuddy id={c.id} className="size-7" />
                            </span>
                            <span className="line-clamp-2 text-center">{c.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                ) : (
                  <fieldset className="space-y-1.5">
                    <legend className="text-sm font-medium">{t("category")}</legend>
                    <div className="grid grid-cols-4 gap-1.5">
                      {INCOME_CATEGORIES.map((c) => {
                        const Icon = c.icon;
                        const on = incomeCategory === c.id;
                        return (
                          <button
                            key={c.id}
                            type="button"
                            aria-pressed={on}
                            onClick={() => setIncomeCategory(c.id)}
                            className={cn(
                              "flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] leading-tight",
                              on ? "border-emerald-700 bg-emerald-50 font-bold ring-1 ring-emerald-700" : "bg-card",
                            )}
                          >
                            <span className={cn("grid size-8 place-items-center rounded-full", c.chip)}>
                              <Icon className="size-4" aria-hidden="true" />
                            </span>
                            <span className="line-clamp-2 text-center">{c.label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>
                )}
              </>
            )}

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="date">
                  {t("date")}
                  {tag("date")}
                </Label>
                <Input
                  id="date"
                  type="date"
                  value={date}
                  max="2100-12-31"
                  onChange={(e) => {
                    if (e.target.value) {
                      setDate(e.target.value);
                      touched("date");
                    }
                  }}
                />
              </div>
              {txType !== "transfer" && (
                <div className="space-y-1.5">
                  <Label htmlFor="tx-wallet">
                    {t("walletLabel")}
                    {tag("payment")}
                  </Label>
                  <select
                    id="tx-wallet"
                    value={walletId}
                    onChange={(e) => {
                      setWalletId(e.target.value);
                      touched("payment");
                    }}
                    className="flex h-9 w-full rounded-md border bg-card px-2.5 text-xs font-medium"
                  >
                    {ownerWallets.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note">
                {t("note")}
                {tag("note")}
              </Label>
              <Textarea
                id="note"
                rows={2}
                value={note}
                onChange={(e) => {
                  setNote(e.target.value);
                  touched("note");
                }}
                placeholder={t("notePh")}
              />
            </div>

            {error && (
              <p role="alert" className="text-sm font-medium text-red-700">
                {error}
              </p>
            )}

            <Button type="submit" className="h-11 w-full text-base">
              {t("save")}
            </Button>
            {mode === "edit" && initial && (
              <Button
                type="button"
                variant="ghost"
                className="w-full text-red-700"
                onClick={async () => {
                  if (
                    await confirm({
                      title: t("deleteQ"),
                      description: `${initial.merchant} · ${yen(initial.amount)}`,
                      confirmLabel: t("delete"),
                      cancelLabel: t("cancel"),
                      destructive: true,
                    })
                  ) {
                    onDelete(initial.id);
                  }
                }}
              >
                <Trash2 className="size-4" aria-hidden="true" /> {t("deleteExpense")}
              </Button>
            )}
          </form>
        )}
      </SheetContent>
    </Sheet>
  );
}

/* ======================= Storage note ======================= */

function StorageNote() {
  return (
    <details className="mt-8 text-xs text-muted-foreground">
      <summary className="cursor-pointer">{t("storageSummary")}</summary>
      <p className="mt-1">{t("storageBody")}</p>
    </details>
  );
}

/* ======================= Settings ======================= */

function Choice<T extends string>({
  legend,
  hint,
  value,
  options,
  onChange,
}: {
  legend: string;
  hint?: string;
  value: T;
  options: { id: T; label: string; sub?: string }[];
  onChange: (v: T) => void;
}) {
  return (
    <fieldset className="space-y-1.5">
      <legend className="text-sm font-semibold">{legend}</legend>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
      <div className="grid grid-cols-2 gap-2">
        {options.map((o) => (
          <button
            key={o.id}
            type="button"
            aria-pressed={value === o.id}
            onClick={() => onChange(o.id)}
            className={cn(
              "rounded-2xl border-2 px-3 py-2 text-left text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              value === o.id ? "brutal-sm border-lime-950 bg-lime-300 font-bold text-lime-950" : "border-border bg-card",
            )}
          >
            {o.label}
            {o.sub && <span className="block text-[11px] font-normal opacity-80">{o.sub}</span>}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function SettingsSheet({
  open,
  onOpenChange,
  settings,
  onChange,
  onCommitMyName,
  splitMembers,
  onAddMember,
  onRemoveMember,
  roomMembers,
  onAssignUnassigned,
  roomGeminiKey,
  activeRoom,
  expenses,
  budgets,
  wallets,
  recurring,
  onExportCsv,
  onSyncNow,
  onImport,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onCommitMyName: (name: string) => Promise<void>;
  splitMembers: string[];
  onAddMember: (name: string) => Promise<void>;
  onRemoveMember: (member: string) => Promise<void>;
  roomMembers: string[];
  onAssignUnassigned: (targetUser: string) => Promise<void>;
  roomGeminiKey: string;
  activeRoom?: string;
  expenses: Expense[];
  budgets: Budgets;
  wallets: Wallet[];
  recurring: RecurringRule[];
  onExportCsv: () => void;
  onSyncNow: (cfg: SyncConfig) => Promise<void>;
  onImport: (data: {
    expenses: Expense[];
    budgets: Budgets;
    wallets?: Wallet[];
    recurring?: RecurringRule[];
  }) => void;
}) {
  const [newMember, setNewMember] = useState("");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-md overflow-y-auto rounded-t-2xl">
        <SheetHeader className="pb-0">
          <SheetTitle className="flex items-center gap-2">
            <SettingsIcon className="size-5" aria-hidden="true" />
            {t("settings")}
          </SheetTitle>
          <SheetDescription className="sr-only">{t("language")}</SheetDescription>
        </SheetHeader>
        <div className="space-y-5 px-4 pb-6">
          {/* Member Management Card (works both Offline & in Shared Room!) */}
          <div className="space-y-2.5 rounded-2xl border-2 border-lime-950 bg-lime-100/80 p-3">
            <div>
              <p className="text-sm font-extrabold text-lime-950">{t("membersSectionTitle")}</p>
              <p className="text-xs text-lime-900/80">{t("membersSectionHint")}</p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {splitMembers.map((m) => (
                <span
                  key={m}
                  className="inline-flex items-center gap-1 rounded-full border border-lime-900/40 bg-card py-0.5 pr-1 pl-2.5 text-xs font-bold text-lime-950"
                >
                  <span>{m}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${m}`}
                    onClick={() => void onRemoveMember(m)}
                    className="grid size-4 place-items-center rounded-full hover:bg-lime-200"
                  >
                    <X className="size-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
            <form
              className="flex gap-1.5"
              onSubmit={(ev) => {
                ev.preventDefault();
                if (!newMember.trim()) return;
                void onAddMember(newMember);
                setNewMember("");
              }}
            >
              <Input
                value={newMember}
                onChange={(e) => setNewMember(e.target.value)}
                placeholder={t("addMemberPh")}
                className="h-9 bg-card"
              />
              <Button type="submit" size="sm" className="h-9 shrink-0">
                {t("addMemberBtn")}
              </Button>
            </form>
          </div>

          <AiSettings
            settings={settings}
            onChange={onChange}
            roomGeminiKey={roomGeminiKey}
            activeRoom={activeRoom}
          />
          <SyncSettings
            settings={settings}
            onChange={onChange}
            onCommitMyName={onCommitMyName}
            roomMembers={roomMembers}
            onRemoveRoomMember={onRemoveMember}
            onAssignUnassigned={onAssignUnassigned}
            expenses={expenses}
            budgets={budgets}
            wallets={wallets}
            recurring={recurring}
            onSyncNow={onSyncNow}
          />
          <Choice<Lang>
            legend={t("language")}
            value={settings.lang}
            options={(["vi", "ja", "en"] as Lang[]).map((id) => ({ id, label: LANG_NAMES[id] }))}
            onChange={(lang) => onChange({ lang })}
          />
          <Choice<Currency>
            legend={t("currency")}
            hint={t("currencyHint")}
            value={settings.currency}
            options={[
              { id: "JPY", label: "¥ JPY" },
              { id: "VND", label: "₫ VND" },
              { id: "USD", label: "$ USD" },
            ]}
            onChange={(currency) => onChange({ currency })}
          />
          <Choice<OcrLang>
            legend={t("receiptLang")}
            hint={t("receiptLangHint")}
            value={settings.ocrLang}
            options={[
              { id: "auto", label: t("ocrAuto"), sub: t("ocrAutoHint") },
              { id: "jpn", label: t("ocrJpn"), sub: "日本語" },
              { id: "vie", label: t("ocrVie"), sub: "Tiếng Việt" },
              { id: "eng", label: t("ocrEng"), sub: "English" },
            ]}
            onChange={(ocrLang) => onChange({ ocrLang })}
          />
          <BackupSettings
            expenses={expenses}
            budgets={budgets}
            wallets={wallets}
            recurring={recurring}
            onExportCsv={onExportCsv}
            onImport={onImport}
          />
          <Button className="h-11 w-full" onClick={() => onOpenChange(false)}>
            {t("close")}
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function AiSettings({
  settings,
  onChange,
  roomGeminiKey,
  activeRoom,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  roomGeminiKey: string;
  activeRoom?: string;
}) {
  const [test, setTest] = useState<{ state: "idle" | "busy" | "ok" | "nokey" | "fail"; reason?: string; model?: string }>({ state: "idle" });
  const effectiveKey = settings.aiKey.trim() || roomGeminiKey.trim();
  const usingRoomKey = !settings.aiKey.trim() && !!roomGeminiKey.trim();
  const runTest = async () => {
    if (!effectiveKey) {
      setTest({ state: "nokey" });
      return;
    }
    setTest({ state: "busy" });
    try {
      const r = await checkGeminiKey(effectiveKey, settings.aiModel);
      setTest({ state: "ok", model: r.model });
    } catch (e) {
      setTest({ state: "fail", reason: t(`aiErr_${e instanceof AiError ? e.code : "failed"}` as TKey) });
    }
  };
  return (
    <div className="space-y-3 rounded-2xl border-2 border-lime-950 bg-lime-50 p-3">
      <Choice<"on" | "off">
        legend={t("aiSection")}
        hint={t("aiHintDirect")}
        value={settings.aiOn ? "on" : "off"}
        options={[
          { id: "on", label: t("aiOn"), sub: t("aiOnSub") },
          { id: "off", label: t("aiOff"), sub: t("aiOffSub") },
        ]}
        onChange={(v) => onChange({ aiOn: v === "on" })}
      />
      {settings.aiOn && (
        <>
          {usingRoomKey && activeRoom && (
            <p className="flex items-center gap-1.5 rounded-xl border border-lime-700 bg-lime-200/70 px-2.5 py-2 text-xs font-semibold text-lime-950">
              <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("aiRoomKeyActive", { r: activeRoom })}</span>
            </p>
          )}
          <div className="space-y-1.5 rounded-xl border bg-card p-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="ai-key">{t("aiKey")}</Label>
              <a
                href="https://aistudio.google.com/apikey"
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 text-xs font-semibold text-lime-800 underline underline-offset-2 hover:text-lime-950"
              >
                {t("aiGetKey")}
                <ExternalLink className="size-3" aria-hidden="true" />
              </a>
            </div>
            <Input
              id="ai-key"
              type="password"
              autoCapitalize="off"
              autoCorrect="off"
              autoComplete="off"
              spellCheck={false}
              placeholder={usingRoomKey ? "•••••••••••••••• (đã có từ phòng chung)" : t("aiKeyPh")}
              value={settings.aiKey}
              onChange={(e) => {
                onChange({ aiKey: e.target.value });
                setTest({ state: "idle" });
              }}
            />
            <p className="text-xs text-muted-foreground">
              {activeRoom ? t("aiShareKeyHint") : t("aiKeyHint")}
            </p>
          </div>
          <details className="rounded-xl border bg-card p-2" open={settings.aiModel ? true : undefined}>
            <summary className="cursor-pointer text-sm font-medium">{t("aiAdvanced")}</summary>
            <div className="mt-2 space-y-1">
              <Label htmlFor="ai-model">{t("aiModel")}</Label>
              <Input
                id="ai-model"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder={DEFAULT_GEMINI_MODELS}
                value={settings.aiModel}
                onChange={(e) => {
                  onChange({ aiModel: e.target.value });
                  setTest({ state: "idle" });
                }}
              />
              <p className="text-xs text-muted-foreground">{t("aiModelHint")}</p>
            </div>
          </details>
          <Button type="button" variant="outline" className="w-full bg-card" disabled={test.state === "busy"} onClick={() => void runTest()}>
            {test.state === "busy" ? t("aiTesting") : t("aiTest")}
          </Button>
          {test.state !== "idle" && test.state !== "busy" && (
            <p role="status" className={cn("text-xs font-medium", test.state === "ok" ? "text-lime-800" : "text-amber-800")}>
              {test.state === "ok"
                ? t("aiTestOk", { m: test.model ?? "" })
                : test.state === "nokey"
                  ? t("aiTestNoKey")
                  : t("aiTestFail", { r: test.reason ?? "" })}
            </p>
          )}
        </>
      )}
    </div>
  );
}

function BackupSettings({
  expenses,
  budgets,
  wallets,
  recurring,
  onExportCsv,
  onImport,
}: {
  expenses: Expense[];
  budgets: Budgets;
  wallets: Wallet[];
  recurring: RecurringRule[];
  onExportCsv: () => void;
  onImport: (data: {
    expenses: Expense[];
    budgets: Budgets;
    wallets?: Wallet[];
    recurring?: RecurringRule[];
  }) => void;
}) {
  const confirm = useConfirm();
  const exportJson = () => {
    const json = serializeBackup(expenses, budgets, wallets, recurring);
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `chi-tieu-gon-${todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    toast.success(t("exportedOk"));
  };
  const onPickBackup = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      const parsed = typeof reader.result === "string" ? parseBackup(reader.result) : null;
      if (!parsed) {
        toast.error(t("importBad"));
        return;
      }
      const ok = await confirm({
        title: t("importConfirmTitle"),
        description: t("importConfirmDesc", { n: parsed.expenses.length }),
        confirmLabel: t("importConfirmAction"),
        cancelLabel: t("cancel"),
      });
      if (!ok) return;
      onImport(parsed);
      toast.success(t("importedOk", { n: parsed.expenses.length }));
    };
    reader.readAsText(file);
  };
  return (
    <div className="space-y-2.5 rounded-2xl border bg-card p-3">
      <div>
        <p className="text-sm font-semibold">{t("backupSection")}</p>
        <p className="text-xs text-muted-foreground">{t("backupHint")}</p>
      </div>
      <Button type="button" variant="outline" size="sm" className="w-full gap-1.5 font-bold text-emerald-900" onClick={onExportCsv}>
        <FileSpreadsheet className="size-4" aria-hidden="true" />
        {t("exportCsvBtn")}
      </Button>
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" variant="outline" size="sm" className="gap-1.5" onClick={exportJson}>
          <Download className="size-4" aria-hidden="true" />
          {t("exportBtn")}
        </Button>
        <label className="inline-flex h-8 cursor-pointer items-center justify-center gap-1.5 rounded-md border bg-background px-3 text-xs font-medium shadow-xs hover:bg-accent hover:text-accent-foreground focus-within:ring-2 focus-within:ring-ring">
          <Upload className="size-4" aria-hidden="true" />
          {t("importBtn")}
          <input type="file" accept="application/json,.json" className="sr-only" onChange={onPickBackup} />
        </label>
      </div>
    </div>
  );
}

function SyncSettings({
  settings,
  onChange,
  onCommitMyName,
  roomMembers,
  onRemoveRoomMember,
  onAssignUnassigned,
  expenses,
  budgets,
  wallets,
  recurring,
  onSyncNow,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onCommitMyName: (name: string) => Promise<void>;
  roomMembers: string[];
  onRemoveRoomMember: (member: string) => Promise<void>;
  onAssignUnassigned: (targetUser: string) => Promise<void>;
  expenses: Expense[];
  budgets: Budgets;
  wallets: Wallet[];
  recurring: RecurringRule[];
  onSyncNow: (cfg: SyncConfig) => Promise<void>;
}) {
  const [test, setTest] = useState<{ state: "idle" | "busy" | "ok" | "fail"; reason?: string }>({ state: "idle" });
  const [pushing, setPushing] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.userName);

  useEffect(() => {
    setNameDraft(settings.userName);
  }, [settings.userName]);

  const unassignedCount = useMemo(
    () => expenses.filter((e) => e.scope === "personal" && !(e.userName ?? "").trim()).length,
    [expenses],
  );

  const saveDraftName = async () => {
    const clean = nameDraft.trim();
    await onCommitMyName(clean);
    if (clean) toast.success(t("savedMyNameToast", { u: clean }));
  };

  const validCfg = normalizeSyncConfig({
    url: settings.supabaseUrl,
    anonKey: settings.supabaseAnonKey,
    room: settings.roomCode,
  });

  const runTest = async () => {
    setTest({ state: "busy" });
    try {
      await testSupabaseConnection({
        url: settings.supabaseUrl,
        anonKey: settings.supabaseAnonKey,
        room: settings.roomCode,
      });
      if (validCfg) await onSyncNow(validCfg);
      setTest({ state: "ok" });
    } catch (e) {
      const code = e instanceof SyncError ? e.code : "failed";
      setTest({ state: "fail", reason: t(`syncErr_${code}` as TKey) });
    }
  };

  const uploadLocalToRoom = async () => {
    if (!validCfg) return;
    setPushing(true);
    try {
      await testSupabaseConnection(validCfg);
      if (expenses.length) await pushExpenses(validCfg, expenses);
      await pushBudgets(validCfg, budgets, wallets, recurring);
      await onSyncNow(validCfg);
      toast.success(t("syncPushedOk", { n: expenses.length }));
    } catch (e) {
      const code = e instanceof SyncError ? e.code : "failed";
      toast.error(t("syncTestFail", { r: t(`syncErr_${code}` as TKey) }));
    } finally {
      setPushing(false);
    }
  };

  return (
    <div className="space-y-3 rounded-2xl border-2 border-lime-950 bg-emerald-50 p-3">
      <Choice<"on" | "off">
        legend={t("syncSection")}
        hint={t("syncHint")}
        value={settings.syncOn ? "on" : "off"}
        options={[
          { id: "on", label: t("syncOn"), sub: t("syncOnSub") },
          { id: "off", label: t("syncOff"), sub: t("syncOffSub") },
        ]}
        onChange={(v) => {
          const patch: Partial<Settings> = { syncOn: v === "on" };
          if (v === "on" && !settings.roomCode.trim()) patch.roomCode = generateRoomCode();
          onChange(patch);
        }}
      />
      {settings.syncOn && (
        <>
          <div className="space-y-1.5 rounded-xl border bg-card p-2.5">
            <Label htmlFor="sb-username">{t("myNameLabel")}</Label>
            <div className="flex gap-1.5">
              <Input
                id="sb-username"
                value={nameDraft}
                onChange={(e) => setNameDraft(e.target.value)}
                onBlur={() => {
                  if (nameDraft.trim() !== settings.userName.trim()) {
                    void onCommitMyName(nameDraft);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void saveDraftName();
                  }
                }}
                placeholder={t("myNamePh")}
              />
              {nameDraft.trim() !== settings.userName.trim() && (
                <Button
                  type="button"
                  size="sm"
                  className="h-9 shrink-0 bg-emerald-800 text-white hover:bg-emerald-900"
                  onClick={() => void saveDraftName()}
                >
                  {t("saveMyNameBtn")}
                </Button>
              )}
            </div>
            <p className="text-xs text-muted-foreground">{t("myNameHint")}</p>

            {roomMembers.length > 0 && (
              <div className="pt-1.5">
                <p className="mb-1 text-[11px] font-semibold text-muted-foreground">
                  {t("roomMembersLabel")}
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {roomMembers.map((m) => (
                    <span
                      key={m}
                      className="inline-flex items-center gap-1 rounded-full border border-emerald-800/40 bg-emerald-100/70 py-0.5 pr-1 pl-2.5 text-xs font-semibold text-emerald-950"
                    >
                      <span>{m}</span>
                      <button
                        type="button"
                        aria-label={`Remove ${m}`}
                        onClick={() => void onRemoveRoomMember(m)}
                        className="grid size-4 place-items-center rounded-full hover:bg-emerald-200"
                      >
                        <X className="size-3" aria-hidden="true" />
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            {unassignedCount > 0 && (nameDraft.trim() || settings.userName.trim()) && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-1.5 w-full text-xs"
                onClick={() => void onAssignUnassigned(nameDraft.trim() || settings.userName.trim())}
              >
                {t("assignUnassignedBtn", {
                  n: unassignedCount,
                  u: nameDraft.trim() || settings.userName.trim(),
                })}
              </Button>
            )}
          </div>

          <div className="space-y-1.5 rounded-xl border bg-card p-2.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sb-room">{t("syncRoom")}</Label>
              <button
                type="button"
                onClick={() => {
                  onChange({ roomCode: generateRoomCode() });
                  setTest({ state: "idle" });
                }}
                className="text-xs font-semibold text-emerald-800 underline underline-offset-2 hover:text-emerald-950"
              >
                {t("syncRandomRoom")}
              </button>
            </div>
            <Input
              id="sb-room"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t("syncRoomPh")}
              value={settings.roomCode}
              onChange={(e) => {
                onChange({ roomCode: e.target.value });
                setTest({ state: "idle" });
              }}
            />
            <p className="text-xs text-muted-foreground">{t("syncRoomHint")}</p>
          </div>

          {validCfg && (
            <div className="space-y-2">
              <Button
                type="button"
                className="w-full gap-2 bg-emerald-800 text-white hover:bg-emerald-900"
                onClick={() => {
                  const link = buildShareLink(validCfg);
                  void navigator.clipboard
                    ?.writeText(link)
                    .then(() => toast.success(t("syncShareCopied")))
                    .catch(() => undefined);
                }}
              >
                <Share2 className="size-4" aria-hidden="true" />
                {t("syncShareBtn")}
              </Button>
              {expenses.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-full gap-1.5 bg-card"
                  disabled={pushing}
                  onClick={() => void uploadLocalToRoom()}
                >
                  <Upload className="size-3.5" aria-hidden="true" />
                  {t("syncPushLocalBtn", { n: expenses.length })}
                </Button>
              )}
            </div>
          )}

          <Button
            type="button"
            variant="outline"
            className="w-full bg-card"
            disabled={test.state === "busy"}
            onClick={() => void runTest()}
          >
            {test.state === "busy" ? t("syncTesting") : t("syncTestBtn")}
          </Button>

          {test.state !== "idle" && test.state !== "busy" && (
            <p
              role="status"
              className={cn("text-xs font-medium", test.state === "ok" ? "text-emerald-800" : "text-amber-800")}
            >
              {test.state === "ok"
                ? t("syncTestOk", { r: settings.roomCode.trim() })
                : t("syncTestFail", { r: test.reason ?? "" })}
            </p>
          )}

          <details
            className="rounded-xl border bg-card p-2.5"
            open={settings.supabaseUrl.trim() || settings.supabaseAnonKey.trim() ? true : undefined}
          >
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              {t("syncCustomServer")}
            </summary>
            <div className="mt-2.5 space-y-2.5">
              <p className="text-xs text-muted-foreground">{t("syncCustomServerHint")}</p>
              <div className="space-y-1">
                <Label htmlFor="sb-url">{t("syncUrl")}</Label>
                <Input
                  id="sb-url"
                  inputMode="url"
                  autoCapitalize="off"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t("syncUrlPh")}
                  value={settings.supabaseUrl}
                  onChange={(e) => {
                    onChange({ supabaseUrl: e.target.value });
                    setTest({ state: "idle" });
                  }}
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sb-key">{t("syncAnonKey")}</Label>
                <Input
                  id="sb-key"
                  type="password"
                  autoCapitalize="off"
                  autoCorrect="off"
                  autoComplete="off"
                  spellCheck={false}
                  placeholder={t("syncAnonKeyPh")}
                  value={settings.supabaseAnonKey}
                  onChange={(e) => {
                    onChange({ supabaseAnonKey: e.target.value });
                    setTest({ state: "idle" });
                  }}
                />
              </div>
              <details className="rounded-lg border p-2">
                <summary className="cursor-pointer text-xs font-semibold text-emerald-900">
                  {t("syncSqlTitle")}
                </summary>
                <div className="mt-2 space-y-1.5 text-xs text-muted-foreground">
                  <p>
                    <a
                      href="https://supabase.com/dashboard"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-800 underline underline-offset-2"
                    >
                      {t("syncSqlStep1")}
                      <ExternalLink className="size-3" aria-hidden="true" />
                    </a>
                  </p>
                  <p>{t("syncSqlStep2")}</p>
                  <p>{t("syncSqlStep3")}</p>
                  <pre className="max-h-32 overflow-auto rounded-lg border bg-muted/50 p-2 font-mono text-[10.5px] whitespace-pre">
                    {SUPABASE_SETUP_SQL}
                  </pre>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="w-full gap-1.5"
                    onClick={() => {
                      void navigator.clipboard
                        ?.writeText(SUPABASE_SETUP_SQL)
                        .then(() => toast.success(t("syncSqlCopied")))
                        .catch(() => undefined);
                    }}
                  >
                    <Copy className="size-3.5" aria-hidden="true" />
                    {t("syncCopySql")}
                  </Button>
                </div>
              </details>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
