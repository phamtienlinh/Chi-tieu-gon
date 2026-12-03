import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  BarChart3,
  Camera,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  ExternalLink,
  Home,
  Info,
  ListOrdered,
  PencilLine,
  Plus,
  Receipt,
  RefreshCw,
  Share2,
  Image as ImageIcon,
  Settings as SettingsIcon,
  Sparkles,
  Target,
  Trash2,
  Upload,
  User as UserIcon,
  Users,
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
import { getLang, LANG_NAMES, loadSettings, saveSettings, setLang, t, type Currency, type Lang, type OcrLang, type Settings, type TKey } from "@/lib/i18n";
import { useConfirm } from "@/hooks/use-confirm";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  PAYMENTS,
  dayLabel,
  loadData,
  matchesPeriod,
  monthKey,
  monthLabel,
  monthShort,
  parseAmountInput,
  periodLabel,
  setCurrency,
  getCurrency,
  CURRENCY_SYMBOL,
  recallShop,
  rememberShop,
  newId,
  parseBackup,
  saveData,
  serializeBackup,
  shiftMonth,
  shiftYear,
  suggestCategory,
  todayISO,
  yearLabel,
  yen,
  type Budgets,
  type CategoryId,
  type Expense,
  type ExpenseScope,
  type Payment,
  type PeriodMode,
} from "@/lib/expenses";

type Tab = "home" | "list" | "stats" | "budget";
const TABS: { id: Tab; readonly label: string; icon: typeof Home }[] = [
  { id: "home", get label() { return t("tabHome"); }, icon: Home },
  { id: "list", get label() { return t("tabList"); }, icon: ListOrdered },
  { id: "stats", get label() { return t("tabStats"); }, icon: BarChart3 },
  { id: "budget", get label() { return t("tabBudget"); }, icon: Target },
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

/* ======================= Data hook ======================= */

function useExpenses(syncCfg: SyncConfig | null) {
  const initial = useMemo(() => loadData(), []);
  const [expenses, setExpenses] = useState<Expense[]>(initial.expenses);
  const [budgets, setBudgets] = useState<Budgets>(initial.budgets);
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
      setRoomGeminiKey(remote.geminiKey);
      setRoomMembers(remote.members);
      if (!blocked.current) saveData(remote.expenses, remote.budgets);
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
    (fn: (e: Expense[], b: Budgets) => { expenses: Expense[]; budgets: Budgets }) => {
      // Re-read the freshest saved value, then apply the change to it.
      const fresh = loadData();
      const base = fresh.ok
        ? { e: fresh.expenses, b: fresh.budgets }
        : { e: expenses, b: budgets };
      const next = fn(fresh.ok ? base.e : expenses, fresh.ok ? base.b : budgets);
      setExpenses(next.expenses);
      setBudgets(next.budgets);
      if (blocked.current) return false; // never overwrite unreadable saved data
      const ok = saveData(next.expenses, next.budgets);
      setState(ok ? "ok" : "failed");
      return ok;
    },
    [expenses, budgets],
  );

  return { expenses, budgets, roomGeminiKey, roomMembers, state, syncStatus, refreshRemote, commit };
}

/* ======================= Page ======================= */

export function HomePage() {
  const confirm = useConfirm();
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  // Language and currency are read by formatters during render, so set them before children render.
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

  const { expenses, budgets, roomGeminiKey, roomMembers, state, syncStatus, refreshRemote, commit } = useExpenses(activeSync);
  const effectiveAiKey = settings.aiKey.trim() || roomGeminiKey.trim();
  const [selectedUser, setSelectedUser] = useState<string>("all");

  // Save/rename this device's display name explicitly (never mid-keystroke!)
  const commitMyName = useCallback(
    async (newNameRaw: string) => {
      const prevName = settings.userName.trim();
      const clean = newNameRaw.trim().slice(0, 40);
      if (clean === prevName) return;
      updateSettings({ userName: clean });
      if (activeSync) {
        try {
          await registerRoomMember(activeSync, clean, prevName || undefined);
          await refreshRemote(activeSync);
        } catch {
          /* ignore offline; next save will sync */
        }
      }
    },
    [settings.userName, updateSettings, activeSync, refreshRemote],
  );

  // Sync an already-committed local userName once when joining a room if it isn't in roomMembers yet
  // (only while Settings is closed so partial typing inside Settings is NEVER registered).
  useEffect(() => {
    if (settingsOpen) return;
    const myName = settings.userName.trim();
    if (!activeSync || syncStatus !== "live" || !myName) return;
    if (roomMembers.some((m) => m.toLowerCase() === myName.toLowerCase())) return;
    void registerRoomMember(activeSync, myName)
      .then(() => refreshRemote(activeSync))
      .catch(() => undefined);
  }, [settingsOpen, activeSync, syncStatus, settings.userName, roomMembers, refreshRemote]);

  // Whenever the room owner has a local Gemini API key and the room doesn't have it yet (or it changed),
  // automatically sync that key to the shared room so invited friends can scan receipts immediately!
  useEffect(() => {
    const localKey = settings.aiKey.trim();
    if (!activeSync || syncStatus !== "live" || !localKey || localKey === roomGeminiKey) return;
    const timer = setTimeout(() => {
      void pushRoomGeminiKey(activeSync, localKey).catch(() => undefined);
    }, 600);
    return () => clearTimeout(timer);
  }, [activeSync, syncStatus, settings.aiKey, roomGeminiKey]);

  // Detect `#room=<code>` or `#sync=...` invite links so friends can join the shared room with 1 tap.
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
  const [sharedPayerFilter, setSharedPayerFilter] = useState<string>("all");
  const [editor, setEditor] = useState<{ mode: "scan" | "manual" | "edit"; expense?: Expense } | null>(null);
  const [cheer, setCheer] = useState<{ category: CategoryId; amount: number; key: number } | null>(null);
  const endCheer = useCallback(() => setCheer(null), []);

  // Single light look with a banana-leaf green page, even when the phone is in dark mode.
  useEffect(() => {
    const root = document.documentElement;
    root.classList.add("light");
    root.style.colorScheme = "only light";
  }, []);

  // Canonical list of member names known in the room or recorded on expenses.
  const knownUsers = useMemo(() => {
    const byLower = new Map<string, string>();
    const add = (n?: string) => {
      const clean = (n ?? "").trim();
      if (!clean) return;
      const key = clean.toLowerCase();
      if (!byLower.has(key)) byLower.set(key, clean);
    };
    add(settings.userName);
    for (const m of roomMembers) add(m);
    for (const e of expenses) add(e.userName);
    return [...byLower.values()];
  }, [settings.userName, roomMembers, expenses]);

  // Personal tabs & per-person rollups exclude a literal "Chung" label unless someone explicitly saved a personal expense under "Chung".
  const personalUsers = useMemo(
    () =>
      knownUsers.filter(
        (u) =>
          u.toLowerCase() !== "chung" ||
          expenses.some(
            (e) => e.scope === "personal" && (e.userName ?? "").trim().toLowerCase() === "chung",
          ),
      ),
    [knownUsers, expenses],
  );

  const hasUnassignedPersonal = useMemo(
    () => expenses.some((e) => e.scope === "personal" && !(e.userName ?? "").trim()),
    [expenses],
  );

  // Reset selectedUser back to "all" ("Chung") if the chosen filter no longer exists.
  useEffect(() => {
    if (selectedUser === "all") return;
    if (selectedUser === UNASSIGNED_FILTER) {
      if (!hasUnassignedPersonal) setSelectedUser("all");
      return;
    }
    if (!personalUsers.some((u) => u.toLowerCase() === selectedUser.toLowerCase())) {
      setSelectedUser("all");
    }
  }, [selectedUser, personalUsers, hasUnassignedPersonal]);

  // Reset sub-filter inside "Chung" whenever switching top-level tabs or if that member was removed.
  useEffect(() => {
    if (selectedUser !== "all") {
      if (sharedPayerFilter !== "all") setSharedPayerFilter("all");
      return;
    }
    if (sharedPayerFilter === "all") return;
    if (sharedPayerFilter === UNASSIGNED_FILTER) {
      const hasUnassignedShared = expenses.some((e) => e.scope !== "personal" && !(e.userName ?? "").trim());
      if (!hasUnassignedShared) setSharedPayerFilter("all");
      return;
    }
    if (!knownUsers.some((u) => u.toLowerCase() === sharedPayerFilter.toLowerCase())) {
      setSharedPayerFilter("all");
    }
  }, [selectedUser, sharedPayerFilter, knownUsers, expenses]);

  const matchesUserName = useCallback((e: Expense, target: string) => {
    const u = (e.userName ?? "").trim();
    if (target === UNASSIGNED_FILTER) return !u;
    return u.toLowerCase() === target.toLowerCase();
  }, []);

  // 1) Shared pool ("Chung"): all expenses where scope !== "personal"
  const sharedAllExpenses = useMemo(
    () => expenses.filter((e) => e.scope !== "personal"),
    [expenses],
  );
  const sharedPeriodExpenses = useMemo(
    () =>
      sharedAllExpenses
        .filter((e) => matchesPeriod(e.date, month, periodMode))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [sharedAllExpenses, month, periodMode],
  );
  const sharedPeriodTotal = useMemo(
    () => sharedPeriodExpenses.reduce((s, e) => s + e.amount, 0),
    [sharedPeriodExpenses],
  );
  const sharedMemberShares = useMemo(
    () => buildMemberShares(sharedPeriodExpenses, knownUsers, sharedPeriodTotal),
    [sharedPeriodExpenses, knownUsers, sharedPeriodTotal],
  );

  // 2) Active bucket shown in Overview / TransactionList / Stats:
  //    - When selectedUser === "all": Shared pool (optionally sub-filtered by sharedPayerFilter)
  //    - When selectedUser !== "all": ONLY personal expenses (`scope === "personal"`) of that user!
  const filteredExpenses = useMemo(() => {
    if (selectedUser === "all") {
      return sharedPayerFilter === "all"
        ? sharedAllExpenses
        : sharedAllExpenses.filter((e) => matchesUserName(e, sharedPayerFilter));
    }
    return expenses.filter((e) => e.scope === "personal" && matchesUserName(e, selectedUser));
  }, [expenses, sharedAllExpenses, selectedUser, sharedPayerFilter, matchesUserName]);

  // For a selected user tab, also track how much they paid inside "Chung" so we can show
  // (Chi riêng + Đã chi trong Chung = Tổng bản thân đã chi) for month-end / year-end review!
  const userSharedAllExpenses = useMemo(
    () => (selectedUser === "all" ? [] : sharedAllExpenses.filter((e) => matchesUserName(e, selectedUser))),
    [selectedUser, sharedAllExpenses, matchesUserName],
  );
  const userSharedPeriodAmount = useMemo(
    () =>
      userSharedAllExpenses
        .filter((e) => matchesPeriod(e.date, month, periodMode))
        .reduce((s, e) => s + e.amount, 0),
    [userSharedAllExpenses, month, periodMode],
  );

  const periodExpenses = useMemo(
    () =>
      filteredExpenses
        .filter((e) => matchesPeriod(e.date, month, periodMode))
        .sort((a, b) => b.date.localeCompare(a.date)),
    [filteredExpenses, month, periodMode],
  );
  const total = periodExpenses.reduce((s, e) => s + e.amount, 0);
  const byCat = useMemo(() => {
    const m = new Map<CategoryId, number>();
    periodExpenses.forEach((e) => m.set(e.category, (m.get(e.category) ?? 0) + e.amount));
    return [...m.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  }, [periodExpenses]);
  // Combined (Shared + Personal) Month & Year rollups for every member (ANH BÉ, EM BÉ, ...)
  const memberRollups = useMemo(
    () =>
      personalUsers.map((u, idx) => {
        let monthShared = 0;
        let monthPersonal = 0;
        let yearShared = 0;
        let yearPersonal = 0;
        const yPrefix = month.slice(0, 4);
        for (const e of expenses) {
          if (!matchesUserName(e, u)) continue;
          const isPers = e.scope === "personal";
          if (e.date.slice(0, 4) === yPrefix) {
            if (isPers) yearPersonal += e.amount;
            else yearShared += e.amount;
          }
          if (e.date.slice(0, 7) === month) {
            if (isPers) monthPersonal += e.amount;
            else monthShared += e.amount;
          }
        }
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
      }),
    [personalUsers, expenses, month, matchesUserName],
  );

  const selectedMemberRollup = useMemo(
    () =>
      selectedUser === "all"
        ? null
        : memberRollups.find((r) => r.label.toLowerCase() === selectedUser.toLowerCase()) ?? null,
    [selectedUser, memberRollups],
  );

  const userCombinedByCat = useMemo(() => {
    if (selectedUser === "all") return [];
    const m = new Map<CategoryId, number>();
    for (const e of periodExpenses) m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
    for (const e of userSharedAllExpenses) {
      if (matchesPeriod(e.date, month, periodMode)) {
        m.set(e.category, (m.get(e.category) ?? 0) + e.amount);
      }
    }
    return [...m.entries()].map(([id, amount]) => ({ id, amount })).sort((a, b) => b.amount - a.amount);
  }, [selectedUser, periodExpenses, userSharedAllExpenses, month, periodMode]);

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
      : sharedPayerFilter !== "all" && sharedPayerFilter !== UNASSIGNED_FILTER
        ? sharedPayerFilter
        : settings.userName;

  const save = (e: Expense) => {
    // Remember the uploader name as this device's default if the user didn't have one set yet.
    if (e.userName && !settings.userName.trim()) {
      updateSettings({ userName: e.userName });
    }
    const ok = commit((list, b) => {
      const exists = list.some((x) => x.id === e.id);
      return { expenses: exists ? list.map((x) => (x.id === e.id ? e : x)) : [e, ...list], budgets: b };
    });
    if (activeSync) {
      void pushExpenses(activeSync, [e]).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
      if (e.userName) {
        void registerRoomMember(activeSync, e.userName).catch(() => undefined);
      }
    }
    // Switch to the matching bucket so the user immediately sees the newly saved item
    if (e.scope === "personal" && e.userName) {
      setSelectedUser(e.userName);
    } else if (e.scope !== "personal" && selectedUser !== "all") {
      setSelectedUser("all");
    }
    if (ok) setCheer({ category: e.category, amount: e.amount, key: Date.now() });
    setEditor(null);
    setMonth(monthKey(e.date));
  };
  const remove = (id: string) => {
    const ok = commit((list, b) => ({ expenses: list.filter((x) => x.id !== id), budgets: b }));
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
    commit((list, b) => {
      const nb = { ...b };
      if (v && v > 0) nb[id] = v;
      else delete nb[id];
      nextBudgets = nb;
      return { expenses: list, budgets: nb };
    });
    if (activeSync) {
      void pushBudgets(activeSync, nextBudgets).catch(() => {
        toast.error(t("syncBadgeErr"));
      });
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-md flex-col pb-28">
      <a href="#work" className="sr-only focus:not-sr-only focus:m-2 focus:rounded focus:bg-card focus:p-2">
        {t("skip")}
      </a>
      <header className="mb-4 space-y-2.5 rounded-b-3xl bg-lime-900 px-4 pt-4 pb-4 text-lime-50 shadow-sm">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="grid size-8 place-items-center rounded-full bg-lime-300 text-lime-950">
              <Receipt className="size-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight whitespace-nowrap min-[420px]:text-lg">Chi Tiêu Gọn</span>
            <span className="rounded-full bg-lime-300 px-2 py-0.5 text-xs font-extrabold text-lime-950">V7</span>
          </div>
          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-full bg-lime-950/75 p-0.5 text-xs font-bold" role="group">
              <button
                type="button"
                aria-pressed={periodMode === "month"}
                onClick={() => setPeriodMode("month")}
                className={cn(
                  "rounded-full px-2.5 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:outline-none",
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
                  "rounded-full px-2.5 py-1 transition-colors focus-visible:ring-2 focus-visible:ring-lime-300 focus-visible:outline-none",
                  periodMode === "year" ? "bg-lime-300 text-lime-950" : "text-lime-100/85 hover:text-lime-50",
                )}
              >
                {t("modeYear")}
              </button>
            </div>
            {!activeSync && (
              <Button
                variant="ghost"
                size="sm"
                className="h-8 gap-1 rounded-full bg-lime-800 px-2.5 text-xs font-semibold text-lime-50 hover:bg-lime-700 hover:text-lime-50 focus-visible:ring-lime-300"
                onClick={() => setSettingsOpen(true)}
              >
                <Users className="size-3.5" aria-hidden="true" />
                <span className="hidden min-[380px]:inline">{t("syncQuickBtn")}</span>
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
        <PeriodSwitcher month={month} mode={periodMode} onChange={setMonth} />
      </header>

      {state !== "ok" && (
        <div role="alert" className="mx-4 mb-2 rounded-lg border border-amber-600 bg-amber-50 p-3 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-50">
          {state === "unreadable"
            ? t("storeUnreadable")
            : t("storeFailed")}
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

      {(activeSync || personalUsers.length > 0) && (
        <UserFilterBar
          users={personalUsers}
          hasUnassigned={hasUnassignedPersonal && personalUsers.length > 0}
          selected={selectedUser}
          myName={settings.userName.trim()}
          onSelect={setSelectedUser}
          onSetMyName={() => setSettingsOpen(true)}
        />
      )}

      <section id="work" tabIndex={-1} className="px-4 outline-none" aria-label={TABS.find((t) => t.id === tab)?.label}>
        {tab === "home" && (
          <Overview
            month={month}
            periodMode={periodMode}
            total={total}
            sharedTotal={sharedPeriodTotal}
            userSharedAmount={userSharedPeriodAmount}
            companionSelfTotal={
              selectedMemberRollup
                ? periodMode === "month"
                  ? selectedMemberRollup.yearTotal
                  : selectedMemberRollup.monthTotal
                : null
            }
            companionPeriodLabel={
              periodMode === "month" ? yearLabel(month) : monthLabel(month)
            }
            sharedMemberShares={sharedMemberShares}
            sharedPayerFilter={sharedPayerFilter}
            onToggleSharedPayer={setSharedPayerFilter}
            selectedUserLabel={selectedUserLabel}
            budgetTotal={effectiveBudgetTotal}
            byCat={byCat}
            recent={periodExpenses.slice(0, 6)}
            onOpen={(e) => setEditor({ mode: "edit", expense: e })}
            onAll={() => setTab("list")}
            onScan={() => setEditor({ mode: "scan" })}
          />
        )}
        {tab === "list" && (
          <TransactionList
            items={periodExpenses}
            isCommonTab={selectedUser === "all"}
            sharedMemberShares={sharedMemberShares}
            sharedPayerFilter={sharedPayerFilter}
            onToggleSharedPayer={setSharedPayerFilter}
            onOpen={(e) => setEditor({ mode: "edit", expense: e })}
          />
        )}
        {tab === "stats" && (
          <Stats
            month={month}
            periodMode={periodMode}
            expenses={filteredExpenses}
            memberRollups={memberRollups}
            onSelectUser={setSelectedUser}
            sharedMemberShares={sharedMemberShares}
            sharedPeriodTotal={sharedPeriodTotal}
            userSharedPeriodAmount={userSharedPeriodAmount}
            userSharedAllExpenses={userSharedAllExpenses}
            userCombinedByCat={userCombinedByCat}
            knownUsers={personalUsers}
            selectedUser={selectedUser}
            selectedUserLabel={selectedUserLabel}
            byCat={byCat}
            total={total}
          />
        )}
        {tab === "budget" && <BudgetView byCat={byCat} budgets={budgets} periodMode={periodMode} onSet={setBudget} />}
        <StorageNote />
      </section>

      {/* Bottom bar */}
      <nav aria-label={t("nav")} className="fixed inset-x-0 bottom-0 z-30 px-3 pb-[max(env(safe-area-inset-bottom),0.75rem)]">
        <div className="mx-auto flex max-w-md items-center justify-between gap-1 rounded-full border-2 border-lime-950 bg-lime-950 p-1.5 text-lime-50 shadow-[4px_4px_0_0_rgb(0_0_0/0.25)] dark:border-lime-700">
          {TABS.slice(0, 2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
          <Popover>
            <PopoverTrigger asChild>
              <Button size="icon" className="size-12 shrink-0 rounded-full border-2 border-lime-950 bg-lime-400 text-lime-950 hover:bg-lime-300 focus-visible:ring-lime-300" aria-label={t("add")}>
                <Plus className="size-6" aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent side="top" className="brutal w-56 rounded-2xl p-1.5">
              <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => setEditor({ mode: "scan" })}>
                <Camera className="size-4" aria-hidden="true" /> {t("scan")}
              </Button>
              <Button variant="ghost" className="w-full justify-start gap-2" onClick={() => setEditor({ mode: "manual" })}>
                <PencilLine className="size-4" aria-hidden="true" /> {t("manual")}
              </Button>
            </PopoverContent>
          </Popover>
          {TABS.slice(2).map((t) => (
            <TabButton key={t.id} t={t} active={tab === t.id} onClick={() => setTab(t.id)} />
          ))}
        </div>
      </nav>

      <ExpenseEditor
        key={editor ? (editor.expense?.id ?? `${editor.mode}-${editorDefaultScope}-${editorDefaultUser}`) : "closed"}
        open={!!editor}
        mode={editor?.mode ?? "manual"}
        initial={editor?.expense}
        history={expenses}
        defaultScope={editorDefaultScope}
        defaultUserName={editorDefaultUser}
        knownUsers={personalUsers}
        showUserField={!!activeSync || personalUsers.length > 0}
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
        roomMembers={roomMembers}
        onRemoveRoomMember={async (member) => {
          if (!activeSync) return;
          if (settings.userName.trim().toLowerCase() === member.toLowerCase()) {
            updateSettings({ userName: "" });
          }
          await removeRoomMember(activeSync, member);
          await refreshRemote(activeSync);
          toast.success(t("removedMemberToast", { u: member }));
        }}
        onAssignUnassigned={async (targetUser) => {
          const clean = targetUser.trim();
          if (!clean) return;
          let updatedItems: Expense[] = [];
          commit((curE, curB) => {
            const nextE = curE.map((e) => {
              if (!(e.userName ?? "").trim()) {
                const up = { ...e, userName: clean };
                updatedItems.push(up);
                return up;
              }
              return e;
            });
            return { expenses: nextE, budgets: curB };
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
        onSyncNow={async (cfg) => {
          await refreshRemote(cfg);
        }}
        onImport={(imp) => {
          let mergedBudgets: Budgets = {};
          commit((curE, curB) => {
            const byId = new Map(curE.map((x) => [x.id, x]));
            for (const item of imp.expenses) byId.set(item.id, item);
            mergedBudgets = { ...curB, ...imp.budgets };
            return {
              expenses: [...byId.values()].sort((a, b) => b.date.localeCompare(a.date)),
              budgets: mergedBudgets,
            };
          });
          if (activeSync) {
            void Promise.all([
              imp.expenses.length ? pushExpenses(activeSync, imp.expenses) : Promise.resolve(),
              Object.keys(mergedBudgets).length ? pushBudgets(activeSync, mergedBudgets) : Promise.resolve(),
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
  isUnassigned?: boolean;
};

function buildMemberShares(items: Expense[], knownUsers: string[], poolTotal: number): MemberShare[] {
  const totalsByLower = new Map<string, { label: string; amount: number; order: number; isUnassigned?: boolean }>();
  knownUsers.forEach((u, idx) => {
    totalsByLower.set(u.toLowerCase(), { label: u, amount: 0, order: idx });
  });
  let unassignedAmt = 0;
  for (const e of items) {
    const name = (e.userName ?? "").trim();
    if (!name) {
      unassignedAmt += e.amount;
    } else {
      const key = name.toLowerCase();
      const cur = totalsByLower.get(key);
      if (cur) cur.amount += e.amount;
      else totalsByLower.set(key, { label: name, amount: e.amount, order: totalsByLower.size });
    }
  }
  const list = [...totalsByLower.values()];
  if (unassignedAmt > 0) {
    list.push({ label: t("userUnassigned"), amount: unassignedAmt, order: 999, isUnassigned: true });
  }
  return list
    .filter((x) => x.amount > 0 || knownUsers.length > 0)
    .map((item) => ({
      id: item.isUnassigned ? UNASSIGNED_FILTER : item.label,
      label: item.label,
      amount: item.amount,
      isUnassigned: item.isUnassigned,
      color: item.isUnassigned ? "#94a3b8" : MEMBER_COLORS[item.order % MEMBER_COLORS.length],
      pct: poolTotal > 0 ? Math.round((item.amount / poolTotal) * 1000) / 10 : 0,
    }));
}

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
  myName,
  onSelect,
  onSetMyName,
}: {
  users: string[];
  hasUnassigned: boolean;
  selected: string;
  myName: string;
  onSelect: (u: string) => void;
  onSetMyName: () => void;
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
            p.id === "all"
              ? selected === "all"
              : selected.toLowerCase() === p.id.toLowerCase();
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
      {!myName && (
        <button
          type="button"
          onClick={onSetMyName}
          className="shrink-0 rounded-full border border-dashed border-lime-900 bg-lime-100 px-2.5 py-1 text-[11px] font-semibold text-lime-950 hover:bg-lime-200"
        >
          + {t("setMyNameBtn")}
        </button>
      )}
    </div>
  );
}

/* ======================= Overview ======================= */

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

function Overview({
  month,
  periodMode,
  total,
  sharedTotal,
  userSharedAmount,
  companionSelfTotal,
  companionPeriodLabel,
  sharedMemberShares,
  sharedPayerFilter,
  onToggleSharedPayer,
  selectedUserLabel,
  budgetTotal,
  byCat,
  recent,
  onOpen,
  onAll,
  onScan,
}: {
  month: string;
  periodMode: PeriodMode;
  total: number;
  sharedTotal: number;
  userSharedAmount: number;
  companionSelfTotal: number | null;
  companionPeriodLabel: string;
  sharedMemberShares: MemberShare[];
  sharedPayerFilter: string;
  onToggleSharedPayer: (payer: string) => void;
  selectedUserLabel: string | null;
  budgetTotal: number;
  byCat: { id: CategoryId; amount: number }[];
  recent: Expense[];
  onOpen: (e: Expense) => void;
  onAll: () => void;
  onScan: () => void;
}) {
  const pLabel = periodLabel(month, periodMode);
  const showBudgetBar = !selectedUserLabel && sharedPayerFilter === "all" && budgetTotal > 0;
  const pct = showBudgetBar ? Math.round((sharedTotal / budgetTotal) * 100) : null;
  const selfGrandTotal = total + userSharedAmount;
  const activeSharedPayerLabel =
    sharedPayerFilter === "all"
      ? null
      : sharedPayerFilter === UNASSIGNED_FILTER
        ? t("userUnassigned")
        : sharedPayerFilter;

  return (
    <div className="space-y-5">
      <div className="brutal relative overflow-hidden rounded-3xl bg-lime-200 p-5 text-lime-950 dark:bg-lime-900 dark:text-lime-50">
        <Sparkle className="absolute top-3 right-28 size-4 text-yellow-300" />
        <Sparkle className="absolute top-14 right-3 size-3 text-lime-50" delay={0.8} />
        <div className="relative flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-lime-900 dark:text-lime-200">
              {selectedUserLabel
                ? t("spentPersonalIn", { u: selectedUserLabel, m: pLabel })
                : sharedMemberShares.length > 0
                  ? t("spentSharedIn", { m: pLabel })
                  : t("spentIn", { m: pLabel })}
            </p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular-nums">{yen(total)}</p>
            {!selectedUserLabel && activeSharedPayerLabel && (
              <p className="mt-1 text-xs font-semibold text-lime-900">
                {t("sharedPaidByFilter", { u: activeSharedPayerLabel, a: yen(total) })} / {yen(sharedTotal)}
              </p>
            )}
            {pct !== null && (
              <p className="mt-1 text-sm">
                <span className={cn("font-semibold", pct > 100 && "text-red-800 dark:text-red-300")}>{pct}%</span>{" "}
                {t(periodMode === "year" ? "ofAnnualBudget" : "ofBudget", { b: yen(budgetTotal) })}
              </p>
            )}
          </div>
          <CoinBuddy mood={pct !== null && pct > 100 ? "worried" : "happy"} className="-mr-1 size-24 shrink-0" />
        </div>

        {/* Personal tab summary: Chi riêng + Đã chi trong Chung = Tổng bản thân đã chi (kèm dòng Tháng / Năm còn lại) */}
        {selectedUserLabel && (
          <div className="mt-3 space-y-1.5 rounded-2xl border-2 border-lime-950 bg-lime-50/90 p-3 text-xs text-lime-950">
            <div className="flex items-center justify-between">
              <span className="text-lime-900/80">{t("personalOnlyLabel")}</span>
              <span className="font-semibold tabular-nums">{yen(total)}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-lime-900/80">+ {t("paidInSharedLabel")}</span>
              <span className="font-semibold tabular-nums">{yen(userSharedAmount)}</span>
            </div>
            <div className="flex items-center justify-between border-t border-lime-950/20 pt-1.5 text-sm font-extrabold">
              <span>{t("grandTotalSelfLabel", { u: selectedUserLabel })} ({pLabel})</span>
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
            <div className="mt-3 h-3 overflow-hidden rounded-full border-2 border-lime-950 bg-lime-50 dark:border-lime-50 dark:bg-lime-950" aria-hidden="true">
              <div className={cn("h-full rounded-full", pct > 100 ? "bg-red-700" : "bg-lime-700 dark:bg-lime-400")} style={{ width: `${Math.min(pct, 100)}%` }} />
            </div>
            <p className="mt-2 text-sm font-semibold">
              {pct > 100 ? (
                <span className="text-red-800 dark:text-red-300">{t("overBudget", { x: yen(sharedTotal - budgetTotal) })}</span>
              ) : (
                <>{t(periodMode === "year" ? "budgetLeftYear" : "budgetLeft", { x: yen(budgetTotal - sharedTotal) })}</>
              )}
            </p>
          </>
        )}
      </div>

      {/* Shared pool per-member branches (matches CHUNG -> ANH BÉ | EM BÉ diagram) */}
      {!selectedUserLabel && sharedMemberShares.length > 0 && (
        <div className="brutal rounded-3xl bg-card p-3.5">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-xs font-bold text-muted-foreground">{t("sharedByMemberTitle")}</h2>
            {sharedPayerFilter !== "all" && (
              <button
                type="button"
                onClick={() => onToggleSharedPayer("all")}
                className="text-xs font-bold text-lime-800 underline underline-offset-2"
              >
                {t("sharedFilterAll")}
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2">
            {sharedMemberShares.map((m) => {
              const active = sharedPayerFilter.toLowerCase() === m.id.toLowerCase();
              return (
                <button
                  key={m.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onToggleSharedPayer(active ? "all" : m.id)}
                  className={cn(
                    "flex flex-col items-start rounded-2xl border-2 p-2.5 text-left transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    active
                      ? "border-lime-950 bg-lime-900 text-lime-50 shadow-[2px_2px_0_0_rgb(26_46_5)]"
                      : "border-lime-950/30 bg-lime-50/60 text-foreground hover:border-lime-950",
                  )}
                >
                  <span className="flex w-full items-center justify-between gap-1 text-xs font-bold">
                    <span className="flex min-w-0 items-center gap-1.5">
                      <span
                        className="size-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: active ? "#bef264" : m.color }}
                        aria-hidden="true"
                      />
                      <span className="truncate">{m.label}</span>
                    </span>
                    <span className={cn("shrink-0 text-[11px] tabular-nums", active ? "text-lime-200" : "text-muted-foreground")}>
                      {m.pct}%
                    </span>
                  </span>
                  <span className="mt-1 text-base font-extrabold tabular-nums">{yen(m.amount)}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={onScan}
        className="brutal flex w-full items-center gap-3 overflow-visible rounded-3xl bg-yellow-200 p-3 pr-4 text-left text-yellow-950 transition-transform hover:-translate-y-0.5 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:outline-none active:translate-x-0.5 active:translate-y-0.5 dark:bg-yellow-900 dark:text-yellow-50"
      >
        <ReceiptBuddy className="-my-4 h-24 w-20 shrink-0" />
        <span className="min-w-0 flex-1">
          <span className="block text-base font-extrabold">{t("scan")}</span>
          <span className="block text-sm">{t("scanSub")}</span>
        </span>
        <span className="grid size-10 shrink-0 place-items-center rounded-full bg-yellow-950 text-yellow-50 dark:bg-yellow-50 dark:text-yellow-950">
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
        {/* Category composition strip — the period at a glance */}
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
          <ul className="divide-y">{recent.map((e) => <ExpenseRow key={e.id} e={e} onOpen={onOpen} />)}</ul>
        )}
      </div>
    </div>
  );
}

function ExpenseRow({ e, onOpen, showDate = true }: { e: Expense; onOpen: (e: Expense) => void; showDate?: boolean }) {
  const c = CATEGORY_BY_ID[e.category];
  const isPersonal = e.scope === "personal";
  return (
    <li>
      <button
        type="button"
        onClick={() => onOpen(e)}
        className="flex w-full items-center gap-3 rounded-md py-2.5 text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <span className={cn("brutal-sm grid size-11 shrink-0 place-items-center rounded-full", c.chip)}>
          <CategoryBuddy id={e.category} className="size-8" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            <span className="truncate text-sm font-medium">{e.merchant}</span>
            {isPersonal ? (
              <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-950">
                <UserIcon className="size-2.5" aria-hidden="true" />
                {e.userName ? `${t("scopeTagPersonal")} · ${e.userName}` : t("scopeTagPersonal")}
              </span>
            ) : (
              e.userName && (
                <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-lime-200/80 px-1.5 py-0.5 text-[10px] font-bold text-lime-950">
                  <UserIcon className="size-2.5" aria-hidden="true" />
                  {e.userName}
                </span>
              )
            )}
          </span>
          <span className="block truncate text-xs text-muted-foreground">
            {c.label}
            {showDate && ` · ${dayLabel(e.date)}`}
            {e.note && ` · ${e.note}`}
          </span>
        </span>
        <span className="flex flex-col items-end">
          <span className="text-sm font-semibold tabular-nums">{yen(e.amount)}</span>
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

/* ======================= Transactions ======================= */

function TransactionList({
  items,
  isCommonTab,
  sharedMemberShares,
  sharedPayerFilter,
  onToggleSharedPayer,
  onOpen,
}: {
  items: Expense[];
  isCommonTab: boolean;
  sharedMemberShares: MemberShare[];
  sharedPayerFilter: string;
  onToggleSharedPayer: (payer: string) => void;
  onOpen: (e: Expense) => void;
}) {
  const [filter, setFilter] = useState<CategoryId | "all">("all");
  const present = CATEGORIES.filter((c) => items.some((e) => e.category === c.id));
  const shown = filter === "all" ? items : items.filter((e) => e.category === filter);
  const groups = useMemo(() => {
    const m = new Map<string, Expense[]>();
    shown.forEach((e) => m.set(e.date, [...(m.get(e.date) ?? []), e]));
    return [...m.entries()];
  }, [shown]);

  return (
    <div>
      <h1 className="mb-2 text-lg font-semibold">{t("tabList")}</h1>
      {isCommonTab && sharedMemberShares.length > 0 && (
        <div className="no-scrollbar -mx-4 mb-2 flex gap-1.5 overflow-x-auto px-4">
          <button
            type="button"
            aria-pressed={sharedPayerFilter === "all"}
            onClick={() => onToggleSharedPayer("all")}
            className={cn(
              "shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold",
              sharedPayerFilter === "all"
                ? "border-lime-950 bg-lime-900 text-lime-50"
                : "border-lime-950/30 bg-card text-foreground",
            )}
          >
            {t("sharedFilterAll")}
          </button>
          {sharedMemberShares.map((m) => {
            const active = sharedPayerFilter.toLowerCase() === m.id.toLowerCase();
            return (
              <button
                key={m.id}
                type="button"
                aria-pressed={active}
                onClick={() => onToggleSharedPayer(active ? "all" : m.id)}
                className={cn(
                  "shrink-0 rounded-full border px-2.5 py-1 text-xs font-semibold",
                  active
                    ? "border-lime-950 bg-lime-900 text-lime-50"
                    : "border-lime-950/30 bg-card text-foreground",
                )}
              >
                {m.label}: {yen(m.amount)}
              </button>
            );
          })}
        </div>
      )}
      <div className="no-scrollbar -mx-4 mb-2 flex gap-2 overflow-x-auto px-4" role="group" aria-label={t("filterByCat")}>
        {[{ id: "all" as const, label: t("all") }, ...present].map((c) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={filter === c.id}
            onClick={() => setFilter(c.id)}
            className={cn(
              "shrink-0 rounded-full border px-3 py-1 text-xs font-medium focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
              filter === c.id ? "border-primary bg-primary text-primary-foreground" : "bg-card",
            )}
          >
            {c.label}
          </button>
        ))}
      </div>
      <p className="mb-1 text-xs text-muted-foreground">
        {t("countSum", { n: shown.length, s: yen(shown.reduce((s, e) => s + e.amount, 0)) })}
      </p>
      {groups.length === 0 ? (
        <EmptyState icon={ListOrdered} title={t("noExpenses")} className="py-10" />
      ) : (
        groups.map(([date, list]) => (
          <div key={date} className="mt-3">
            <h2 className="flex justify-between text-xs font-semibold text-muted-foreground">
              <span>{dayLabel(date)}</span>
              <span className="tabular-nums">{yen(list.reduce((s, e) => s + e.amount, 0))}</span>
            </h2>
            <ul className="divide-y">{list.map((e) => <ExpenseRow key={e.id} e={e} onOpen={onOpen} showDate={false} />)}</ul>
          </div>
        ))
      )}
    </div>
  );
}

/* ======================= Stats ======================= */

function Stats({
  month,
  periodMode,
  expenses,
  memberRollups,
  onSelectUser,
  sharedMemberShares,
  sharedPeriodTotal,
  userSharedPeriodAmount,
  userSharedAllExpenses,
  userCombinedByCat,
  knownUsers,
  selectedUser,
  selectedUserLabel,
  byCat,
  total,
}: {
  month: string;
  periodMode: PeriodMode;
  expenses: Expense[];
  memberRollups: MemberRollup[];
  onSelectUser: (u: string) => void;
  sharedMemberShares: MemberShare[];
  sharedPeriodTotal: number;
  userSharedPeriodAmount: number;
  userSharedAllExpenses: Expense[];
  userCombinedByCat: { id: CategoryId; amount: number }[];
  knownUsers: string[];
  selectedUser: string;
  selectedUserLabel: string | null;
  byCat: { id: CategoryId; amount: number }[];
  total: number;
}) {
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
        const primaryAmt = expenses.filter((e) => monthKey(e.date) === k).reduce((s, e) => s + e.amount, 0);
        const sharedByUserAmt = selectedUserLabel
          ? userSharedAllExpenses.filter((e) => monthKey(e.date) === k).reduce((s, e) => s + e.amount, 0)
          : 0;
        return {
          key: k,
          label: monthShort(k),
          personal: primaryAmt,
          sharedByUser: sharedByUserAmt,
          amount: primaryAmt + sharedByUserAmt,
        };
      }),
    [monthKeysForTrend, expenses, selectedUserLabel, userSharedAllExpenses],
  );

  const pieConfig: ChartConfig = Object.fromEntries(CATEGORIES.map((c) => [c.id, { label: c.label, color: c.color }]));
  const barConfig: ChartConfig = {
    amount: { label: t("totalSpend"), color: "var(--chart-1)" },
    sharedByUser: { label: t("paidInSharedLabel"), color: "#4d7c0f" },
    personal: { label: t("personalOnlyLabel"), color: "#0284c7" },
  };

  const showMemberChart = knownUsers.length > 0 || selectedUser !== "all" || sharedMemberShares.length > 0;
  const selfGrandTotal = total + userSharedPeriodAmount;
  const activeByCat = selectedUserLabel && userCatMode === "combined" ? userCombinedByCat : byCat;
  const activeCatTotal = selectedUserLabel && userCatMode === "combined" ? selfGrandTotal : total;
  const personalPctOfSelf = selfGrandTotal > 0 ? Math.round((total / selfGrandTotal) * 1000) / 10 : 0;
  const sharedPctOfSelf = selfGrandTotal > 0 ? Math.round((userSharedPeriodAmount / selfGrandTotal) * 1000) / 10 : 0;
  const userPctOfSharedPool =
    sharedPeriodTotal > 0 ? Math.round((userSharedPeriodAmount / sharedPeriodTotal) * 1000) / 10 : 0;

  const selfMixData = useMemo(
    () =>
      [
        { id: "personal", label: t("personalOnlyLabel"), amount: total, color: "#0284c7" },
        { id: "shared", label: t("paidInSharedLabel"), amount: userSharedPeriodAmount, color: "#4d7c0f" },
      ].filter((d) => d.amount > 0),
    [total, userSharedPeriodAmount],
  );
  const selfMixConfig: ChartConfig = {
    personal: { label: t("personalOnlyLabel"), color: "#0284c7" },
    shared: { label: t("paidInSharedLabel"), color: "#4d7c0f" },
  };
  const memberPieConfig: ChartConfig = Object.fromEntries(
    sharedMemberShares.map((m) => [m.id, { label: m.label, color: m.color }]),
  );

  return (
    <div className="space-y-6">
      <h1 className="text-lg font-semibold">{t("tabStats")}</h1>

      {/* Combined Month & Year Rollup for every member (ANH BÉ, EM BÉ, ...) */}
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
                    {/* Month combined box */}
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

                    {/* Year combined box */}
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

      <figure aria-labelledby="pie-title">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="pie-title" className="text-sm font-semibold">
            {selectedUserLabel
              ? `${selectedUserLabel} · ${pLabel}`
              : t("byCatMonth", { m: pLabel })}
          </h2>
          {selectedUserLabel && (
            <div className="inline-flex rounded-full border border-lime-950/30 bg-card p-0.5 text-[11px] font-bold" role="group">
              <button
                type="button"
                aria-pressed={userCatMode === "combined"}
                onClick={() => setUserCatMode("combined")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 transition-colors",
                  userCatMode === "combined" ? "bg-lime-900 text-lime-50" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("catModeCombined")}
              </button>
              <button
                type="button"
                aria-pressed={userCatMode === "personal"}
                onClick={() => setUserCatMode("personal")}
                className={cn(
                  "rounded-full px-2.5 py-0.5 transition-colors",
                  userCatMode === "personal" ? "bg-lime-900 text-lime-50" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {t("catModePersonalOnly")}
              </button>
            </div>
          )}
        </div>
        <p className="mt-0.5 text-xs text-muted-foreground">
          {activeByCat.length > 0
            ? t("statsSummary", {
                t: yen(activeCatTotal),
                c: CATEGORY_BY_ID[activeByCat[0].id].label,
                p: Math.round((activeByCat[0].amount / activeCatTotal) * 100),
              })
            : t(periodMode === "year" ? "noDataYear" : "noData")}
        </p>
        {activeByCat.length > 0 && (
          <div className="relative mx-auto mt-2 size-52" aria-hidden="true">
            <ChartContainer config={pieConfig} className="aspect-square size-52">
              <PieChart>
                <Pie data={activeByCat} dataKey="amount" nameKey="id" innerRadius={62} outerRadius={96} strokeWidth={2} isAnimationActive={false}>
                  {activeByCat.map((c) => <Cell key={c.id} fill={CATEGORY_BY_ID[c.id].color} />)}
                </Pie>
              </PieChart>
            </ChartContainer>
            <div className="pointer-events-none absolute inset-0 grid place-items-center text-center">
              <div>
                <div className="text-lg font-bold tabular-nums">{yen(activeCatTotal)}</div>
                <div className="text-xs text-muted-foreground">{t("totalLower")}</div>
              </div>
            </div>
          </div>
        )}
      </figure>
      {activeByCat.length > 0 && (
        <table className="w-full text-sm">
          <caption className="sr-only">{t("byCategory")}</caption>
          <thead className="sr-only">
            <tr><th scope="col">{t("colCat")}</th><th scope="col">{t("colAmount")}</th><th scope="col">{t("colShare")}</th></tr>
          </thead>
          <tbody className="divide-y">
            {activeByCat.map((c) => (
              <tr key={c.id}>
                <th scope="row" className="py-2 text-left font-normal">
                  <span className="flex items-center gap-2">
                    <span className={cn("size-2.5 rounded-sm", CATEGORY_BY_ID[c.id].dot)} aria-hidden="true" />
                    {CATEGORY_BY_ID[c.id].label}
                  </span>
                </th>
                <td className="py-2 text-right font-medium tabular-nums">{yen(c.amount)}</td>
                <td className="w-12 py-2 text-right tabular-nums">{Math.round((c.amount / activeCatTotal) * 100)}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <figure aria-labelledby="trend-title">
        <h2 id="trend-title" className="text-sm font-semibold">
          {periodMode === "year" ? t("monthsOfYear", { y: yearLabel(yearStr) }) : t("last6")}
        </h2>
        {selectedUserLabel && (
          <p className="text-[11px] font-medium text-lime-900">
            {t("trendSelfSub", { u: selectedUserLabel })}
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          {trend
            .filter((item) => periodMode === "month" || item.amount > 0)
            .map((item) => `${item.label}: ${yen(item.amount)}`)
            .join(" · ") || t(periodMode === "year" ? "noDataYear" : "noData")}
        </p>
        <div aria-hidden="true">
          <ChartContainer config={barConfig} className="mt-2 h-36 w-full">
            <BarChart data={trend} margin={{ left: 0, right: 0, top: 4, bottom: 0 }}>
              <XAxis dataKey="label" tickLine={false} axisLine={false} fontSize={10} interval={0} />
              {selectedUserLabel ? (
                <>
                  <Bar dataKey="sharedByUser" stackId="self" fill="#4d7c0f" radius={[0, 0, 4, 4]} isAnimationActive={false} />
                  <Bar dataKey="personal" stackId="self" fill="#0284c7" radius={[4, 4, 0, 0]} isAnimationActive={false} />
                </>
              ) : (
                <Bar dataKey="amount" radius={6} isAnimationActive={false}>
                  {trend.map((item) => {
                    const highlight = periodMode === "year" || item.key === month;
                    return (
                      <Cell
                        key={item.key}
                        fill={highlight ? "var(--chart-1)" : "var(--muted-foreground)"}
                        fillOpacity={highlight ? 1 : 0.35}
                      />
                    );
                  })}
                </Bar>
              )}
            </BarChart>
          </ChartContainer>
        </div>
      </figure>

      {showMemberChart && (
        <figure aria-labelledby="member-compare-title" className="brutal rounded-3xl bg-card p-4">
          <h2 id="member-compare-title" className="text-sm font-semibold">
            {selectedUserLabel
              ? t("personalSummaryTitle", { u: selectedUserLabel, m: pLabel })
              : t("sharedCompareTitle", { m: pLabel })}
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
                      {t("paidInSharedLabel")}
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
                      {t("inSharedPoolNote", {
                        sTotal: yen(sharedPeriodTotal),
                        u: selectedUserLabel,
                        uShared: yen(userSharedPeriodAmount),
                        sPct: userPctOfSharedPool,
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
                      data={sharedMemberShares.filter((m) => m.amount > 0)}
                      dataKey="amount"
                      nameKey="id"
                      innerRadius={56}
                      outerRadius={86}
                      strokeWidth={2}
                      isAnimationActive={false}
                    >
                      {sharedMemberShares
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
                {sharedMemberShares.map((m) => (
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

/* ======================= Budget ======================= */

function BudgetView({
  byCat,
  budgets,
  periodMode,
  onSet,
}: {
  byCat: { id: CategoryId; amount: number }[];
  budgets: Budgets;
  periodMode: PeriodMode;
  onSet: (id: CategoryId, v: number | null) => void;
}) {
  const spent = (id: CategoryId) => byCat.find((c) => c.id === id)?.amount ?? 0;
  const [editing, setEditing] = useState<CategoryId | null>(null);
  const [draft, setDraft] = useState("");
  const ordered = [...CATEGORIES].sort((a, b) => Number(!!budgets[b.id]) - Number(!!budgets[a.id]));
  const monthlySum = Object.values(budgets).reduce((s, v) => s + (v ?? 0), 0);

  return (
    <div>
      <div className="mb-3 flex items-center justify-between">
        <div>
          <h1 className="text-lg font-semibold">{t("monthlyBudget")}</h1>
          {periodMode === "year" && monthlySum > 0 && (
            <p className="text-xs text-muted-foreground">
              {t("annualBudgetHint", { b: yen(monthlySum) })}
            </p>
          )}
        </div>
        <CoinBuddy className="size-14" />
      </div>
      <ul className="divide-y">
        {ordered.map((c) => {
          const monthlyB = budgets[c.id];
          const b = monthlyB ? (periodMode === "year" ? monthlyB * 12 : monthlyB) : undefined;
          const s = spent(c.id);
          const pct = b ? Math.round((s / b) * 100) : null;
          const over = pct !== null && pct > 100;
          return (
            <li key={c.id} className="py-3">
              <div className="flex items-center gap-3">
                <span className={cn("brutal-sm grid size-10 shrink-0 place-items-center rounded-full", c.chip)}>
                  <CategoryBuddy id={c.id} className="size-7" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="truncate text-sm font-medium">{c.label}</span>
                    <span className="text-xs tabular-nums">
                      {yen(s)}
                      {b ? <span className="text-muted-foreground"> / {yen(b)}</span> : null}
                    </span>
                  </div>
                  {editing === c.id ? (
                    <form
                      className="mt-2 flex gap-2"
                      onSubmit={(ev) => {
                        ev.preventDefault();
                        const n = parseAmountInput(draft);
                        onSet(c.id, n > 0 ? n : null);
                        setEditing(null);
                      }}
                    >
                      <Label htmlFor={`b-${c.id}`} className="sr-only">{t("budgetFor", { c: c.label })} ({CURRENCY_SYMBOL[getCurrency()]})</Label>
                      <Input id={`b-${c.id}`} inputMode="numeric" autoFocus value={draft} onChange={(ev) => setDraft(ev.target.value)} placeholder={t("budgetPh")} className="h-8" />
                      <Button type="submit" size="sm">{t("save")}</Button>
                      <Button type="button" size="sm" variant="ghost" onClick={() => setEditing(null)}>{t("cancel")}</Button>
                    </form>
                  ) : b && monthlyB ? (
                    <>
                      <div
                        className="mt-1.5 h-2 overflow-hidden rounded-full bg-muted"
                        role="progressbar"
                        aria-label={t("budgetUsed", { c: c.label, p: pct ?? 0 })}
                        aria-valuenow={Math.min(pct ?? 0, 100)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                      >
                        <div className={cn("h-full rounded-full", over ? "bg-red-700" : "bg-primary")} style={{ width: `${Math.min(pct ?? 0, 100)}%` }} />
                      </div>
                      <div className="mt-1 flex justify-between text-xs">
                        <span className={cn(over ? "font-semibold text-red-700 dark:text-red-400" : "text-muted-foreground")}>
                          {over ? t("over", { x: yen(s - b) }) : t("remain", { x: yen(b - s), p: pct ?? 0 })}
                        </span>
                        <button type="button" className="font-medium text-primary underline-offset-2 hover:underline" onClick={() => { setEditing(c.id); setDraft(String(monthlyB)); }}>
                          {t("edit")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button type="button" className="mt-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline" onClick={() => { setEditing(c.id); setDraft(""); }}>
                      {t("setBudget")}
                    </button>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ======================= Editor (scan / manual / edit) ======================= */

function ExpenseEditor({
  open,
  mode,
  initial,
  history,
  defaultScope,
  defaultUserName,
  knownUsers,
  showUserField,
  ocrLang,
  ai,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  mode: "scan" | "manual" | "edit";
  initial?: Expense;
  history: Expense[];
  defaultScope: ExpenseScope;
  defaultUserName: string;
  knownUsers: string[];
  showUserField: boolean;
  ocrLang: OcrLang;
  ai: { apiKey: string; model: string } | null;
  onClose: () => void;
  onSave: (e: Expense) => void;
  onDelete: (id: string) => void;
}) {
  const confirm = useConfirm();
  const [step, setStep] = useState<"camera" | "form">(mode === "scan" ? "camera" : "form");
  const [photo, setPhoto] = useState<string | undefined>(initial?.photo);
  const [amount, setAmount] = useState(initial ? String(initial.amount) : "");
  const [merchant, setMerchant] = useState(initial?.merchant ?? "");
  const [date, setDate] = useState(initial?.date ?? todayISO());
  const [category, setCategory] = useState<CategoryId | null>(initial?.category ?? null);
  const [userPicked, setUserPicked] = useState(!!initial);
  const [payment, setPayment] = useState<Payment>(initial?.payment ?? "cash");
  const [note, setNote] = useState(initial?.note ?? "");
  const [scope, setScope] = useState<ExpenseScope>(
    initial ? (initial.scope === "personal" ? "personal" : "shared") : defaultScope,
  );
  const [uploader, setUploader] = useState(initial ? (initial.userName ?? "") : defaultUserName);
  const [error, setError] = useState<string | null>(null);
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
    if (shop) { setMerchant(shop); filled.push("merchant"); }
    if (r.date) { setDate(r.date); filled.push("date"); }
    const note = r.note || r.items.slice(0, 4).map((i) => i.name).join(", ");
    if (note) { setNote((n) => n || note); filled.push("note"); }
    if (r.isReceipt) {
      // The user's own past choice for this shop wins over the AI's pick.
      const past = shop ? suggestCategory(shop, others) : null;
      setCategory(past?.reason === "history" ? past.category : r.category);
      setUserPicked(true);
      if (past?.reason !== "history") filled.push("category");
      if (r.payment) { setPayment(r.payment); filled.push("payment"); }
    }
    setAutoFilled(new Set(filled));
    setOcr({ status: "done", filled, text: "", currency: r.currency ?? undefined, ids: r.ids, remembered: !!known, by: "ai", notReceipt: !r.isReceipt });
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
        // A VND receipt read into a ¥ app keeps the number as printed; the banner asks to check it.
        setAmount(String(cur === "USD" || g.currency === "USD" ? g.amount : Math.round(g.amount)));
        filled.push("amount");
      }
      const known = recallShop(g.ids);
      const shop = known ?? g.merchant;
      if (shop) { setMerchant(shop); filled.push("merchant"); }
      if (g.date) { setDate(g.date); filled.push("date"); }
      if (g.items.length) {
        const sep = /[\u3040-\u30ff\u3400-\u9fff]/.test(g.items.join("")) ? "、" : ", ";
        setNote((n) => n || g.items.slice(0, 4).join(sep) + (g.items.length > 4 ? "…" : ""));
        filled.push("note");
      }
      setAutoFilled(new Set(filled));
      setOcr({ status: "done", filled, text: g.text, currency: g.currency, ids: g.ids ?? [], remembered: !!known, by: "device", fallback });
    } catch {
      setOcr({ status: "failed", offline: typeof navigator !== "undefined" && navigator.onLine === false });
    }
  };
  const onPickFile = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    ev.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result !== "string") return;
      const original = reader.result;
      setPhoto(await shrinkPhoto(original));
      setStep("form");
      void runOcr(original);
    };
    reader.readAsDataURL(file);
  };
  const touched = (k: string) => setAutoFilled((f) => (f.has(k) ? new Set([...f].filter((x) => x !== k)) : f));
  const tag = (k: string) =>
    autoFilled.has(k) ? <span className="ml-1 rounded-full bg-lime-200 px-1.5 py-0.5 text-[10px] font-bold text-lime-900">{t("fromReceipt")}</span> : null;
  // Shrink the captured receipt (~40–80 KB) so it fits in browser storage.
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

  const others = useMemo(() => history.filter((h) => h.id !== initial?.id), [history, initial]);
  const suggestion = useMemo(() => suggestCategory(merchant, others), [merchant, others]);
  useEffect(() => {
    if (!userPicked) setCategory(suggestion?.category ?? null);
  }, [suggestion, userPicked]);

  const submit = (ev: React.FormEvent) => {
    ev.preventDefault();
    const n = parseAmountInput(amount);
    if (!n || n <= 0) return setError(t("errAmount"));
    if (!merchant.trim()) return setError(t("errMerchant"));
    if (!category) return setError(t("errCategory"));
    const cleanUploader = uploader.trim().slice(0, 40);
    if (scope === "personal" && !cleanUploader) return setError(t("errPersonalUser"));
    if (ocr.status === "done") rememberShop(ocr.ids, merchant);
    onSave({
      id: initial?.id ?? newId(),
      date,
      merchant: merchant.trim(),
      amount: n,
      category,
      payment,
      note: note.trim(),
      source: photo || initial?.source === "receipt" ? "receipt" : "manual",
      scope,
      userName: cleanUploader || undefined,
      photo,
    });
  };

  const title = mode === "edit" ? t("titleDetail") : step === "camera" ? t("scan") : t("titleAdd");

  return (
    <Sheet open={open} onOpenChange={(o) => !o && onClose()}>
      <SheetContent side="bottom" className="mx-auto max-h-[92dvh] max-w-md overflow-y-auto rounded-t-2xl">
        {/* Off-screen buffer used only to shrink the receipt photo before saving. */}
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
              <p className="brutal-sm relative mb-4 rounded-2xl rounded-bl-sm bg-yellow-100 px-3 py-2 text-sm font-medium text-yellow-950 dark:bg-yellow-900 dark:text-yellow-50">
                {t("cameraTip")}
              </p>
            </div>
            {/* Native phone camera: works even where the browser blocks live camera access
                (opened as a file, inside an embedded player, or permission denied). */}
            <label className="brutal flex w-full cursor-pointer items-center justify-center gap-2 rounded-2xl bg-lime-400 px-4 py-3 text-base font-extrabold text-lime-950 focus-within:ring-2 focus-within:ring-lime-900 focus-within:ring-offset-2 active:translate-x-0.5 active:translate-y-0.5">
              <Camera className="size-5" aria-hidden="true" />
              {t("openCamera")}
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="sr-only"
                onChange={onPickFile}
              />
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
            {photo && (
              <div className="flex items-center gap-3 rounded-xl border p-2">
                <img src={photo} alt={t("photoAlt")} className="h-20 w-16 rounded-md object-cover" />
                <div className="min-w-0 flex-1 text-xs" aria-live="polite">
                  {ocr.status === "ai" ? (
                    <>
                      <p className="flex items-center gap-1 font-semibold"><Sparkles className="size-3.5 shrink-0" aria-hidden="true" />{t("aiReading")}</p>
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
                      <div className="mt-1.5 h-2 overflow-hidden rounded-full border border-lime-950 bg-lime-50" aria-hidden="true">
                        <div className="h-full bg-lime-600 transition-all" style={{ width: `${Math.round((ocr.p.stage === "download" ? ocr.p.progress * 0.3 : 0.3 + ocr.p.progress * 0.7) * 100)}%` }} />
                      </div>
                      {ocr.p.stage === "download" && <p className="mt-1 text-muted-foreground">{t("ocrFirstTime")}</p>}
                    </>
                  ) : ocr.status === "done" ? (
                    ocr.notReceipt ? (
                      <p className="flex gap-1 font-medium text-amber-800"><Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{t("aiNotReceipt")}</p>
                    ) : ocr.filled.includes("amount") ? (
                      <>
                      <p className="flex gap-1 font-medium">
                        {ocr.by === "ai" ? <Sparkles className="mt-0.5 size-3 shrink-0" aria-hidden="true" /> : <Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />}
                        {t(ocr.by === "ai" ? "aiDone" : "ocrDone")}
                      </p>
                      {ocr.remembered && <p className="mt-1 font-semibold text-lime-800">{t("shopRemembered")}</p>}
                      {!ocr.remembered && ocr.ids.length > 0 && <p className="mt-1 text-muted-foreground">{t("shopWillRemember")}</p>}
                      {(["merchant", "note"] as const).some((k) => !ocr.filled.includes(k)) && (
                        <p className="mt-1 text-amber-800">
                          {t("ocrMissing", {
                            f: (["merchant", "note"] as const).filter((k) => !ocr.filled.includes(k)).map((k) => t(k)).join(", "),
                          })}
                        </p>
                      )}
                      </>
                    ) : (
                      <p className="flex gap-1 font-medium"><Info className="mt-0.5 size-3 shrink-0" aria-hidden="true" />{t("ocrNoTotal")}</p>
                    )
                  ) : ocr.status === "failed" ? (
                    <>
                      <p className="font-medium text-red-800">
                        {ocr.offline ? t("ocrOffline") : t("ocrFailed")} {t("fillByPhoto")}
                      </p>
                      {ocrSource && (
                        <button type="button" className="mt-1 font-semibold text-primary underline underline-offset-2" onClick={() => void runOcr(ocrSource)}>
                          {t("retry")}
                        </button>
                      )}
                    </>
                  ) : (
                    <p className="font-medium">{t("photoAttached")}</p>
                  )}
                </div>
                <Button type="button" variant="ghost" size="sm" onClick={() => setStep("camera")}>{t("retake")}</Button>
              </div>
            )}
            {ocr.status === "done" && ocr.fallback && (
              <p role="note" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-2 text-xs font-medium text-amber-950">
                {t("aiFallback", { r: ocr.fallback })}
              </p>
            )}
            {ocr.status === "failed" && aiFallbackNote && (
              <p role="note" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-2 text-xs font-medium text-amber-950">
                {t("aiFallback", { r: aiFallbackNote })}
              </p>
            )}
            {ocr.status === "done" && ocr.currency && ocr.currency !== getCurrency() && ocr.filled.includes("amount") && (
              <p role="note" className="rounded-xl border-2 border-amber-600 bg-amber-50 p-2 text-xs font-medium text-amber-950">
                {t("currencyMismatch", { c: ocr.currency, a: getCurrency() })}
              </p>
            )}
            {ocr.status === "done" && ocr.text.trim() && (
              <details className="rounded-xl border p-2 text-xs">
                <summary className="cursor-pointer font-medium">{t("ocrText")}</summary>
                <pre className="mt-1 max-h-40 overflow-auto font-sans whitespace-pre-wrap text-muted-foreground">{ocr.text.trim()}</pre>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="mt-1"
                  onClick={() => {
                    void navigator.clipboard
                      ?.writeText(ocr.text.trim())
                      .then(() => toast.success(t("copied")))
                      .catch(() => undefined);
                  }}
                >
                  {t("copyText")}
                </Button>
              </details>
            )}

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
                    "flex flex-col items-start rounded-xl border-2 p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                    scope === "shared"
                      ? "brutal-sm border-lime-950 bg-lime-300 text-lime-950"
                      : "border-border bg-card text-foreground",
                  )}
                >
                  <span className="flex items-center gap-1.5 text-xs font-extrabold">
                    <Users className="size-3.5 shrink-0" aria-hidden="true" />
                    {t("scopeShared")}
                  </span>
                  <span className="mt-0.5 text-[11px] opacity-80">{t("scopeSharedSub")}</span>
                </button>
                <button
                  type="button"
                  aria-pressed={scope === "personal"}
                  onClick={() => {
                    setScope("personal");
                    setError(null);
                  }}
                  className={cn(
                    "flex flex-col items-start rounded-xl border-2 p-2.5 text-left transition-all focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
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

              {(showUserField || scope === "personal") && (
                <div className="space-y-1.5 pt-1">
                  <Label htmlFor="uploader" className="text-xs font-semibold">
                    {t("paidBy")}
                  </Label>
                  {knownUsers.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {knownUsers.map((u) => {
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

            <div className="space-y-1.5">
              <Label htmlFor="amt">{t("amount", { sym: CURRENCY_SYMBOL[getCurrency()] })}{tag("amount")}</Label>
              <Input id="amt" inputMode={getCurrency() === "USD" ? "decimal" : "numeric"} autoFocus={!initial} value={amount} onChange={(e) => { setAmount(e.target.value); touched("amount"); }} placeholder="0" className="h-12 text-2xl font-bold tabular-nums" />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="mer">{t("merchant")}{tag("merchant")}</Label>
              <Input id="mer" value={merchant} onChange={(e) => { setMerchant(e.target.value); touched("merchant"); }} placeholder={t("merchantPh")} />
            </div>

            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium">{t("category")}{autoFilled.has("category") && <span className="ml-1 rounded-full bg-lime-200 px-1.5 py-0.5 text-[10px] font-bold text-lime-900">{t("aiPicked")}</span>}</legend>
              {suggestion && !userPicked && (
                <p className="text-xs text-muted-foreground" aria-live="polite">
                  {t("preselected")} <span className="font-medium text-foreground">{CATEGORY_BY_ID[suggestion.category].label}</span> ·{" "}
                  {t(suggestion.reason === "history" ? "reasonHistory" : "reasonDict")}
                </p>
              )}
              <div className="grid grid-cols-5 gap-1.5">
                {CATEGORIES.map((c) => {
                  const on = category === c.id;
                  return (
                    <button
                      key={c.id}
                      type="button"
                      aria-pressed={on}
                      onClick={() => { setCategory(c.id); setUserPicked(true); touched("category"); }}
                      className={cn(
                        "flex flex-col items-center gap-1 rounded-xl border p-1.5 text-[10.5px] leading-tight focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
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

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="date">{t("date")}{tag("date")}</Label>
                <Input id="date" type="date" value={date} max="2100-12-31" onChange={(e) => { if (e.target.value) { setDate(e.target.value); touched("date"); } }} />
              </div>
              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium">{t("payment")}{tag("payment")}</legend>
                <div className="flex flex-wrap gap-1">
                  {PAYMENTS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={payment === p.id}
                      onClick={() => { setPayment(p.id); touched("payment"); }}
                      className={cn(
                        "rounded-full border px-2 py-0.5 text-[11px] focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                        payment === p.id ? "border-primary bg-primary text-primary-foreground" : "bg-card",
                      )}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </fieldset>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="note">{t("note")}{tag("note")}</Label>
              <Textarea id="note" rows={2} value={note} onChange={(e) => { setNote(e.target.value); touched("note"); }} placeholder={t("notePh")} />
            </div>

            {error && <p role="alert" className="text-sm font-medium text-red-700 dark:text-red-400">{error}</p>}

            <Button type="submit" className="h-11 w-full text-base">{t("saveExpense")}</Button>
            {mode === "edit" && initial && (
              <Button
                type="button"
                variant="ghost"
                className="w-full text-red-700 dark:text-red-400"
                onClick={async () => {
                  if (await confirm({ title: t("deleteQ"), description: `${initial.merchant} · ${yen(initial.amount)}`, confirmLabel: t("delete"), cancelLabel: t("cancel"), destructive: true })) onDelete(initial.id);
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
  roomMembers,
  onRemoveRoomMember,
  onAssignUnassigned,
  roomGeminiKey,
  activeRoom,
  expenses,
  budgets,
  onSyncNow,
  onImport,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  onCommitMyName: (name: string) => Promise<void>;
  roomMembers: string[];
  onRemoveRoomMember: (member: string) => Promise<void>;
  onAssignUnassigned: (targetUser: string) => Promise<void>;
  roomGeminiKey: string;
  activeRoom?: string;
  expenses: Expense[];
  budgets: Budgets;
  onSyncNow: (cfg: SyncConfig) => Promise<void>;
  onImport: (data: { expenses: Expense[]; budgets: Budgets }) => void;
}) {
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
            onRemoveRoomMember={onRemoveRoomMember}
            onAssignUnassigned={onAssignUnassigned}
            expenses={expenses}
            budgets={budgets}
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
          <BackupSettings expenses={expenses} budgets={budgets} onImport={onImport} />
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
  onImport,
}: {
  expenses: Expense[];
  budgets: Budgets;
  onImport: (data: { expenses: Expense[]; budgets: Budgets }) => void;
}) {
  const confirm = useConfirm();
  const exportJson = () => {
    const json = serializeBackup(expenses, budgets);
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
  onSyncNow: (cfg: SyncConfig) => Promise<void>;
}) {
  const [test, setTest] = useState<{ state: "idle" | "busy" | "ok" | "fail"; reason?: string }>({ state: "idle" });
  const [pushing, setPushing] = useState(false);
  const [nameDraft, setNameDraft] = useState(settings.userName);

  useEffect(() => {
    setNameDraft(settings.userName);
  }, [settings.userName]);

  const unassignedCount = useMemo(
    () => expenses.filter((e) => !(e.userName ?? "").trim()).length,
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
      if (Object.keys(budgets).length) await pushBudgets(validCfg, budgets);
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
