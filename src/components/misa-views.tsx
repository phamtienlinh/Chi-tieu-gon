import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  ArrowRightLeft,
  CalendarDays,
  Check,
  Pause,
  Pencil,
  Play,
  Plus,
  Repeat,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Users,
  User as UserIcon,
  Wallet as WalletIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CategoryBuddy } from "@/components/category-buddies";
import { CoinBuddy } from "@/components/mascots";
import { EmptyState } from "@/components/states";
import { getLang, t } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import {
  CATEGORIES,
  CATEGORY_BY_ID,
  CURRENCY_SYMBOL,
  INCOME_CATEGORIES,
  INCOME_CATEGORY_BY_ID,
  SHARED_WALLET_OWNER,
  WALLET_KIND_ICON,
  compactAmount,
  computeWalletSummaries,
  dayLabel,
  ensureOwnerWallets,
  getCurrency,
  newId,
  parseAmountInput,
  resolveWalletIdForOwner,
  todayISO,
  walletOwnerKey,
  walletsForOwner,
  yen,
  type Budgets,
  type CategoryId,
  type Expense,
  type ExpenseScope,
  type IncomeCategoryId,
  type PeriodMode,
  type RecurringFreq,
  type RecurringRule,
  type Wallet,
  type WalletKind,
} from "@/lib/expenses";

const WALLET_COLORS: Record<WalletKind, string> = {
  cash: "#4d7c0f",
  bank: "#1d4ed8",
  ic: "#0e7490",
  ewallet: "#be185d",
  shared: "#059669",
};

/* ======================= Cashflow Strip (Thu - Chi - Còn dư) ======================= */

export function CashflowStrip({
  income,
  expense,
  onAddIncome,
}: {
  income: number;
  expense: number;
  onAddIncome: () => void;
}) {
  const net = income - expense;
  return (
    <div className="brutal rounded-3xl bg-card p-3.5">
      <div className="grid grid-cols-3 divide-x text-center">
        <button
          type="button"
          onClick={onAddIncome}
          className="min-w-0 px-1.5 text-left transition-opacity hover:opacity-80 focus-visible:outline-none"
        >
          <span className="flex items-center gap-1 text-[11px] font-bold text-emerald-800">
            <TrendingUp className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("totalIncome")}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm font-extrabold text-emerald-700 tabular-nums">
            +{yen(income)}
          </span>
        </button>
        <div className="min-w-0 px-2 text-left">
          <span className="flex items-center gap-1 text-[11px] font-bold text-rose-800">
            <TrendingDown className="size-3 shrink-0" aria-hidden="true" />
            <span className="truncate">{t("totalExpense")}</span>
          </span>
          <span className="mt-0.5 block truncate text-sm font-extrabold text-rose-700 tabular-nums">
            -{yen(expense)}
          </span>
        </div>
        <div className="min-w-0 pl-2 text-left">
          <span className="block truncate text-[11px] font-bold text-muted-foreground">{t("netBalance")}</span>
          <span
            className={cn(
              "mt-0.5 block truncate text-sm font-extrabold tabular-nums",
              net >= 0 ? "text-lime-900" : "text-red-700",
            )}
          >
            {net >= 0 ? `+${yen(net)}` : yen(net)}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ======================= Calendar Month View (MISA Lịch Thu Chi) ======================= */

export function CalendarTransactionsView({
  month,
  items,
  onAddOnDay,
  renderRow,
}: {
  month: string;
  items: Expense[];
  onAddOnDay: (dateIso: string) => void;
  renderRow: (e: Expense) => ReactNode;
}) {
  const today = todayISO();
  const defaultDay = today.slice(0, 7) === month ? today : `${month}-01`;
  const [selectedDay, setSelectedDay] = useState<string>(defaultDay);

  // Keep selectedDay inside active month
  const activeDay = selectedDay.slice(0, 7) === month ? selectedDay : defaultDay;

  const [y, m] = month.split("-").map(Number);
  const daysInMonth = new Date(y, m, 0).getDate();
  // Monday = 0 .. Sunday = 6
  const firstDowMon = (new Date(y, m - 1, 1).getDay() + 6) % 7;

  const byDate = useMemo(() => {
    const map = new Map<string, { income: number; expense: number; list: Expense[] }>();
    for (const e of items) {
      if (e.date.slice(0, 7) !== month) continue;
      const cur = map.get(e.date) ?? { income: 0, expense: 0, list: [] };
      const txType = e.type ?? "expense";
      if (txType === "income") cur.income += e.amount;
      else if (txType === "expense") cur.expense += e.amount;
      cur.list.push(e);
      map.set(e.date, cur);
    }
    return map;
  }, [items, month]);

  const weekdays =
    getLang() === "ja"
      ? ["月", "火", "水", "木", "金", "土", "日"]
      : getLang() === "en"
        ? ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
        : ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];

  const dayCells: (number | null)[] = [
    ...Array.from({ length: firstDowMon }, () => null),
    ...Array.from({ length: daysInMonth }, (_, idx) => idx + 1),
  ];

  const activeData = byDate.get(activeDay);

  return (
    <div className="space-y-3">
      <div className="brutal rounded-3xl bg-card p-3">
        <div className="mb-1.5 grid grid-cols-7 text-center text-[11px] font-bold text-muted-foreground">
          {weekdays.map((w, i) => (
            <div key={w} className={cn(i === 5 && "text-sky-700", i === 6 && "text-rose-700")}>
              {w}
            </div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {dayCells.map((d, idx) => {
            if (d === null) return <div key={`blank-${idx}`} className="h-13" />;
            const iso = `${month}-${String(d).padStart(2, "0")}`;
            const cell = byDate.get(iso);
            const isSelected = iso === activeDay;
            const isToday = iso === today;
            return (
              <button
                key={iso}
                type="button"
                onClick={() => setSelectedDay(iso)}
                className={cn(
                  "flex h-13 flex-col items-center justify-start rounded-xl border p-1 text-center transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
                  isSelected
                    ? "border-2 border-lime-950 bg-lime-200/80 shadow-[1px_1px_0_0_rgb(26_46_5)]"
                    : isToday
                      ? "border-lime-700 bg-lime-50"
                      : "border-border/60 bg-background hover:border-lime-800",
                )}
              >
                <span className={cn("text-[11px] font-bold leading-none", isToday && "text-lime-900 underline")}>
                  {d}
                </span>
                {cell && cell.income > 0 && (
                  <span className="mt-0.5 max-w-full truncate text-[9px] font-bold leading-tight text-emerald-700 tabular-nums">
                    +{compactAmount(cell.income)}
                  </span>
                )}
                {cell && cell.expense > 0 && (
                  <span className="mt-0.5 max-w-full truncate text-[9px] font-bold leading-tight text-rose-700 tabular-nums">
                    -{compactAmount(cell.expense)}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="brutal rounded-3xl bg-card p-3.5">
        <div className="mb-2 flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold">{dayLabel(activeDay)}</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-7 gap-1 rounded-full border-lime-900 bg-lime-100 px-2.5 text-xs font-bold text-lime-950 hover:bg-lime-200"
            onClick={() => onAddOnDay(activeDay)}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            {t("addOnDay", { d: `${Number(activeDay.slice(8))}/${Number(activeDay.slice(5, 7))}` })}
          </Button>
        </div>
        {!activeData || activeData.list.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground">{t("noTxOnDay")}</p>
        ) : (
          <ul className="divide-y">{activeData.list.map((e) => renderRow(e))}</ul>
        )}
      </div>
    </div>
  );
}

/* ======================= Plan Hub: Wallets + Budgets + Recurring ======================= */

export function PlanHubView({
  wallets,
  allExpenses,
  byCat,
  budgets,
  recurring,
  knownUsers,
  selectedUser,
  onSelectUser,
  periodMode,
  onSaveWallets,
  onSetBudget,
  onSaveRecurring,
  onTriggerRecurringNow,
  onOpenTransfer,
}: {
  wallets: Wallet[];
  allExpenses: Expense[];
  byCat: { id: CategoryId; amount: number }[];
  budgets: Budgets;
  recurring: RecurringRule[];
  knownUsers: string[];
  selectedUser: string;
  onSelectUser: (u: string) => void;
  periodMode: PeriodMode;
  onSaveWallets: (next: Wallet[]) => void;
  onSetBudget: (id: CategoryId, v: number | null) => void;
  onSaveRecurring: (next: RecurringRule[]) => void;
  onTriggerRecurringNow: (rule: RecurringRule) => void;
  onOpenTransfer: () => void;
}) {
  const [subTab, setSubTab] = useState<"wallets" | "budget" | "recurring">("wallets");
  const activeOwner =
    selectedUser === "all" || selectedUser === "__unassigned__" ? SHARED_WALLET_OWNER : selectedUser;

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border-2 border-lime-950 bg-lime-950 p-1 text-lime-50">
        {(
          [
            { id: "wallets", label: t("subWallets"), icon: WalletIcon },
            { id: "budget", label: t("subBudget"), icon: Target },
            { id: "recurring", label: t("subRecurring"), icon: Repeat },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = subTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setSubTab(item.id)}
              className={cn(
                "flex items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-extrabold transition-colors",
                active ? "bg-lime-300 text-lime-950" : "text-lime-100/80 hover:text-lime-50",
              )}
            >
              <Icon className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {subTab === "wallets" && (
        <WalletsPanel
          wallets={wallets}
          allExpenses={allExpenses}
          knownUsers={knownUsers}
          activeOwner={activeOwner}
          onSelectOwner={(owner) => onSelectUser(owner === SHARED_WALLET_OWNER ? "all" : owner)}
          onSaveWallets={onSaveWallets}
          onOpenTransfer={onOpenTransfer}
        />
      )}
      {subTab === "budget" && (
        <BudgetPanel byCat={byCat} budgets={budgets} periodMode={periodMode} onSet={onSetBudget} />
      )}
      {subTab === "recurring" && (
        <RecurringPanel
          recurring={recurring}
          wallets={wallets}
          knownUsers={knownUsers}
          activeOwner={activeOwner}
          onSaveRecurring={onSaveRecurring}
          onTriggerNow={onTriggerRecurringNow}
        />
      )}
    </div>
  );
}

/* ---------- 1. Wallets Panel (Separated per Chung / Anh bé / Em bé) ---------- */

function WalletsPanel({
  wallets,
  allExpenses,
  knownUsers,
  activeOwner,
  onSelectOwner,
  onSaveWallets,
  onOpenTransfer,
}: {
  wallets: Wallet[];
  allExpenses: Expense[];
  knownUsers: string[];
  activeOwner: string;
  onSelectOwner: (owner: string) => void;
  onSaveWallets: (next: Wallet[]) => void;
  onOpenTransfer: () => void;
}) {
  const fullWallets = useMemo(() => ensureOwnerWallets(wallets, knownUsers), [wallets, knownUsers]);
  const allSummaries = useMemo(
    () => computeWalletSummaries(fullWallets, allExpenses, knownUsers),
    [fullWallets, allExpenses, knownUsers],
  );

  const activeOwnerKey = walletOwnerKey(activeOwner);
  const isSharedView = activeOwnerKey === SHARED_WALLET_OWNER;

  const summaries = useMemo(
    () => allSummaries.filter((s) => walletOwnerKey(s.wallet.owner) === activeOwnerKey),
    [allSummaries, activeOwnerKey],
  );
  const totalAssets = summaries.reduce((s, w) => s + w.balance, 0);

  // Per-bucket balance cards (`Chung`, `Anh bé`, `Em bé`, ...) so user sees & switches all wallet buckets clearly!
  const bucketTotals = useMemo(() => {
    const buckets: { id: string; label: string; isShared: boolean; balance: number }[] = [
      {
        id: SHARED_WALLET_OWNER,
        label: t("userCommon"),
        isShared: true,
        balance: allSummaries
          .filter((s) => walletOwnerKey(s.wallet.owner) === SHARED_WALLET_OWNER)
          .reduce((acc, s) => acc + s.balance, 0),
      },
      ...knownUsers.map((u) => ({
        id: u,
        label: u,
        isShared: false,
        balance: allSummaries
          .filter((s) => walletOwnerKey(s.wallet.owner) === walletOwnerKey(u))
          .reduce((acc, s) => acc + s.balance, 0),
      })),
    ];
    return buckets;
  }, [allSummaries, knownUsers]);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editInitial, setEditInitial] = useState("");

  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newKind, setNewKind] = useState<WalletKind>("bank");
  const [newInit, setNewInit] = useState("");

  useEffect(() => {
    setEditingId(null);
    setAdding(false);
  }, [activeOwnerKey]);

  const kindOptions: { id: WalletKind; label: string }[] = [
    { id: "cash", label: t("walletCash") },
    { id: "bank", label: t("walletBank") },
    { id: "ic", label: t("walletIc") },
    { id: "ewallet", label: t("walletEwallet") },
    { id: "shared", label: t("walletShared") },
  ];

  return (
    <div className="space-y-4">
      {bucketTotals.length > 1 && (
        <div className="brutal rounded-3xl bg-card p-3">
          <p className="mb-2 text-[11px] font-bold text-muted-foreground">{t("walletsByBucketTitle")}</p>
          <div className="grid grid-cols-3 gap-1.5">
            {bucketTotals.map((b) => {
              const active = walletOwnerKey(b.id) === activeOwnerKey;
              return (
                <button
                  key={b.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onSelectOwner(b.id)}
                  className={cn(
                    "min-w-0 rounded-2xl border-2 p-2 text-left transition-colors",
                    active
                      ? "border-lime-950 bg-lime-900 text-lime-50 shadow-[2px_2px_0_0_rgb(26_46_5)]"
                      : "border-lime-950/25 bg-lime-50/60 text-foreground hover:border-lime-950",
                  )}
                >
                  <span className="flex items-center gap-1 text-[11px] font-extrabold">
                    {b.isShared ? (
                      <Users className="size-3 shrink-0" aria-hidden="true" />
                    ) : (
                      <UserIcon className="size-3 shrink-0" aria-hidden="true" />
                    )}
                    <span className="truncate">{b.label}</span>
                  </span>
                  <span
                    className={cn(
                      "mt-0.5 block truncate text-xs font-extrabold tabular-nums",
                      !active && b.balance < 0 && "text-red-700",
                    )}
                  >
                    {yen(b.balance)}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div
        className={cn(
          "brutal rounded-3xl p-4",
          isSharedView ? "bg-lime-200 text-lime-950" : "bg-sky-100 text-sky-950",
        )}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="flex items-center gap-1.5 text-xs font-bold opacity-85">
              {isSharedView ? (
                <Users className="size-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <UserIcon className="size-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">
                {isSharedView ? t("walletsOfShared") : t("walletsOfMember", { u: activeOwner })}
              </span>
            </p>
            <p className="mt-0.5 truncate text-3xl font-extrabold tabular-nums">{yen(totalAssets)}</p>
          </div>
          <Button
            type="button"
            size="sm"
            onClick={onOpenTransfer}
            className="shrink-0 gap-1.5 rounded-full border-2 border-lime-950 bg-lime-950 text-xs font-bold text-lime-50 hover:bg-lime-900"
          >
            <ArrowRightLeft className="size-3.5" aria-hidden="true" />
            {t("txTransfer")}
          </Button>
        </div>
      </div>

      <ul className="space-y-2.5">
        {summaries.map(({ wallet, income, expense, transferIn, transferOut, balance }) => {
          const Icon = WALLET_KIND_ICON[wallet.kind] ?? WalletIcon;
          const isEditing = editingId === wallet.id;
          const isBaseSlot = Boolean(wallet.paymentSlot);
          const inTotal = income + transferIn;
          const outTotal = expense + transferOut;
          return (
            <li key={wallet.id} className="brutal-sm rounded-2xl border-2 border-lime-950 bg-card p-3">
              {isEditing ? (
                <form
                  className="space-y-2"
                  onSubmit={(ev) => {
                    ev.preventDefault();
                    const initAmt = parseAmountInput(editInitial, true);
                    onSaveWallets(
                      fullWallets.map((w) =>
                        w.id === wallet.id
                          ? { ...w, name: editName.trim() || w.name, initialBalance: initAmt }
                          : w,
                      ),
                    );
                    setEditingId(null);
                  }}
                >
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">{t("walletName")}</Label>
                      <Input value={editName} onChange={(e) => setEditName(e.target.value)} className="h-8" />
                    </div>
                    <div>
                      <Label className="text-xs">{t("initialBalance")}</Label>
                      <Input
                        inputMode="numeric"
                        value={editInitial}
                        onChange={(e) => setEditInitial(e.target.value)}
                        placeholder="0"
                        className="h-8"
                      />
                    </div>
                  </div>
                  <div className="flex justify-end gap-1.5">
                    <Button type="button" size="sm" variant="ghost" onClick={() => setEditingId(null)}>
                      {t("cancel")}
                    </Button>
                    <Button type="submit" size="sm" className="gap-1">
                      <Check className="size-3.5" /> {t("save")}
                    </Button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center gap-3">
                  <span
                    className="grid size-10 shrink-0 place-items-center rounded-2xl text-white"
                    style={{ backgroundColor: wallet.color }}
                  >
                    <Icon className="size-5" aria-hidden="true" />
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-sm font-extrabold">{wallet.name}</span>
                      <span
                        className={cn(
                          "shrink-0 text-base font-extrabold tabular-nums",
                          balance < 0 ? "text-red-700" : "text-foreground",
                        )}
                      >
                        {yen(balance)}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-muted-foreground tabular-nums">
                      <span className="truncate">
                        {t("initialBalance")}: {yen(wallet.initialBalance)} · +{yen(inTotal)} · -{yen(outTotal)}
                      </span>
                      <span className="flex shrink-0 items-center gap-2">
                        <button
                          type="button"
                          aria-label={t("edit")}
                          onClick={() => {
                            setEditingId(wallet.id);
                            setEditName(wallet.name);
                            setEditInitial(String(wallet.initialBalance));
                          }}
                          className="text-lime-900 hover:underline"
                        >
                          <Pencil className="size-3.5" />
                        </button>
                        {!isBaseSlot && (
                          <button
                            type="button"
                            aria-label={t("delete")}
                            onClick={() => onSaveWallets(fullWallets.filter((w) => w.id !== wallet.id))}
                            className="text-red-700 hover:underline"
                          >
                            <Trash2 className="size-3.5" />
                          </button>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      {adding ? (
        <form
          className="brutal space-y-3 rounded-3xl bg-card p-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!newName.trim()) return;
            const next: Wallet = {
              id: `w_${newId()}`,
              name: newName.trim(),
              kind: newKind,
              initialBalance: parseAmountInput(newInit, true),
              color: WALLET_COLORS[newKind],
              owner: isSharedView ? SHARED_WALLET_OWNER : activeOwner,
            };
            onSaveWallets([...fullWallets, next]);
            setNewName("");
            setNewInit("");
            setAdding(false);
          }}
        >
          <div className="space-y-1">
            <Label htmlFor="new-w-name">{t("walletName")}</Label>
            <Input
              id="new-w-name"
              autoFocus
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t("walletNamePh")}
            />
          </div>
          <div className="space-y-1">
            <Label>{t("walletKind")}</Label>
            <div className="flex flex-wrap gap-1.5">
              {kindOptions.map((k) => (
                <button
                  key={k.id}
                  type="button"
                  aria-pressed={newKind === k.id}
                  onClick={() => setNewKind(k.id)}
                  className={cn(
                    "rounded-full border px-2.5 py-1 text-xs font-semibold",
                    newKind === k.id ? "border-lime-950 bg-lime-900 text-lime-50" : "bg-background",
                  )}
                >
                  {k.label}
                </button>
              ))}
            </div>
          </div>
          <div className="space-y-1">
            <Label htmlFor="new-w-init">
              {t("initialBalance")} ({CURRENCY_SYMBOL[getCurrency()]})
            </Label>
            <Input
              id="new-w-init"
              inputMode="numeric"
              value={newInit}
              onChange={(e) => setNewInit(e.target.value)}
              placeholder="0"
            />
          </div>
          <div className="flex gap-2">
            <Button type="submit" className="flex-1">
              {t("save")}
            </Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>
              {t("cancel")}
            </Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full gap-1.5 rounded-2xl border-2 border-dashed border-lime-900 bg-card py-5 font-bold text-lime-950"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {isSharedView ? t("addWalletForSharedBtn") : t("addWalletForMemberBtn", { u: activeOwner })}
        </Button>
      )}
    </div>
  );
}

/* ---------- 2. Budget Panel ---------- */

function BudgetPanel({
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
          <h2 className="text-lg font-semibold">{t("monthlyBudget")}</h2>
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
                      <Label htmlFor={`b-${c.id}`} className="sr-only">
                        {t("budgetFor", { c: c.label })} ({CURRENCY_SYMBOL[getCurrency()]})
                      </Label>
                      <Input
                        id={`b-${c.id}`}
                        inputMode="numeric"
                        autoFocus
                        value={draft}
                        onChange={(ev) => setDraft(ev.target.value)}
                        placeholder={t("budgetPh")}
                        className="h-8"
                      />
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
                        <button
                          type="button"
                          className="font-medium text-primary underline-offset-2 hover:underline"
                          onClick={() => {
                            setEditing(c.id);
                            setDraft(String(monthlyB));
                          }}
                        >
                          {t("edit")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="mt-0.5 text-xs font-medium text-primary underline-offset-2 hover:underline"
                      onClick={() => {
                        setEditing(c.id);
                        setDraft("");
                      }}
                    >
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

/* ---------- 3. Recurring Rules Panel ---------- */

function RecurringPanel({
  recurring,
  wallets,
  knownUsers,
  activeOwner,
  onSaveRecurring,
  onTriggerNow,
}: {
  recurring: RecurringRule[];
  wallets: Wallet[];
  knownUsers: string[];
  activeOwner: string;
  onSaveRecurring: (next: RecurringRule[]) => void;
  onTriggerNow: (rule: RecurringRule) => void;
}) {
  const isSharedActive = walletOwnerKey(activeOwner) === SHARED_WALLET_OWNER;
  const fullWallets = useMemo(() => ensureOwnerWallets(wallets, knownUsers), [wallets, knownUsers]);

  const [adding, setAdding] = useState(false);
  const [type, setType] = useState<"expense" | "income">("expense");
  const [scope, setScope] = useState<ExpenseScope>(isSharedActive ? "shared" : "personal");
  const [userName, setUserName] = useState(isSharedActive ? (knownUsers[0] ?? "") : activeOwner);
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState<CategoryId>("household");
  const [incomeCategory, setIncomeCategory] = useState<IncomeCategoryId>("salary");

  const formOwner = scope === "personal" && userName.trim() ? userName.trim() : SHARED_WALLET_OWNER;
  const formWallets = useMemo(() => walletsForOwner(fullWallets, formOwner), [fullWallets, formOwner]);
  const [walletId, setWalletId] = useState(() => resolveWalletIdForOwner("card", formOwner, fullWallets));
  const [freq, setFreq] = useState<RecurringFreq>("monthly");
  const [dayOfMonth, setDayOfMonth] = useState("25");

  useEffect(() => {
    setScope(isSharedActive ? "shared" : "personal");
    if (!isSharedActive) setUserName(activeOwner);
  }, [activeOwner, isSharedActive]);

  useEffect(() => {
    setWalletId((prev) => resolveWalletIdForOwner(prev, formOwner, fullWallets));
  }, [formOwner, fullWallets]);

  const visibleRecurring = useMemo(
    () =>
      recurring.filter((r) =>
        isSharedActive
          ? r.scope !== "personal"
          : r.scope === "personal" && walletOwnerKey(r.userName) === walletOwnerKey(activeOwner),
      ),
    [recurring, isSharedActive, activeOwner],
  );

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-base font-extrabold">{t("recurringTitle")}</h2>
        <p className="text-xs text-muted-foreground">{t("recurringHint")}</p>
      </div>

      {visibleRecurring.length === 0 && !adding ? (
        <EmptyState icon={CalendarDays} title={t("emptyRecurring")} className="py-6" />
      ) : (
        <ul className="space-y-2.5">
          {visibleRecurring.map((r) => {
            const isIncome = r.type === "income";
            const catName = isIncome
              ? INCOME_CATEGORY_BY_ID[r.incomeCategory ?? "salary"]?.label
              : CATEGORY_BY_ID[r.category]?.label;
            return (
              <li
                key={r.id}
                className={cn(
                  "brutal-sm rounded-2xl border-2 border-lime-950 bg-card p-3",
                  !r.active && "opacity-60",
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-sm font-extrabold">{r.title}</span>
                      <span
                        className={cn(
                          "rounded-full px-1.5 py-0.5 text-[10px] font-bold",
                          r.scope === "personal" ? "bg-sky-100 text-sky-950" : "bg-lime-200 text-lime-950",
                        )}
                      >
                        {r.scope === "personal" ? `${t("scopeTagPersonal")} · ${r.userName ?? ""}` : t("scopeTagShared")}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {catName} ·{" "}
                      {r.freq === "monthly" ? t("recEveryMonthOn", { d: r.dayOfMonth }) : t("recEveryWeek")}
                    </p>
                  </div>
                  <span
                    className={cn(
                      "shrink-0 text-sm font-extrabold tabular-nums",
                      isIncome ? "text-emerald-700" : "text-rose-700",
                    )}
                  >
                    {isIncome ? `+${yen(r.amount)}` : `-${yen(r.amount)}`}
                  </span>
                </div>
                <div className="mt-2 flex items-center justify-end gap-2 border-t pt-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-7 px-2.5 text-xs"
                    onClick={() => onTriggerNow(r)}
                  >
                    <Plus className="mr-1 size-3" /> {t("recRunNow")}
                  </Button>
                  <button
                    type="button"
                    aria-label={r.active ? "Pause" : "Resume"}
                    onClick={() =>
                      onSaveRecurring(recurring.map((x) => (x.id === r.id ? { ...x, active: !x.active } : x)))
                    }
                    className="rounded-full border p-1.5 hover:bg-muted"
                  >
                    {r.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}
                  </button>
                  <button
                    type="button"
                    aria-label={t("delete")}
                    onClick={() => onSaveRecurring(recurring.filter((x) => x.id !== r.id))}
                    className="rounded-full border p-1.5 text-red-700 hover:bg-red-50"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </li>
            );
          })}
        </ul>
      )}

      {adding ? (
        <form
          className="brutal space-y-3 rounded-3xl bg-card p-4"
          onSubmit={(ev) => {
            ev.preventDefault();
            const n = parseAmountInput(amount);
            if (!title.trim() || n <= 0) return;
            const next: RecurringRule = {
              id: `rec_${newId()}`,
              title: title.trim(),
              type,
              amount: n,
              category,
              incomeCategory: type === "income" ? incomeCategory : undefined,
              walletId,
              scope,
              userName: scope === "personal" ? userName.trim() || knownUsers[0] : undefined,
              freq,
              dayOfMonth: Math.min(31, Math.max(1, Number(dayOfMonth) || 1)),
              dayOfWeek: 1,
              active: true,
            };
            onSaveRecurring([...recurring, next]);
            setTitle("");
            setAmount("");
            setAdding(false);
          }}
        >
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setType("expense")}
              className={cn(
                "rounded-xl border-2 py-1.5 text-xs font-extrabold",
                type === "expense" ? "border-lime-950 bg-rose-100 text-rose-950" : "bg-background",
              )}
            >
              {t("txExpense")}
            </button>
            <button
              type="button"
              onClick={() => setType("income")}
              className={cn(
                "rounded-xl border-2 py-1.5 text-xs font-extrabold",
                type === "income" ? "border-lime-950 bg-emerald-100 text-emerald-950" : "bg-background",
              )}
            >
              {t("txIncome")}
            </button>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => setScope("shared")}
              className={cn(
                "flex items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-bold",
                scope === "shared" ? "border-lime-950 bg-lime-300 text-lime-950" : "bg-background",
              )}
            >
              <Users className="size-3.5" /> {t("scopeShared")}
            </button>
            <button
              type="button"
              onClick={() => setScope("personal")}
              className={cn(
                "flex items-center justify-center gap-1 rounded-xl border py-1.5 text-xs font-bold",
                scope === "personal" ? "border-sky-950 bg-sky-200 text-sky-950" : "bg-background",
              )}
            >
              <UserIcon className="size-3.5" /> {t("scopePersonal")}
            </button>
          </div>

          {scope === "personal" && (
            <div className="flex flex-wrap gap-1.5">
              {knownUsers.map((u) => (
                <button
                  key={u}
                  type="button"
                  onClick={() => setUserName(u)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-xs font-bold",
                    userName.toLowerCase() === u.toLowerCase()
                      ? "border-lime-950 bg-lime-900 text-lime-50"
                      : "bg-background",
                  )}
                >
                  {u}
                </button>
              ))}
            </div>
          )}

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">{t("recTitleLabel")}</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t("recTitlePh")} />
            </div>
            <div>
              <Label className="text-xs">{t("amount", { sym: CURRENCY_SYMBOL[getCurrency()] })}</Label>
              <Input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs">{t("category")}</Label>
            {type === "expense" ? (
              <div className="flex flex-wrap gap-1">
                {CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setCategory(c.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs",
                      category === c.id ? "border-primary bg-primary text-primary-foreground font-semibold" : "bg-background",
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            ) : (
              <div className="flex flex-wrap gap-1">
                {INCOME_CATEGORIES.map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => setIncomeCategory(c.id)}
                    className={cn(
                      "rounded-full border px-2.5 py-0.5 text-xs",
                      incomeCategory === c.id ? "border-emerald-800 bg-emerald-700 text-white font-semibold" : "bg-background",
                    )}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <Label className="text-xs">{t("walletLabel")}</Label>
              <select
                value={walletId}
                onChange={(e) => setWalletId(e.target.value)}
                className="flex h-9 w-full rounded-md border bg-background px-2 text-xs"
              >
                {formWallets.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <Label className="text-xs">{t("recDayOfMonth")}</Label>
              <div className="flex gap-1">
                <select
                  value={freq}
                  onChange={(e) => setFreq(e.target.value as RecurringFreq)}
                  className="h-9 rounded-md border bg-background px-1.5 text-xs"
                >
                  <option value="monthly">{t("recFreqMonthly")}</option>
                  <option value="weekly">{t("recFreqWeekly")}</option>
                </select>
                {freq === "monthly" && (
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={dayOfMonth}
                    onChange={(e) => setDayOfMonth(e.target.value)}
                    className="h-9 w-16"
                  />
                )}
              </div>
            </div>
          </div>

          <div className="flex gap-2">
            <Button type="submit" className="flex-1">{t("save")}</Button>
            <Button type="button" variant="ghost" onClick={() => setAdding(false)}>{t("cancel")}</Button>
          </div>
        </form>
      ) : (
        <Button
          type="button"
          variant="outline"
          className="w-full gap-1.5 rounded-2xl border-2 border-dashed border-lime-900 bg-card py-5 font-bold text-lime-950"
          onClick={() => setAdding(true)}
        >
          <Plus className="size-4" aria-hidden="true" />
          {t("addRecurringBtn")}
        </Button>
      )}
    </div>
  );
}
