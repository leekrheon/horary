// @ts-nocheck
// 호라리 자세한 해석. 앱은 판정 결과를 번호로만 보내고, 문장은 여기서 만들어 AI에 보낸다.
// 비밀 값(대시보드에서 언제든 바꿀 수 있음): HORARY_AI_KEY, HORARY_AI_URL, HORARY_AI_MODEL(없으면 자동으로 찾음)
// 질문, 답, 위치는 저장하지 않는다. 하루 사용 횟수만 센다.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";
import { PE } from "./pe.js";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const URL0 = "https://juheon1155-9298-resource.services.ai.azure.com/api/projects/juheon1155-9298/openai/v1/responses";
const GUESS = ["gpt-4.1-mini", "gpt-6-luna", "gpt-5.4-nano", "gpt-5-mini", "gpt-5-nano", "gpt-4o-mini"];
const EACH = 12, ALL = 400; // 한 사람 하루, 전체 하루
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const okOrigin = (o: string) => o === "https://leekrheon.github.io" || /^https:\/\/horary[a-z0-9-]*\.vercel\.app$/.test(o);
const head = (o: string) => ({
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
  "access-control-allow-origin": okOrigin(o) ? o : "https://leekrheon.github.io",
  "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS",
});

const HOW = ["easy","effort","same","carry","gather","home","block","turn","far","direct","none"];
class Bad extends Error {}
const memo = new Map<string, { v: string; at: number }>(); // 글쓰기 지시문은 horary_set 표에 있다(rule, yes, no, topic0~9). 고치면 1분 안에 반영된다
async function set(key: string) {
  const m = memo.get(key);
  if (m && Date.now() - m.at < 60000) return m.v;
  const { data } = await db.from("horary_set").select("val").eq("key", key).maybeSingle();
  if (data?.val) { memo.set(key, { v: data.val, at: Date.now() }); return data.val as string; }
  if (m) return m.v;
  throw new Bad("no-" + key);
}
// 답에 맞는 지시(yes, no)만 골라 붙인다
const getRule = async (b: any) => { const k = topic(b), g = PE.guide(b.q.replace(/[\u0000-\u001f"“”]/g, " ").trim(), k, b.yes); return (await Promise.all([set("rule"), set(b.yes ? "yes" : "no"), g ?? set("topic" + k)])).concat(WORD(b.yes)).join("\n\n"); };
// word: 달 위에 크게 뜨는 한마디. 비어 있어도 해설은 보낸다(앱이 제 표에서 고른다)
const WORD = (y: boolean) => "word 달 위에 크게 뜨는 한마디. 질문의 서술어를 받아 " + (y
  ? '그렇다고 바로 답한다. 해도 되는지 물으면 해 보라는 말, 일어날지 물으면 일어난다는 말. 예: 온다, 붙는다, 고백해, 사도 돼, 다시 만난다.'
  : '이번은 아니라고 부드럽게 답한다. 해도 되는지 물으면 미루거나 달리 할 말, 일어날지 물으면 아직이라는 말. 예: 아직 안 와, 다음 시험, 아껴 둬, 더 둘러봐, 아직 멀다.') + " 띄어쓰기까지 2~6자, 반말, 문장부호 없이. one과 뜻이 같아야 한다.";
const KEYS = ["word", "one", "me", "it", "why", "when", "do", "say", "good", "stop"];
const SCHEMA = { type: "object", additionalProperties: false, required: KEYS, properties: Object.fromEntries(KEYS.map((k) => [k, { type: "string" }])) };

const BLOCK = /자살|자해|죽고\s*싶|죽어\s*버리|사라지고\s*싶|암에|암일|수술|병에\s*걸|질병|죽을까|죽일|죽여|사망|소송|재판|로또|복권|토토|비트코인|주식|코인/;
const isDay = (s: unknown): s is string => typeof s === "string" && /^[0-9가-힣 ]{2,16}$/.test(s);
const num = (v: unknown, n: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;

const topic = (b: any): number => num(b?.k, 9) ? b.k : 8;
function message(b: any): string | null {
  if (typeof b?.q !== "string") return null;
  const q = b.q.replace(/[\u0000-\u001f"“”]/g, " ").trim();
  if (q.length < 3 || q.length > 60 || BLOCK.test(q)) return null;
  if (typeof b.yes !== "boolean" || !HOW.includes(b.how) || !isDay(b.today) || !isDay(b.when)) return null;
  if (!Array.isArray(b.me) || !num(b.me[0], 4) || !num(b.me[1], 12)) return null;
  if (b.it !== null && (!Array.isArray(b.it) || !num(b.it[0], 4) || !num(b.it[1], 12))) return null;
  return `질문 "${q}"\n오늘 ${b.today}, 답: ${b.yes ? "이번에 된다" : "이번 말고 다음"}\n${PE.hint(q, topic(b), b)}\n점괘가 짚은 때: ${b.when}`;
}
let plain = false;
const miss = new Map<string, number>(); // 배포가 없던 모델은 5분 동안 건너뛴다
async function call(url: string, key: string, model: string, input: string, b: any, think = !plain) {
  const r = await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(24000),
    headers: { "content-type": "application/json", ...(/\.azure\.com$/.test(new URL(url).hostname) ? { "api-key": key } : { authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model, instructions: await getRule(b), input, store: false, max_output_tokens: 1600, ...(think ? { reasoning: { effort: /^gpt-5\.[1-9]/.test(model) ? "none" : "low" } } : { temperature: 0.7 }), text: { format: { type: "json_schema", name: "reading", strict: true, schema: SCHEMA } } }),
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j, code: String(j?.error?.code ?? ""), param: String(j?.error?.param ?? "") + String(j?.error?.message ?? "") };
}
async function ask(input: string, b: any) {
  const key = env("HORARY_AI_KEY"), url = env("HORARY_AI_URL") || URL0, fixed = env("HORARY_AI_MODEL");
  if (!key) throw new Bad("no-key");
  // 쓸 모델은 horary_set 표의 model 칸에 순서대로 적는다(앞의 것이 없으면 다음 것). 칸을 고치면 1분 안에 바뀐다
  const want = await set("model").then((v) => v.split(",").map((x) => x.trim()).filter(Boolean)).catch(() => [] as string[]);
  const all = fixed ? [fixed] : want.length ? want : GUESS, list = all.filter((m) => (miss.get(m) ?? 0) < Date.now());
  if (!list.length) list.push(...all);
  let last = "";
  for (const m of list) {
    plain = /^gpt-4/.test(m);
    let a = await call(url, key, m, input, b);
    if (a.status === 400 && /reasoning|temperature/i.test(a.param)) { plain = !plain; a = await call(url, key, m, input, b); }
    if (a.status === 200) {
            const t = (a.j.output ?? []).flatMap((o: any) => o.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
      let v; try { v = JSON.parse(t); } catch { throw new Bad(`${m} cut:${a.j?.incomplete_details?.reason ?? "text"}`); }
      if (!KEYS.every((k) => typeof v[k] === "string" && (k === "word" || v[k].trim()))) throw new Bad(`${m} empty`);
      return { v, note: `${a.j.model ?? m} in=${a.j.usage?.input_tokens} out=${a.j.usage?.output_tokens} think=${a.j.usage?.output_tokens_details?.reasoning_tokens ?? 0}` };
    }
    last = `${m} ${a.status} ${a.code}`; plain = false; miss.set(m, Date.now() + 3e5);
    if (a.status === 401 || a.status === 403 || a.status === 429 || a.status >= 500) break; // 이름 문제가 아니면 멈춘다
  }
  plain = false;
  throw new Bad(last);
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
    const { v, note } = await ask(input, b);
    await db.rpc("horary_done", { p_ok: true, p_note: note });
    return out(200, v);
  } catch (e) {
    await db.rpc("horary_done", { p_ok: false, p_note: e instanceof Bad ? e.message : String((e as Error)?.name) });
    return out(502, { error: "ai" });
  }
});
