// @ts-nocheck
// 호라리 자세한 해석. 앱은 판정 결과를 번호로만 보내고, 문장은 여기서 만들어 AI에 보낸다.
// 비밀 값(대시보드에서 언제든 바꿀 수 있음): HORARY_AI_KEY, HORARY_AI_URL, HORARY_AI_MODEL(없으면 자동으로 찾음)
// 질문, 사정, 답, 위치는 저장하지 않는다. 하루 사용 횟수만 센다.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { PE } from "./pe.js";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const URL0 = "https://juheon1155-9298-resource.services.ai.azure.com/api/projects/juheon1155-9298/openai/v1/responses";
const GUESS = ["gpt-4.1-mini", "gpt-6-luna", "gpt-5.4-nano", "gpt-5-mini", "gpt-5-nano", "gpt-4o-mini"];
const ALL = 400, EACH = ALL; // 하루에 쓸 수 있는 횟수. 한 사람 제한은 없앴다(다시 두려면 EACH에 숫자를 적는다). 전체 400번은 요금이 끝없이 나가지 않게 막는 선이다
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const okOrigin = (o: string) => o === "https://leekrheon.github.io" || /^https:\/\/horary[a-z0-9-]*\.vercel\.app$/.test(o);
const head = (o: string) => ({
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
  "access-control-allow-origin": okOrigin(o) ? o : "https://leekrheon.github.io",
  "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS",
});

const HOW = ["easy","effort","same","carry","gather","home","block","turn","far","direct","none"];
class Bad extends Error {}
const memo = new Map<string, { v: string; at: number }>(); // 쓸 모델(model)은 horary_set 표에 있다. 지시문은 pe.js의 RULE이고, 표에 rule2 칸을 만들면 그쪽을 먼저 쓴다. 고치면 1분 안에 반영된다
async function set(key: string) {
  const m = memo.get(key);
  if (m && Date.now() - m.at < 60000) return m.v;
  const { data } = await db.from("horary_set").select("val").eq("key", key).maybeSingle();
  if (data?.val) { memo.set(key, { v: data.val, at: Date.now() }); return data.val as string; }
  if (m) return m.v;
  throw new Bad("no-" + key);
}
const getRule = () => set("rule2").catch(() => PE.RULE);
// clue, knot, root, key, map은 쓰기 전에 질문을 짚어 보는 메모라 앱으로 보내지 않는다. word는 비어 있어도 된다(앱이 제 표에서 고른다)
const KEYS = PE.KEYS;
const SCHEMA = { type: "object", additionalProperties: false, required: KEYS, properties: Object.fromEntries(KEYS.map((k) => [k, { type: "string" }])) };

const RSCHEMA = { type: "object", additionalProperties: false, required: PE.RKEYS, properties: Object.fromEntries(PE.RKEYS.map((k: string) => [k, { type: "string" }])) };

const BLOCK = /자살|자해|죽고\s*싶|죽어\s*버리|사라지고\s*싶|암에|암일|수술|병에\s*걸|질병|죽을까|죽일|죽여|사망|소송|재판|로또|복권|토토|비트코인|주식|코인/;
const isDay = (s: unknown): s is string => typeof s === "string" && /^[0-9가-힣 ]{2,16}$/.test(s);
const num = (v: unknown, n: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;

const topic = (b: any): number => num(b?.k, 9) ? b.k : 8;
const clean = (s: unknown, n: number) => typeof s === "string" ? s.replace(/[\u0000-\u001f"“”]/g, " ").trim().slice(0, n) : "";
function message(b: any, s: any = null): string | null {
  if (typeof b?.q !== "string") return null;
  const q = b.q.replace(/[\u0000-\u001f"“”]/g, " ").trim();
  const c = clean(b.c, 120);
  if (q.length < 3 || q.length > 60 || BLOCK.test(q) || BLOCK.test(c)) return null;
  if (typeof b.yes !== "boolean" || !HOW.includes(b.how) || !isDay(b.today) || !isDay(b.when)) return null;
  if (!Array.isArray(b.me) || !num(b.me[0], 4) || !num(b.me[1], 12)) return null;
  if (b.it !== null && (!Array.isArray(b.it) || !num(b.it[0], 4) || !num(b.it[1], 12))) return null;
  // 새 앱만 보내는 것. 예전 앱이 열려 있으면 없을 수 있다
  const p = Array.isArray(b.p) && num(b.p[0], 7) && num(b.p[1], 7) ? b.p : null;
  const w = typeof b.w === "string" && /^[가-힣][가-힣 ]{0,7}$/.test(b.w) ? b.w : b.yes ? "그렇다" : "이번은 아니다";
  return PE.brief(q, topic(b), { yes: b.yes, how: b.how, today: b.today, when: b.when, me: b.me, it: b.it, p, w, c }, s);
}
// 한 번에 드는 돈(원)을 기록에 남긴다. 목표는 9원 안쪽. 값은 100만 토큰당 달러(입력, 출력), 2026년 12월 기준
const PRICE: Record<string, [number, number]> = { "gpt-4.1-mini": [0.4, 1.6], "gpt-5.4-mini": [0.75, 4.5], "gpt-4.1": [2, 8] }, WON = 1334;
const won = (m: string, u: any) => { const p = PRICE[m]; return p ? (((u?.input_tokens ?? 0) * p[0] + (u?.output_tokens ?? 0) * p[1]) / 1e6 * WON).toFixed(1) : "?"; };
let plain = false, skipped = ""; // 마지막으로 건너뛴 모델과 까닭
const miss = new Map<string, number>(); // 배포가 없던 모델은 5분 동안 건너뛴다
// 자동 검열에 걸렸을 때 어떤 항목인지만 남긴다. 질문이나 글은 남기지 않는다
const why = (j: any) => (j?.content_filters ?? []).flatMap((x: any) => Object.entries(x?.content_filter_results ?? {}).filter(([, v]: any) => v?.filtered || v?.detected).map(([k, v]: any) => `${k}:${v?.severity ?? "detected"}`)).join(",").slice(0, 80);
type Job = { rule: string; schema: unknown; max: number; ms: number };
async function call(url: string, key: string, model: string, input: string, job: Job, think = !plain) {
  const r = await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(job.ms),
    headers: { "content-type": "application/json", ...(/\.azure\.com$/.test(new URL(url).hostname) ? { "api-key": key } : { authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model, instructions: job.rule, input, store: false, max_output_tokens: job.max, ...(think ? { reasoning: { effort: /^gpt-5\.[1-9]/.test(model) ? "none" : "low" } } : { temperature: 0.7 }), text: { format: { type: "json_schema", name: "reading", strict: true, schema: job.schema } } }),
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j, code: String(j?.error?.code ?? ""), param: String(j?.error?.param ?? "") + String(j?.error?.message ?? "") };
}
// 있는 모델을 차례로 불러 글자 묶음(JSON)을 받는다
async function run(input: string, job: Job) {
  const key = env("HORARY_AI_KEY"), url = env("HORARY_AI_URL") || URL0, fixed = env("HORARY_AI_MODEL");
  if (!key) throw new Bad("no-key");
  // 쓸 모델은 horary_set 표의 model 칸에 순서대로 적는다(앞의 것이 없으면 다음 것). 칸을 고치면 1분 안에 바뀐다
  const want = await set("model").then((v) => v.split(",").map((x) => x.trim()).filter(Boolean)).catch(() => [] as string[]);
  const all = fixed ? [fixed] : want.length ? want : GUESS, list = all.filter((m) => (miss.get(m) ?? 0) < Date.now());
  if (!list.length) list.push(...all);
  let last = "";
  for (const m of list) {
    plain = /^gpt-4/.test(m);
    let a = await call(url, key, m, input, job);
    if (a.status === 400 && /reasoning|temperature/i.test(a.param)) { plain = !plain; a = await call(url, key, m, input, job); }
    if (a.status === 200) {
            const t = (a.j.output ?? []).flatMap((o: any) => o.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
      let v: any; try { v = JSON.parse(t); } catch { throw new Bad(`cut:${a.j?.incomplete_details?.reason ?? "text"} ${why(a.j)}`); }
      return { v, m, u: a.j.usage, name: a.j.model ?? m };
    }
    last = skipped = `${m} ${a.status} ${a.code}`; plain = false; miss.set(m, Date.now() + 3e5);
    if (a.status === 401 || a.status === 403 || a.status === 429 || a.status >= 500) break; // 이름 문제가 아니면 멈춘다
  }
  plain = false;
  throw new Bad(last);
}

// 1) 질문의 맥락을 먼저 읽고 2) 그 맥락으로 해설을 쓴다. 맥락 읽기가 실패하면 낱말로 짐작한 자료로 쓴다
async function ask(b: any) {
  const t0 = Date.now();
  const c = clean(b.c, 120), q = clean(b.q, 60);
  const f = { yes: b.yes, today: b.today, when: b.when, w: typeof b.w === "string" && /^[가-힣][가-힣 ]{0,7}$/.test(b.w) ? b.w : b.yes ? "그렇다" : "이번은 아니다" };
  let bad = "";
  // 사람이 써 둔 글이 맞는 질문이면 맥락 읽기를 건너뛴다. 더 빠르고, 글도 더 낫다
  const own = PE.ready(q, topic(b));
  const r = own ? null : await run(PE.askCtx(q, c, f), { rule: PE.READ, schema: RSCHEMA, max: 1200, ms: 10500 }).catch((e) => { bad = String(e?.message ?? e).slice(0, 120); return null; }), s = PE.ctx(r?.v);
  const msg = message(b, s)!;
  const w = await run(msg, { rule: await getRule(), schema: SCHEMA, max: 2000, ms: 16000 });
  let v = PE.lock(w.v, q, topic(b), f);
  const full = (x: any) => KEYS.every((k) => typeof x?.[k] === "string" && (k === "word" || /^(clue|knot|root|key|map)$/.test(k) || x[k].trim()));
  if (!full(v)) throw new Bad(`${w.m} empty`);
  // 3) 다 쓴 글을 규칙으로 살펴보고, 걸리면 한 번만 고쳐 쓴다. 앱이 27초까지만 기다리므로 남은 시간이 있을 때만. 고친 글이 더 낫지 않으면 처음 글을 쓴다
  const look = { ...f, c, own: PE.own(q, topic(b), b.yes) }, l0 = PE.flaws(v, q, look, s), left = 25000 - (Date.now() - t0);
  let fix: any = null, l1 = l0.length;
  if (l0.length > (own ? 1 : 0) && left > 8000) { // 밑글을 지킨 글은 남은 흠이 작아서, 두 군데 넘게 걸릴 때만 고친다
    fix = await run(PE.again(msg, v, l0), { rule: await getRule(), schema: SCHEMA, max: 2000, ms: left }).catch(() => null);
    if (fix && full(fix.v)) { fix.v = PE.lock(fix.v, q, topic(b), f); const n = PE.flaws(fix.v, q, look, s).length; if (n < l0.length) { v = fix.v; l1 = n; } }
  }
  v = PE.join(v);
  // 소제목을 모르는 예전 앱이 열려 있으면 본문만 준다
  if (b.f !== 2) for (const k of Object.keys(v)) if (typeof v[k] === "string") { const l = v[k].split(/\s*\n\s*/).filter(Boolean); if (l.length > 1 && l[0].length <= 34) l.shift(); v[k] = l.join(" ").replace(/\*\*/g, ""); }
  if (s?.other) v.other = s.other;
  const cost = (r ? +won(r.m, r.u) || 0 : 0) + (+won(w.m, w.u) || 0) + (fix ? +won(fix.m, fix.u) || 0 : 0);
  return { v, note: `${w.name} in=${w.u?.input_tokens} out=${w.u?.output_tokens} ctx=${own ? "own" : s ? "ok" : `fail(${bad || "shape"})`} won=${cost.toFixed(1)} flaws=${l0.length}>${l1} ms=${Date.now() - t0} skip=${skipped}` };
}

Deno.serve(async (req) => {
  const o = req.headers.get("origin") ?? "", h = head(o), out = (s: number, b: unknown) => new Response(JSON.stringify(b), { status: s, headers: h });
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
  if (req.method !== "POST" || !okOrigin(o)) return out(403, { error: "no" });
  const raw = await req.text(); if (raw.length > 1500) return out(400, { error: "bad" });
  let b; try { b = JSON.parse(raw); } catch { return out(400, { error: "bad" }); }
  const input = message(b); if (!input) return out(400, { error: "bad" });
  if (!env("HORARY_AI_KEY")) return out(503, { error: "no-key" });
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim(), day = new Date(Date.now() + 324e5).toISOString().slice(0, 10);
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env("SUPABASE_SERVICE_ROLE_KEY")), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const who = [...new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`horary|${day}|${ip}`)))].slice(0, 12).map((x) => x.toString(16).padStart(2, "0")).join("");
  const { data, error } = await db.rpc("horary_take", { p_who: who, p_each: EACH, p_all: ALL });
  if (error) return out(503, { error: "count" });
  if (data !== "ok") return out(429, { error: data });
  try {
    const { v, note } = await ask(b);
    await db.rpc("horary_done", { p_ok: true, p_note: note });
    return out(200, v);
  } catch (e) {
    await db.rpc("horary_done", { p_ok: false, p_note: e instanceof Bad ? e.message : String((e as Error)?.name) });
    return out(502, { error: "ai" });
  }
});
