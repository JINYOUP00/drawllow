// 카드 구독 해지 예약 / 예약 취소 (기간 끝까지는 그대로 이용, 그 뒤 결제 안 함)
import { admin, caller, cors, json } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const user = await caller(req);
  if (!user) return json({ error: "로그인이 필요해요." }, 401);
  const { cancel } = await req.json().catch(() => ({}));
  const db = admin();
  const { data: cur } = await db.from("subscriptions").select("*").eq("user_id", user.id).maybeSingle();
  if (!cur || cur.source !== "toss") return json({ error: "카드 구독이 없어요." }, 404);
  const { data: row } = await db.from("subscriptions").update({ cancel_at_period_end: !!cancel, updated_at: new Date().toISOString() }).eq("user_id", user.id).select().single();
  return json(row);
});
