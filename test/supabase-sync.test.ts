// Verifies Supabase shared room sync (REST CRUD, room isolation via x-room-code, and share link round-trip).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import {
  buildShareLink,
  deleteRemoteExpense,
  parseShareHash,
  pullRoomState,
  pushBudgets,
  pushExpenses,
  SyncError,
  testSupabaseConnection,
} from "../src/lib/supabase-sync.ts";

type StoredExpense = { room_code: string; id: string; data: unknown };
type StoredRoom = { room_code: string; budgets: unknown };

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
          dbRooms.set(r.room_code, r);
        }
        return res.writeHead(201).end();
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

test("buildShareLink and parseShareHash round-trip cleanly", () => {
  const cfg = { url: "https://abc.supabase.co", anonKey: "sb-anon-ok", room: "ctg-1234-5678" };
  const link = buildShareLink(cfg, "https://phamtienlinh.github.io/Chi-tieu-gon/");
  assert.ok(link.startsWith("https://phamtienlinh.github.io/Chi-tieu-gon/#sync="));
  const parsed = parseShareHash(new URL(link).hash);
  assert.deepEqual(parsed, cfg);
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
    },
  ]);
  await pushBudgets(roomA, { konbini: 5000 });

  // Room B should NOT see Room A's data
  const stateB = await pullRoomState(roomB);
  assert.equal(stateB.expenses.length, 0);
  assert.deepEqual(stateB.budgets, {});

  // Room A sees both expense and budget
  const stateA = await pullRoomState(roomA);
  assert.equal(stateA.expenses.length, 1);
  assert.equal(stateA.expenses[0].merchant, "Lawson");
  assert.equal(stateA.budgets.konbini, 5000);

  // Deleting removes it from Room A
  await deleteRemoteExpense(roomA, "e1");
  const afterDel = await pullRoomState(roomA);
  assert.equal(afterDel.expenses.length, 0);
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
