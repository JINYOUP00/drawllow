// 구독 함수들이 같이 쓰는 것
import { createClient } from "npm:@supabase/supabase-js@2.58.0";

export const PRICE: Record<string, number> = { month: 19000, year: 190000 };
export const TRIAL_DAYS = 7;
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

export const admin = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

// 부른 사람(로그인한 사용자) 확인
export async function caller(req: Request) {
  const jwt = (req.headers.get("Authorization") || "").replace(/^Bearer\s+/i, "");
  if (!jwt) return null;
  const { data } = await admin().auth.getUser(jwt);
  return data?.user ?? null;
}

export function addPeriod(from: Date, plan: string) {
  const d = new Date(from);
  if (plan === "year") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

// 토스페이먼츠 API (시크릿 키는 Edge Function 비밀값 TOSS_SECRET_KEY)
export async function toss(path: string, body: unknown, idem?: string) {
  const key = Deno.env.get("TOSS_SECRET_KEY")!;
  const r = await fetch("https://api.tosspayments.com" + path, {
    method: "POST",
    headers: {
      Authorization: "Basic " + btoa(key + ":"),
      "Content-Type": "application/json",
      ...(idem ? { "Idempotency-Key": idem } : {}),
    },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, data };
}

// 빌링키로 한 번 결제 → payments 에 기록. 성공하면 true
export async function charge(db: ReturnType<typeof admin>, userId: string, billingKey: string, customerKey: string, plan: string, email?: string) {
  const orderId = `sub_${userId.slice(0, 8)}_${Date.now()}`;
  const amount = PRICE[plan];
  const { ok, data } = await toss(`/v1/billing/${encodeURIComponent(billingKey)}`, {
    customerKey, amount, orderId,
    orderName: plan === "year" ? "Drawllow 구독 (연간)" : "Drawllow 구독 (월간)",
    customerEmail: email || undefined,
  }, orderId);
  const done = ok && data.status === "DONE";
  await db.from("payments").insert({
    user_id: userId, source: "toss", order_id: orderId, amount,
    status: done ? "paid" : "failed",
    detail: done ? { paymentKey: data.paymentKey, approvedAt: data.approvedAt, receipt: data.receipt?.url } : { code: data.code, message: data.message },
  });
  return { done, message: data.message as string | undefined };
}
