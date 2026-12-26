// 호라리 자세한 해석. 앱은 판정 결과를 번호로만 보내고, 문장은 여기서 만들어 AI에 보낸다.
// 비밀 값(대시보드에서 언제든 바꿀 수 있음): HORARY_AI_KEY, HORARY_AI_URL, HORARY_AI_MODEL(없으면 자동으로 찾음)
// 질문, 답, 위치는 저장하지 않는다. 하루 사용 횟수만 센다.
import { createClient } from "npm:@supabase/supabase-js@2.45.4";

const env = (k: string) => (Deno.env.get(k) ?? "").trim();
const URL0 = "https://juheon1155-9298-resource.services.ai.azure.com/api/projects/juheon1155-9298/openai/v1/responses";
const GUESS = ["gpt-6-luna", "gpt-5.1-mini", "gpt-5-mini", "gpt-5.4-mini", "gpt-5.1", "gpt-5-nano", "gpt-4.1-mini", "gpt-4o-mini"];
const EACH = 12, ALL = 400; // 한 사람 하루, 전체 하루
const db = createClient(env("SUPABASE_URL"), env("SUPABASE_SERVICE_ROLE_KEY"), { auth: { persistSession: false } });

const okOrigin = (o: string) => o === "https://leekrheon.github.io" || /^https:\/\/horary[a-z0-9-]*\.vercel\.app$/.test(o);
const head = (o: string) => ({
  "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "vary": "origin",
  "access-control-allow-origin": okOrigin(o) ? o : "https://leekrheon.github.io",
  "access-control-allow-headers": "authorization, apikey, content-type", "access-control-allow-methods": "POST, OPTIONS",
});

const ME = ["힘이 있고 준비된 편", "지치고 자신감이 떨어진 편", "아직 마음을 못 정한 편", "지난 일을 되돌아보는 중"];
const IT = ["안정되고 여유 있음", "여유가 없고 지침", "아직 안 정해짐", "한 걸음 물러나 되짚는 중"];
const MH = ["이 일 생각뿐", "돈 걱정", "연락", "집과 가족", "설렘", "밀린 할 일", "상대 반응", "말 못 한 이야기", "앞으로의 계획", "일과 남들 시선", "주변 사람 의견", "혼자 하는 상상"];
const IH = ["이미 당신 가까이 와 있음", "돈과 생활", "대화에는 열려 있음", "집안 사정", "편하고 즐거운 것", "쌓인 할 일", "당신과의 관계", "말 못 한 사정", "먼 계획", "일과 책임", "친구들", "숨긴 생각"];
const HOW: Record<string, string> = {
  easy: "자연스럽게 풀림", effort: "되지만 공이 더 듦", same: "둘의 마음이 같은 쪽", carry: "가까운 사람이 다리를 놓아 줌",
  gather: "믿을 만한 윗사람이나 공통 지인이 도와줌", home: "상대나 기회가 이미 가까이 와 있음", block: "다른 일이 먼저 끼어듦",
  turn: "거의 되다가 상대가 망설임", far: "되더라도 시간이 오래 걸림", direct: "지금은 서로 부딪히기 쉬움", none: "지금은 접점이 없고 상황이 바뀌어야 함",
};
const MO: Record<string, [string, string]> = {
  Sun: ["분명한 말이나 결정을 들음", "자존심이 앞서 말이 세짐"], Mercury: ["연락이나 새 소식이 오감", "말이 엇갈리거나 답이 늦음"],
  Venus: ["분위기가 부드러움", "다가가고 싶은데 어색함"], Mars: ["용기 내기 좋음", "급해지거나 다투기 쉬움"],
  Jupiter: ["도움이나 반가운 제안", "기대가 너무 커짐"], Saturn: ["미룬 이야기를 정리하기 좋음", "답이 늦거나 벽을 느낌"],
};
// 사람 이야기가 아닌 주제(일, 돈, 집, 시험, 반려동물, 그 밖)는 단서도 일의 말로 바꿔 넘긴다
const IT2 = ["조건이 탄탄함", "조건이 약하고 사정이 빠듯함", "아직 안 정해짐", "결정을 되짚거나 일정이 바뀌는 중"];
const IH2 = ["이미 손 닿는 곳에 있음", "돈과 비용이 변수", "짧은 연락에 실마리가 있음", "집·가족 사정과 얽힘", "기대가 앞서기 쉬움", "절차와 할 일이 많음", "그쪽 결정이 크게 작용", "드러나지 않은 조건이 있음", "멀거나 시간이 걸림", "책임자 판단에 달림", "아는 사람을 통해 열림", "빠진 정보가 있음"];
const HOW2: Record<string, string> = { easy: "순서대로 풀림", effort: "되지만 손이 더 감", same: "당신이 한 만큼 그대로 결과가 됨", carry: "중간에서 이어 주는 사람이나 추천 덕을 봄", gather: "책임자나 경험 많은 사람이 도와줌", home: "기회가 이미 가까이 와 있음", block: "다른 일이 먼저 끼어듦", turn: "거의 되다가 결정이 바뀜", far: "되더라도 시간이 오래 걸림", direct: "조건이나 의견이 부딪힘", none: "지금은 맞물리는 게 없고 상황이 바뀌어야 함" };
const MO2: Record<string, [string, string]> = { Sun: ["분명한 결정이 나옴", "결정하는 쪽과 부딪히기 쉬움"], Mercury: ["소식이나 서류가 오감", "일정이나 서류가 엇갈림"], Venus: ["조건이 좋게 맞춰짐", "조건이 마음에 덜 참"], Mars: ["밀어붙이기 좋음", "서두르다 실수하기 쉬움"], Jupiter: ["도움이나 반가운 제안을 받음", "기대가 너무 커짐"], Saturn: ["꼼꼼히 정리하기 좋음", "절차가 늦어지거나 막힘"] };
class Bad extends Error {}
const memo = new Map<string, { v: string; at: number }>(); // 글쓰기 지시문은 horary_set 표에 있다(rule, topic0~8). 고치면 1분 안에 반영된다
async function set(key: string) {
  const m = memo.get(key);
  if (m && Date.now() - m.at < 60000) return m.v;
  const { data } = await db.from("horary_set").select("val").eq("key", key).maybeSingle();
  if (data?.val) { memo.set(key, { v: data.val, at: Date.now() }); return data.val as string; }
  if (m) return m.v;
  throw new Bad("no-" + key);
}
const getRule = async (k: number) => (await set("rule")) + "\n\n" + (await set("topic" + k));
const KEYS = ["one", "me", "it", "why", "when", "do", "say", "good", "stop"];
const SCHEMA = { type: "object", additionalProperties: false, required: KEYS, properties: Object.fromEntries(KEYS.map((k) => [k, { type: "string" }])) };

const BLOCK = /자살|자해|죽고\s*싶|죽어\s*버리|사라지고\s*싶|암에|암일|수술|병에\s*걸|질병|죽을까|죽일|죽여|사망|소송|재판|로또|복권|토토|비트코인|주식|코인/;
const isDay = (s: unknown): s is string => typeof s === "string" && /^[0-9가-힣 ]{2,16}$/.test(s);
const num = (v: unknown, n: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < n;

// deno-lint-ignore no-explicit-any
const topic = (b: any): number => num(b?.k, 9) ? b.k : 8;
// deno-lint-ignore no-explicit-any
function message(b: any): string | null {
  if (typeof b?.q !== "string") return null;
  const q = b.q.replace(/[\u0000-\u001f"“”]/g, " ").trim();
  if (q.length < 3 || q.length > 60 || BLOCK.test(q)) return null;
  if (typeof b.yes !== "boolean" || !Object.hasOwn(HOW, String(b.how)) || !isDay(b.today) || !isDay(b.when)) return null;
  if (!Array.isArray(b.me) || !num(b.me[0], 4) || !num(b.me[1], 12)) return null;
  if (b.it !== null && (!Array.isArray(b.it) || !num(b.it[0], 4) || !num(b.it[1], 12))) return null;
  if (!Array.isArray(b.flow) || b.flow.length > 3) return null;
  const P = [0, 1, 6].includes(topic(b)), [it, ih, how, mo] = P ? [IT, IH, HOW, MO] : [IT2, IH2, HOW2, MO2];
  const flow: string[] = [];
  for (const f of b.flow) { if (!isDay(f?.[0]) || !Object.hasOwn(MO, String(f[1])) || !num(f[2], 2)) return null; flow.push(`${f[0]} ${mo[f[1]][f[2]]}`); }
  return `질문 "${q}"\n오늘 ${b.today}, 답 ${b.yes ? "된다" : "아직"}\n이유: ${how[b.how]}\n당신: ${ME[b.me[0]]}, 머릿속은 ${MH[b.me[1]]}\n${P ? "상대" : "그 일의 사정"}: ${b.it ? `${it[b.it[0]]}, ${ih[b.it[1]]}` : "당신과 같은 상태"}\n며칠: ${flow.join("; ") || "조용함"}\n때: ${b.when}`;
}

let found = "", plain = false; // 이 서버가 켜져 있는 동안 기억하는 모델 이름
async function call(url: string, key: string, model: string, input: string, k: number, think = !plain) {
  const r = await fetch(url, {
    method: "POST", signal: AbortSignal.timeout(22000),
    headers: { "content-type": "application/json", ...(/\.azure\.com$/.test(new URL(url).hostname) ? { "api-key": key } : { authorization: `Bearer ${key}` }) },
    body: JSON.stringify({ model, instructions: await getRule(k), input, store: false, max_output_tokens: 1600, ...(think ? { reasoning: { effort: "low" } } : { temperature: 0.7 }), text: { format: { type: "json_schema", name: "reading", strict: true, schema: SCHEMA } } }),
  });
  const j = await r.json().catch(() => ({}));
  return { status: r.status, j, code: String(j?.error?.code ?? ""), param: String(j?.error?.param ?? "") + String(j?.error?.message ?? "") };
}
async function names(url: string, key: string): Promise<string[]> { // 이 프로젝트에 올려 둔 모델 이름
  try {
    const r = await fetch(url.replace(/\/openai\/v1\/responses.*$/, "/deployments?api-version=v1"), { headers: { "api-key": key }, signal: AbortSignal.timeout(5000) });
    if (!r.ok) return [];
    const j = await r.json(), l = (j?.value ?? []).map((x: { name?: string }) => x?.name).filter((x: unknown) => typeof x === "string" && !/embed|image|audio|tts|whisper|realtime|sora/i.test(x as string)) as string[];
    const rank = (s: string) => /luna/i.test(s) ? 0 : /mini/i.test(s) ? 1 : 2;
    return l.sort((a, b) => rank(a) - rank(b));
  } catch { return []; }
}
async function ask(input: string, k: number) {
  const key = env("HORARY_AI_KEY"), url = env("HORARY_AI_URL") || URL0, fixed = env("HORARY_AI_MODEL");
  if (!key) throw new Bad("no-key");
  const list = fixed ? [fixed] : found ? [found] : [...new Set([...await names(url, key), ...GUESS])];
  let last = "";
  for (const m of list) {
    let a = await call(url, key, m, input, k);
    if (a.status === 400 && /reasoning/i.test(a.param)) { plain = true; a = await call(url, key, m, input, k); }
    if (a.status === 200) {
      // deno-lint-ignore no-explicit-any
      const t = (a.j.output ?? []).flatMap((o: any) => o.content ?? []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("");
      let v; try { v = JSON.parse(t); } catch { throw new Bad(`${m} cut:${a.j?.incomplete_details?.reason ?? "text"}`); }
      if (!KEYS.every((k) => typeof v[k] === "string" && v[k].trim())) throw new Bad(`${m} empty`);
      found = m;
      return { v, note: `${a.j.model ?? m} in=${a.j.usage?.input_tokens} out=${a.j.usage?.output_tokens} think=${a.j.usage?.output_tokens_details?.reasoning_tokens ?? 0}` };
    }
    last = `${m} ${a.status} ${a.code}`;
    if (a.status === 401 || a.status === 403 || a.status === 429 || a.status >= 500) break; // 이름 문제가 아니면 멈춘다
  }
  found = ""; plain = false;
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
    const { v, note } = await ask(input, topic(b));
    await db.rpc("horary_done", { p_ok: true, p_note: note });
    return out(200, v);
  } catch (e) {
    await db.rpc("horary_done", { p_ok: false, p_note: e instanceof Bad ? e.message : String((e as Error)?.name) });
    return out(502, { error: "ai" });
  }
});
