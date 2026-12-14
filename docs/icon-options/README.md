# 아이콘 두 안

`compare.png` 에 두 안을 나란히 놓았다 (큰 아이콘 · 홈 화면 · 브라우저 탭 크기).

- **A안 · magna schola** — 지금 쓰는 것 (`app/icon.png` 등)
- **B안 · 偉大** — Noto Serif KR Black. 바꿀 파일 한 벌이 `wei-da/` 에 있다

B안으로 바꾸려면:

```bash
cp docs/icon-options/wei-da/{icon.png,apple-icon.png,favicon.ico} app/
cp docs/icon-options/wei-da/icon-{192,512,maskable-512}.png public/
```
