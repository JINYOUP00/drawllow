// 매시간(pg_cron): 체험이 끝났거나 결제일이 된 카드 구독을 결제. 실패하면 하루 한 번씩 3일까지 다시 시도
import { admin, charge, json, addPeriod } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.headers.get("x-cron-secret") !== Deno.env.get("CRON_SECRET")) return json({ error: "no" }, 401);
  const db = admin();
  const now = new Date();
  const { data: due } = await db.from("subscriptions").select("*")
    .eq("source", "toss").in("status", ["trialing", "active", "past_due"]).lte("period_end", now.toISOString()).limit(200);
  const out: Record<string, string> = {};
  for (const s of due || []) {
    // 해지 예약 → 기간이 끝나면 종료
    if (s.cancel_at_period_end) { await db.from("subscriptions").update({ status: "expired", updated_at: now.toISOString() }).eq("user_id", s.user_id); out[s.user_id] = "expired"; continue; }
    // 실패 후 재시도는 20시간 간격
    if (s.last_try_at && now.getTime() - new Date(s.last_try_at).getTime() < 20 * 3600e3) continue;
    const { data: bk } = await db.from("billing_keys").select("*").eq("user_id", s.user_id).maybeSingle();
    const { data: u } = await db.auth.admin.getUserById(s.user_id);
    const r = bk ? await charge(db, s.user_id, bk.billing_key, bk.customer_key, s.plan, u?.user?.email) : { done: false };
    if (r.done) {
      await db.from("subscriptions").update({ status: "active", period_end: addPeriod(now, s.plan).toISOString(), fail_count: 0, last_try_at: now.toISOString(), updated_at: now.toISOString() }).eq("user_id", s.user_id);
      out[s.user_id] = "paid";
    } else {
      const fails = (s.fail_count || 0) + 1;
      await db.from("subscriptions").update({ status: fails >= 4 ? "expired" : "past_due", fail_count: fails, last_try_at: now.toISOString(), updated_at: now.toISOString() }).eq("user_id", s.user_id);
      out[s.user_id] = fails >= 4 ? "expired" : "past_due";
    }
  }
  return json({ n: Object.keys(out).length, out });
});
