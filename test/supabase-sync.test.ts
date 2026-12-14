// Verifies Supabase shared room sync (REST CRUD, room isolation via x-room-code, and share link round-trip).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  buildShareLink,
  DEFAULT_SUPABASE_ANON_KEY,
  DEFAULT_SUPABASE_URL,
  deleteRemoteExpense,
  normalizeSyncConfig,
  parseShareHash,
  pullRoomState,
  pushBudgets,
  pushExpenses,
  pushRoomGeminiKey,
  registerRoomMember,
  removeRoomMember,
  SyncError,
  testSupabaseConnection,
} from "../src/lib/supabase-sync.ts";
import {
  computeWalletSummaries,
  ensureOwnerWallets,
  exportTransactionsCsv,
  generateDueRecurringExpenses,
  getDefaultWallets,
  matchesPeriod,
  memberBaseWalletId,
  periodLabel,
  shiftYear,
  splitShare,
} from "../src/lib/expenses.ts";

type StoredExpense = { room_code: string; id: string; data: unknown };
type StoredRoom = { room_code: string; budgets?: unknown; gemini_key?: string; members?: string[] };

const dbExpenses = new Map<string, StoredExpense>();
const dbRooms = new Map<string, StoredRoom>();
let missingSchema = false;

const fakeSupabase = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c));
  req.on("end", () => {
    const apiKey = req.headers["apikey"];
    const roomHeader = String(req.headers["x-room-code"] || "");
    if (apiKey !== "sb-anon-ok") {
      return res.writeHead(401).end('{"message":"Invalid API key"}');
    }
    if (missingSchema) {
      return res.writeHead(404).end('{"code":"42P01","message":"relation does not exist"}');
    }

    const u = new URL(req.url || "/", "http://localhost");
    const roomQuery = (u.searchParams.get("room_code") || "").replace(/^eq\./, "");

    // Enforce RLS simulation: caller can only read/write rows matching x-room-code header!
    if (u.pathname === "/rest/v1/shared_expenses") {
      if (req.method === "GET") {
        const rows = [...dbExpenses.values()].filter(
          (r) => r.room_code === roomHeader && (!roomQuery || r.room_code === roomQuery),
        );
        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(rows));
      }
      if (req.method === "POST") {
        const incoming = JSON.parse(body) as StoredExpense[];
        for (const r of incoming) {
          if (r.room_code !== roomHeader) return res.writeHead(403).end('{"message":"RLS violation"}');
          dbExpenses.set(`${r.room_code}:${r.id}`, r);
        }
        return res.writeHead(201).end();
      }
      if (req.method === "DELETE") {
        const idQuery = (u.searchParams.get("id") || "").replace(/^eq\./, "");
        dbExpenses.delete(`${roomHeader}:${idQuery}`);
        return res.writeHead(204).end();
      }
    }

    if (u.pathname === "/rest/v1/shared_rooms") {
      if (req.method === "GET") {
        const hit = dbRooms.get(roomHeader);
        const rows = hit && (!roomQuery || hit.room_code === roomQuery) ? [hit] : [];
        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify(rows));
      }
      if (req.method === "POST") {
        const incoming = JSON.parse(body) as StoredRoom[];
        for (const r of incoming) {
          if (r.room_code !== roomHeader) return res.writeHead(403).end('{"message":"RLS violation"}');
          const prev = dbRooms.get(r.room_code) || { room_code: r.room_code };
          dbRooms.set(r.room_code, { ...prev, ...r });
        }
        return res.writeHead(201).end();
      }
      if (req.method === "PATCH") {
        const patch = JSON.parse(body) as Partial<StoredRoom>;
        const existing = dbRooms.get(roomHeader);
        if (!existing || (roomQuery && existing.room_code !== roomQuery)) {
          return res.writeHead(200, { "content-type": "application/json" }).end("[]");
        }
        const updated = { ...existing, ...patch };
        dbRooms.set(roomHeader, updated);
        return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify([updated]));
      }
    }

    res.writeHead(404).end();
  });
});

let url = "";
before(async () => {
  await new Promise<void>((r) => fakeSupabase.listen(0, r));
  const addr = fakeSupabase.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  url = `http://127.0.0.1:${port}`;
});
after(() => {
  fakeSupabase.close();
});

test("buildShareLink uses short #room= for built-in cloud and #sync= for custom server", () => {
  // Built-in cloud -> clean short #room= link!
  const builtin = normalizeSyncConfig({ room: "ctg-gds7-vuvh" })!;
  assert.equal(builtin.url, DEFAULT_SUPABASE_URL);
  assert.equal(builtin.anonKey, DEFAULT_SUPABASE_ANON_KEY);
  const shortLink = buildShareLink(builtin, "https://phamtienlinh.github.io/Chi-tieu-gon/");
  assert.equal(shortLink, "https://phamtienlinh.github.io/Chi-tieu-gon/#room=ctg-gds7-vuvh");
  const parsedShort = parseShareHash(new URL(shortLink).hash);
  assert.deepEqual(parsedShort, { cfg: builtin, customServer: false });

  // Custom server -> #sync= link!
  const custom = { url: "https://abc.supabase.co", anonKey: "sb-anon-ok", room: "ctg-1234-5678" };
  const customLink = buildShareLink(custom, "https://phamtienlinh.github.io/Chi-tieu-gon/");
  assert.ok(customLink.startsWith("https://phamtienlinh.github.io/Chi-tieu-gon/#sync="));
  const parsedCustom = parseShareHash(new URL(customLink).hash);
  assert.deepEqual(parsedCustom, { cfg: custom, customServer: true });
});

test("push, pull, room isolation, and delete work end-to-end", async () => {
  const roomA = { url, anonKey: "sb-anon-ok", room: "nha-minh-a" };
  const roomB = { url, anonKey: "sb-anon-ok", room: "nha-khac-b" };

  await testSupabaseConnection(roomA);

  await pushExpenses(roomA, [
    {
      id: "e1",
      date: "2026-11-29",
      merchant: "Lawson",
      amount: 550,
      category: "konbini",
      payment: "ic",
      note: "Cơm nắm",
      source: "receipt",
      userName: "Linh",
    },
    {
      id: "e2",
      date: "2026-11-30",
      merchant: "Uniqlo",
      amount: 2990,
      category: "shopping",
      payment: "card",
      note: "Áo riêng",
      source: "manual",
      scope: "personal",
      userName: "Anh Bé",
    },
  ]);
  await pushBudgets(roomA, { konbini: 5000 });
  await pushRoomGeminiKey(roomA, "AIza-shared-room-key");
  await registerRoomMember(roomA, "Linh");
  await registerRoomMember(roomA, "Nam");
  await registerRoomMember(roomA, "linh"); // case-insensitive duplicate ignored
  await registerRoomMember(roomA, "Anh");
  await registerRoomMember(roomA, "Anh Bé", "Anh"); // rename replaces old partial name!
  await removeRoomMember(roomA, "Nam"); // explicit removal works!

  // Room B should NOT see Room A's data OR Room A's Gemini key!
  const stateB = await pullRoomState(roomB);
  assert.equal(stateB.expenses.length, 0);
  assert.deepEqual(stateB.budgets, {});
  assert.equal(stateB.geminiKey, "");
  assert.deepEqual(stateB.members, []);

  // Room A sees expenses (with scope + userName), budget, shared Gemini key, AND clean members!
  const stateA = await pullRoomState(roomA);
  assert.equal(stateA.expenses.length, 2);
  const byId = new Map(stateA.expenses.map((x) => [x.id, x]));
  assert.equal(byId.get("e1")?.merchant, "Lawson");
  assert.equal(byId.get("e1")?.userName, "Linh");
  assert.equal(byId.get("e1")?.scope, "shared");
  assert.equal(byId.get("e2")?.scope, "personal");
  assert.equal(byId.get("e2")?.userName, "Anh Bé");
  assert.equal(stateA.budgets.konbini, 5000);
  assert.equal(stateA.geminiKey, "AIza-shared-room-key");
  assert.deepEqual(stateA.members, ["linh", "Anh Bé"]);

  // Deleting removes them from Room A
  await deleteRemoteExpense(roomA, "e1");
  await deleteRemoteExpense(roomA, "e2");
  const afterDel = await pullRoomState(roomA);
  assert.equal(afterDel.expenses.length, 0);
});

test("matchesPeriod, shiftYear, and periodLabel support both Month and Year views", () => {
  assert.equal(matchesPeriod("2026-11-29", "2026-11", "month"), true);
  assert.equal(matchesPeriod("2026-12-01", "2026-11", "month"), false);
  assert.equal(matchesPeriod("2026-01-05", "2026-11", "year"), true);
  assert.equal(matchesPeriod("2025-12-31", "2026-11", "year"), false);
  assert.equal(shiftYear("2026-11", -1), "2025-11");
  assert.equal(shiftYear("2026-11", 1), "2027-11");
  assert.equal(periodLabel("2026-11", "month"), "Tháng 11/2026");
  assert.equal(periodLabel("2026-11", "year"), "Năm 2026");
});

test("splitShare splits shared expenses 50/50 (2500/2500 for 5000) without rounding drift", () => {
  assert.equal(splitShare(5000, 0, 2), 2500);
  assert.equal(splitShare(5000, 1, 2), 2500);
  assert.equal(splitShare(5001, 0, 2) + splitShare(5001, 1, 2), 5001);
});

test("MISA wallets, transfers, recurring bills, CSV export, and cloud metadata sync work end-to-end", async () => {
  const wallets = getDefaultWallets().map((w) => (w.id === "card" ? { ...w, initialBalance: 100000 } : w));
  const rules = [
    {
      id: "rec_rent",
      title: "Tiền nhà",
      type: "expense" as const,
      amount: 60000,
      category: "household" as const,
      walletId: "card",
      scope: "shared" as const,
      freq: "monthly" as const,
      dayOfMonth: 5,
      active: true,
    },
  ];

  // Auto-generate recurring bill due on 2026-12-05
  const generated = generateDueRecurringExpenses(rules, [], "2026-12-05");
  assert.equal(generated.length, 1);
  assert.equal(generated[0].amount, 60000);
  assert.equal(generated[0].date, "2026-12-05");
  // Calling again does not duplicate
  assert.equal(generateDueRecurringExpenses(rules, generated, "2026-12-05").length, 0);

  const txList = [
    ...generated,
    {
      id: "inc1",
      date: "2026-12-05",
      merchant: "Lương tháng 12",
      amount: 220000,
      type: "income" as const,
      category: "other" as const,
      incomeCategory: "salary" as const,
      payment: "card" as const,
      walletId: "card",
      note: "",
      source: "manual" as const,
      scope: "shared" as const,
    },
    {
      id: "tr1",
      date: "2026-12-05",
      merchant: "Rút tiền mặt",
      amount: 20000,
      type: "transfer" as const,
      category: "other" as const,
      payment: "card" as const,
      walletId: "card",
      toWalletId: "cash",
      note: "ATM",
      source: "manual" as const,
      scope: "shared" as const,
    },
  ];

  const summaries = computeWalletSummaries(wallets, txList);
  const byWallet = new Map(summaries.map((s) => [s.wallet.id, s]));
  // card: 100000 + 220000 - 60000 - 20000 = 240000
  assert.equal(byWallet.get("card")?.balance, 240000);
  // cash: 0 + 20000 = 20000
  assert.equal(byWallet.get("cash")?.balance, 20000);

  const csv = exportTransactionsCsv(txList, wallets);
  assert.ok(csv.startsWith("\uFEFFNgày,Loại giao dịch"));
  assert.ok(csv.includes("Lương tháng 12"));
  assert.ok(csv.includes("Rút tiền mặt"));

  // Sync wallets + recurring via Supabase shared_rooms metadata
  const roomMisa = { url, anonKey: "sb-anon-ok", room: "room-misa" };
  await pushBudgets(roomMisa, { grocery: 30000 }, wallets, rules);
  await pushExpenses(roomMisa, txList);
  const pulled = await pullRoomState(roomMisa);
  assert.equal(pulled.budgets.grocery, 30000);
  assert.equal(pulled.wallets?.find((w) => w.id === "card")?.initialBalance, 100000);
  assert.equal(pulled.recurring?.length, 1);
  assert.equal(pulled.expenses.find((e) => e.id === "inc1")?.type, "income");
  assert.equal(pulled.expenses.find((e) => e.id === "tr1")?.type, "transfer");
});

test("per-owner wallets isolate Chung, Anh bé, and Em bé balances and support cross-bucket transfers", () => {
  const members = ["Anh bé", "Em bé"];
  const allW = ensureOwnerWallets(undefined, members).map((w) => {
    if (w.id === "cash") return { ...w, initialBalance: 50000 }; // Chung cash
    if (w.id === memberBaseWalletId("Anh bé", "qr")) return { ...w, initialBalance: 20000 };
    if (w.id === memberBaseWalletId("Em bé", "qr")) return { ...w, initialBalance: 10000 };
    return w;
  });

  const txs = [
    {
      id: "sh1",
      date: "2026-12-04",
      merchant: "Siêu thị",
      amount: 2715,
      category: "grocery" as const,
      payment: "cash" as const,
      note: "",
      source: "manual" as const,
      scope: "shared" as const,
    },
    {
      id: "pa1",
      date: "2026-12-04",
      merchant: "Sửa điện thoại",
      amount: 7460,
      category: "other" as const,
      payment: "qr" as const,
      note: "",
      source: "manual" as const,
      scope: "personal" as const,
      userName: "Anh bé",
    },
    {
      id: "pe1",
      date: "2026-12-03",
      merchant: "Uniqlo",
      amount: 3270,
      category: "shopping" as const,
      payment: "qr" as const,
      note: "",
      source: "manual" as const,
      scope: "personal" as const,
      userName: "Em bé",
    },
    {
      id: "tr_contrib",
      date: "2026-12-05",
      merchant: "Góp quỹ chung",
      amount: 5000,
      type: "transfer" as const,
      category: "other" as const,
      payment: "qr" as const,
      walletId: memberBaseWalletId("Anh bé", "qr"),
      toWalletId: "cash",
      note: "",
      source: "manual" as const,
      scope: "shared" as const,
    },
  ];

  const sums = computeWalletSummaries(allW, txs, members);
  const byId = new Map(sums.map((s) => [s.wallet.id, s]));

  // Chung cash: 50000 - 2715 + 5000 = 52285 (NOT touched by Anh bé or Em bé personal expenses!)
  assert.equal(byId.get("cash")?.balance, 52285);
  assert.equal(byId.get("qr")?.balance, 0);
  // Anh bé QR: 20000 - 7460 - 5000 = 7540
  assert.equal(byId.get(memberBaseWalletId("Anh bé", "qr"))?.balance, 7540);
  // Em bé QR: 10000 - 3270 = 6730
  assert.equal(byId.get(memberBaseWalletId("Em bé", "qr"))?.balance, 6730);
});

test("reports bad-auth and no-schema clearly", async () => {
  await assert.rejects(
    () => testSupabaseConnection({ url, anonKey: "wrong", room: "r1" }),
    (e: SyncError) => e.code === "bad-auth",
  );
  missingSchema = true;
  try {
    await assert.rejects(
      () => testSupabaseConnection({ url, anonKey: "sb-anon-ok", room: "r1" }),
      (e: SyncError) => e.code === "no-schema",
    );
  } finally {
    missingSchema = false;
  }
});
