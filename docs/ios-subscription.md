# 아이폰 앱(따라그리기앱)에 넣을 것 — 인앱 구독

웹 화면(index.html `sub-js`)이 이미 다 만들어져 있고, 앱은 결제와 광고만 맡아요.
앱에 `sub` 메시지 통로가 생기는 순간 웹의 자물쇠가 켜져요 (그 전 버전 앱에서는 모든 그림이 그대로 열림).

## App Store Connect
- 구독 그룹 "Drawllow 구독"
  - `com.bulkycanvas.drawllow.month` 1개월, 19,000원, 도입 혜택: 1주 무료
  - `com.bulkycanvas.drawllow.year` 1년, 190,000원, 도입 혜택: 1주 무료
- 유료 앱 계약(은행·세금) 활성 확인
- App Store 서버 알림 V2 주소: https://ikzrhcibnbcknqkqpwzm.supabase.co/functions/v1/apple-notify

## 웹 → 앱  (`WKScriptMessageHandler` 이름 `sub`, 본문은 딕셔너리)
| type | 내용 | 앱이 할 일 |
|---|---|---|
| products | | 두 상품 불러와 `products` 로 가격(displayPrice)과 체험 가능 여부(isEligibleForIntroOffer) 돌려주기 |
| buy | plan: month/year, uid | `product.purchase(options: [.appAccountToken(UUID(uid))])` → 성공 시 `purchased {jws: transaction.jwsRepresentation}` 후 finish(), 취소 시 `cancelled`, 실패 시 `error` |
| restore | uid | `AppStore.sync()` 후 `Transaction.currentEntitlements` 의 jwsRepresentation 목록을 `restored {jws:[…]}` |
| manage | | `AppStore.showManageSubscriptions(in:)` |
| rewarded | no | 기존 보상형 광고(unlock_drawing_rewarded) 재생 → 다 보면 `rewarded {no, ok:true}` |
| subState | active: Bool | true 면 아래 AdMob 배너 숨기고 광고 불러오지 않기, false 면 다시 보이기 |

## 앱 → 웹
`webView.evaluateJavaScript("window.SUBX && SUBX.fromApp(\(json))")`

## 그 밖
- 앱 시작 때 `Transaction.updates` 를 듣고 있다가 갱신된 거래는 finish() (서버 기록은 apple-notify 가 함)
- 외부 링크(이용약관·개인정보 처리방침, target=_blank)는 Safari 로 열기
- index.html 을 바꿨으니 app.json 의 index.html 해시·크기를 다시 계산해 올리기 (앱이 새 화면을 받도록)
