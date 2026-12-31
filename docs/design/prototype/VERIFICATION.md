# VERIFICATION · Prototipe UI SiPasti 1:1

Dokumen ini adalah bukti audit 1:1 antara prototipe web di `docs/design/prototype/` dan kode
Kotlin/Compose aplikasi SiPasti. Sumber kebenaran: `origin/main` commit **`2c640d9`**
(`2c640d9a909571fd1bfe0feda418efccf365a62a`).

## 1. Lingkungan verifikasi

- Node.js `v24.22.3`
- Python `3.14.9`
- Browser: Google Chrome for Testing `156.0.8078.4` via Playwright (`~/.cache/ms-playwright`)
- Server lokal: `python3 -m http.server 4173 --bind 127.0.0.1` dari `docs/design/prototype/`
- Screenshot verifikasi (di luar repo, tidak di-commit): `/tmp/sipasti-shots/`
- Skrip verifikasi sementara (di luar repo, tidak di-commit):
  `/tmp/shoot_all.js`, `/tmp/test_flows.js`, `/tmp/test_extra.js`, `/tmp/test_round2.js`,
  `/tmp/test_round3.js`, `/tmp/test_review.js`, `/tmp/test_main_restore.js`,
  `/tmp/share_border_shot.js`, `/tmp/shot_more.js`
- Laporan review independen (di luar repo, tidak di-commit):
  `/tmp/sipasti-independent-review.md` (commit `9649426`; temuan ditindaklanjuti di putaran 5).
- Screenshot acuan emulator API 35 (1080×2400 px, 2.625 px/dp ≈ 411.4×914.3dp; API 29 juga
  tersedia) diberikan lead di `/tmp/emulator-ref/screenshots-35/` (tidak di-commit). Sesi ini
  tidak menjalankan emulator langsung; verifikasi dilakukan dengan mengukur pixel/bbox
  screenshot acuan memakai PIL lalu membandingkannya dengan pengukuran DOM Playwright pada
  prototipe (kanvas 411×891 CSS px; selisih tinggi 23.3dp dijelaskan di bagian 2.5).
- Pengukuran akhir: `/tmp/final_measure.js` → `/tmp/final_measure.json`; uji trim/clamp:
  `/tmp/trim_test.js`, `/tmp/trim_test3.js`, `/tmp/clamp_test2.js`.

## 2. Bukti verifikasi

### 2.1 Pemeriksaan sintaks & statis

| Perintah | Hasil |
|---|---|
| `node --check assets/app.js` | Lulus (exit 0) |
| Konversi ikon: bandingkan 32 XML `app/src/main/res/drawable/*.xml` vs 32 SVG `assets/icons/*.svg` (viewBox, semua `pathData`, jumlah path) | 32/32 cocok, 0 selisih |
| Perbandingan byte 5 TTF `app/src/main/res/font/figtree_*.ttf` vs `assets/fonts/` | 5/5 identik byte-per-byte |
| Pencarian string terlarang (`API_KEY`, secret, `local.properties`, `console.log`, `TODO`, request remote) | Tidak ada rahasia/kunci/request remote; URL hanya contoh `SampleData` (`contoh`, `tokopedia.com/contoh`, `shopee.co.id/contoh`) |
| Audit border Compose | Semua `border` komponen Compose diganti `box-shadow: inset` (kartu, riwayat, guide, about, foto, field); panel Share memakai overlay `.share-panel::after` `border:1px solid var(--outline-variant)` di atas konten (diperbaiki putaran 6); yang tersisa hanya border tooling shell & spinner |
| Uji `text-box-trim` Chrome 156 | `text-box-trim: trim-both; text-box-edge: text` aktif; `.md-text` 125.31px (= acuan 125.3dp), sapaan kosong 108px (= acuan 108.1dp), kartu about 150px (= acuan 150.4dp) |
| `git diff --name-only origin/main` setelah commit | Hanya file di `docs/design/prototype/` (lihat bagian 7) |

### 2.2 Render semua state (Playwright)

Perintah (dari root repo, setelah server lokal berjalan):

```sh
NODE_PATH=/usr/lib/open-design/node_modules/.pnpm/playwright@1.60.0/node_modules node /tmp/shoot_all.js
```

Hasil:

```text
[]
shots 96 unique routes 96
```

- 96 hash unik dirender pada viewport masing-masing (portrait 411×891, landscape persis
  740×360 / 891×411, font 200%). State chat `answer-text-only` dihapus karena tidak ada di
  Kotlin (hanya preview komponen `AnswerViewTextOnlyPreview` yang dipertahankan).
- 0 error console / pageerror di semua 96 route.
- 0 request non-lokal (hanya asset lokal `index.html`, `app.css`, `app.js`, font, ikon SVG).
- 0 masalah overflow/terpotong yang terdeteksi skrip pemeriksaan (selain area yang memang
  scrollable: pesan chat, daftar saran horizontal, keranjang berbatas tinggi, onboarding,
  riwayat/pengaturan).
- Screenshot tersimpan di `/tmp/sipasti-shots/<state>.png` dan `final-*.png`; sudah diperiksa
  visual untuk: Onboarding (default/font200/landscape), Home (empty/sample/history/font200/
  landscape), Pengaturan (default/key-missing/font200/landscape), ChatScreen semua preview dan
  runtime (basket, notice, error, menu, dialog, sources, rating, toast), SharePanel portrait/
  landscape, dialog preview, komponen preview + font200.
- Dijalankan ulang penuh setelah perbaikan pasca-screenshot emulator dan temuan review
  independen (putaran 5): tetap `shots 96 unique routes 96`, 0 error, 0 request non-lokal,
  0 overflow.

### 2.3 Uji interaksi otomatis

| Skrip | Cakupan | Hasil |
|---|---|---|
| `/tmp/test_flows.js` | Onboarding→Home, Settings→Onboarding→Settings→Home, simulasi Share, kirim via saran, langkah kerja→streaming→jawaban, riwayat, buka chat, rename, sematkan, salin/share, jempol sukses/gagal, feedback gagal/sukses, chat baru, hapus, mapping baris riwayat, Share preview, interaksi Share, toggle landscape/font/reset, Back/Forward, dialog/komponen, reduced motion | **PASS 97 · FAIL 0**, errors `[]`, badRequests `[]` |
| `/tmp/test_extra.js` | Clipboard `plainText`, focus ring, pertumbuhan textarea & cap, rating UP awal, sources buka/tutup, popup link produk, menu Bagikan, Back browser mempertahankan data, Back dari Share, drag panel (kecil/besar), dialog Share full-screen, timing animasi onboarding, dimensi landscape, collapse narrow | **PASS 34 · FAIL 0**, errors `[]`, bad `[]` |
| `/tmp/test_round2.js` | Reset memutar ulang animasi, animasi buka Share, jawaban selesai saat panel ditutup, tap handle, kunci API hilang dari Pengaturan→Home→Chat, label `Mulai ulang`, notice penuh/tanpa link, tombol gulir, animasi pesan baru, perubahan hash langsung | **PASS 25 · FAIL 0**, errors `[]` |
| `/tmp/test_round3.js` | Share saat panel terbuka (kartu ke-3/ke-4 + notice penuh), bentuk jawaban sumber saja/teks saja, saran pada Home waiting setelah dibuka ke chat | **PASS 11 · FAIL 0**, errors `[]` |
| `/tmp/test_review.js` | Temuan review independen: Batal/scrim/Escape dialog (Help/Rename/Delete/Feedback, Main & Share), Back menutup popup dulu (menu/dialog/feedback, Share), overlay rating DOWN/NONE, saran saat buka riwayat dengan keranjang, ikon link sources muted, `TextButton` ≥58, retry mempertahankan notice, key-missing + fixture memuat, state orphan dihapus, timer job dibatalkan saat buka chat lain, Share fresh tanpa bocor dialog/menu/input, restore dialog/input Main saat Share ditutup, padding judul Home & `::after` border panel Share | **PASS 88 · FAIL 0**, errors `[]` |
| `/tmp/test_main_restore.js` | State lokal Main di-snapshot/dipulihkan melintasi panel Share: draft input, dialog rename + teks, menu, sources, notice; Share tetap fresh (input kosong/tanpa dialog/menu/sources); Home tetap reset; Share dari Home kembali ke `home/waiting/1` | **PASS 33 · FAIL 0**, errors `[]` |

Total 288 assertion interaksi lulus (167 suite lama + 88 suite review + 33 suite restore Main).

### 2.4 Pemeriksaan cakupan preview

51/51 fungsi `@Preview` di `app/src/main/java/.../ui/` dipetakan ke route dan dirender (tabel
bagian 3.2). Daftar fungsi diambil dengan `grep -rn "@Preview" app/src/main/java/.../ui` dan
diverifikasi satu per satu terhadap elemen prototipe.

### 2.5 Perbandingan geometri dengan screenshot emulator API 35

Screenshot acuan: `/tmp/emulator-ref/screenshots-35/*.png` (1080×2400 px, 2.625 px/dp →
411.43×914.29dp). Prototipe: 411×891 CSS px (23.29dp lebih pendek). Posisi top-anchored
dibandingkan langsung; kontrol bottom-anchored diharapkan bergeser −23.29dp; dialog Compose
dipusatkan di window antara status bar (49dp) dan navigation bar (24dp), sehingga pada
prototipe bergeser −11.65dp dari acuan.

| Area | Acuan emulator (dp) | Ekspektasi di 411×891 | Prototipe | Selisih |
|---|---|---|---|---|
| Insets | portrait 49/24; landscape 24/24 (flow 22/41/70) | sama | `--safe-top/bottom` + `safeInsets()` 49/24; landscape 24/24 | 0 |
| Onboarding default | card border top 417.9; card 216; step circle 438.9/511.2/583.6; CTA 814.1–865.9 | card top 406.3; CTA 790.8–842.6 | card top 407 h216; step rows 72/72/32; CTA 791–843 | ≤0.8 |
| Onboarding landscape (flow 22) | card bg top 238.9; logo visible 64–123.8 | (viewport 740×360, inset 24) card top 238 | card top 238 h216; header top 56; button di bawah fold | ≤0.1 |
| Home empty (flow 02) | icon circle 408.38–472.0; CTA 814.1–865.9 | icon top 396.7; CTA 790.8–842.6 | icon top 397.5 h64; text top 477.5; CTA 791–843 | ≤0.8 |
| Home history | border top 162.7; row h 79.6 / 59.4 / 79.6 / 59.4; gap 8.3 | top 162.7 | top 163; h 79/59/79/59; gap 8 | ≤0.7 |
| Pengaturan (flow 03) | GuideRow top 128.8 h≈56; AboutCard top 242.7, bg h 148.6 (border 150.4) | sama | guide 129 h56; about 243 h150 | ≤0.7 |
| Pengaturan key-missing | MessageBox 128.8–192.8 (h64.4); GuideRow outline top 209.1 | 128.8 / 209.1 | 129 h64; guide 209 | ≤0.5 |
| Chat kosong (flow 04) | greeting 125.0–233.1 (h108.6); input 821.7–877.7 (h56.4); send 44 | input 798.4–854.4 | greeting 125 h108; input 799 h56; send x341 w44 | ≤0.8 |
| Chat dua kartu | kartu 609.1–672.8 & 681.1–744.8 (h64, gap8.3); saran 757.3–805.0; input 821.7–877.7 | kartu 585.8/657.8; chip 734.0–781.7; input 798.4–854.4 | kartu 587/659 h64; chip 735 h48; input 799 h56 | ≤1.3 |
| Chat jawaban | bubble 125.0–266.7; md top 283; card1 border 420.2; card2 border 577.9; input 821.7–877.7 | card1 420.2; card2 577.9; input 798.4 | bubble 125 h142; md 283; card1 420.31 h144; card2 576.31 h144; input 799 | card1 ≤0.2; card2 −1.6; input ≤0.8 |
| Chat error / key-missing | error box 283.0–391.2 (h108.2); key box 249.5–313.5 (h64.0) | sama | 283 h108; 249 h64 | ≤0.5 |
| AnswerView komponen | md top 20 h125.3; card1 border 157.33; card2 315.05; card3 472.8; sources bg 600.0–647.6 | sama | md 20 h125.31; card1 157.31 h144; card2 313.31 h144; card3 469.31 h115; sources 596.31 h48 | ≤0.2 lalu drift ≈3.5 |
| ProductCard komponen | border top 16.0; card h≈145.2 | 16 | top 16 h144; no-price top16 h115 (ref 114.7) | ≤1.2 |
| BasketCardsReady | kartu 8–71.6 & 80–143.6 (h63.6); foto 48 di (30,16) | same | 8 h64 & 80 h64; foto 30/48 | ≤0.4 |
| BasketCardsProblem | kartu 8–106.7 (h98.7), 115–178.7 (63.7), 187–266.7 (79.7); field border 203.0–258.7 | same | 8 h99, 115 h64, 187 h80; field y203 h56 | ≤0.4 |
| MessageBox error/notice | panel 16–106.3 (h90.3) w379; notice button lebar 58 | sama | 16 h90 w379; `text-btn` min-width 58 (notice w58) | ≤0.5 |
| ChatInput komponen | saran chip h47.6; input1 surface 76.6–132.6; input2 165.3–221.3 | sama | chip 4 h48; input1 76 h56; input2 164 h56 | ≤1.3 |
| TopBar / ProductImage / Question / Working / Markdown | TopBar bar 68; img 64 di (0,0); bubble (56,16) 339×142; work 20 h44; md top0 h102 | sama | semua cocok: bar 68, img 64, bubble 56/16/339/142, work 44, md 102 | ≤0.2 |
| Dialog @Preview | lebar 320; h Help 263.6, Rename 221.3, Delete 197.3, Feedback 372.2; pusat window 469.2 | top ≈337.5−11.65=325.9 / 346.8 / 359.0 / 271.4 | w320; h 264/222/198/372; top 326/347/359/272 | ≤0.8 |
| Dialog runtime (flow 55/67) | panel 358.5–579.8 & 370.7–568.0 (sama dengan preview) | 346.8 / 359.0 | 347 / 359 | ≤0.2 |
| Share panel portrait | panel top ≈135.5 (border), bg 136.4; greeting 240.0–348.6; input 821.7–877.7; sudut luar `(4,11,23)`; border 1dp outlineVariant tampak di 4 sisi (px kiri/kanan/atas/bawah = `[36,58,99]`) | panel top 133.2; greeting 237.7; input 798.4 | panel 133.2 h757.8; greeting 237.2 h108; input 799 h56; sudut `(4,11,23)`; piksel border: tengah-kiri/kanan `(36,58,99)`, baris bawah 891 x100/x206 `(36,58,99)`, baris atas x206 `(36,58,99)`, sudut kiri-atas membulat radius 28 | ≤0.8 |
| Share panel landscape | flow 41: border atas/bawah `outlineVariant` tampak; panel y24–411 | route 891×411: panel y24 h387; piksel kiri x0 / kanan x890 / bawah x445 = `(36,58,99)` | panel y24 h387; border 4 sisi `(36,58,99)`; sudut atas radius 28, bawah persegi | cocok |
| Share landscape (flow 41 / preview) | flow 41: panel bg y25.1–409.9; preview file ternyata portrait (metadata diabaikan) | route 891×411: panel y24 h387 | panel y24 h387; content y52 h359 | cocok aturan |
| Menu (flow 52) | panel y103.6–215.2 (h111.6) x236.2–395.0 (w158.9); item 48; teks bodyMedium | y104 h112 x≤395 | y104 h112, right 395, width 156.6, item 48 | ≤2.3 lebar |
| Scrim dialog | sudut `(3,6,13)` = 60% hitam atas `#071021` | — | CSS `rgba(0,0,0,0.6)`; Chromium floor piksel `(2,6,13)` | 1/255 R |
| Font 200% (flow 25/26/70/71/72) | Sistem Android 15 memakai penskalaan non-linear (Onboarding card 360.8) | Kontrak: linear 2× (Compose `fontScale=2f`), card 398–399.2 | card 398; heading 243; dsb. mengikuti 2× linear | sesuai kontrak, bukan artefak OS |

Bukti artefak preview: `cmp` menunjukkan `preview-OnboardingScreenPreview.png` identik dengan
`preview-OnboardingScreenLargeFontPreview.png` dan `preview-OnboardingScreenLandscapePreview.png`;
idem untuk Home history (large font/landscape), ProductCard, TopBar, QuestionView,
MessageBoxError, WorkingViewSteps. `preview-SettingsScreenLargeFontPreview.png` identik dengan
`preview-SettingsScreenKeyMissingPreview.png`. `preview-SharePanelLandscapePreview.png` dan
`preview-ChatInputLargeFontPreview.png` berbeda karena isi preview berbeda, tetapi tetap
dirender 411×891 / font default. Karena itu untuk state font/landscape prototipe mengikuti
kontrak (`fontScale = 2f` linear dan ukuran preview di anotasi), bukan file PNG emulator tersebut.

### 2.6 Perbaikan pasca-screenshot emulator

1. **Insets & chrome**: `--safe-top/bottom` dan `safeInsets()` → 49/24 portrait, 24/24
   landscape; padding status bar landscape 5px atas.
2. **Onboarding**: struktur 3 anak `SpaceBetween` (`Spacer(8)`, kolom header+32+card, kolom
   tombol); baris langkah non-terakhir 72px (4+48+20), terakhir 32px; kartu 216px tanpa border
   menambah ukuran; posisi kartu/tombol cocok acuan.
3. **Trim baris Compose**: `text-box-trim: trim-both; text-box-edge: text` global di
   `.phone-app`; `.cl-2` dibungkus `.cl-2-inner` (produk, judul riwayat, sumber, alasan error);
   tombol/chip memakai line-height natural `16.8px×scale`; textarea chat single-line memakai
   `19.2px×scale` dan multi-line `24px×scale` (diukur ulang setelah font siap).
4. **Border tidak menambah layout**: semua border Compose (`.ob-card`, `.history-row`,
   `.guide-row`, `.about-card`, `.product-image`, `.product-card`, `.outlined-field`) jadi
   inset shadow; `.share-panel` memakai overlay `::after` di atas konten (bukan inset shadow)
   agar border 1dp terlihat di keempat sisi; `OutlinedTextField` memakai padding 16, label cutout,
   fokus 2px, margin-top 8px sesuai `OutlinedTextFieldTopPadding = BodySmallLineHeight/2`,
   kontainer single-line 56, multiline 112–212 (+8 = 120–220), cap auto-resize 212.
5. **Preview komponen/dialog penuh**: scaffold dihapus untuk route komponen; konten mulai y=0
   di belakang chrome; dialog overlay sudah penuh.
6. **Dialog**: lebar 320, scrim `rgba(0,0,0,0.6)`, pusat di area aman (padding atas/bawah
   `var(--safe-top/bottom)`), tombol teks min-width 58 + min-height 48, field 8dp top padding.
7. **Menu & Share**: menu `right:16px` (bukan 8), teks item tetap `bodyMedium` 15sp sesuai
   `ChatMenuItem`; backdrop Share netral `#071021` + scrim 50% (bukan gradien).
8. **Home empty**: padding bawah 4dp judul riwayat hanya untuk daftar berisi, bukan empty
   (`HistoryTitle()` di `EmptyHistory` tanpa modifier padding), sehingga ikon/teks kembali ke
   posisi acuan.
9. **Verifikasi ulang**: `shoot_all.js` → 96/96 route, 0 error/request/overflow; 4 suite
   interaksi → 167 assertion PASS, 0 FAIL; suite review independen → 86 assertion PASS.

## 3. Matriks audit 1:1

### 3.1 File Kotlin & komponen → prototipe

| File Kotlin | Isi yang relevan | Elemen prototipe | Status & bukti |
|---|---|---|---|
| `ui/theme/Color.kt` | Semua token warna + `SiPastiExtraColors` | `:root` CSS variables; `errorPanelBorder` didefinisikan walau tidak dipakai Kotlin | ✅ Cocok nilai hex/alpha; dicek di CSS |
| `ui/theme/Theme.kt` | `darkColorScheme` semua role, dark-only | `:root` role termasuk alias `--surface-dim` (#071021) dan `--surface-bright` (#1B345C); tidak ada toggle tema terang | ✅ Semua role dipetakan |
| `ui/theme/Type.kt` | 13 gaya Figtree + 5 weight TTF | `.t-*`, 5 `@font-face`, `--font-scale` | ✅ Font byte-identik; ukuran/line-height/weight tabel 3.4 |
| `ui/theme/Shape.kt` | 8/12/16/20/28dp | radius komponen sesuai tabel | ✅ Dicek CSS per komponen |
| `ui/preview/SampleData.kt` | Produk, item keranjang, saran, markdown, halfWritten, langkah, pertanyaan, jawaban, teks saja, state chat, home | `SAMPLE_PRODUCTS`, `BASKET_ITEMS`, `SAMPLE`, `chatBaseSnapshot()` | ✅ Teks/data identik; 0 data karangan |
| `ui/onboarding/OnboardingScreen.kt` | Tata letak, 3 langkah, animasi bertahap, easing, preview 3 | `renderOnboarding()`, CSS `.ob-*`, `@keyframes ob*` | ✅ Preview + runtime; test timing & reset |
| `ui/home/HomeScreen.kt` | TopBar, riwayat kosong/berisi, `PreviewHistory`, CTA 3 label, preview 5 | `renderHome()`, `homeRouteFor()`, `previewHistoryChats()` | ✅ Preview + runtime; test history/waiting/back |
| `ui/home/HomeUiState.kt` | `HomeUiState`, `HomeChat` | model app `archive.chats`, `basket.length`, `currentId` | ✅ |
| `ui/home/HomeViewModel.kt` | Urut pinned dulu, `hasOpenChat`, `waitingProducts`, `timeText` | sorting pinned stabil, currentId, basket length, `timeText()` | ✅ Test pinned/renamed/waiting |
| `ui/settings/SettingsScreen.kt` + `SettingsUiState.kt` | TopBar, MessageBox kunci hilang, GuideRow, Tentang, versi, preview 4 | `renderSettings()`, `renderMessageBox()` | ✅ Preview + flow |
| `ui/share/SharePanel.kt` | Scrim 50%, tinggi 90%/penuh <600dp, sudut 28, handle 32×4, border 1dp 4 sisi, preview 2 | `renderShareScreen()`, `.share-*`, `.share-panel::after`, `chatLayoutMetrics()` | ✅ Preview + flow; tinggi mengikuti rumus Kotlin; border `::after` di atas konten diverifikasi piksel |
| `ui/share/SharePanelRoute.kt` | Buka/tutup 300ms, drag/velocity 800, dimming, tap scrim/handle, nested scroll, BackHandler | `openSharePanel()`, `closeSharePanel()`, `finishCloseShare()`, `bindShareDrag()` | ✅ Test drag kecil/besar, scrim, handle, header, Back; catatan animasi Back |
| `ui/chat/ChatScreen.kt` | Scaffold, header gradien, menu kondisional, daftar pesan, sapaan, notice, keranjang, saran, input, batas tinggi, `isVeryShort`, preview 9 | `renderChatScreen()`, `renderFloatingHeader()`, `renderChatMenu()`, `chatLayoutMetrics()` | ✅ Preview + runtime; test semua |
| `ui/chat/ChatUiState.kt` | Field `ChatUiState`, `FeedbackUiState`, `ChatActions`, `canSend` | model `chat`/`app`, `canSendNow()`, `recalcSuggestions()` | ✅ |
| `ui/chat/ChatViewModel.kt` | Notice, saran FIRST/COMPARE, rating pending, error, feedback, key missing, saran per keranjang | `effectiveSendOutcome()`, `recalcSuggestions()`, `startJobTimers()`, `sendFeedbackNow()`, `rateAnswer()` | ✅ Test semua jalur |
| `ui/chat/ChatRoute.kt` | Input saveable, clipboard `plainText`, toast, share, rename/delete/feedback, link | `handleInput`, `copyText`, `shareAnswerText`, `showToast`, `openLink`, `renameCurrent`, `deleteCurrentChat`, `sendFeedbackNow` | ✅ Test clipboard & toast; toast ActivityNotFound tidak dapat disimulasikan di web (catatan) |
| `ui/chat/ChatDialogs.kt` | 4 dialog, `ChatAlertDialog`, `DialogTextField`, batas 100/2000, prefix error | `renderDialogPanel()`, `renderOutlinedField()`, `.dialog-*` | ✅ Preview + runtime; test rename disabled/blank, feedback error/sukses |
| `ui/chat/ChatInput.kt` | Suggestions, ChatInput kapsul 27, kirim 44/48, placeholder, maxLines 4, preview 2 | `renderSuggestions()`, `renderChatInput()`, `.chat-input-*` | ✅ Preview + runtime; test focus ring, tinggi, cap |
| `ui/chat/QuestionView.kt` | Bubble kanan max 340, width 88%, radius 18/18/18/6, produk di dalam | `renderQuestionCore()` | ✅ Preview + chat |
| `ui/chat/AnswerView.kt` | Markdown, kartu, sources, aksi, disclaimer, jempol toggle, preview 3 | `renderAnswer()`, `renderAnswerActions()`, `renderSources()` | ✅ Preview + runtime; test sources, copy, rating |
| `ui/chat/WorkingView.kt` | Langkah selesai/berjalan, spinner, writing markdown, fallback `Sebentar ya…`, preview 3 | `renderWorkingView()`, `.spinner`, `updateStreamingDom()` | ✅ Preview + live; tanpa timer detik sesuai keputusan lead/Kotlin |
| `ui/chat/BasketCards.kt` | 5 state kartu, harga/varian/meta, hapus, muat ulang, nama, preview 4 | `renderBasketCards()`, `reloadProduct()`, `removeProduct()` | ✅ Preview + runtime; test reload/remove/nameless |
| `ui/chat/ChatAutoScroll.kt` | Auto-scroll ke pertanyaan terakhir, berhenti saat user gulir, tombol ke bawah | `postRender()`, `onMessageListScroll()`, `updateScrollLatestButton()` | ✅ Test tombol gulir & auto-scroll; pendekatan CSS/JS |
| `ui/components/MarkdownText.kt` | Parse Markdown, span bold/italic/link, lineHeight ×1.06, preview | `parseMarkdown()`, `spansOf()`, `renderMarkdownText()`, `.md-*` | ✅ Test clipboard & tampilan |
| `ui/components/MessageBox.kt` | Error/notice, ikon, tombol Oke/Coba lagi, shadow 4, preview 3 | `renderMessageBox()` | ✅ Preview + runtime |
| `ui/components/ProductCardView.kt` | Kartu 20dp, foto 64, harga/varian/toko/rating, aksi, preview 3 | `renderProductCard()` | ✅ Preview + runtime |
| `ui/components/ProductImage.kt` | Fallback ikon tag, size 0.4× clamp 16–28, radius 12, border | `renderProductImage()` | ✅ Preview + semua kartu |
| `ui/components/TopBar.kt` | TopBar, tombol bulat 42/48, logo, label aksesibilitas, preview 2 | `renderTopBar()`, `.top-bar`, `.circle-btn-*` | ✅ Preview + Home/Pengaturan |
| `ui/navigation/AppNavigation.kt` | Onboarding/Home/Chat/Settings, `previous`, BackHandler | Router hash + `onboardingFromSettings`, tombol kembali | ✅ Test Settings→Onboarding→Settings, Back/Forward |
| `MainActivity.kt` + `ShareActivity.kt` | Edge-to-edge, selalu gelap, panel Share, `closeText` Kembali/Tutup | shell HP, `.chat-screen`, `closeText` per layar | ✅ |
| `SiPastiApplication.kt` / repository | State bersama basket/chat/riwayat, batas 20 chat, pinned tak dihitung, `save()`, `rate`, `delete`, `rename`, `setPinned` | `app` in-memory, `saveCurrentChat()`, `updateSavedInPlace()`, `withinLimit` filter | ✅ Test rename/pin/delete/riwayat; pendekatan state bersama |
| `ui/chat/ChatRepository.kt` (dan repository/chat terkait) | Alur kirim, retry, new chat, delete, rename, pin, rate, feedback, session expired, interrupted | `liveSend`, `retryAsk`, `newChat`, `deleteCurrentChat`, `renameCurrent`, `pinCurrent`, `rateAnswer`, `sendFeedbackNow`, `openChatFromList` | ✅ Jalur utama diuji; detail kecil di penyimpangan |
| `util/Format.kt` | `rupiah`, `ratingText`, `timeText` | `rupiah()`, `ratingText()`, `timeText()` | ✅ Nilai & format locale id-ID |
| `util/Markdown.kt` | `Span`, `MarkdownLine`, `parseMarkdown`, `plainText` | `spansOf()`, `parseMarkdown()`, `plainText()` | ✅ Termasuk baris kosong dipertahankan; clipboard diuji |
| `util/ErrorMessages.kt` | Semua pesan error chat & feedback, tombol Mulai ulang | `ERROR_MESSAGES`, `FEEDBACK_MESSAGES`, `makeError()` | ✅ Semua 9+2 pesan |
| `util/Links.kt` | `findLink` | `findLink()` (fungsi port; simulasi Share memilih fixture deterministik) | ✅ Terport; tidak dipakai untuk mock API |
| `data/model/ChatModels.kt`, `BasketItem.kt`, `SavedChat.kt`, `Feedback.kt` | Bentuk data, `MAX_TITLE_LENGTH=100`, `MAX_COMMENT_LENGTH=2000`, `BasketItem.name/isReady/isGone/needsName`, `defaultTitle`, `Rating` | model JS, `basketName/isReady/isGone/needsName`, `defaultTitle`, `MAX_*` | ✅ |
| `app/build.gradle.kts` | `versionName = "1.0.0"` | `VERSION = '1.0.0'` di Pengaturan | ✅ |
| `data/local/*`, `remote/*`, repository lainnya | Penyimpanan/file/HTTP/stream | Tidak ada jaringan; simulasi state deterministik | ✅ Di luar UI; lihat kontrak |

Catatan: `util` dan `data` tidak diubah; prototipe hanya meniru perilaku UI yang terlihat.

### 3.2 Semua 51 `@Preview`

| # | File · fungsi | Anotasi | Route prototipe | Status & bukti |
|---|---|---|---|---|
| 1 | `OnboardingScreen.kt` · `OnboardingScreenPreview` | Default | `#/onboarding` | ✅ Screenshot + 3 langkah + Mulai |
| 2 | `OnboardingScreen.kt` · `OnboardingScreenLargeFontPreview` | `fontScale = 2f` | `#/onboarding/font200` | ✅ Screenshot; font 2×, dp tetap |
| 3 | `OnboardingScreen.kt` · `OnboardingScreenLandscapePreview` | 740×360 | `#/onboarding/landscape` | ✅ Viewport 740×360 |
| 4 | `HomeScreen.kt` · `HomeScreenEmptyPreview` | Default | `#/home/empty` | ✅ Screenshot |
| 5 | `HomeScreen.kt` · `HomeScreenEmptyLargeFontPreview` | `fontScale = 2f` | `#/home/empty/font200` | ✅ Screenshot |
| 6 | `HomeScreen.kt` · `HomeScreenHistoryPreview` | Default (`PreviewHistory`) | `#/home/history` | ✅ 4 baris, pin di atas, `Lanjutkan chat` |
| 7 | `HomeScreen.kt` · `HomeScreenHistoryLargeFontPreview` | `fontScale = 2f` | `#/home/history/font200` | ✅ Screenshot |
| 8 | `HomeScreen.kt` · `HomeScreenHistoryLandscapePreview` | 740×360 | `#/home/history/landscape` | ✅ Viewport 740×360 |
| 9 | `SettingsScreen.kt` · `SettingsScreenPreview` | Default | `#/settings` | ✅ Versi 1.0.0 |
| 10 | `SettingsScreen.kt` · `SettingsScreenKeyMissingPreview` | Default | `#/settings/key-missing` | ✅ MessageBox error |
| 11 | `SettingsScreen.kt` · `SettingsScreenLargeFontPreview` | `fontScale = 2f`, keyMissing | `#/settings/key-missing/font200` | ✅ |
| 12 | `SettingsScreen.kt` · `SettingsScreenLandscapePreview` | 740×360 | `#/settings/landscape` | ✅ |
| 13 | `SharePanel.kt` · `SharePanelPreview` | 411×891, `chatTwoCards`, `input=""` | `#/share/portrait/two-cards` | ✅ Panel 90%, scrim 50%, input kosong |
| 14 | `SharePanel.kt` · `SharePanelLandscapePreview` | 891×411, `chatAnswer`, `input=""` | `#/share/landscape/answer` | ✅ Panel penuh (<600dp) |
| 15 | `ChatScreen.kt` · `ChatScreenEmptyPreview` | Default | `#/chat/empty` | ✅ Sapaan + header |
| 16 | `ChatScreen.kt` · `ChatScreenEmptyLargeFontPreview` | `fontScale = 2f` | `#/chat/empty/font200` | ✅ |
| 17 | `ChatScreen.kt` · `ChatScreenLoadingCardPreview` | Default | `#/chat/loading` | ✅ 1 kartu memuat, saran disabled |
| 18 | `ChatScreen.kt` · `ChatScreenTwoCardsPreview` | Default, `input="mending mana?"` | `#/chat/two-cards` | ✅ 2 kartu siap, saran COMPARE, kirim aktif |
| 19 | `ChatScreen.kt` · `ChatScreenWorkingPreview` | Default | `#/chat/working` | ✅ 2 langkah + spinner |
| 20 | `ChatScreen.kt` · `ChatScreenStreamingPreview` | Default | `#/chat/streaming` | ✅ `halfWritten` markdown |
| 21 | `ChatScreen.kt` · `ChatScreenAnswerPreview` | Default, rating UP | `#/chat/answer` | ✅ Pertanyaan + jawaban + 3 kartu + sumber + aksi |
| 22 | `ChatScreen.kt` · `ChatScreenErrorPreview` | Default | `#/chat/error` | ✅ `Koneksi terputus…` + `Coba lagi` |
| 23 | `ChatScreen.kt` · `ChatScreenKeyMissingPreview` | Default, `isKeyMissing=true` | `#/chat/key-missing` | ✅ Sapaan + MessageBox kunci |
| 24 | `MarkdownText.kt` · `MarkdownTextPreview` | Default | `#/component/markdown` | ✅ Bold/italic/list/link |
| 25 | `MessageBox.kt` · `MessageBoxErrorPreview` | Default | `#/component/messagebox-error` | ✅ |
| 26 | `MessageBox.kt` · `MessageBoxLargeFontPreview` | `fontScale = 2f` | `#/component/messagebox-error/font200` | ✅ |
| 27 | `MessageBox.kt` · `MessageBoxNoticePreview` | Default | `#/component/messagebox-notice` | ✅ |
| 28 | `ProductCardView.kt` · `ProductCardPreview` | Default | `#/component/product-card` | ✅ |
| 29 | `ProductCardView.kt` · `ProductCardLargeFontPreview` | `fontScale = 2f` | `#/component/product-card/font200` | ✅ |
| 30 | `ProductCardView.kt` · `ProductCardWithoutPricePreview` | Default (Shopee) | `#/component/product-card-no-price` | ✅ Tanpa baris harga |
| 31 | `ProductImage.kt` · `ProductImagePreview` | Default | `#/component/product-image` | ✅ 64dp, ikon tag |
| 32 | `TopBar.kt` · `TopBarPreview` | Default (2 sampel) | `#/component/topbar` | ✅ |
| 33 | `TopBar.kt` · `TopBarLargeFontPreview` | `fontScale = 2f` | `#/component/topbar/font200` | ✅ |
| 34 | `QuestionView.kt` · `QuestionViewPreview` | Default | `#/component/question` | ✅ |
| 35 | `QuestionView.kt` · `QuestionViewLargeFontPreview` | `fontScale = 2f` | `#/component/question/font200` | ✅ |
| 36 | `AnswerView.kt` · `AnswerViewPreview` | Default | `#/component/answer` | ✅ Rating NONE, sumber tertutup |
| 37 | `AnswerView.kt` · `AnswerViewLargeFontPreview` | `fontScale = 2f`, `answerTextOnly` | `#/component/answer-text-only/font200` | ✅ |
| 38 | `AnswerView.kt` · `AnswerViewTextOnlyPreview` | Default, `answerTextOnly` | `#/component/answer-text-only` | ✅ |
| 39 | `WorkingView.kt` · `WorkingViewStepsPreview` | Default | `#/component/working-steps` | ✅ |
| 40 | `WorkingView.kt` · `WorkingViewStepsLargeFontPreview` | `fontScale = 2f` | `#/component/working-steps/font200` | ✅ |
| 41 | `WorkingView.kt` · `WorkingViewWritingPreview` | Default | `#/component/working-writing` | ✅ |
| 42 | `BasketCards.kt` · `BasketCardsReadyPreview` | Default (2 kartu) | `#/component/basket-ready` | ✅ |
| 43 | `BasketCards.kt` · `BasketCardsLargeFontPreview` | `fontScale = 2f` (1 kartu) | `#/component/basket-ready-single/font200` | ✅ |
| 44 | `BasketCards.kt` · `BasketCardsLoadingPreview` | Default | `#/component/basket-loading` | ✅ |
| 45 | `BasketCards.kt` · `BasketCardsProblemPreview` | Default (3 kartu) | `#/component/basket-problem` | ✅ |
| 46 | `ChatInput.kt` · `ChatInputPreview` | Default (3 anak + gap) | `#/component/chat-input` | ✅ |
| 47 | `ChatInput.kt` · `ChatInputLargeFontPreview` | `fontScale = 2f` (2 anak tanpa gap) | `#/component/chat-input-largefont/font200` | ✅ |
| 48 | `ChatDialogs.kt` · `HelpDialogPreview` | Default | `#/dialog/help` | ✅ |
| 49 | `ChatDialogs.kt` · `RenameDialogPreview` | Default | `#/dialog/rename` | ✅ |
| 50 | `ChatDialogs.kt` · `DeleteDialogPreview` | Default | `#/dialog/delete` | ✅ |
| 51 | `ChatDialogs.kt` · `FeedbackDialogErrorPreview` | Default (error + teks) | `#/dialog/feedback-error` | ✅ |

### 3.3 State runtime & aturan UI

| Aturan / state | Sumber Kotlin | Perilaku prototipe | Bukti |
|---|---|---|---|
| Onboarding `Mulai` → Home; dari Pengaturan kembali ke Pengaturan | `AppNavigation.kt` | `onboardingDone()`, flag `onboardingFromSettings`; hash & snapshot | test_flows |
| Back/Forward browser mengikuti hash | kontrak | `pushState`/`replaceState`/`popstate`; data app disatukan pada entry live. Back saat dialog/menu/feedback terbuka menutup popup dulu (tetap di layar, hash bersih), Back berikutnya baru pindah layar/menutup panel Share | test_flows, test_extra, test_review |
| Home CTA 3 label (`Chat dengan SiPasti`, `Lanjutkan chat`, `Lanjut tanya N barang`) | `HomeScreen.kt`, `HomeViewModel.kt` | `renderHome()`, `homeRouteFor()`, `app.basket.length`, `archive.currentId` | test_flows, test_round3 |
| Riwayat: pinned dulu, buka chat, rename/pin/delete memperbarui riwayat | `HomeViewModel.kt`, `ChatRepository.kt` | sort pinned stabil, `openChatFromList`, `updateSavedInPlace`, `deleteCurrentChat` | test_flows |
| Mapping baris riwayat (sesuai keputusan lead): baris 1 → `chatAnswer`; baris 2–4 → chat kosong berjudul baris; saran dihitung ulang dari keranjang + pertanyaan | keputusan lead, `ChatViewModel.kt:128-133` | `openChatFromList()` + `recalcSuggestions()` | test_flows, test_review |
| Settings `Cara pakai Share` → onboarding; `Kembali` → Home; versi 1.0.0; key missing | `SettingsScreen.kt` | `renderSettings()`, `openGuide()`, `settingsBack()` | test_flows, test_round2 |
| Share panel: scrim 50%, tinggi 90%/penuh (<600dp), radius 28, handle 32×4, border 1dp outlineVariant di 4 sisi | `SharePanel.kt` | `.share-*`, `.share-panel::after` (inset 0, border 1px, radius 28 28 0 0, z-index 40, pointer-events none), `renderShareScreen()`, `chatLayoutMetrics()` | shoot_all, screenshot, pixel check |
| Share buka/tutup 300ms, drag+velocity 800, dimming, tap scrim/handle/Tutup, Back | `SharePanelRoute.kt` | `openSharePanel`, `closeSharePanel`, `finishCloseShare`, `bindShareDrag` | test_extra, test_round2 |
| Share saat panel terbuka (barang ke-2/3/4, notice penuh/tanpa link) | `ShareActivity.onNewIntent`, `BasketRepository.add` | `simulateShare()` cabang `session.screen==='share'` | test_round3 |
| Chat header gradien/title/subtitle/back/Chat baru/menu; menu kondisional | `ChatScreen.kt` | `renderFloatingHeader()`, `renderChatMenu()` | test_flows, screenshot |
| Input: placeholder, fokus ring 1dp primary, kirim hanya `canSend && text.isNotBlank()`, tumbuh s.d. 88dp/4 baris | `ChatInput.kt`, `ChatScreen.kt` | `.chat-input-*`, `handleInput`, `autoResizeTextarea` | test_extra |
| Saran horizontal; disabled bila `!canSend`; FIRST/COMPARE/SampleData | `ChatInput.kt`, `ChatViewModel.kt` | `renderSuggestions()`, `recalcSuggestions()` | test_flows, test_round3 |
| Kirim: trim/take 4000, keranjang diambil, bubble produk, langkah → streaming → jawaban | `ChatRepository.kt`, `ChatScreen.kt`, `SampleData.kt` | `liveSend()`, `startJobTimers()`, `sampleAnswer()`, `sampleAnswerTextOnly()` | test_flows |
| Coba lagi / Mulai ulang / retry dari error; retry tidak menghapus `notice` ViewModel | `ChatViewModel.kt`, `ErrorMessages.kt` | `retryAsk()` (tanpa `chat.notice = null`), tombol `Coba lagi` / `Mulai ulang` | test_extra, test_round2, test_review |
| Error key missing global (Pengaturan, Chat) & kegagalan kirim/preview/feedback/rating, termasuk fixture Share yang masih memuat | `AppNavigation.kt`, `SiPastiClient.kt`, `ChatViewModel.kt`, `BasketRepository.kt` | `app.isKeyMissing`, `simulateShare()` mengubah item apa pun menjadi error `missing_key` sebelum load, `effectiveSendOutcome()`, `effectiveFeedbackOutcome()`, `effectiveRatingFail()` | test_round2, test_review |
| Keranjang: siap/memuat/gagal/hilang/tanpa nama, hapus, muat ulang, ketik nama, harga Shopee tak tampil, `Barang dari link` | `BasketCards.kt`, `BasketItem.kt`, `BasketRepository.kt` | `renderBasketCards()`, `removeProduct()`, `reloadProduct()`, `basketName()` | test_flows, test_round3, screenshot |
| Batas tinggi keranjang `((maxHeight-300)/2).coerceIn(88,240)` | `ChatScreen.kt` | `chatLayoutMetrics()` | dihitung & dipakai `renderChatScreen` |
| Maks. 3 barang → notice; teks tanpa link → notice; Oke menutup (+ rating failure) | `ChatViewModel.kt`, `BasketRepository.kt` | `simulateShare()`, `dismissNotice()`, `renderMessageBox` | test_round3, test_flows |
| `isVeryShort < 300dp`: sembunyikan header/keranjang/saran, topInset 16 | `ChatScreen.kt` | `chatLayoutMetrics()` | dihitung |
| Rating jempol optimistis, toggle filled/outline, gagal kembali + notice; deep link `rating-down`/`rating-none` merender DOWN/NONE | `AnswerView.kt`, `ChatRepository.kt`, `Feedback.kt` | `rateAnswer()`, `applyChatOverlay()` kasus `rating-down`/`rating-none` (rating + serverRating + arsip), `aria-pressed`, tint primary/error/muted, `isRatingFailed` | test_flows, test_review |
| Salin `plainText` + toast `"Jawaban disalin"` | `ChatRoute.kt`, `Markdown.kt` | `plainText()`, `copyText()`, `showToast()` | test_extra (clipboard exact) |
| Bagikan jawaban: `navigator.share` atau salin + toast; tanpa chooser palsu | kontrak | `shareAnswerText()` | test_flows (fallback) |
| Menu: Bagikan (bila ada jawaban), Sematkan/Lepas sematan, Ganti nama, Cara pakai, Kirim masukan, Hapus chat; maskot/skala M3 (scale 120ms, alpha 30ms, keluar 75ms/74ms) | `ChatScreen.kt`, `Menu.kt` | `renderChatMenu()`, `pinCurrent()`, `openFeedbackDialog()`; masuk skala+alpha 120ms, keluar instan (penyimpangan #6) | test_flows, test_review |
| Dialog Cara pakai, Ganti nama (maks. 100, Simpan nonaktif jika kosong), Hapus chat ini?, Kirim masukan; Batal/scrim/Escape/Back menutup dan me-render ulang layar | `ChatDialogs.kt`, `ChatRepository.kt` | `renderDialogPanel()`, `closeOverlayThenRender()`, `clearTopPopup()`, `renameCurrent()`, `deleteCurrentChat()`, `sendFeedbackNow()` | test_flows, test_review |
| Hapus chat → chat & riwayat terhapus, toast `"Chat dihapus"` | `ChatRepository.kt`, `ChatRoute.kt` | `deleteCurrentChat()`, `showToast()` | test_flows |
| Feedback: `Mengirim…`, error `"Belum terkirim. "`, draft dipertahankan, sukses → notice `"Masukan terkirim. Makasih, ya!"` | `ChatDialogs.kt`, `ChatViewModel.kt`, `ChatRoute.kt` | `sendFeedbackNow()`, `renderDialogPanel('feedback')`, `FEEDBACK_SENT_NOTICE` | test_flows |
| Chat baru reset chat/currentId, keranjang tetap, notice & draft feedback ViewModel dipertahankan | `ChatViewModel.kt`, `ChatRepository.kt` | `newChat()` | test_flows, inspeksi kode |
| State lokal `ChatRoute`/`ChatScreen` (input, dialog, menu, rename, sources, feedbackText) di-snapshot saat membuka Share dari Main dan dipulihkan saat kembali; Share mulai fresh; keluar Chat ke Home reset lokal; `notice`/`feedback` ViewModel dipisah Main vs Share, `isRatingFailed` dibagi lewat repository; buka chat lain membatalkan timer job | `ChatRoute.kt`, `ChatScreen.kt`, `AppNavigation.kt`, `ChatRepository.kt` | `enterShareViewModel()` (snapshot lokal+ViewModel), `resetChatLocalUi()`, `restoreMainViewModel()`, `clearJobTimers()` di `openChatFromList()` | test_review, test_main_restore |
| Sumber buka/tutup, chevron berputar, label `N halaman dibuka` / `N halaman lain dibuka`, buka tab baru | `AnswerView.kt` | `renderSources()`, `toggleSources()` | test_extra |
| Tombol gulir ke pesan terbaru hanya saat bisa gulir maju, fade+scale, klik ke bawah | `ChatScreen.kt`, `ChatAutoScroll.kt` | `updateScrollLatestButton()`, `scroll-latest` | test_round2 |
| Produk/markdown/sumber membuka tab baru hanya saat diklik | `ChatRoute.kt` | `openLink()`, `<a target="_blank" rel="noopener noreferrer">` | test_extra (popup) |
| Kalimat peringatan di bawah setiap jawaban | `AnswerView.kt` | `renderAnswer()` selalu menyertakan disclaimer | screenshot & kode |
| Toast Android gelap ~2 detik; galeri deep-link toast statis | kontrak | `showToast()`, `renderToastHtml()`, `scheduleToastHide()` | test_flows, test_extra |
| Tanpa keyboard Android tiruan; tanpa request jaringan; tanpa API key | kontrak, G-001/G-002 | tidak ada input keyboard, tidak ada `fetch`; daftar request hanya lokal | shoot_all badRequests `[]` |

### 3.4 Token desain

#### Warna (Color.kt / Theme.kt)

| Token | Nilai | Dipakai di prototipe |
|---|---|---|
| `primary` / `onPrimary` | `#38BDF8` / `#041E2E` | tombol, bubble user, ikon terpilih, link |
| `primaryContainer` / `onPrimaryContainer` | `#12315A` / `#CFEBFF` | bubble sapaan, lingkaran langkah/empty |
| `secondaryContainer` / `onSecondaryContainer` | `#0F2F38` / `#BDF4EC` | MessageBox notice |
| `background` / `onBackground` / `surface` / `onSurface` | `#071021` / `#EAF3FF` | latar & teks utama |
| `surfaceContainerLowest` | `#0C1730` | kartu, input, menu, dialog, panel |
| `surfaceContainerLow` | `#101F3D` | saran aktif, bubble botol gulir |
| `surfaceContainer` | `#15284A` | latar fallback foto |
| `surfaceContainerHigh` / `surfaceContainerHighest` | `#1B345C` | tombol nonaktif/saran disabled |
| `onSurfaceVariant` | `#B6CAE8` | teks kedua |
| `outline` / `outlineVariant` | `#4A679B` / `#243A63` | border, divider, handle |
| `surfaceDim` / `surfaceBright` (alias Theme.kt) | `#071021` / `#1B345C` | alias CSS `--surface-dim` / `--surface-bright` (tidak dipakai langsung UI) |
| `scrim` | `#01050E` 62% (`SharePanel` 50%) | scrim Share; dialog memakai `rgba(0,0,0,0.6)` sesuai pengukuran emulator |
| `error` / `onError` / `errorContainer` / `onErrorContainer` | `#FFB4AB` / `#410E0B` / `#5C1A14` / `#FFDAD6` | error, hapus, jempol bawah |
| `onSurfaceMuted` | `#8AA3CA` | keterangan kecil |
| `errorPanel` / `errorPanelBorder` | `#4A1F1A` / `#7A342C` | kartu gagal; token border didefinisikan (tidak dipakai Kotlin) |
| `success` | `#7BE8B0` | centang langkah selesai |
| `ratingStar` | `#FBBF24` | bintang rating |

#### Tipografi (Type.kt)

| Style | Size/Line/Weight | Bukti |
|---|---|---|
| `headlineMedium` | 22/28/800 | judul Onboarding |
| `titleLarge` | 22/28/800 | judul TopBar |
| `titleMedium` | 18/24/700 | Riwayat cek, Tentang, judul dialog |
| `titleSmall` | 14/20/600 | baris riwayat, judul kartu, judul keranjang, header chat (overridden Bold 700) |
| `bodyLarge` | 16/24/400 | subtitle onboarding, langkah, guide, input, harga (overridden Bold) |
| `bodyMedium` | 15/22/400 | teks jawaban (lineHeight ×1.06 = 23.32), pertanyaan, notice, sapaan |
| `bodySmall` | 12/16/500 | waktu riwayat, varian/toko/rating, disclaimer, error reason, helper, sumber |
| `labelLarge` | 14/20/600 | tombol, nomor langkah, aksi kartu, saran, tombol teks |
| `labelSmall` | 12/16/500 | subtitle header chat |
| `displayLarge`, `headlineLarge`, `headlineSmall`, `labelMedium` | 28/34/800, 28/34/800, 18/24/700, 12/16/500 | Didefinisikan di CSS; tidak dipakai langsung oleh layar |

Font 200%: `--font-scale: 2` pada `.phone-screen[data-font200="true"]`; semua `.t-*`, tombol,
chip, field, dan Markdown memakai `calc(...* var(--font-scale))`; padding/ikon/dp tetap.

#### Bentuk

`extraSmall 8`, `small 12`, `medium 16`, `large 20`, `extraLarge 28`, plus radius khusus:
input 27, bubble 18/18/18/6 dan sapaan 18/18/6/18, panel Share atas 28, foto 12, lingkaran 50%,
chip/tombol bulat penuh.

#### Gerak

| Gerak | Nilai | Bukti |
|---|---|---|
| Onboarding header/tombol/langkah | 0–300 / 300–600 / 800,1650,2500 (+300), delay, easing `cubic-bezier(0.2,0,0,1)`, offset 12/12/10 | CSS keyframes; test timing |
| Logo pulse/tilt | delay 2800ms; total 370ms (150ms naik, 220ms balik), scale 1.08, rotate −6° | CSS `obLogoPulse` |
| Share buka/tutup | 300ms tween, easing default Compose `cubic-bezier(0.4,0,0.2,1)` | CSS `sharePanelUp` + JS tutup 300ms |
| Drag Share | velocity threshold 800dp/s; hiddenPart 0..1; tutup bila `velocity > 800` atau (`velocity > -800` dan hiddenPart > 0.25) | `bindShareDrag()`; test drag |
| Pesan masuk (`animateItem`) | fade + translateY 6px, 220ms (pendekatan) | `.msg-enter`; test_round2 |
| Tombol gulir | fade+scale 0.85, masuk 200ms, keluar 140ms | `.scroll-latest-btn` |
| Sumber | tinggi/opacity 300ms/200ms, chevron 300ms | `.sources-*` |
| Menu | Material3 1.3.1: scale masuk 120ms `cubic-bezier(0,0,0.2,1)`, alpha masuk 30ms; keluar scale ~74ms+1ms, alpha 75ms. Prototipe: scale+alpha masuk 120ms, keluar instan (pendekatan terdokumentasi) | `.fch-menu` |
| Dialog | masuk 160ms fade+scale 0.94→1 (pendekatan); keluar instan (catatan) | `.dialog-panel` |
| Spinner & streaming | spinner CSS 1.15s linear; streaming teks bertahap 45ms per 2 karakter | `.spinner`, `startJobTimers()` |
| Reduced motion | durasi/transisi 0.001ms, animasi masuk dilewati | `@media (prefers-reduced-motion: reduce)`, test reduced motion |

### 3.5 Drawable → SVG (`assets/icons/`)

Semua 32 file `app/src/main/res/drawable/*.xml` dikonversi 1:1 (viewBox, path, fill/stroke,
cap/join, fillType, transform grup); diverifikasi otomatis 0 selisih. Ikon monokrom dipakai
sebagai mask CSS dengan `currentColor` agar tint sesuai Kotlin.

| File XML → SVG | Dipakai di | Status |
|---|---|---|
| `ic_sipasti_logo` | Onboarding (76), TopBar (36), sapaan chat (32) | ✅ (img full-color) |
| `ic_launcher_foreground` | Tidak dipakai di UI (ikon launcher) | ✅ dikonversi, tidak dipakai |
| `ic_back` | TopBar Pengaturan, header chat, share | ✅ |
| `ic_settings` | TopBar Home | ✅ |
| `ic_share` | empty history, aksi Bagikan, menu Bagikan | ✅ |
| `ic_pin` | baris riwayat disematkan, menu Sematkan | ✅ |
| `ic_help` | GuideRow, menu Cara pakai | ✅ |
| `ic_chevron_right` | GuideRow | ✅ |
| `ic_chevron_down` | sources, tombol gulir | ✅ |
| `ic_external_link` | kartu produk, source row | ✅ |
| `ic_tag` | fallback ProductImage | ✅ |
| `ic_star_filled` | rating kartu produk | ✅ |
| `ic_close` | hapus kartu keranjang | ✅ |
| `ic_link` | header sources | ✅ |
| `ic_copy`, `ic_share`, `ic_thumb_up`, `ic_thumb_down`, `ic_thumb_up_filled`, `ic_thumb_down_filled` | baris aksi jawaban | ✅ |
| `ic_check` | langkah selesai WorkingView | ✅ |
| `ic_alert_circle` | MessageBox error, kartu hilang | ✅ |
| `ic_info` | MessageBox notice | ✅ |
| `ic_compose` | header chat Chat baru | ✅ |
| `ic_more_horiz` | header chat Menu chat | ✅ |
| `ic_edit` | menu Ganti nama | ✅ |
| `ic_chat_bubble` | menu Kirim masukan | ✅ |
| `ic_trash` | menu Hapus chat | ✅ |
| `ic_send` | tombol Kirim chat | ✅ |
| `ic_check_circle`, `ic_plus`, `ic_search`, `ic_warning` | Tidak dipakai layar saat ini (ada di drawable) | ✅ dikonversi, tidak dipakai |

### 3.6 Inventaris string UI

Semua teks diambil dari Kotlin/`SampleData.kt`; tidak ada string karangan. (Sumber: file Kotlin
di kolom kiri; implementasi di `assets/app.js`/HTML; status ✅ untuk semua yang tampil.)

| Area / file | String (persis) |
|---|---|
| Onboarding | `Logo SiPasti` (alt), `SiPasti`, `Cek dulu cocoknya, baru checkout.`, `Buka barang di Tokopedia atau Shopee`, `Tekan Share, pilih SiPasti`, `Tanya apa saja, bisa sampai tiga barang`, `Mulai` |
| Home | `SiPasti`, `Pengaturan`, `Riwayat cek`, `Belum ada riwayat cek. Share barang dari Tokopedia atau Shopee buat mulai.`, `Disematkan`, `Chat dengan SiPasti`, `Lanjutkan chat`, `Lanjut tanya N barang` |
| Pengaturan | `Pengaturan`, `Kembali`, `Cara pakai Share`, `Tentang`, `Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.`, `SiPasti tidak menjual apa pun. Pembayaran tetap di Tokopedia atau Shopee.`, `Versi 1.0.0` |
| TopBar / tombol ikon | `Pengaturan`, `Kembali`; label tombol header: `Chat baru`, `Menu chat`, `Ke pesan terbaru` |
| SharePanel | `SiPasti` (pane title), `Tutup panel` (contentDescription/aria), `Tutup` (onClickLabel / closeText) |
| Chat header | `SiPasti`, `Cek cocok sebelum beli`, `Kembali` (MainActivity) / `Tutup` (Share), `Chat baru`, `Menu chat` |
| Menu chat | `Bagikan`, `Sematkan`, `Lepas sematan`, `Ganti nama`, `Cara pakai`, `Kirim masukan`, `Hapus chat` |
| Chat kosong | `Share barang dari Shopee atau Tokopedia, terus tanya apa aja. Bisa sampai tiga barang sekaligus kalau mau dibandingin.` |
| Bubble pertanyaan | teks pengguna; judul produk dari `SampleData` |
| Jawaban | `N halaman dibuka`, `N halaman lain dibuka`, `Tutup daftar sumber`, `Buka daftar sumber`, `Salin jawaban`, `Bagikan jawaban`, `Jawaban membantu`, `Jawaban kurang membantu`, `Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.` |
| Markdown | teks `SampleData.markdown`, `SampleData.halfWritten`, link `halaman ini` → `https://contoh` |
| WorkingView | `Selesai`, `Sebentar ya…`; pesan langkah `Membaca Handsfree JB-12 Headset Gaming`, `Membaca ulasan pembeli` |
| Keranjang | `Hapus`, `Membuka produk…`, `Produk belum bisa dibuka`, `Coba lagi`, `Produk ini sudah tidak ada. Hapus, lalu coba link lain.`, `Ketik nama barangnya`, `Membuka produk…`, `Varian: DSP/Putih` (kartu jawaban), `Barang dari link` |
| Input/saran | `Tanya soal barangnya`, `Kirim`; FIRST: `Worth it gak?`, `Ada yang lebih murah?`, `Cocok buat aku?`; COMPARE: `Mending yang mana?`, `Bedanya apa?`, `Mana yang lebih worth it?`; `SampleData.suggestions`: `ada yang lebih murah?`, `mic-nya bagus buat game?`, `bedanya DSP sama NON DSP apa?` |
| Notice / toast | `Maksimal tiga barang sekali tanya. Hapus salah satu dulu, ya.`, `Tidak ada link barang di teks itu.`, `Masukan terkirim. Makasih, ya!`, `Penilaianmu belum terkirim. Coba lagi, ya.`, `Jawaban disalin`, `Chat dihapus` |
| Dialog | `Cara pakai SiPasti`, `1. Buka barang di Tokopedia atau Shopee.\n2. Tekan Share, lalu pilih SiPasti.\n3. Tanya apa saja, bisa sampai tiga barang sekaligus.`, `Oke`, `Ganti nama`, `Nama chat`, `Simpan`, `Batal`, `Hapus chat ini?`, `Chat ini hilang dari riwayat di HP ini dan tidak bisa dikembalikan.`, `Hapus chat`, `Kirim masukan`, `Mengirim…`, `Kirim`, `Belum terkirim.`, `Apa yang kurang, atau yang kamu suka?`, `Masukanmu, juga tanya jawab yang kamu beri jempol, disimpan di server sampai dihapus.` |
| Produk | `Rating`, `·`, `Varian: …`, `Buka di Tokopedia/Shopee/toko`, `Lihat harga di Shopee/toko`, `Rp565.000`, `Rp21.999`, `4,9 (584)`, `4,1 (96)` |
| ErrorMessages | Semua 9 pesan error chat (kunci kosong/salah, kedaluwarsa, 429 60 detik, server gangguan, koneksi, kelamaan, server error, terputus) + 2 pesan feedback (terlalu sering, kelamaan); tombol `Coba lagi` / `Mulai ulang` |
| Riwayat contoh | `28 Des, 14.05`, `27 Des, 20.31`, `26 Des, 09.12`, `25 Des, 18.40`, `rice cooker kecil buat kos budget 300rb`, `Kado buat ibu` |

Catatan: toast fallback Android `"Tidak ada aplikasi untuk membuka link ini."` dan judul chooser
`"Bagikan jawaban"` tidak muncul di prototipe web (link selalu membuka tab baru; share memakai
`navigator.share`/salin + toast sesuai kontrak); lihat penyimpangan.

### 3.7 Aturan & guardrail

| Aturan | Status | Bukti |
|---|---|---|
| G-001 tanpa kunci API/local.properties/keystore/APK | ✅ | pencarian repo & diff; tidak ada file rahasia |
| G-002 tanpa izin overlay/aksesibilitas | ✅ | tidak ada kode terkait; tidak diubah |
| G-003 data mengikuti model `ChatModels.kt` | ✅ | field JS mengikuti model |
| G-004 jawaban tidak tampil sebagai kepastian; disclaimer selalu ada | ✅ | disclaimer di setiap AnswerView; tanpa label pasti/skor/centang |
| G-005 tidak ada `Rp0`; logika tidak berasal dari `answer` | ✅ | harga hanya dirender bila `priceIdr != null`; tidak parsing answer |
| G-006 tidak retry otomatis | ✅ | retry hanya dari klik tombol; tidak ada auto-retry |
| G-007 tanpa kontak pribadi/alamat server selain domain API publik | ✅ | tidak ada alamat server/API di prototipe |
| G-008 tidak mengubah `data/`, `util/`, `ui/navigation/`, ViewModel/UiState/Route/Activity/Gradle | ✅ | diff hanya `docs/design/prototype/` |
| Hanya `docs/design/prototype/` yang dibuat/diubah | ✅ | `git diff --name-only origin/main` |
| Tanpa build step/npm/dependency | ✅ | HTML/CSS/JS/font/SVG statis |
| Tanpa screenshot/PNG di repo | ✅ | tidak ada file PNG di diff |
| Font TTF persis dari `res/font/` | ✅ | 5/5 byte-identik |
| Ikon SVG 1:1 dari `res/drawable/` | ✅ | 32/32 viewBox+path cocok |
| Kontrak tidak melebar/menyempit: 51 preview + state runtime; tanpa layar/data tambahan | ✅ | tabel 3.2/3.3; data hanya `SampleData` |

## 4. Skeptical review (kronologis)

### Putaran 1 — implementasi awal & audit cakupan

Temuan yang diperbaiki:

- **HIGH** Dialog runtime di dalam panel Share hanya menutupi area konten panel, bukan seluruh
  layar seperti `Dialog` Compose. → overlay dialog dirender di root layar Share; diuji full-screen
  dan terpusat (`test_extra` #9).
- **HIGH** Back/Forward browser dari Share/Chat memulihkan snapshot lama sehingga kehilangan
  data aplikasi bersama (keranjang/riwayat/jawaban). → penanda `live` pada history + merge status
  aplikasi saat popstate antar-layar aplikasi; diuji Back dari Chat & Share (`test_extra` #6/#7).
- **HIGH** Mapping klik baris riwayat 2–4 belum jelas. → dikonfirmasi ke lead; baris 1 membuka
  `chatAnswer`, baris 2–4 membuka chat kosong dengan judul baris sebagai `productName` dan
  `savedTitle`; diuji.
- **MEDIUM** `ChatScreenEmptyLargeFontPreview` dan preview font lain yang isinya berbeda
  (BasketCards 1 kartu, ChatInput 2 anak, AnswerView text-only) perlu state khusus. → key
  komponen khusus + pemetaan preview 51/51.
- **MEDIUM** Input preview SharePanel salah memakai `input="mending mana?"` dari chatTwoCards.
  → `parseShareChat` memaksa `input = ""`; diuji.
- **MEDIUM** Route `/home/history/no-open` tertutup cabang `history`. → urutan cabang diperbaiki;
  diuji.
- **MEDIUM** `WorkingView.kt` tidak punya timer detik meski `DESIGN.md`/kontrak menyebutnya.
  → ditanyakan ke lead; mengikuti Kotlin (tanpa timer detik).
- **MEDIUM** `animateItem` pesan dan transisi keluar tombol gulir belum ada. → `.msg-enter` dan
  animasi keluar tombol gulir; diuji.
- **MEDIUM** Klik handler pegangan Share tetap terpanggil setelah drag sehingga panel menutup
  saat drag kecil. → `SUPPRESS_CLICK_UNTIL`; diuji.
- **MEDIUM** `.share-panel-wrap` mencuri klik scrim. → `pointer-events: none` wrapper,
  `auto` panel; diuji.
- **MEDIUM** State `isKeyMissing` global tidak memengaruhi Chat di luar route key-missing, dan
  kirim/preview/feedback/rating tidak gagal saat kunci hilang. → perilaku global ditambahkan;
  diuji.
- **LOW** Radius sudut bawah bubble sapaan/pertanyaan tertukar (CSS urutan TL TR BR BL). →
  diperbaiki sesuai `SiPastiBubbleShape`/`UserBubbleShape`.
- **LOW** Panel Share punya bayangan dan ripple pegangan yang tidak ada di Kotlin. → dihapus.
- **LOW** Container scroll Home empty berisiko menyusutkan flex child. → scroll dipindah ke
  wrapper; min-height 100% pada konten.
- **LOW** Timer toast hilang saat popstate; timer tutup Share bisa terpicu setelah popstate. →
  penjadwalan ulang toast + guard `finishCloseShare`.
- **LOW** `productName` tidak diperbarui setelah bertanya di chat kosong berjudul baris. →
  `syncDerivedChat` mengikuti `ChatViewModel`.
- **LOW** Saran tidak dihitung ulang setelah deep link `/home/waiting/N`. → `recalcSuggestions`.

### Putaran 2 — verifikasi geometri & perilaku lanjutan

Temuan yang diperbaiki:

- **MEDIUM** Geometri judul header chat: `Column` dengan `padding(start=56, end=104)` digeser
  kiri 24px dari pusat box, bukan dipusatkan penuh; header juga harus tumbuh mengikuti tinggi
  teks pada font 200%. → `.fch-inner` flex + margin asimetris; diverifikasi screenshot
  `chat-answer.png` & `chat-empty-font200.png`.
- **MEDIUM** `DropdownMenuItem` M3 1.3.1: leading icon dibungkus box min-width 24dp lalu teks
  padding start 12dp; animasi masuk 120ms `cubic-bezier(0,0,0.2,1)`, scale 0.8→1. →
  `.menu-icon-box` + durasi/scale disesuaikan dari sumber Material3 1.3.1.
- **MEDIUM** `AlertDialog` M3 1.3.1 tidak memakai shadowElevation (Surface default 0), padding
  24/16/24, tombol dismiss lalu confirm, jarak 8; lebar min 280/max 560. → shadow dihapus,
  padding/urutan tombol diverifikasi; lebar & scrim awalnya pendekatan (diselesaikan pada
  putaran 4: lebar 320px, scrim 60%, pusat area aman).
- **MEDIUM** `OutlinedTextField` multiline: label kosong tidak berada di tengah, melainkan di
  `topPadding` (16dp); ukuran padding/textarea perlu agar total tinggi min 120/max 220 tanpa
  kehilangan area scroll. → awalnya aturan CSS `.is-multiline` label + padding 15/border 1,
  textarea 118/218, cap 218; disempurnakan pada putaran 4 menjadi padding 16 + inset border,
  container 112–212 + top padding 8 M3, cap 212.
- **MEDIUM** Share saat panel masih terbuka tidak merender perubahan (toolbar `simulateShare`
  early-return). → cabang `screen==='share'` menambah barang/notice lalu render; diuji
  (`test_round3` kartu ke-3/4).
- **MEDIUM** Bentuk jawaban `sources-only` belum bisa dicapai lewat alur klik. → kontrol tool
  `Bentuk jawaban sukses berikutnya` (otomatis/lengkap/teks/sumber) + `finishSuccess`; diuji.
- **MEDIUM** `newChat`/`delete` mereset draft/feedback notice yang di Kotlin berasal dari
  ViewModel terpisah. → notice eksplisit & feedback/draft dipertahankan; diuji tidak ada regresi.
- **LOW** Tidak ada penanganan `aria-label` pada field input web. → ditambahkan label Indonesia
  sesuai label Kotlin.
- **LOW** Toast memakai font-size tetap meski `fontScale = 2`. → diskalakan dengan
  `--font-scale`.

### Putaran 3 — regresi penuh setelah perbaikan (commit `9649426`)

- Menjalankan ulang seluruh suite (`test_flows` 97, `test_extra` 34, `test_round2` 25,
  `test_round3` 11) dan render 97 state saat itu (`shoot_all`; setelah state orphan
  `answer-text-only` dihapus pada putaran 5 menjadi 96): **0 FAIL, 0 error console,
  0 request non-lokal, 0 overflow**.
- Pemeriksaan ulang `node --check`, 32/32 ikon, 5/5 font, dan ruang lingkup diff.
- Pada putaran 3 tidak ada temuan yang diketahui; **review independen terpisah kemudian
  menemukan 1 BLOCKER, 1 HIGH, 2 MEDIUM, 8 LOW pada commit `9649426`** (lihat putaran 5).
  Klaim "tidak ada BLOCKER/HIGH/MEDIUM" di putaran ini berlaku untuk temuan internal saat
  itu, bukan final.

**Verdict putaran 3 (saat itu):** APPROVE dengan catatan penyimpangan terdokumentasi; temuan
review independen ditindaklanjuti pada putaran 5.

### Putaran 4 — penyesuaian setelah screenshot emulator API 35

Sumber temuan: screenshot `preview-*` dan alur nyata `/tmp/emulator-ref/screenshots-35/`
(diberikan lead; tidak di-commit), pengukuran PIL, dan pemeriksaan ulang sumber Compose/M3
(`OnboardingScreen.kt`, `HomeScreen.kt`, `ChatScreen.kt`, `ProductCardView.kt`, `SharePanel.kt`,
`AlertDialog.kt`, `OutlinedTextField.kt`, `Menu.kt`, `Surface.kt`).

Temuan yang diperbaiki:

- **BLOCKER** Onboarding memakai struktur 2 anak sehingga ruang kosong hanya di atas tombol
  (kartu menempel header), padahal `OnboardingScreen.kt` memakai `SpaceBetween` dengan 3 anak
  (`Spacer(8)`, kolom header+32+card, kolom tombol). → struktur `.onboarding-middle` + tinggi
  baris 72/72/32 + kartu 216; kartu di y407 (acuan 417.9 − 11.65 = 406.3), tombol y791–843.
- **BLOCKER** `fontScale=2f`/landscape preview emulator yang diabaikan `PreviewActivity`
  sempat dianggap bukti bahwa kontrak font 2× salah; verifikasi `cmp` membuktikan file
  `LargeFont`/`Landscape` identik dengan default dan flow `font_scale=2.0` memakai penskalaan
  non-linear Android 15. → tetap mengikuti kontrak linear 2×/ukuran preview; dicatat di
  penyimpangan.
- **HIGH** Insets chrome salah (52/28, landscape 32/20). → 49/24 portrait, 24/24 landscape di
  CSS dan `safeInsets()`; padding status bar landscape disesuaikan; semua posisi top-anchored
  cocok (chat greeting 125, answer 283, card 420.3, dsb.).
- **HIGH** Tinggi teks Compose tidak dipangkas (half-leading baris pertama/terakhir), membuat
  sapaan 112→108, markdown 146.6→125.3, about card 162→150, dsb. → `text-box-trim` global,
  `.cl-2` dibungkus `.cl-2-inner`, tombol/chip line-height natural, textarea chat single-line
  19.2×scale; semua target acuan cocok.
- **HIGH** Border Compose menambah ukuran layout (kartu/foto/field/panel). → semua border
  komponen jadi inset shadow; panel Share awalnya inset shadow lalu dikoreksi menjadi overlay
  `::after` pada putaran 6; `OutlinedTextField` 56/112–212 (+8 top padding=64/120–220), label
  cutout, fokus 2px; tinggi dialog/field/basket cocok acuan.
- **HIGH** Preview komponen masih dibungkus scaffold ber-inset sehingga konten mulai di y49/24.
  → scaffold dihapus untuk route komponen; konten mulai y=0 (ProductCard top16, AnswerView md
  top20, Markdown/TopBar/Question/Working/ChatInput top0), di belakang chrome.
- **HIGH** AlertDialog salah lebar (363), scrim 50% navy, tidak dipusatkan di area aman window
  Dialog; tombol tidak punya min-width 58; field tidak punya top padding 8dp M3. → lebar 320,
  scrim `rgba(0,0,0,0.6)`, overlay padding safe-top/bottom, `text-btn` min 58×48, field
  margin-top 8 + container 56/112–212; tinggi panel 264/222/198/372 dan posisi cocok
  (≤0.8dp).
- **MEDIUM** Menu `right:8` (acuan 16) dan `top` mengikuti inset baru; lebar intrinsik 156.6
  vs acuan 158.9; teks item diverifikasi tetap `bodyMedium` 15sp sesuai `ChatMenuItem`.
- **MEDIUM** Home empty terkena padding-bottom 4dp judul riwayat yang hanya dipakai daftar
  berisi; ikon/teks bergeser ~2–4dp. → selector `.history-list .history-title`; ikon kembali
  ke 397.5 (ekspektasi 396.7).
- **MEDIUM** Backdrop Share memakai gradien terang (sudut `(11,15,24)`), padahal acuan
  preview `(4,11,23)` = `#071021` + scrim 50% `#01050E`. → backdrop netral `#071021`;
  sudut cocok persis; posisi/tinggi panel portrait/landscape cocok acuan.
- **MEDIUM** Textarea chat font 200% terlalu tinggi (80 vs 70.4dp) karena line-height ikut
  baris tanpa trim. → `is-single-line` memakai 19.2×scale; surface font200 jadi 70dp
  (Compose 70.4); multi-line tetap 24×scale dan diukur ulang setelah font siap.
- **LOW** Chrome membulatkan piksel scrim sudut ke `(2,6,13)` vs Android `(3,6,13)`; border
  bawah panel Share ikut tergambar (acuan flow 41 bg sampai 409.9); selisih ini dicatat, bukan
  bug logika.

Skeptis review mandiri (`skeptical-review`) untuk temuan visual putaran 4: scope hanya
`docs/design/prototype/`; seluruh syarat visual 1–8 terpenuhi; `node --check` lulus; 96 route
+ 167 assertion suite lama lulus ulang; selisih yang tersisa saat itu terbatas pada pembulatan
density perangkat/browser dan artefak preview (bagian 5). Review independen terpisah
kemudian menemukan masalah perilaku pada commit `9649426` yang belum tercakup temuan visual;
semuanya diperbaiki pada putaran 5 (di bawah).

**Verdict putaran 4 (untuk temuan visual):** APPROVE dengan catatan penyimpangan
terdokumentasi; disupersede oleh putaran 5 untuk temuan review independen.

### Putaran 5 — temuan review independen (`/tmp/sipasti-independent-review.md`)

Sumber: laporan reviewer independen pada commit `9649426` (1 BLOCKER, 1 HIGH, 2 MEDIUM,
8 LOW + overclaim dokumentasi). Semua ditindaklanjuti:

- **BLOCKER-1** Batal/scrim/Escape dialog Help/Rename/Delete tidak menutup karena
  `closeOverlayThenRender` hanya mengosongkan `app.dialog` tanpa render/sync. →
  `closeOverlayThenRender` kini membersihkan popup, menghitung ulang route, `render()`, dan
  `syncCurrentHistoryWithRoute()`; listener Escape dipindah ke `window` agar bekerja tanpa
  fokus di dalam field; diuji Batal/scrim/Escape/Back untuk Help, Rename, Delete, Feedback di
  Chat Main dan Share (`test_review`).
- **HIGH-1** Deep link `#/chat/answer/rating-down` dan `rating-none` merender UP karena
  `applyChatOverlay` tidak menangani keduanya. → ditambahkan kasus overlay yang mengubah
  `rating` + `serverRating` jawaban terakhir dan arsip; diuji aria-pressed, ikon filled/outline,
  tint primary/error/muted, dan klik balik (`test_review`).
- **MEDIUM-1** Browser Back dengan dialog/menu/feedback terbuka langsung pindah layar. →
  `popstate` mendeteksi popup terbuka pada Chat/Share, menutup popup teratas, mempertahankan
  layar, membersihkan hash, dan mendorong entry live sehingga Back berikutnya baru pindah layar
  (atau menutup panel Share); Escape di Share saat menu terbuka menutup menu dulu. Diuji
  menu/dialog/feedback di Chat dan dialog+panel di Share (`test_review`).
- **MEDIUM-2** `openChatFromList()` tidak memanggil `recalcSuggestions`, sehingga riwayat
  dengan keranjang menunggu memakai saran tersimpan. → dipanggil setelah memuat chat (juga
  `homeAsk`); repro baris 1 → COMPARE dan baris 2 → FIRST lulus (`test_review`).
- **LOW-1** Ikon link header sources memakai tint `onSurfaceVariant`; → kelas `tint-muted`
  (`#8AA3CA`) sesuai `AnswerView.kt:178-183`; diverifikasi computed color (`test_review`).
- **LOW-2** `TextButton` tanpa min-width 58; → `.text-btn { min-width:58px }` sudah ada;
  diverifikasi tombol Oke/notice/dialog ≥58px (`test_review`, pengukuran emulator).
- **LOW-3** `retryAsk()` menghapus notice ViewModel; → baris `chat.notice = null` dihapus;
  diuji notice bertahan setelah Retry (`test_review`).
- **LOW-4** Key-missing + fixture Share `loadingItem` tetap memuat selamanya; → `simulateShare`
  mengubah item apa pun menjadi error `missing_key` saat `isKeyMissing` (seperti
  `BasketRepository.load` → `preview` melempar `MissingKey`); diuji 0 loading + 1 error card
  (`test_review`).
- **LOW-5** State chat orphan `#/chat/answer-text-only` dihapus dari snapshot, `CHAT_BASE_NAMES`,
  toolbar, README, dan dokumen; komponen `#/component/answer-text-only` tetap ada. Toolbar
  sekarang 97 tombol / 96 hash unik (`test_review`, `shoot_all` 96/96).
- **LOW-6** Membuka chat lain saat job berjalan tidak membatalkan timer; →
  `clearJobTimers()` + `app.job = null` di `openChatFromList()`; diuji hash/streaming tidak
  berubah setelah 3,7 detik (`test_review`).
- **LOW-7** State lokal ChatRoute/ChatScreen bocor antar layar/Share; → `resetChatLocalUi()`
  (input, dialog, menu, rename, sources, feedbackText) dipanggil saat keluar Chat, buka/tutup
  Share, Back/Forward, dan Home CTA; `enterShareViewModel()`/`restoreMainViewModel()` memisahkan
  `notice` dan `feedback` Main vs Share (repository/archive/basket/messages/rating-failure tetap
  bersama seperti Kotlin). Diuji input/dialog/menu tidak bocor ke Share dan notice Share tidak
  bocor ke Main (`test_review`). **Koreksi setelah verifikasi lead (putaran 6):** snapshot juga
  harus mencakup state lokal Main (input/dialog/menu/sources/feedbackText) agar Main yang tetap
  hidup di belakang ShareActivity tidak kehilangan state saat kembali; sudah diperbaiki dan
  diuji (`test_main_restore`).
- **LOW-8** Judul Home empty tanpa padding 4dp sudah diselesaikan pada commit `1772053`
  (selector `.history-list .history-title`). **Koreksi setelah verifikasi lead (putaran 6):**
  border panel Share 1dp dengan `box-shadow: inset` ternyata tertutup cat background child
  `.chat-screen` sehingga tidak terlihat di piksel; sudah diganti overlay `.share-panel::after`
  di atas konten dan diverifikasi piksel 4 sisi (`test_main_restore` + `share_border_shot`).
- **LOW-9** Dokumentasi: alias `--surface-dim`/`--surface-bright` ditambahkan ke CSS dan tabel
  token; klaim VERIFICATION/README dikoreksi (rating, Back popup, jumlah route 96, durasi menu
  M3 scale 120ms/alpha 30ms masuk dan 74ms/75ms keluar, scoping notice/feedback, overview
  review); test evidence diperbarui (suite lama 167 + review 86 assertion, 96/96 render).

Verifikasi ulang putaran 5: `node --check` lulus; `shoot_all` 96/96 route, 0 error/request/
overflow; `test_flows` 97, `test_extra` 34, `test_round2` 25, `test_round3` 11, `test_review`
86 assertion **PASS**, 0 FAIL. Diff hanya `docs/design/prototype/`.

**Verdict putaran 5:** APPROVE — seluruh BLOCKER/HIGH/MEDIUM temuan review independen dan
LOW yang disyaratkan sudah diperbaiki dan diuji; sisa penyimpangan terdokumentasi di bagian 5
(keterbatasan platform web, pembulatan density, artefak preview/emulator).

### Putaran 6 — verifikasi lead atas commit `0b55c68`

Dua celah 1:1 ditemukan lead dan diperbaiki:

- **Share panel border tidak terlihat (LOW-8 belum tuntas visual).** `box-shadow: inset` pada
  `.share-panel` tertutup background `.chat-screen`; `borderBottomWidth` 0px dan piksel
  kiri/kanan/bawah tidak `[36,58,99]`. → `.share-panel` dibuat `position: relative` tanpa inset
  shadow; ditambah `.share-panel::after { position:absolute; inset:0; border:1px solid
  var(--outline-variant); border-radius:28px 28px 0 0; pointer-events:none; z-index:40; }`
  sehingga border berada di atas konten, tetap di dalam radius atas, sudut bawah persegi, dan
  tidak mengganggu drag/tap (pointer-events none; z-index di bawah dialog z90 dan menu z60).
  Bukti piksel dari screenshot elemen `#phone-screen` (deviceScaleFactor 1):
  portrait 412×892 hasil crop elemen — tengah-kiri kolom x1 `(36,58,99)`, tengah-kanan x410/
  x411 `(36,58,99)`, baris bawah 891 x100/x206 `(36,58,99)`, baris atas 134 x206 `(36,58,99)`;
  landscape 891×412 — kiri x0 `(36,58,99)`, kanan x890 `(36,58,99)`, bawah baris 411 x445
  `(36,58,99)`, atas baris 25 `(36,58,99)`; sudut atas radius 28 membulat, sudut bawah mengikuti
  rounding shell. Computed `::after`: `border: 1px solid rgb(36,58,99)`, radius
  `28px 28px 0px 0px`, `pointer-events: none`, `z-index: 40`. Drag/close/tap dan flow Share
  diuji ulang (`test_extra`, `test_round2`, `test_round3`, `test_review`, `test_main_restore`).
- **State lokal Main hilang saat Share dibuka/ditutup.** `enterShareViewModel()` hanya
  menyimpan `notice`/`feedback`, sementara `resetChatLocalUi()` menghapus input/dialog/menu/
  sources/rename/feedbackText Main dan tidak dipulihkan. → snapshot `mainVm` kini mencakup
  `input`, `dialog`, `menuOpen`, `renameText`, `feedbackText`, `sourcesOpen` selain
  `notice`/`feedback`; `restoreMainViewModel()` memulihkan semuanya saat kembali (via tombol/
  handle panel maupun Back browser), termasuk hash overlay (`/chat/answer/rename`, `/menu`,
  `/sources-open`) dan dialog/teksnya. Share tetap fresh (input kosong/tanpa dialog/menu/
  sources). Keluar Chat ke Home tetap me-reset state lokal. Diuji 33 assertion
  (`test_main_restore`): draft input bertahan, dialog rename+teks bertahan, menu bertahan,
  sources terbuka bertahan, feedback dialog+teks bertahan, Back browser memulihkan, Home
  mereset, Share-dari-Home kembali ke `home/waiting/1`.

Verifikasi ulang putaran 6: `node --check` lulus; `shoot_all` 96/96 route, 0 error/request/
overflow; suite `test_flows` 97, `test_extra` 34, `test_round2` 25, `test_round3` 11,
`test_review` 88, `test_main_restore` 33 assertion **PASS**, 0 FAIL; diff hanya
`docs/design/prototype/` (README, VERIFICATION, app.css, app.js).

**Verdict putaran 6:** APPROVE — kedua celah verifikasi lead sudah diperbaiki dan diuji;
border Share kini terlihat di 4 sisi dan state lokal/ViewModel Main bertahan melintasi panel
Share, sementara Share tetap fresh dan Home tetap me-reset ChatRoute/ChatScreen.

## 5. Penyimpangan / perkiraan yang diketahui

1. **Chrome perangkat / SystemUI:** jam `14.05`, ikon status, punch-hole, dan gesture bar
   adalah dekorasi shell CSS. Insets sudah dicocokkan dengan screenshot emulator API 35
   (portrait 49/24dp, landscape 24/24dp) dan dipakai bersama oleh CSS dan `safeInsets()`,
   tetapi rendering SystemUI Android bukan bagian prototipe.
2. **Metrik teks & pembulatan density:** Compose memangkas half-leading baris pertama/terakhir
   (`tinggi = 1.2em + (baris - 1) × lineHeight`). Prototipe memakai `text-box-trim: trim-both;
   text-box-edge: text`, `.cl-2-inner`, dan line-height natural pada tombol/chip. Emulator
   merender pada density 2.625 px/dp sehingga padding/gap/line-height dibulatkan ke piksel
   perangkat; pada prototipe 1dp=1px perbedaan ini terakumulasi ~0.6–1.5dp per kartu produk
   (kartu ketiga AnswerView ~3.5dp lebih tinggi di acuan). Teks membungkus di kata yang sama
   pada semua preview yang diperiksa; selisih sub-pixel Chrome vs Skia tetap mungkin.
3. **Textarea multiline font 200%:** `<textarea>` tidak ikut `text-box-trim`; padding atas
   dikoreksi agar baris pertama sejajar, tetapi leading baris dalam pada 200% memakai
   pendekatan line-height 24sp×2. Pada 100% semua tinggi field/dialog cocok acuan
   (feedback 112+8=120, max 220).
4. **Artefak screenshot PreviewActivity:** `preview-*LargeFontPreview` dan
   `preview-*LandscapePreview` di emulator identik byte-per-byte dengan default untuk sebagian
   besar komponen karena `PreviewActivity` mengabaikan metadata `fontScale`/`widthDp`/
   `heightDp` (dibuktikan `cmp`; `SettingsScreenLargeFontPreview` = key-missing default;
   `SharePanelLandscapePreview` tetap 411×891). Screenshot alur dengan `font_scale=2.0`
   memakai penskalaan non-linear Android 15. Prototipe mengikuti kontrak: linear 2× seperti
   `fontScale = 2f` dan viewport preview 740×360 / 891×411.
5. **AlertDialog:** lebar 320px dan tinggi 263.6/221.3/197.3/372.2dp cocok acuan; dipusatkan
   di antara inset status/navigation (seperti window Dialog Compose), scrim hitam 60%.
   Chromium membulatkan piksel sudut scrim ke `(2,6,13)` (Android `(3,6,13)`). Transisi keluar
   dialog instan; transisi masuk scale/fade 160ms.
6. **Preview komponen/dialog:** dirender penuh mulai y=0 di belakang chrome shell dan
   berlatar `#071021`; `PreviewActivity` Android menampilkan status bar sistem yang didekati
   shell.
7. **DropdownMenu:** posisi `top: safeTop+55px`, `right:16px`, item 48dp bodyMedium, lebar
   intrinsik 156.6 vs acuan 158.9dp (~2.3dp lebih sempit). Material3 1.3.1 menganimasikan
   scale masuk 120ms `cubic-bezier(0,0,0.2,1)` + alpha masuk 30ms, lalu keluar scale
   ~74ms+1ms dan alpha 75ms; prototipe menganimasikan scale+alpha bersama 120ms dan keluar
   instan.
8. **Panel Share:** backdrop netral `#071021` + scrim 50% (`#01050E`), tanpa halaman
   Tokopedia/Shopee palsu; sudut luar `(4,11,23)` cocok preview emulator. Tinggi 90%/100%
   (`<600dp`) cocok flow 32/41. Border 1dp `outlineVariant` digambar oleh `.share-panel::after`
   di atas konten (bukan inset shadow yang tertutup child) sehingga tampak di semua sisi dengan
   piksel `(36,58,99)`: portrait tengah-kiri/kanan, baris bawah 891, baris atas; landscape kiri
   x0/kanan x890/bawah baris 411. Sudut bawah mengikuti radius shell phone-screen (referensi
   emulator tampak penuh sampai tepi); top radius 28 tetap. `preview-SharePanelLandscapePreview`
   emulator sebenarnya portrait karena metadata diabaikan; route landscape tetap 891×411.
9. **Animasi & efek:** sumber, tombol gulir, item pesan, spinner, streaming, shadow elevasi,
   dan ripple adalah pendekatan CSS dari parameter Compose/Skia. Spinner bisa tertangkap pada
   fase animasi berbeda dari screenshot emulator (yang tertangkap sebagai titik).
10. **Tanpa keyboard Android:** sesuai kontrak tidak ada keyboard tiruan; `imePadding()` dan
    perubahan `isVeryShort`/tinggi keranjang saat keyboard terbuka tidak disimulasikan.
11. **State ViewModel + lokal panel Share vs MainActivity:** prototipe memakai satu objek app
    in-memory, tetapi saat masuk Share dari Main, `enterShareViewModel()` men-snapshot state
    lokal `ChatRoute`/`ChatScreen` Main (input, dialog, menuOpen, renameText, feedbackText,
    sourcesOpen) beserta `notice`/`feedback` ViewModel, lalu Share mendapat state lokal/ViewModel
    segar; `restoreMainViewModel()` memulihkan semuanya saat kembali ke Main (termasuk dialog/
    menu/sumber yang masih terbuka, draft input, dan teks feedback). Ini meniru MainActivity
    yang tetap hidup di belakang ShareActivity; ShareActivity tetap fresh. `isRatingFailed`
    tetap dibagi bersama seperti `ChatState` repository Kotlin. Meninggalkan Chat ke Home tetap
    me-reset state lokal (`AppNavigation` melepas `ChatRoute`). Satu-satunya pengecualian kecil:
    bila feedback Main sedang `isSending` saat Share dibuka lewat toolbar, timer tunggal
    prototipe menormalkan `isSending` menjadi `false` lalu memulihkan draft/error saat kembali
    (di Android job ViewModel Main tetap berjalan di belakang).
12. **Tutup panel Share lewat Back browser:** langsung kembali tanpa animasi turun 300ms;
    Tutup/gestur/tap scrim memakai animasi 300ms. Jika dialog/menu Share terbuka, Back pertama
    menutup popup dan tetap di panel; Back berikutnya menutup panel.
13. **Toast/chooser Android:** fallback `"Tidak ada aplikasi untuk membuka link ini."` dan
    chooser `"Bagikan jawaban"` tidak disimulasikan; link membuka tab baru dan bagikan memakai
    `navigator.share`/salin + toast. Toast teks mengikuti `--font-scale`; posisinya pendekatan.
14. **`retryAfterSeconds`** untuk simulasi 429 memakai default klien Kotlin (60 detik).
15. **Timer detik WorkingView:** tidak ada, mengikuti `WorkingView.kt` (bukan `DESIGN.md`),
    sesuai keputusan lead.
16. **`isKeyMissing`** adalah flag global simulasi (tanpa `local.properties`); kegagalan
    jaringan/server lainnya deterministik lewat kontrol toolbar, bukan acak.
17. **Font rendering/antialiasing:** Figtree TTF sama persis byte-per-byte; antialiasing CSS
    Chrome vs Skia dapat berbeda tipis; status bar time tetap `14.05`, waktu riwayat chat live
    memakai jam lokal nyata sesuai `timeText`.
18. **Hover/focus keyboard** adalah tambahan web untuk aksesibilitas; state layer/ripple
    Compose didekati overlay CSS.

## 6. Risiko sisa / belum terverifikasi

- Selisih akumulatif pembulatan density pada AnswerView (~3.5dp di kartu ketiga) dan lebar
  menu (~2.3dp) sudah diukur dan didokumentasikan; bukan kegagalan kontrak tetapi dapat
  terlihat pada diff piksel otomatis yang membandingkan posisi absolut.
- Textarea feedback pada font 200% dengan >2 baris memakai pendekatan leading; 100% dan
  dialog error sudah cocok.
- Perilaku sentuh multi-jari/nested scroll panel Share di perangkat sentuh nyata tidak diuji
  (diuji dengan pointer mouse/Playwright). Screenshot alur dengan keyboard Android (34/40/42/56/
  64) tidak dapat direplikasi karena kontrak tidak menyertakan keyboard tiruan.
- Rendering Firefox/Safari tidak dijamin pixel-match (target utama Chrome desktop);
  `text-box-trim` memerlukan Chrome 133+/Chromium modern.
- `navigator.share` tidak tersedia di Chromium headless sehingga jalur share asli tidak diuji
  otomatis; jalur fallback salin + toast diuji.
- Teks Toast sistem Android dan chooser share tidak dapat diverifikasi di web.
- Screenshot API 29 tidak diukur terpisah; asumsi inset/warna sama dengan API 35.

## 7. File yang diubah / dibuat

Hanya di dalam `docs/design/prototype/` (working tree worktree
`/home/kolvra/orca/workspaces/SiPasti/ui-kotlin-1to1`):

- `docs/design/prototype/index.html`
- `docs/design/prototype/assets/app.css`
- `docs/design/prototype/assets/app.js`
- `docs/design/prototype/assets/fonts/figtree_regular.ttf`
- `docs/design/prototype/assets/fonts/figtree_medium.ttf`
- `docs/design/prototype/assets/fonts/figtree_semibold.ttf`
- `docs/design/prototype/assets/fonts/figtree_bold.ttf`
- `docs/design/prototype/assets/fonts/figtree_extrabold.ttf`
- `docs/design/prototype/assets/icons/ic_*.svg` (32 file)
- `docs/design/prototype/README.md`
- `docs/design/prototype/VERIFICATION.md`

Tidak ada perubahan pada Kotlin, Gradle, `DESIGN.md`, `docs/BACKLOG.md`, `docs/PRD.md`, atau
file di luar `docs/design/prototype/`. Tidak ada push, PR, atau merge; tidak ada screenshot/PNG
yang di-commit.
