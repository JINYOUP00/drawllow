// 앱: StoreKit 구매·복원 후 앱이 넘겨준 거래(JWS)를 확인해 로그인한 계정의 구독으로 기록
import { admin, caller, cors, json } from "../_shared/common.ts";
import { rowFromTx, verifyTx } from "../_shared/apple.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = await caller(req);
  if (!user) return json({ error: "로그인이 필요해요." }, 401);
  const { jws } = await req.json().catch(() => ({}));
  if (!jws) return json({ error: "잘못된 요청이에요." }, 400);
  let tx;
  try { tx = await verifyTx(jws); } catch (e) { return json({ error: "영수증을 확인하지 못했어요." }, 400); }
  // 구매할 때 앱이 appAccountToken = 사용자 id 로 붙임. 다른 계정의 구매면 거절
  if (tx.appAccountToken && tx.appAccountToken.toLowerCase() !== user.id.toLowerCase()) return json({ error: "다른 계정으로 산 구독이에요." }, 409);
  const db = admin();
  const base = rowFromTx(tx);
  // 같은 애플 구독이 다른 계정에 붙어 있으면 그 줄은 떼어 냄 (복원 = 지금 계정으로 옮김)
  await db.from("subscriptions").delete().eq("apple_original_tx", base.apple_original_tx).neq("user_id", user.id);
  const { data: cur } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();
  if (cur && cur.source === "toss" && ["trialing", "active", "past_due"].includes(cur.status) && new Date(cur.period_end) > new Date() && base.status === "expired") return json(cur);
  const { data: row, error } = await db.from("subscriptions").upsert({ user_id: user.id, ...base, cancel_at_period_end: cur?.source === "apple" ? cur.cancel_at_period_end : false }).select().single();
  if (error) return json({ error: error.message }, 500);
  return json(row);
});
