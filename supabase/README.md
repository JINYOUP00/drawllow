# Drawllow 구독 서버 (Supabase)

웹앱(index.html 의 `sub-js`)과 아이폰 앱이 같이 쓰는 구독 서버예요.

## 한 번만 하는 설정
1. SQL Editor 에서 `subscription.sql` 실행 (CRON_SECRET_여기에 → 아래 CRON_SECRET 값으로 바꿔서)
2. Edge Functions 비밀값 (Project Settings › Edge Functions › Secrets)
   - `TOSS_SECRET_KEY` 토스페이먼츠 시크릿 키 (test_sk_… 로 시험, 계약 후 live_sk_…)
   - `CRON_SECRET` 아무 긴 임의 문자열
3. 함수 배포 (`supabase functions deploy <이름>` 또는 대시보드 편집기): `toss-billing`, `sub-cancel`, `apple-verify` (JWT 확인 켬) / `toss-renew`, `apple-notify` (JWT 확인 끔)
4. 웹 `index.html` 의 `sub-js` CFG.tossCk 에 토스 클라이언트 키 (test_ck_… / live_ck_…)
5. App Store Connect › 앱 정보 › App Store 서버 알림 (V2): `https://ikzrhcibnbcknqkqpwzm.supabase.co/functions/v1/apple-notify` (운영·샌드박스 둘 다)

## 흐름
- 웹: 구독 안내 → 토스 카드 등록(requestBillingAuth) → `?billing=ok` 로 돌아옴 → `toss-billing` 이 빌링키 발급, 7일 체험 시작(체험 쓴 계정은 바로 결제) → 매시간 `toss-renew` 가 결제일이 된 구독 결제
- 앱: 구독 안내 → 앱(StoreKit) 구매 → 거래 JWS → `apple-verify` 가 애플 서명 확인 후 기록 → 갱신·해지·환불은 `apple-notify`
- 상태는 `subscriptions` 한 줄. 웹앱은 본인 줄만 읽음(RLS). 쓰기는 함수만.
