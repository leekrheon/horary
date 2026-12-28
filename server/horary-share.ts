// @ts-nocheck
// 호라리 결과 공유. 사람이 공유하기를 누른 결과만 30일 보관한다. 위치는 받지 않는다.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });
const okOrigin = (o: string) => o === "https://leekrheon.github.io" || /^https:\/\/horary[a-z0-9-]*\.vercel\.app$/.test(o);
const head = (o: string) => ({
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
  "access-control-allow-origin": okOrigin(o) ? o : "https://leekrheon.github.io",
  "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "GET, POST, OPTIONS",
});
const KEYS: Record<string, number> = { one: 80, me: 600, it: 600, why: 600, when: 400, do: 900, good: 200, stop: 200 };
const BLOCK = /자살|자해|죽고\s*싶|죽어\s*버리|사라지고\s*싶|죽일|죽여/;
const LINK = /https?:|www\.|:\/\/|[a-z0-9-]+\.(com|net|org|kr|io|me|co|ly|gg|app|xyz|site|shop)\b|\d{2,4}-\d{3,4}-\d{4}|01\d{8,9}/i;
const text = (s: unknown, max: number): string | null => {
  if (typeof s !== "string") return null;
  const t = s.replace(/[\u0000-\u001f]/g, " ").trim();
  return t && t.length <= max && !LINK.test(t) && !BLOCK.test(t) ? t : null;
};
function clean(b: any) {
  const q = text(b?.q, 60);
  if (!q || !Number.isInteger(b.k) || b.k < 0 || b.k > 8) return null;
  if (!Number.isInteger(b.ms) || b.ms < 1.7e12 || b.ms > Date.now() + 864e5) return null;
  if (!Array.isArray(b.c) || b.c.length !== 12 || !b.c.every((x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) < 3600)) return null;
  const x: Record<string, string> = {};
  for (const [k, n] of Object.entries(KEYS)) { const t = text(b.x?.[k], n); if (!t) return null; x[k] = t; }
  const w = text(b.x?.word, 8); if (w && /^[가-힣 ]+$/.test(w)) x.word = w; // 달 위의 한마디. 없으면 받는 쪽 앱이 고른다
  return { q, k: b.k, ms: b.ms, c: b.c, x };
}
Deno.serve(async (req) => {
  const o = req.headers.get("origin") ?? "", h = head(o), out = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (!okOrigin(o)) return out(403, { error: "no" });
  if (req.method === "GET") {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!/^[a-z2-9]{10}$/.test(id)) return out(404, { error: "none" });
    const { data } = await db.from("horary_share").select("d").eq("id", id).gt("at", new Date(Date.now() - 30 * 864e5).toISOString()).maybeSingle();
    return data ? out(200, data.d) : out(404, { error: "none" });
  }
  if (req.method !== "POST") return out(405, { error: "no" });
  const raw = await req.text(); if (raw.length > 9000) return out(400, { error: "bad" });
  let b; try { b = JSON.parse(raw); } catch { return out(400, { error: "bad" }); }
  const d = clean(b); if (!d) return out(400, { error: "bad" });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim(), day = new Date(Date.now() + 324e5).toISOString().slice(0, 10);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const who = "s" + [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`share|${day}|${ip}`)))].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
  const A = "abcdefghijkmnpqrstuvwxyz23456789", id = [...crypto.getRandomValues(new Uint8Array(10))].map((x) => A[x % 32]).join("");
  const { data, error } = await db.rpc("horary_share_put", { p_id: id, p_d: d, p_who: who });
  if (error) return out(503, { error: "save" });
  return data === "ok" ? out(200, { id }) : out(429, { error: data });
});
