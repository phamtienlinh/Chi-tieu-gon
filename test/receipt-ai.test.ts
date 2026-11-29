// Runs the browser-side Gemini receipt reader against a local fake Gemini server.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { AiError, checkGeminiKey, readReceiptAI } from "../src/lib/receipt-ai.ts";

let last: { url?: string; headers: Record<string, unknown>; body: Record<string, unknown> } | null = null;
let mode = "ok";

const fake = createServer((req, res) => {
  let b = "";
  req.on("data", (c) => (b += c));
  req.on("end", () => {
    last = {
      url: req.url,
      headers: req.headers as Record<string, unknown>,
      body: b ? (JSON.parse(b) as Record<string, unknown>) : {},
    };
    if (mode === "401") {
      return res
        .writeHead(400)
        .end('{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}');
    }
    if (mode === "quota") {
      return res.writeHead(429).end('{"error":{"status":"RESOURCE_EXHAUSTED"}}');
    }
    if (req.url?.includes("busy-model")) {
      return res.writeHead(503).end('{"error":{"code":503,"status":"UNAVAILABLE"}}');
    }
    if (req.method === "GET" && req.url?.startsWith("/v1beta/models/")) {
      return res.writeHead(200, { "content-type": "application/json" }).end('{"name":"models/ok"}');
    }
    const content = JSON.stringify({
      is_receipt: true,
      merchant: "トレジャーファクトリー",
      branch: "足立扇店",
      total: 1757,
      currency: "JPY",
      date: "2026-11-21",
      items: [
        { name: "キーボード ZIFRIEND M68", price: 1650 },
        { name: "小物100", price: 107 },
      ],
      category: "shopping",
      payment: "qr",
      note: "Bàn phím ZIFRIEND M68, đồ lặt vặt",
      phone: "03-6683-4931",
      invoice_no: "T3011801014408",
    });
    res
      .writeHead(200, { "content-type": "application/json" })
      .end(JSON.stringify({ candidates: [{ content: { parts: [{ text: content }] } }] }));
  });
});

let baseUrl = "";
before(async () => {
  await new Promise<void>((r) => fake.listen(0, r));
  const addr = fake.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  baseUrl = `http://127.0.0.1:${port}/v1beta`;
});
after(() => {
  fake.close();
});

const img = "data:image/jpeg;base64,/9j/AAAA";

test("checkGeminiKey validates API key directly", async () => {
  mode = "ok";
  const ok = await checkGeminiKey("AIza-test", "gemini-3.5-flash-lite", baseUrl);
  assert.equal(ok.model, "gemini-3.5-flash-lite");
  assert.equal(last?.headers["x-goog-api-key"], "AIza-test");

  await assert.rejects(() => checkGeminiKey("", undefined, baseUrl), (e: AiError) => e.code === "no-key");
  mode = "401";
  await assert.rejects(() => checkGeminiKey("bad", undefined, baseUrl), (e: AiError) => e.code === "bad-key");
});

test("readReceiptAI parses receipt directly from Gemini", async () => {
  mode = "ok";
  const r = await readReceiptAI(img, { apiKey: "AIza-test", model: "m1", lang: "vi", baseUrl });
  assert.equal(r.merchant, "トレジャーファクトリー 足立扇店");
  assert.equal(r.amount, 1757);
  assert.equal(r.currency, "JPY");
  assert.equal(r.date, "2026-11-21");
  assert.equal(r.category, "shopping");
  assert.equal(r.payment, "qr");
  assert.deepEqual(r.ids, ["tel:0366834931", "T3011801014408"]);
  assert.equal(last?.url, "/v1beta/models/m1:generateContent");
  assert.equal(last?.headers["x-goog-api-key"], "AIza-test");
});

test("readReceiptAI falls back to next model on 503 and reports quota/bad-key", async () => {
  mode = "ok";
  const r = await readReceiptAI(img, {
    apiKey: "AIza-test",
    model: "busy-model, good-model",
    lang: "vi",
    baseUrl,
  });
  assert.equal(r.amount, 1757);
  assert.equal(last?.url, "/v1beta/models/good-model:generateContent");

  mode = "401";
  await assert.rejects(
    () => readReceiptAI(img, { apiKey: "wrong", model: "good-model", lang: "vi", baseUrl }),
    (e: AiError) => e.code === "bad-key",
  );

  mode = "quota";
  await assert.rejects(
    () => readReceiptAI(img, { apiKey: "AIza-test", model: "good-model", lang: "vi", baseUrl }),
    (e: AiError) => e.code === "ai-busy",
  );
});
