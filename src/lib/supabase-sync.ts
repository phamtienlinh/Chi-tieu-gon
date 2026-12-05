/**
 * Zero-dependency Supabase PostgREST + Realtime client for shared expense rooms.
 *
 * Security & privacy design:
 * - Every HTTP call passes header `x-room-code: <room_code>` so PostgreSQL RLS policies
 *   can restrict SELECT / INSERT / UPDATE / DELETE strictly to callers who know the exact
 *   secret room code (listing other rooms is impossible).
 * - Room expenses and room budgets live in two tiny tables (`shared_expenses`, `shared_rooms`)
 *   so two people saving different receipts at the exact same instant never overwrite each other.
 * - Live updates arrive via Supabase Realtime Phoenix WebSocket (`postgres_changes`), with a
 *   lightweight periodic refresh when the tab regains focus as a safety net.
 */
import {
  packBudgetsWithMeta,
  parseBackup,
  serializeBackup,
  type Budgets,
  type Expense,
  type RecurringRule,
  type Wallet,
} from "./expenses.ts";

export type SyncConfig = {
  url: string;
  anonKey: string;
  room: string;
};

export type SyncErrorCode =
  | "incomplete"
  | "network"
  | "bad-auth"
  | "no-schema"
  | "failed";

export class SyncError extends Error {
  code: SyncErrorCode;
  constructor(code: SyncErrorCode, detail?: string) {
    super(detail || code);
    this.code = code;
  }
}

export const DEFAULT_SUPABASE_URL = "https://iljobabngjteyqxwmely.supabase.co";
export const DEFAULT_SUPABASE_ANON_KEY =
  "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imlsam9iYWJuZ2p0ZXlxeHdtZWx5Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NTU0MzksImV4cCI6MjExMTUzMTQzOX0.lIinW44q4lSGNGaHkraEcr7XCl1bCmwQ9_SeBoqTdI4";

export const SUPABASE_SETUP_SQL = `-- Chạy đoạn SQL này 1 lần duy nhất trong Supabase → SQL Editor → New query → Run:

create table if not exists public.shared_expenses (
  room_code text not null,
  id text not null,
  data jsonb not null,
  updated_at timestamptz not null default now(),
  primary key (room_code, id)
);

create table if not exists public.shared_rooms (
  room_code text primary key,
  budgets jsonb not null default '{}'::jsonb,
  gemini_key text not null default '',
  members jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

alter table public.shared_rooms add column if not exists gemini_key text not null default '';
alter table public.shared_rooms add column if not exists members jsonb not null default '[]'::jsonb;

grant select, insert, update, delete on public.shared_expenses to anon;
grant select, insert, update, delete on public.shared_rooms to anon;

alter table public.shared_expenses enable row level security;
alter table public.shared_rooms enable row level security;

drop policy if exists "room_expenses_access" on public.shared_expenses;
create policy "room_expenses_access" on public.shared_expenses
  for all to anon
  using (room_code = coalesce(current_setting('request.headers', true)::json->>'x-room-code', ''))
  with check (room_code = coalesce(current_setting('request.headers', true)::json->>'x-room-code', ''));

drop policy if exists "room_budgets_access" on public.shared_rooms;
create policy "room_budgets_access" on public.shared_rooms
  for all to anon
  using (room_code = coalesce(current_setting('request.headers', true)::json->>'x-room-code', ''))
  with check (room_code = coalesce(current_setting('request.headers', true)::json->>'x-room-code', ''));

do $$
begin
  alter publication supabase_realtime add table public.shared_expenses;
exception when duplicate_object then null;
end $$;

do $$
begin
  alter publication supabase_realtime add table public.shared_rooms;
exception when duplicate_object then null;
end $$;`;

export function normalizeSyncConfig(cfg: Partial<SyncConfig> | null | undefined): SyncConfig | null {
  const room = (cfg?.room ?? "").trim();
  if (!room) return null;
  const rawUrl = (cfg?.url ?? "").trim().replace(/\/+$/, "") || DEFAULT_SUPABASE_URL;
  const anonKey = (cfg?.anonKey ?? "").trim() || DEFAULT_SUPABASE_ANON_KEY;
  if (!rawUrl || !anonKey) return null;
  const fullUrl = /^https?:\/\//i.test(rawUrl) ? rawUrl : `https://${rawUrl}`;
  return { url: fullUrl, anonKey, room };
}

export function generateRoomCode(): string {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint8Array(8);
  if (typeof crypto !== "undefined" && crypto.getRandomValues) {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  const raw = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  return `ctg-${raw.slice(0, 4)}-${raw.slice(4, 8)}`;
}

/** Builds a clean shareable URL: `#room=<code>` when using the built-in cloud, or `#sync=<base64>` when using a custom Supabase server. */
export function buildShareLink(cfg: SyncConfig, pageHref?: string): string {
  const base = (pageHref ?? (typeof location !== "undefined" ? location.href : "")).split("#")[0];
  const isDefaultServer =
    cfg.url.replace(/\/+$/, "") === DEFAULT_SUPABASE_URL && cfg.anonKey === DEFAULT_SUPABASE_ANON_KEY;
  if (isDefaultServer) {
    return `${base}#room=${encodeURIComponent(cfg.room)}`;
  }
  const payload = JSON.stringify({ u: cfg.url, k: cfg.anonKey, r: cfg.room });
  const encoded = btoa(encodeURIComponent(payload));
  return `${base}#sync=${encoded}`;
}

/** Parses `#room=<code>` or `#sync=...` from a location hash if present. */
export function parseShareHash(hash: string): { cfg: SyncConfig; customServer: boolean } | null {
  const roomMatch = /(?:^#|&)room=([^&]+)/.exec(hash || "");
  if (roomMatch) {
    try {
      const room = decodeURIComponent(roomMatch[1]).trim();
      const cfg = normalizeSyncConfig({ room });
      return cfg ? { cfg, customServer: false } : null;
    } catch {
      return null;
    }
  }
  const m = /(?:^#|&)sync=([^&]+)/.exec(hash || "");
  if (!m) return null;
  try {
    const json = decodeURIComponent(atob(m[1]));
    const p = JSON.parse(json) as { u?: string; k?: string; r?: string };
    const cfg = normalizeSyncConfig({ url: p.u, anonKey: p.k, room: p.r });
    if (!cfg) return null;
    const isDefaultServer =
      cfg.url.replace(/\/+$/, "") === DEFAULT_SUPABASE_URL && cfg.anonKey === DEFAULT_SUPABASE_ANON_KEY;
    return { cfg, customServer: !isDefaultServer };
  } catch {
    return null;
  }
}

function headers(cfg: SyncConfig, extra?: Record<string, string>): Record<string, string> {
  return {
    apikey: cfg.anonKey,
    authorization: `Bearer ${cfg.anonKey}`,
    "content-type": "application/json",
    "x-room-code": cfg.room,
    ...extra,
  };
}

async function mapResponseError(res: Response): Promise<SyncError> {
  const text = await res.text().catch(() => "");
  if (res.status === 401 || res.status === 403) return new SyncError("bad-auth", text.slice(0, 200));
  if (res.status === 404 || /42P01|PGRST205|relation .* does not exist|Could not find the table/i.test(text)) {
    return new SyncError("no-schema", text.slice(0, 200));
  }
  return new SyncError("failed", `${res.status} ${text.slice(0, 200)}`);
}

async function restFetch(cfg: SyncConfig, path: string, init: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`${cfg.url}/rest/v1${path}`, {
      ...init,
      headers: headers(cfg, init.headers as Record<string, string> | undefined),
      signal: AbortSignal.timeout(20_000),
    });
  } catch {
    throw new SyncError("network");
  }
  if (!res.ok) throw await mapResponseError(res);
  return res;
}

/** Tests connection + verifies that the SQL tables exist on Supabase. */
export async function testSupabaseConnection(partial: Partial<SyncConfig>): Promise<void> {
  const cfg = normalizeSyncConfig(partial);
  if (!cfg) throw new SyncError("incomplete");
  const roomParam = encodeURIComponent(cfg.room);
  await restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}&select=room_code&limit=1`, { method: "GET" });
  await restFetch(cfg, `/shared_expenses?room_code=eq.${roomParam}&select=id&limit=1`, { method: "GET" });
}

/** Pulls the complete state (all expenses + budgets + room Gemini key + room members) for this shared room. */
export async function pullRoomState(
  cfg: SyncConfig,
): Promise<{
  expenses: Expense[];
  budgets: Budgets;
  wallets?: Wallet[];
  recurring?: RecurringRule[];
  geminiKey: string;
  members: string[];
}> {
  const roomParam = encodeURIComponent(cfg.room);
  const [expRes, roomRes] = await Promise.all([
    restFetch(cfg, `/shared_expenses?room_code=eq.${roomParam}&select=id,data`, { method: "GET" }),
    restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}&select=*&limit=1`, { method: "GET" }),
  ]);
  const expRows = (await expRes.json()) as { id: string; data: unknown }[];
  const roomRows = (await roomRes.json()) as {
    budgets?: unknown;
    gemini_key?: unknown;
    members?: unknown;
  }[];
  const geminiKey =
    Array.isArray(roomRows) && typeof roomRows[0]?.gemini_key === "string"
      ? roomRows[0].gemini_key.trim()
      : "";
  const rawMembers = Array.isArray(roomRows) && Array.isArray(roomRows[0]?.members) ? roomRows[0].members : [];
  const members = Array.from(
    new Set(
      rawMembers
        .map((m) => (typeof m === "string" ? m.trim().slice(0, 40) : ""))
        .filter((m) => m.length > 0),
    ),
  );

  const rawPayload = JSON.stringify({
    version: 1,
    expenses: Array.isArray(expRows) ? expRows.map((r) => r.data).filter(Boolean) : [],
    budgets: Array.isArray(roomRows) && roomRows[0]?.budgets ? roomRows[0].budgets : {},
  });
  const parsed = parseBackup(rawPayload);
  if (parsed) {
    parsed.expenses.sort((a, b) => b.date.localeCompare(a.date));
    return { ...parsed, geminiKey, members };
  }

  // Fallback item-by-item normalization if one row was malformed
  const validExpenses: Expense[] = [];
  if (Array.isArray(expRows)) {
    for (const row of expRows) {
      const single = parseBackup(JSON.stringify({ version: 1, expenses: [row.data], budgets: {} }));
      if (single?.expenses[0]) validExpenses.push(single.expenses[0]);
    }
  }
  validExpenses.sort((a, b) => b.date.localeCompare(a.date));
  const budgetOnly = parseBackup(
    JSON.stringify({ version: 2, expenses: [], budgets: roomRows?.[0]?.budgets ?? {} }),
  );
  return {
    expenses: validExpenses,
    budgets: budgetOnly?.budgets ?? {},
    wallets: budgetOnly?.wallets,
    recurring: budgetOnly?.recurring,
    geminiKey,
    members,
  };
}

/** Upserts one or more expenses into the shared room without touching other rows. */
export async function pushExpenses(cfg: SyncConfig, items: Expense[]): Promise<void> {
  if (!items.length) return;
  const now = new Date().toISOString();
  const cleanJson = JSON.parse(serializeBackup(items, {})) as { expenses: Expense[] };
  const rows = cleanJson.expenses.map((e) => ({
    room_code: cfg.room,
    id: e.id,
    data: e,
    updated_at: now,
  }));
  await restFetch(cfg, `/shared_expenses?on_conflict=room_code,id`, {
    method: "POST",
    headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
    body: JSON.stringify(rows),
  });
}

/** Deletes a single expense from the shared room. */
export async function deleteRemoteExpense(cfg: SyncConfig, id: string): Promise<void> {
  const roomParam = encodeURIComponent(cfg.room);
  const idParam = encodeURIComponent(id);
  await restFetch(cfg, `/shared_expenses?room_code=eq.${roomParam}&id=eq.${idParam}`, {
    method: "DELETE",
    headers: { Prefer: "return=minimal" },
  });
}

/** Upserts the shared room's monthly category budgets + optional wallets & recurring rules (preserving any existing gemini_key). */
export async function pushBudgets(
  cfg: SyncConfig,
  budgets: Budgets,
  wallets?: Wallet[],
  recurring?: RecurringRule[],
): Promise<void> {
  const roomParam = encodeURIComponent(cfg.room);
  const now = new Date().toISOString();
  const packed = packBudgetsWithMeta(budgets, wallets, recurring);
  const patched = await restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ budgets: packed, updated_at: now }),
  });
  const rows = (await patched.json()) as unknown[];
  if (!Array.isArray(rows) || rows.length === 0) {
    await restFetch(cfg, `/shared_rooms?on_conflict=room_code`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ room_code: cfg.room, budgets: packed, updated_at: now }]),
    });
  }
}

/** Saves (or clears) the shared Gemini API key for everyone in this room (preserving budgets). */
export async function pushRoomGeminiKey(cfg: SyncConfig, geminiKey: string): Promise<void> {
  const roomParam = encodeURIComponent(cfg.room);
  const now = new Date().toISOString();
  const cleanKey = geminiKey.trim();
  const patched = await restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}`, {
    method: "PATCH",
    headers: { Prefer: "return=representation" },
    body: JSON.stringify({ gemini_key: cleanKey, updated_at: now }),
  });
  const rows = (await patched.json()) as unknown[];
  if (!Array.isArray(rows) || rows.length === 0) {
    await restFetch(cfg, `/shared_rooms?on_conflict=room_code`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ room_code: cfg.room, gemini_key: cleanKey, updated_at: now }]),
    });
  }
}

/**
 * Registers or renames a member display name in the shared room's member list.
 * When `replaceOldName` is given (e.g. user changed their name from "Anh" to "Anh Bé"),
 * the old name is replaced in-place so partial/previous names never linger!
 */
export async function registerRoomMember(
  cfg: SyncConfig,
  memberName: string,
  replaceOldName?: string,
): Promise<void> {
  const clean = memberName.trim().slice(0, 40);
  const oldClean = (replaceOldName ?? "").trim().slice(0, 40);
  if (!clean && !oldClean) return;
  const roomParam = encodeURIComponent(cfg.room);
  const getRes = await restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}&select=*&limit=1`, {
    method: "GET",
  });
  const rows = (await getRes.json()) as { members?: unknown }[];
  const now = new Date().toISOString();
  if (!Array.isArray(rows) || rows.length === 0) {
    if (!clean) return;
    await restFetch(cfg, `/shared_rooms?on_conflict=room_code`, {
      method: "POST",
      headers: { Prefer: "resolution=merge-duplicates,return=minimal" },
      body: JSON.stringify([{ room_code: cfg.room, members: [clean], updated_at: now }]),
    });
    return;
  }
  const existing = Array.isArray(rows[0]?.members)
    ? rows[0].members.filter((m): m is string => typeof m === "string" && m.trim().length > 0)
    : [];
  const withoutOld = oldClean
    ? existing.filter((m) => m.toLowerCase() !== oldClean.toLowerCase())
    : existing;
  const nextMembers = clean
    ? withoutOld.some((m) => m.toLowerCase() === clean.toLowerCase())
      ? withoutOld.map((m) => (m.toLowerCase() === clean.toLowerCase() ? clean : m))
      : [...withoutOld, clean]
    : withoutOld;
  if (JSON.stringify(existing) === JSON.stringify(nextMembers)) return;
  await restFetch(cfg, `/shared_rooms?room_code=eq.${roomParam}`, {
    method: "PATCH",
    headers: { Prefer: "return=minimal" },
    body: JSON.stringify({ members: nextMembers, updated_at: now }),
  });
}

/** Removes a member name from the shared room's member list. */
export async function removeRoomMember(cfg: SyncConfig, memberName: string): Promise<void> {
  await registerRoomMember(cfg, "", memberName);
}

/**
 * Subscribes to live changes on this room via Supabase Realtime WebSocket + focus/interval polling fallback.
 * Calls `onChange()` whenever another device inserts, updates, or deletes an expense or budget.
 */
export function subscribeRoom(
  cfg: SyncConfig,
  onChange: () => void,
  onStatus?: (live: boolean) => void,
): () => void {
  let closed = false;
  let ws: WebSocket | null = null;
  let hbTimer: ReturnType<typeof setInterval> | null = null;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let refCounter = 1;

  const triggerChange = () => {
    if (closed) return;
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      if (!closed) onChange();
    }, 250);
  };

  const connectWs = () => {
    if (closed || typeof WebSocket === "undefined") return;
    const wsBase = cfg.url.replace(/^http/i, "ws");
    const wsUrl = `${wsBase}/realtime/v1/websocket?apikey=${encodeURIComponent(cfg.anonKey)}&vsn=1.0.0`;
    try {
      ws = new WebSocket(wsUrl);
    } catch {
      return;
    }

    ws.onopen = () => {
      if (closed || !ws) return;
      const filter = `room_code=eq.${cfg.room}`;
      const joinPayload = {
        topic: `realtime:ctg-${cfg.room}`,
        event: "phx_join",
        payload: {
          config: {
            broadcast: { self: false },
            presence: { key: "" },
            postgres_changes: [
              { event: "*", schema: "public", table: "shared_expenses", filter },
              { event: "*", schema: "public", table: "shared_rooms", filter },
            ],
          },
        },
        ref: String(refCounter++),
      };
      ws.send(JSON.stringify(joinPayload));
      onStatus?.(true);

      hbTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              topic: "phoenix",
              event: "heartbeat",
              payload: {},
              ref: String(refCounter++),
            }),
          );
        }
      }, 25_000);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(String(ev.data)) as { event?: string };
        if (msg.event === "postgres_changes") triggerChange();
      } catch {
        /* ignore non-JSON frames */
      }
    };

    const cleanupWs = () => {
      onStatus?.(false);
      if (hbTimer) {
        clearInterval(hbTimer);
        hbTimer = null;
      }
      if (!closed) {
        reconnectTimer = setTimeout(connectWs, 5_000);
      }
    };

    ws.onclose = cleanupWs;
    ws.onerror = () => {
      try {
        ws?.close();
      } catch {
        /* ignore */
      }
    };
  };

  connectWs();

  // Safety net: refresh when user switches back to the app tab or every 30s while visible
  const onVisible = () => {
    if (typeof document !== "undefined" && document.visibilityState === "visible") triggerChange();
  };
  if (typeof document !== "undefined") document.addEventListener("visibilitychange", onVisible);
  const pollTimer = setInterval(() => {
    if (typeof document === "undefined" || document.visibilityState === "visible") triggerChange();
  }, 30_000);

  return () => {
    closed = true;
    if (hbTimer) clearInterval(hbTimer);
    if (reconnectTimer) clearTimeout(reconnectTimer);
    if (debounceTimer) clearTimeout(debounceTimer);
    clearInterval(pollTimer);
    if (typeof document !== "undefined") document.removeEventListener("visibilitychange", onVisible);
    try {
      ws?.close();
    } catch {
      /* ignore */
    }
  };
}
