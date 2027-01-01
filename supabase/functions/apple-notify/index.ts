// App Store Server Notifications V2: 갱신·해지·환불 등을 애플이 알려 줌 → subscriptions 갱신
// App Store Connect > 앱 > 앱 정보 > App Store 서버 알림 에 이 함수 주소를 (운영·샌드박스 둘 다) 넣음
// 이 함수는 로그인 없이 불려야 해서 배포할 때 "Verify JWT" 를 끔
import { admin, json } from "../_shared/common.ts";
import { rowFromTx, verifyNotice, verifyRenewal, verifyTx } from "../_shared/apple.ts";

Deno.serve(async (req) => {
  const { signedPayload } = await req.json().catch(() => ({}));
  if (!signedPayload) return json({ error: "bad" }, 400);
  let n;
  try { n = await verifyNotice(signedPayload); } catch (_) { return json({ error: "verify" }, 400); }
  const d = n.data || {};
  if (!d.signedTransactionInfo) return json({ ok: true });
  const tx = await verifyTx(d.signedTransactionInfo);
  const ren = d.signedRenewalInfo ? await verifyRenewal(d.signedRenewalInfo).catch(() => null) : null;
  const db = admin();
  const base = rowFromTx(tx);
  // 누구의 구독인지: 먼저 애플 구독 번호, 없으면 구매 때 붙인 사용자 id
  let { data: cur } = await db.from("subscriptions").select("*").eq("apple_original_tx", base.apple_original_tx).maybeSingle();
  const uid = cur?.user_id || tx.appAccountToken;
  if (!uid) return json({ ok: true, note: "no user" });
  const patch: Record<string, unknown> = { user_id: uid, ...base };
  if (ren) patch.cancel_at_period_end = ren.autoRenewStatus === 0;
  if (["REFUND", "REVOKE"].includes(String(n.notificationType))) patch.status = "expired";
  if (n.notificationType === "DID_FAIL_TO_RENEW" && n.subtype === "GRACE_PERIOD") patch.status = "past_due";
  await db.from("subscriptions").upsert(patch);
  return json({ ok: true });
});
