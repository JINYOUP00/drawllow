// 웹: 토스 카드 등록이 끝나 돌아오면 부름 → 빌링키 발급, 7일 무료 체험 시작 (체험을 이미 썼으면 바로 첫 결제)
import { admin, caller, charge, cors, json, toss, TRIAL_DAYS, addPeriod } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = await caller(req);
  if (!user) return json({ error: "로그인이 필요해요." }, 401);
  const { authKey, customerKey, plan } = await req.json().catch(() => ({}));
  if (!authKey || customerKey !== user.id || !["month", "year"].includes(plan)) return json({ error: "잘못된 요청이에요." }, 400);

  const db = admin();
  const { data: cur } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();
  const now = new Date();
  const live = cur && ["trialing", "active", "past_due"].includes(cur.status) && new Date(cur.period_end) > now;
  if (live && cur.source === "apple") return json({ error: "이미 App Store 구독이 있어요." }, 409);

  // 1) 빌링키 발급
  const { ok, data } = await toss("/v1/billing/authorizations/issue", { authKey, customerKey });
  if (!ok || !data.billingKey) return json({ error: data.message || "카드를 등록하지 못했어요." }, 400);
  await db.from("billing_keys").upsert({
    user_id: user.id, customer_key: customerKey, billing_key: data.billingKey,
    card: data.card ? `${data.cardCompany || ""} ${data.card.number || ""}`.trim() : null,
  });

  // 2) 이미 카드 구독 중이면 카드만 바꾸고 끝 (해지 예약도 풀어 줌)
  if (live && cur.source === "toss") {
    const { data: row } = await db.from("subscriptions").update({ plan, cancel_at_period_end: false, updated_at: now.toISOString() }).eq("user_id", user.id).select().single();
    return json(row);
  }

  // 3) 처음이면 무료 체험, 체험을 이미 썼으면 지금 결제
  const trial = !cur || !cur.trial_used;
  let status = "trialing", periodEnd = new Date(now.getTime() + TRIAL_DAYS * 864e5);
  if (!trial) {
    const r = await charge(db, user.id, data.billingKey, customerKey, plan, user.email);
    if (!r.done) return json({ error: r.message || "결제가 안 됐어요. 카드를 확인해 주세요." }, 402);
    status = "active"; periodEnd = addPeriod(now, plan);
  }
  const { data: row, error } = await db.from("subscriptions").upsert({
    user_id: user.id, source: "toss", plan, status, period_end: periodEnd.toISOString(),
    cancel_at_period_end: false, trial_used: true, fail_count: 0, apple_original_tx: null, updated_at: now.toISOString(),
  }).select().single();
  if (error) return json({ error: error.message }, 500);
  return json(row);
});
