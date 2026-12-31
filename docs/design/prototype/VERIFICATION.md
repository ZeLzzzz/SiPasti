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
  `/tmp/test_round3.js`, `/tmp/shot_more.js`
- Emulator Android tidak tersedia di sesi ini; screenshot Emulator workflow (`preview-*` dan
  flow) dijalankan lead setelah pekerjaan ini. Semua nilai chrome/inset yang belum bisa
  dicocokkan dengan emulator dicatat di bagian penyimpangan.

## 2. Bukti verifikasi

### 2.1 Pemeriksaan sintaks & statis

| Perintah | Hasil |
|---|---|
| `node --check assets/app.js` | Lulus (exit 0) |
| Konversi ikon: bandingkan 32 XML `app/src/main/res/drawable/*.xml` vs 32 SVG `assets/icons/*.svg` (viewBox, semua `pathData`, jumlah path) | 32/32 cocok, 0 selisih |
| Perbandingan byte 5 TTF `app/src/main/res/font/figtree_*.ttf` vs `assets/fonts/` | 5/5 identik byte-per-byte |
| Pencarian string terlarang (`API_KEY`, secret, `local.properties`, `console.log`, `TODO`, request remote) | Tidak ada rahasia/kunci/request remote; URL hanya contoh `SampleData` (`contoh`, `tokopedia.com/contoh`, `shopee.co.id/contoh`) |
| `git diff --name-only origin/main` setelah commit | Hanya file di `docs/design/prototype/` (lihat bagian 7) |

### 2.2 Render semua state (Playwright)

Perintah (dari root repo, setelah server lokal berjalan):

```sh
NODE_PATH=/usr/lib/open-design/node_modules/.pnpm/playwright@1.60.0/node_modules node /tmp/shoot_all.js
```

Hasil:

```text
[]
shots 97 unique routes 97
```

- 97 hash unik dirender pada viewport masing-masing (portrait 411×891, landscape persis
  740×360 / 891×411, font 200%).
- 0 error console / pageerror di semua 97 route.
- 0 request non-lokal (hanya asset lokal `index.html`, `app.css`, `app.js`, font, ikon SVG).
- 0 masalah overflow/terpotong yang terdeteksi skrip pemeriksaan (selain area yang memang
  scrollable: pesan chat, daftar saran horizontal, keranjang berbatas tinggi, onboarding,
  riwayat/pengaturan).
- Screenshot tersimpan di `/tmp/sipasti-shots/<state>.png` dan `final-*.png`; sudah diperiksa
  visual untuk: Onboarding (default/font200/landscape), Home (empty/sample/history/font200/
  landscape), Pengaturan (default/key-missing/font200/landscape), ChatScreen semua preview dan
  runtime (basket, notice, error, menu, dialog, sources, rating, toast), SharePanel portrait/
  landscape, dialog preview, komponen preview + font200.

### 2.3 Uji interaksi otomatis

| Skrip | Cakupan | Hasil |
|---|---|---|
| `/tmp/test_flows.js` | Onboarding→Home, Settings→Onboarding→Settings→Home, simulasi Share, kirim via saran, langkah kerja→streaming→jawaban, riwayat, buka chat, rename, sematkan, salin/share, jempol sukses/gagal, feedback gagal/sukses, chat baru, hapus, mapping baris riwayat, Share preview, interaksi Share, toggle landscape/font/reset, Back/Forward, dialog/komponen, reduced motion | **PASS 97 · FAIL 0**, errors `[]`, badRequests `[]` |
| `/tmp/test_extra.js` | Clipboard `plainText`, focus ring, pertumbuhan textarea & cap, rating UP awal, sources buka/tutup, popup link produk, menu Bagikan, Back browser mempertahankan data, Back dari Share, drag panel (kecil/besar), dialog Share full-screen, timing animasi onboarding, dimensi landscape, collapse narrow | **PASS 34 · FAIL 0**, errors `[]`, bad `[]` |
| `/tmp/test_round2.js` | Reset memutar ulang animasi, animasi buka Share, jawaban selesai saat panel ditutup, tap handle, kunci API hilang dari Pengaturan→Home→Chat, label `Mulai ulang`, notice penuh/tanpa link, tombol gulir, animasi pesan baru, perubahan hash langsung | **PASS 25 · FAIL 0**, errors `[]` |
| `/tmp/test_round3.js` | Share saat panel terbuka (kartu ke-3/ke-4 + notice penuh), bentuk jawaban sumber saja/teks saja, saran pada Home waiting setelah dibuka ke chat | **PASS 11 · FAIL 0**, errors `[]` |

Total 167 assertion interaksi lulus.

### 2.4 Pemeriksaan cakupan preview

51/51 fungsi `@Preview` di `app/src/main/java/.../ui/` dipetakan ke route dan dirender (tabel
bagian 3.2). Daftar fungsi diambil dengan `grep -rn "@Preview" app/src/main/java/.../ui` dan
diverifikasi satu per satu terhadap elemen prototipe.

## 3. Matriks audit 1:1

### 3.1 File Kotlin & komponen → prototipe

| File Kotlin | Isi yang relevan | Elemen prototipe | Status & bukti |
|---|---|---|---|
| `ui/theme/Color.kt` | Semua token warna + `SiPastiExtraColors` | `:root` CSS variables; `errorPanelBorder` didefinisikan walau tidak dipakai Kotlin | ✅ Cocok nilai hex/alpha; dicek di CSS |
| `ui/theme/Theme.kt` | `darkColorScheme` semua role, dark-only | `:root` role; tidak ada toggle tema terang | ✅ Semua role dipetakan |
| `ui/theme/Type.kt` | 13 gaya Figtree + 5 weight TTF | `.t-*`, 5 `@font-face`, `--font-scale` | ✅ Font byte-identik; ukuran/line-height/weight tabel 3.4 |
| `ui/theme/Shape.kt` | 8/12/16/20/28dp | radius komponen sesuai tabel | ✅ Dicek CSS per komponen |
| `ui/preview/SampleData.kt` | Produk, item keranjang, saran, markdown, halfWritten, langkah, pertanyaan, jawaban, teks saja, state chat, home | `SAMPLE_PRODUCTS`, `BASKET_ITEMS`, `SAMPLE`, `chatBaseSnapshot()` | ✅ Teks/data identik; 0 data karangan |
| `ui/onboarding/OnboardingScreen.kt` | Tata letak, 3 langkah, animasi bertahap, easing, preview 3 | `renderOnboarding()`, CSS `.ob-*`, `@keyframes ob*` | ✅ Preview + runtime; test timing & reset |
| `ui/home/HomeScreen.kt` | TopBar, riwayat kosong/berisi, `PreviewHistory`, CTA 3 label, preview 5 | `renderHome()`, `homeRouteFor()`, `previewHistoryChats()` | ✅ Preview + runtime; test history/waiting/back |
| `ui/home/HomeUiState.kt` | `HomeUiState`, `HomeChat` | model app `archive.chats`, `basket.length`, `currentId` | ✅ |
| `ui/home/HomeViewModel.kt` | Urut pinned dulu, `hasOpenChat`, `waitingProducts`, `timeText` | sorting pinned stabil, currentId, basket length, `timeText()` | ✅ Test pinned/renamed/waiting |
| `ui/settings/SettingsScreen.kt` + `SettingsUiState.kt` | TopBar, MessageBox kunci hilang, GuideRow, Tentang, versi, preview 4 | `renderSettings()`, `renderMessageBox()` | ✅ Preview + flow |
| `ui/share/SharePanel.kt` | Scrim 50%, tinggi 90%/penuh <600dp, sudut 28, handle 32×4, border, preview 2 | `renderShareScreen()`, `.share-*`, `chatLayoutMetrics()` | ✅ Preview + flow; tinggi mengikuti rumus Kotlin |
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
| Back/Forward browser mengikuti hash | kontrak | `pushState`/`replaceState`/`popstate`; data app disatukan pada entry live | test_flows, test_extra |
| Home CTA 3 label (`Chat dengan SiPasti`, `Lanjutkan chat`, `Lanjut tanya N barang`) | `HomeScreen.kt`, `HomeViewModel.kt` | `renderHome()`, `homeRouteFor()`, `app.basket.length`, `archive.currentId` | test_flows, test_round3 |
| Riwayat: pinned dulu, buka chat, rename/pin/delete memperbarui riwayat | `HomeViewModel.kt`, `ChatRepository.kt` | sort pinned stabil, `openChatFromList`, `updateSavedInPlace`, `deleteCurrentChat` | test_flows |
| Mapping baris riwayat (sesuai keputusan lead): baris 1 → `chatAnswer`; baris 2–4 → chat kosong berjudul baris | keputusan lead | `openChatFromList()` | test_flows |
| Settings `Cara pakai Share` → onboarding; `Kembali` → Home; versi 1.0.0; key missing | `SettingsScreen.kt` | `renderSettings()`, `openGuide()`, `settingsBack()` | test_flows, test_round2 |
| Share panel: scrim 50%, tinggi 90%/penuh (<600dp), radius 28, handle 32×4, border | `SharePanel.kt` | `.share-*`, `renderShareScreen()`, `chatLayoutMetrics()` | shoot_all, screenshot |
| Share buka/tutup 300ms, drag+velocity 800, dimming, tap scrim/handle/Tutup, Back | `SharePanelRoute.kt` | `openSharePanel`, `closeSharePanel`, `finishCloseShare`, `bindShareDrag` | test_extra, test_round2 |
| Share saat panel terbuka (barang ke-2/3/4, notice penuh/tanpa link) | `ShareActivity.onNewIntent`, `BasketRepository.add` | `simulateShare()` cabang `session.screen==='share'` | test_round3 |
| Chat header gradien/title/subtitle/back/Chat baru/menu; menu kondisional | `ChatScreen.kt` | `renderFloatingHeader()`, `renderChatMenu()` | test_flows, screenshot |
| Input: placeholder, fokus ring 1dp primary, kirim hanya `canSend && text.isNotBlank()`, tumbuh s.d. 88dp/4 baris | `ChatInput.kt`, `ChatScreen.kt` | `.chat-input-*`, `handleInput`, `autoResizeTextarea` | test_extra |
| Saran horizontal; disabled bila `!canSend`; FIRST/COMPARE/SampleData | `ChatInput.kt`, `ChatViewModel.kt` | `renderSuggestions()`, `recalcSuggestions()` | test_flows, test_round3 |
| Kirim: trim/take 4000, keranjang diambil, bubble produk, langkah → streaming → jawaban | `ChatRepository.kt`, `ChatScreen.kt`, `SampleData.kt` | `liveSend()`, `startJobTimers()`, `sampleAnswer()`, `sampleAnswerTextOnly()` | test_flows |
| Coba lagi / Mulai ulang / retry dari error | `ChatViewModel.kt`, `ErrorMessages.kt` | `retryAsk()`, tombol `Coba lagi` / `Mulai ulang` | test_extra, test_round2 |
| Error key missing global (Pengaturan, Chat) & kegagalan kirim/preview/feedback/rating | `AppNavigation.kt`, `SiPastiClient.kt`, `ChatViewModel.kt` | `app.isKeyMissing`, `effectiveSendOutcome()`, `effectiveFeedbackOutcome()`, `effectiveRatingFail()` | test_round2 |
| Keranjang: siap/memuat/gagal/hilang/tanpa nama, hapus, muat ulang, ketik nama, harga Shopee tak tampil, `Barang dari link` | `BasketCards.kt`, `BasketItem.kt`, `BasketRepository.kt` | `renderBasketCards()`, `removeProduct()`, `reloadProduct()`, `basketName()` | test_flows, test_round3, screenshot |
| Batas tinggi keranjang `((maxHeight-300)/2).coerceIn(88,240)` | `ChatScreen.kt` | `chatLayoutMetrics()` | dihitung & dipakai `renderChatScreen` |
| Maks. 3 barang → notice; teks tanpa link → notice; Oke menutup (+ rating failure) | `ChatViewModel.kt`, `BasketRepository.kt` | `simulateShare()`, `dismissNotice()`, `renderMessageBox` | test_round3, test_flows |
| `isVeryShort < 300dp`: sembunyikan header/keranjang/saran, topInset 16 | `ChatScreen.kt` | `chatLayoutMetrics()` | dihitung |
| Rating jempol optimistis, toggle filled/outline, gagal kembali + notice | `AnswerView.kt`, `ChatRepository.kt` | `rateAnswer()`, `aria-pressed`, `isRatingFailed` | test_flows |
| Salin `plainText` + toast `"Jawaban disalin"` | `ChatRoute.kt`, `Markdown.kt` | `plainText()`, `copyText()`, `showToast()` | test_extra (clipboard exact) |
| Bagikan jawaban: `navigator.share` atau salin + toast; tanpa chooser palsu | kontrak | `shareAnswerText()` | test_flows (fallback) |
| Menu: Bagikan (bila ada jawaban), Sematkan/Lepas sematan, Ganti nama, Cara pakai, Kirim masukan, Hapus chat | `ChatScreen.kt` | `renderChatMenu()`, `pinCurrent()`, `openFeedbackDialog()` | test_flows |
| Dialog Cara pakai, Ganti nama (maks. 100, Simpan nonaktif jika kosong), Hapus chat ini?, Kirim masukan | `ChatDialogs.kt`, `ChatRepository.kt` | `renderDialogPanel()`, `renameCurrent()`, `deleteCurrentChat()`, `sendFeedbackNow()` | test_flows |
| Hapus chat → chat & riwayat terhapus, toast `"Chat dihapus"` | `ChatRepository.kt`, `ChatRoute.kt` | `deleteCurrentChat()`, `showToast()` | test_flows |
| Feedback: `Mengirim…`, error `"Belum terkirim. "`, draft dipertahankan, sukses → notice `"Masukan terkirim. Makasih, ya!"` | `ChatDialogs.kt`, `ChatViewModel.kt`, `ChatRoute.kt` | `sendFeedbackNow()`, `renderDialogPanel('feedback')`, `FEEDBACK_SENT_NOTICE` | test_flows |
| Chat baru reset chat/currentId, keranjang tetap, notice & draft feedback ViewModel dipertahankan | `ChatViewModel.kt`, `ChatRepository.kt` | `newChat()` | test_flows, inspeksi kode |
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
| `scrim` | `#01050E` 62% (`SharePanel` 50%) | dialog/scrim; Share 50% |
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
| Menu | masuk 120ms `cubic-bezier(0,0,0.2,1)`, scale 0.8→1, alpha 0→1 (sesuai `Menu.kt`); keluar instan (catatan) | `.fch-menu` |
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

## 4. Skeptical review (3 putaran)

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
  padding/urutan tombol diverifikasi; lebar & scrim tetap pendekatan (lihat penyimpangan).
- **MEDIUM** `OutlinedTextField` multiline: label kosong tidak berada di tengah, melainkan di
  `topPadding` (16dp); ukuran padding/textarea perlu agar total tinggi min 120/max 220 tanpa
  kehilangan area scroll. → aturan CSS `.is-multiline` label + padding 15/border 1, textarea
  118/218, `autoResizeFeedback` cap 218; diverifikasi screenshot dialog feedback error.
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

### Putaran 3 — regresi penuh setelah perbaikan

- Menjalankan ulang seluruh suite (`test_flows` 97, `test_extra` 34, `test_round2` 25,
  `test_round3` 11) dan render 97 state (`shoot_all`): **0 FAIL, 0 error console, 0 request
  non-lokal, 0 overflow**.
- Pemeriksaan ulang `node --check`, 32/32 ikon, 5/5 font, dan ruang lingkup diff.
- Tidak ada temuan **BLOCKER/HIGH/MEDIUM** tersisa. Temuan LOW/penyimpangan yang tersisa
  didokumentasikan di bagian 5 (sebagian besar keterbatasan platform web/pendekatan visual yang
  tidak dapat diverifikasi tanpa emulator).

**Verdict putaran 3:** APPROVE dengan catatan penyimpangan terdokumentasi; tidak ada
BLOCKER/HIGH/MEDIUM yang belum diperbaiki.

## 5. Penyimpangan / perkiraan yang diketahui

1. **Inset & chrome perangkat (perkiraan, belum divalidasi emulator):** status bar atas 52px
   dan gesture bawah 28px portrait (dari shell prototipe lama); landscape 32/20px. Tinggi
   aktual `WindowInsets.systemBars` pada emulator Pixel 6 dapat berbeda; sesuaikan variabel
   `--safe-top`/`--safe-bottom` (dan konstanta `safeInsets()` di JS) setelah screenshot
   emulator tersedia.
2. **Ukuran & scrim AlertDialog:** lebar `min(100%, 560px)` di dalam padding overlay 24px
   (portrait 363px; landscape maks. 560px) dan scrim `rgba(1,5,14,0.5)`. Compose memakai lebar
   default window platform (`DialogProperties.usePlatformDefaultWidth = true`) dan dim amount
   tema dialog; belum dicocokkan dengan screenshot emulator. Transisi keluar dialog instan
   (transisi masuk scale/fade 160ms).
3. **Posisi & transisi keluar DropdownMenu:** diposisikan `right: 8px`, `top: safeTop + 55px`
   di bawah pil menu; posisi clamp popup Android aktual bisa bergeser beberapa px. Transisi
   masuk 120ms/scale 0.8 sesuai `Menu.kt`; transisi keluar 75ms tidak dianimasikan (elemen
   langsung hilang saat state berubah).
4. **Animasi sumber, item pesan, tombol gulir, spinner, ripple, shadow:** pendekatan CSS dari
   parameter Compose (`animateFloatAsState` spring, `AnimatedVisibility`, `animateItem`,
   elevation Android). Nilai/shadow bisa sedikit berbeda dari render Skia.
5. **Preview komponen & dialog:** dirender di area konten ber-inset perangkat dan latar gelap
   (`#071021`), padahal `PreviewActivity`/Android Studio dapat menampilkan latar/inset berbeda.
6. **Tanpa keyboard Android:** sesuai kontrak tidak ada keyboard tiruan; `imePadding()` dan
   perubahan `isVeryShort`/tinggi keranjang saat keyboard terbuka tidak disimulasikan.
7. **State ViewModel panel Share vs MainActivity:** prototipe memakai satu state aplikasi
   in-memory; notice `ChatViewModel` (mis. notice Share) dapat terbawa setelah panel ditutup,
   sedangkan di Android ShareActivity dan MainActivity punya ViewModel terpisah dengan
   repository bersama.
8. **Tutup panel Share lewat Back browser:** langsung kembali ke layar sebelumnya tanpa animasi
   turun 300ms; Tutup/gestur/tap scrim memakai animasi 300ms.
9. **Toast `ChatRoute` fallback** `"Tidak ada aplikasi untuk membuka link ini."` dan chooser
   `"Bagikan jawaban"` tidak dapat/tidak disimulasikan di web; link membuka tab baru dan
   bagikan memakai `navigator.share`/salin + toast. Toast teks mengikuti `--font-scale` dan
   posisinya (`bottom: 96px`) adalah pendekatan posisi Toast Android.
10. **`retryAfterSeconds`** untuk simulasi 429 memakai nilai default klien Kotlin (60 detik).
11. **Timer detik WorkingView:** tidak ada, mengikuti `WorkingView.kt` (bukan `DESIGN.md`),
    sesuai jawaban lead.
12. **`isKeyMissing`** adalah flag global simulasi (tanpa `local.properties`); semua kegagalan
    jaringan/server lainnya deterministik lewat kontrol toolbar, bukan acak.
13. **Kedalaman dialog/field:** label multiline, padding, dan ukuran textarea mengikuti sumber
    Material3 1.3.1; posisi sub-pixel label mengambang dapat berbeda 1px.
14. **Font rendering & baris:** Figtree TTF sama persis, tetapi metrik baris/antialiasing CSS
    Chrome dapat berbeda tipis dari Compose/Skia; teks panjang dapat membungkus di kata yang
    sedikit berbeda.
15. **Status bar time** tetap `14.05`; waktu riwayat chat live memakai jam lokal nyata sesuai
    `timeText`, sehingga satu-satunya data non-konstan adalah waktu pembuatan chat live.
16. **Hover/focus keyboard** adalah tambahan web untuk aksesibilitas; ripple/state layer
    Compose didekati dengan overlay CSS.

## 6. Risiko sisa / belum terverifikasi

- Perbandingan pixel dengan screenshot emulator `preview-*` dan alur nyata belum dilakukan
  (lead akan menjalankannya). Prioritas penyesuaian bila berbeda: inset status/gesture, lebar &
  scrim dialog, posisi menu, tinggi panel Share vs `@Preview`, dan chrome landscape.
- Perilaku sentuh multi-jari/nested scroll panel Share di perangkat sentuh nyata tidak diuji
  (diuji dengan pointer mouse/Playwright).
- Rendering Firefox/Safari tidak dijamin pixel-match (target utama Chrome desktop).
- `navigator.share` tidak tersedia di Chromium headless sehingga jalur share asli tidak diuji
  otomatis; jalur fallback salin + toast diuji.
- Teks Toast sistem Android dan chooser share tidak dapat diverifikasi di web.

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
