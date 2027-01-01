// 애플이 서명한 구독 정보(JWS) 확인 — 애플 공식 라이브러리 + 애플 루트 인증서
import { Buffer } from "node:buffer";
import { Environment, SignedDataVerifier } from "npm:@apple/app-store-server-library@1";

const BUNDLE = "com.bulkycanvas.drawllow";
const APP_ID = 6839065522;
let roots: Buffer[] | null = null;
async function rootCerts() {
  if (roots) return roots;
  const urls = ["https://www.apple.com/certificateauthority/AppleRootCA-G3.cer", "https://www.apple.com/appleca/AppleIncRootCertificate.cer"];
  roots = await Promise.all(urls.map(async (u) => Buffer.from(await (await fetch(u)).arrayBuffer())));
  return roots;
}
// 실제 앱스토어 → 안 되면 샌드박스(테스트 결제·심사)로 확인
async function verify<T>(f: (v: SignedDataVerifier) => Promise<T>): Promise<T> {
  const r = await rootCerts();
  try { return await f(new SignedDataVerifier(r, false, Environment.PRODUCTION, BUNDLE, APP_ID)); }
  catch (_) { return await f(new SignedDataVerifier(r, false, Environment.SANDBOX, BUNDLE)); }
}
export const verifyTx = (jws: string) => verify((v) => v.verifyAndDecodeTransaction(jws));
export const verifyRenewal = (jws: string) => verify((v) => v.verifyAndDecodeRenewalInfo(jws));
export const verifyNotice = (payload: string) => verify((v) => v.verifyAndDecodeNotification(payload));

// 거래 정보 → subscriptions 한 줄
// deno-lint-ignore no-explicit-any
export function rowFromTx(tx: any) {
  const exp = new Date(Number(tx.expiresDate || 0));
  const revoked = !!tx.revocationDate;
  const live = !revoked && exp.getTime() > Date.now();
  return {
    source: "apple",
    plan: /year/.test(tx.productId || "") ? "year" : "month",
    status: live ? (tx.offerType === 1 && tx.offerDiscountType === "FREE_TRIAL" ? "trialing" : "active") : "expired",
    period_end: exp.toISOString(),
    trial_used: true,
    apple_original_tx: String(tx.originalTransactionId),
    updated_at: new Date().toISOString(),
  };
}
