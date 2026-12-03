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
import { matchesPeriod, periodLabel, shiftYear } from "../src/lib/expenses.ts";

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
