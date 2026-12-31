# SiPasti · Prototipe UI 1:1 dengan aplikasi Android

Prototipe web statis (HTML + CSS + JavaScript vanilla) yang meniru tampilan dan perilaku
aplikasi Android SiPasti dari kode Kotlin/Compose di `main`.

- **Sumber kebenaran:** kode Compose di `origin/main` commit **`2c640d9`**
  (`2c640d9a909571fd1bfe0feda418efccf365a62a`, "style: design the home and settings screens (#8)").
  Bila `docs/design/DESIGN.md` atau prototipe lama berbeda dengan Kotlin, Kotlin yang dipakai.
- **Tanpa build step, tanpa npm, tanpa dependency, tanpa request jaringan saat dimuat.**
- **Selalu tema gelap** (`Color.kt` / `Theme.kt`). Font: Figtree TTF yang disalin persis dari
  `app/src/main/res/font/`. Ikon: SVG hasil konversi 1:1 dari `app/src/main/res/drawable/*.xml`.
- **Kontrol prototipe (toolbar) berada di luar layar HP** dan jelas sebagai tooling. Di dalam
  layar aplikasi tidak ada kontrol dev/banner tambahan.

## Cara menjalankan

Dari folder prototipe ini:

```sh
python3 -m http.server 4173 --bind 127.0.0.1
```

Lalu buka `http://127.0.0.1:4173/` di desktop Chrome (target utama). Tanpa hash, aplikasi mulai
dari onboarding sebagai sesi live (animasi masuk diputar). Dengan hash, state galeri tampil
sebagai state akhir yang tenang (settled) untuk screenshot.

## Isi folder

| File | Isi |
|---|---|
| `index.html` | Kerangka halaman + shell HP Android + slot toolbar |
| `assets/app.css` | Token warna/tipografi/bentuk, CSS shell HP, seluruh komponen Kotlin, animasi |
| `assets/app.js` | Data `SampleData.kt`, parser Markdown/format, state machine, router hash, render, event, simulasi |
| `assets/fonts/figtree_*.ttf` | Salinan persis 5 file TTF dari `app/src/main/res/font/` |
| `assets/icons/ic_*.svg` | Konversi 1:1 dari 32 file `app/src/main/res/drawable/*.xml` |
| `README.md` | Dokumen ini |
| `VERIFICATION.md` | Matriks audit 1:1, bukti verifikasi, daftar penyimpangan yang jujur |

## Ringkasan kontrak yang diimplementasikan

- **Semua 51 `@Preview`** di `ui/` direproduksi (termasuk `fontScale = 2f`, landscape 740×360,
  SharePanel 411×891 dan 891×411, preview komponen dan dialog), ditambah state runtime dari
  `ChatUiState`, `HomeUiState`, `SettingsUiState`, `FeedbackUiState`, `BasketItem`, notice,
  menu, dialog, toast, sumber, dan error.
- **Data & teks** memakai `SampleData.kt` apa adanya (produk, harga, rating, markdown, saran,
  langkah, pertanyaan, jawaban, riwayat `PreviewHistory`, error). Tidak ada percakapan, produk,
  foto, atau data karangan. Karena `SampleData` tidak punya `imageUrl`, semua foto produk
  memakai fallback `ic_tag` seperti `ProductImage.kt`.
- **Interaksi**: alur klik penuh dengan state machine in-memory deterministik tanpa jaringan/API.
  Aturan UI dari ViewModel ditiru: onboarding → Home/Pengaturan, tombol Home tiga label,
  riwayat dibuka/disematkan/diganti nama/dihapus, chat baru, kirim/saran, langkah kerja,
  streaming, jawaban, error + coba lagi, kunci API hilang, keranjang (siap/memuat/gagal/hilang/
  tanpa nama, hapus, muat ulang, ketik nama, batas tinggi, maks. 3), jempol (optimistis, gagal
  dikembalikan + notice), salin (`plainText` Kotlin), bagikan (`navigator.share` atau salin +
  toast), menu kondisional, dialog (Cara pakai, Ganti nama maks. 100, Hapus chat, Kirim masukan
  maks. 2000, `Mengirim…`, prefix `"Belum terkirim. "`, draft dipertahankan saat gagal, notice
  sukses), toast Android, sources buka/tutup, tombol gulir ke pesan terbaru, link eksternal buka
  tab baru.
- **Panel Share**: backdrop netral gelap + scrim 50% (`scrim` alpha 0.5), tinggi panel mengikuti
  `SharePanel.kt` (90% ruang di bawah status bar, atau penuh bila tinggi viewport < 600dp), sudut
  atas 28dp, pegangan 32×4dp, border 1dp `outlineVariant` digambar overlay `::after` di atas
  konten pada keempat sisi (kiri/kanan/atas/bawah, radius atas 28dp, sudut bawah persegi).
  Buka/tutup 300ms tween; bisa digeser, diketuk di scrim/pegangan, tombol Tutup, atau Back
  browser.
- **Shell HP**: markup/CSS handset dari prototipe lama dipakai ulang (frame, tombol samping,
  punch-hole, status bar transparan ikon terang, gesture bar, scaling pada viewport pendek,
  collapse penuh di viewport < 480px). Insets mengikuti screenshot emulator API 35: portrait
  atas 49px / bawah 24px; landscape 24px / 24px. Konten aplikasi di-inset seperti Compose
  edge-to-edge; komponen & dialog `@Preview` dirender penuh mulai y=0 di belakang chrome.
- **Motion**: animasi masuk onboarding bertahap (header 0–300ms, tombol 300–600ms, langkah
  800/1650/2500ms, 300ms, easing `cubic-bezier(0.2, 0, 0, 1)`; logo pulse/tilt 2800–3170ms),
  panel Share 300ms, pesan masuk (`animateItem`), tombol gulir fade+scale, sumber buka + chevron
  berputar, transisi masuk dialog/menu, spinner, streaming teks, ripple/tekan. Menghormati
  `prefers-reduced-motion: reduce`.
- **Aksesibilitas**: tombol semantik, `aria-label`/`contentDescription` berbahasa Indonesia
  sesuai Kotlin, `aria-pressed` pada jempol, focus-visible, ikon terisi untuk status terpilih
  (bukan warna saja), target sentuh 48dp.

## Toolbar (tooling di luar HP)

- **Tampilan**: `Font 200%` (hanya mengalikan ukuran & tinggi baris sp = `fontScale = 2f`;
  dp/ikon tetap), `Landscape` (dimensi persis: Onboarding/Home/Pengaturan 740×360, SharePanel
  891×411; chat/komponen/dialog 891×411 mengikuti aturan responsif Compose), dan
  `Reset & putar ulang` (kembali ke state saat ini pada 100% portrait, memuat ulang state
  kanonik, dan memutar ulang animasi masuk Onboarding/Share).
- **Simulasi server (deterministik, tanpa jaringan)**:
  - Hasil kirim berikutnya: sukses, koneksi terputus, jawaban kelamaan, server error, obrolan
    kedaluwarsa (`Mulai ulang`), kebanyakan pertanyaan (60 detik), server gangguan, kunci API
    salah/kosong, pertanyaan terputus di tengah.
  - Bentuk jawaban sukses berikutnya: otomatis (produk → lengkap, tanpa produk → teks saja),
    lengkap, teks saja (`answerTextOnly`), sumber saja (tanpa kartu).
  - Hasil jempol berikutnya: berhasil / gagal.
  - Hasil kirim masukan berikutnya: berhasil / gagal (koneksi, terlalu sering, kelamaan, server
    gangguan, server error).
  - Hasil muat ulang preview: siap (earphone), gagal, hilang, tanpa nama, tetap memuat.
- **Simulasi Share (Android share sheet → ShareActivity)**: pilih barang `SampleData`
  (siap Moondrop/Handsfree/Shopee, memuat, gagal, hilang, tanpa nama, atau teks tanpa link),
  lalu `Share barang ini`. Bisa juga `Buka panel Share` tanpa menambah barang. Share saat panel
  masih terbuka (barang kedua/ketiga/keempat) didukung seperti `onNewIntent`.
- **Daftar state & deep link**: 97 tombol state di toolbar (96 hash unik; `#/chat/error` muncul
  di grup preview dan runtime). Klik memuat state kanonik (settled). Semua hash juga bisa
  dibuka langsung lewat address bar. Browser Back/Forward mengikuti riwayat hash.
- **Pemilih state tidak muncul di dalam layar HP**; di viewport < 900px toolbar menjadi panel
  geser yang dibuka lewat tombol `Kontrol prototipe` di luar layar.

## Skema deep link

- Suffix opsional untuk semua layar kecuali Share: `/font200` dan `/landscape` (boleh keduanya,
  urutan bebas di akhir). Contoh: `#/home/history/font200/landscape`.
- Share memakai segmen orientasi: `#/share/<portrait|landscape>/<state-chat>[/<overlay>][/font200]`.
  Default: `#/share/portrait` → `two-cards`; `#/share/landscape` → `answer`.
- Overlay chat yang bisa ditempel di belakang state chat mana pun:
  `menu`, `menu-pinned`, `sources-open`, `rating-down`, `rating-none`, `notice-full`,
  `notice-no-link`, `notice-rating-failed`, `notice-feedback-sent`, `help`, `rename`, `delete`,
  `feedback`, `feedback-sending`, `feedback-error`, `toast-copied`, `toast-deleted`.
  Contoh: `#/share/portrait/answer/menu`, `#/chat/error/help`.
- State chat dasar: `empty`, `loading`, `two-cards`, `working`, `working-empty`, `streaming`,
  `answer`, `answer-sources-only`, `answer-rating-down`, `answer-rating-none`, `error`,
  `error-session`, `error-too-many`, `error-storage`, `error-too-slow`, `error-wrong-key`,
  `error-missing-key`, `error-server`, `error-interrupted`, `key-missing`, `basket-failed`,
  `basket-gone`, `basket-nameless`, `basket-problem`.
- State komponen besar: `basket-ready-single` (1 kartu; preview `fontScale = 2f`) dan
  `chat-input-largefont` (2 anak tanpa jarak; preview `fontScale = 2f`).

Daftar lengkap seluruh state yang tercantum di toolbar:

### Onboarding (3 preview + runtime)

| Deep link | State |
|---|---|
| `#/onboarding` | Onboarding · Default |
| `#/onboarding/font200` | Onboarding · Font 200% |
| `#/onboarding/landscape` | Onboarding · Landscape 740×360 |
| `#/onboarding/from-settings` | Onboarding · dari Pengaturan |
| `#/onboarding/from-settings/font200` | Onboarding · dari Pengaturan · Font 200% |

### Home (5 preview + runtime)

| Deep link | State |
|---|---|
| `#/home/empty` | Home · Kosong (empty) |
| `#/home/empty/font200` | Home · Kosong · Font 200% |
| `#/home/history` | Home · History (PreviewHistory) |
| `#/home/history/font200` | Home · History · Font 200% |
| `#/home/history/landscape` | Home · History · Landscape 740×360 |
| `#/home/sample` | Home · SampleData.home (2 baris) |
| `#/home/history/no-open` | Home · History tanpa chat terbuka |
| `#/home/waiting/1` | Home · Lanjut tanya 1 barang |
| `#/home/waiting/2` | Home · Lanjut tanya 2 barang |
| `#/home/waiting/3` | Home · Lanjut tanya 3 barang |

### Pengaturan (4 preview)

| Deep link | State |
|---|---|
| `#/settings` | Pengaturan · Default |
| `#/settings/key-missing` | Pengaturan · Kunci API belum diisi |
| `#/settings/key-missing/font200` | Pengaturan · Font 200% (kunci hilang) |
| `#/settings/landscape` | Pengaturan · Landscape 740×360 |

### ChatScreen (9 preview)

| Deep link | State |
|---|---|
| `#/chat/empty` | Chat · Kosong |
| `#/chat/empty/font200` | Chat · Kosong · Font 200% |
| `#/chat/loading` | Chat · Kartu dimuat |
| `#/chat/two-cards` | Chat · Dua kartu |
| `#/chat/working` | Chat · Sedang bekerja |
| `#/chat/streaming` | Chat · Menulis jawaban |
| `#/chat/answer` | Chat · Jawaban |
| `#/chat/error` | Chat · Gagal |
| `#/chat/key-missing` | Chat · Kunci API belum diisi |

### SharePanel (2 preview)

| Deep link | State |
|---|---|
| `#/share/portrait/two-cards` | SharePanel · Portrait 411×891 (chatTwoCards) |
| `#/share/landscape/answer` | SharePanel · Landscape 891×411 (chatAnswer) |
| `#/share/portrait/answer` | SharePanel · Portrait · Jawaban |
| `#/share/portrait/working` | SharePanel · Portrait · Sedang bekerja |
| `#/share/portrait/error` | SharePanel · Portrait · Gagal |
| `#/share/portrait/empty` | SharePanel · Portrait · Kosong |

### Chat runtime: basket, notice, rating, menu, dialog, toast, error

| Deep link | State |
|---|---|
| `#/chat/working-empty` | Chat · Sedang bekerja (belum ada langkah) |
| `#/chat/answer-sources-only` | Chat · Jawaban sumber saja (tanpa kartu) |
| `#/chat/basket-failed` | Chat · Kartu gagal |
| `#/chat/basket-gone` | Chat · Kartu hilang |
| `#/chat/basket-nameless` | Chat · Kartu tanpa nama |
| `#/chat/basket-problem` | Chat · Tiga kartu bermasalah |
| `#/chat/error` | Chat · Error: koneksi terputus |
| `#/chat/error-session` | Chat · Error: obrolan kedaluwarsa |
| `#/chat/error-too-many` | Chat · Error: kebanyakan pertanyaan |
| `#/chat/error-storage` | Chat · Error: server gangguan |
| `#/chat/error-too-slow` | Chat · Error: jawaban kelamaan |
| `#/chat/error-wrong-key` | Chat · Error: kunci API salah |
| `#/chat/error-missing-key` | Chat · Error: kunci API kosong |
| `#/chat/error-server` | Chat · Error: server error |
| `#/chat/error-interrupted` | Chat · Error: terputus di tengah |
| `#/chat/empty/menu` | Chat · Menu di chat kosong |
| `#/chat/answer/menu` | Chat · Menu (ada jawaban) |
| `#/chat/answer/menu-pinned` | Chat · Menu (disematkan → Lepas sematan) |
| `#/chat/error/menu` | Chat · Menu (sudah bertanya, belum dijawab) |
| `#/chat/answer/sources-open` | Chat · Sumber terbuka |
| `#/chat/answer/rating-down` | Chat · Jempol bawah |
| `#/chat/answer/rating-none` | Chat · Belum dinilai |
| `#/chat/answer/notice-full` | Chat · Notice penuh (maks. 3) |
| `#/chat/empty/notice-no-link` | Chat · Notice tanpa link |
| `#/chat/answer/notice-rating-failed` | Chat · Notice penilaian gagal |
| `#/chat/answer/notice-feedback-sent` | Chat · Notice masukan terkirim |
| `#/chat/answer/help` | Chat · Dialog Cara pakai |
| `#/chat/empty/help` | Chat · Dialog Cara pakai (chat kosong) |
| `#/chat/answer/rename` | Chat · Dialog Ganti nama |
| `#/chat/answer/delete` | Chat · Dialog Hapus chat |
| `#/chat/answer/feedback` | Chat · Dialog Kirim masukan |
| `#/chat/answer/feedback-sending` | Chat · Kirim masukan (Mengirim…) |
| `#/chat/answer/feedback-error` | Chat · Kirim masukan gagal |
| `#/chat/answer/toast-copied` | Chat · Toast "Jawaban disalin" |
| `#/chat/empty/toast-deleted` | Chat · Toast "Chat dihapus" |

### Komponen: preview @Preview (24 preview)

| Deep link | State |
|---|---|
| `#/component/markdown` | MarkdownText |
| `#/component/messagebox-error` | MessageBox · Error + Coba lagi |
| `#/component/messagebox-error/font200` | MessageBox · Error · Font 200% |
| `#/component/messagebox-notice` | MessageBox · Notice + Oke |
| `#/component/product-card` | ProductCardView · Earphone |
| `#/component/product-card/font200` | ProductCardView · Font 200% |
| `#/component/product-card-no-price` | ProductCardView · Tanpa harga (Shopee) |
| `#/component/product-image` | ProductImage (ic_tag fallback) |
| `#/component/topbar` | TopBar (2 sampel) |
| `#/component/topbar/font200` | TopBar · Font 200% |
| `#/component/question` | QuestionView |
| `#/component/question/font200` | QuestionView · Font 200% |
| `#/component/answer` | AnswerView · Lengkap |
| `#/component/answer-text-only` | AnswerView · Teks saja |
| `#/component/answer-text-only/font200` | AnswerView · Teks saja · Font 200% |
| `#/component/working-steps` | WorkingView · Langkah |
| `#/component/working-steps/font200` | WorkingView · Langkah · Font 200% |
| `#/component/working-writing` | WorkingView · Menulis |
| `#/component/basket-ready` | BasketCards · Siap (2 kartu) |
| `#/component/basket-ready-single/font200` | BasketCards · Font 200% (1 kartu) |
| `#/component/basket-loading` | BasketCards · Memuat |
| `#/component/basket-problem` | BasketCards · Bermasalah |
| `#/component/chat-input` | ChatInput + Suggestions |
| `#/component/chat-input-largefont/font200` | ChatInput + Suggestions · Font 200% |

### Dialog preview @Preview (4 preview)

| Deep link | State |
|---|---|
| `#/dialog/help` | HelpDialog |
| `#/dialog/rename` | RenameDialog |
| `#/dialog/delete` | DeleteDialog |
| `#/dialog/feedback-error` | FeedbackDialog (error) |

## Catatan browser & tooling

- Target utama: desktop Chrome. Firefox modern juga didukung (mask SVG, `matchAll`, dsb.).
  Safari/Firefox tidak dijamin pixel-match.
- `1dp = 1 CSS px` pada zoom 100%. Viewport aplikasi portrait 411×891 CSS px; landscape persis
  sesuai preview. Di viewport < 480px shell HP penuh viewport; toolbar jadi panel geser.
- Hash history: navigasi layar mendorong entry history; perubahan overlay/isi layar memakai
  `replaceState` dengan hash yang bisa dibagikan; Back/Forward browser memulihkan layar dan
  menyatukan data aplikasi bersama (repository in-memory) seperti ShareActivity/MainActivity.
  Browser Back saat dialog/menu/feedback terbuka menutup popup terlebih dahulu dan tetap di
  layar saat ini (hash ikut bersih); Back berikutnya baru pindah layar / menutup panel Share.
  Batal, klik scrim, Escape, dan Back sama-sama menutup dialog lalu me-render ulang layar.
  Saat membuka Share dari Main, state lokal `ChatRoute`/`ChatScreen` Main (input, dialog, menu,
  rename, `feedbackText`, sources) beserta `notice`/`feedback` ViewModel di-snapshot dan Share
  mendapat state lokal/ViewModel baru; saat kembali ke Main snapshot lokal dan ViewModel itu
  dipulihkan (termasuk dialog/menu/sumber yang masih terbuka dan draft input). Saat meninggalkan
  Chat ke Home, state lokal di-reset karena `AppNavigation` melepas `ChatRoute`;
  `isRatingFailed` tetap dibagi lewat repository seperti `ChatState` di Kotlin.
- Tidak ada `fetch`/XHR/gambar remote/font remote. Satu-satunya aktivitas jaringan adalah tab baru
  saat pengguna mengeklik link produk/markdown/sumber (URL `SampleData`).
- `navigator.share` dipakai bila tersedia; jika tidak, jawaban disalin ke clipboard dan toast
  `"Jawaban disalin"` muncul. Tidak ada chooser share Android tiruan.
- Clipboard memakai `navigator.clipboard` dengan fallback `execCommand`; teks yang disalin
  memakai algoritma `plainText` Kotlin (termasuk baris kosong dipertahankan seperti
  `String.lines().joinToString("\n")`).
- Jam status bar device chrome tetap `14.05` (dekorasi shell, bukan UI aplikasi). Waktu riwayat
  chat live memakai waktu lokal nyata dengan format Kotlin `d MMM, HH.mm` locale `id-ID`.
- `prefers-reduced-motion: reduce`: animasi/transisi instan; animasi masuk Onboarding/Share
  dilewati; galeri deep link selalu settled; tombol Reset memutar ulang animasi (kecuali reduced
  motion).
- Toolbar hanya untuk pengujian/prototipe; tidak ada kontrol tooling di dalam layar aplikasi.

## Penyimpangan / perkiraan yang diketahui

Daftar lengkap ada di [`VERIFICATION.md`](VERIFICATION.md#5-penyimpangan--perkiraan-yang-diketahui).
Ringkasnya:

1. **Chrome perangkat** (jam `14.05`, ikon status, punch-hole, gesture bar) adalah dekorasi
   shell CSS; inset 49/24 portrait dan 24/24 landscape sudah dicocokkan dengan screenshot
   emulator API 35, tetapi bukan render SystemUI Android.
2. **Metrik teks**: Compose memangkas half-leading baris pertama/terakhir
   (`tinggi = 1.2em + (baris - 1) × lineHeight`). Prototipe memakai
   `text-box-trim: trim-both; text-box-edge: text` dan membungkus teks `cl-2` dalam blok
   dalam. Pembulatan piksel Compose pada density 2.625 px/dp membuat kartu panjang berbeda
   ~0.6–1.5dp per kartu (akumulasi ~3dp di kartu ketiga AnswerView). Textarea multiline
   (feedback) pada font 200% memakai pendekatan leading karena textarea CSS tidak ikut
   `text-box-trim`.
3. **Artefak screenshot PreviewActivity**: sebagian besar file `preview-*LargeFontPreview`
   dan `preview-*LandscapePreview` di emulator identik byte-per-byte dengan preview default
   karena `PreviewActivity` mengabaikan metadata `fontScale`/`widthDp`/`heightDp`. Screenshot
   alur dengan `font_scale=2.0` memakai penskalaan non-linear Android 15. Prototipe mengikuti
   kontrak: font 200% = linear 2× seperti Compose `fontScale = 2f`, dan landscape persis
   ukuran preview (740×360, 891×411).
4. **Dialog**: lebar 320px, tinggi panel 263.6/221.3/197.3/372.2dp (help/rename/delete/
   feedback error) sesuai emulator, dipusatkan di antara inset status/navigation seperti
   window Dialog Compose, scrim hitam 60%. Chromium membulatkan piksel sudut scrim ke
   `(2,6,13)` sedangkan Android `(3,6,13)`; transisi keluar dialog instan (masuk 160ms).
5. **Preview komponen & dialog** kini penuh mulai y=0 di belakang chrome perangkat dan
   berlatar `#071021`; status bar sistem Android didekati dengan chrome shell.
6. **Menu**: posisi `top: safeTop + 55px`, `right: 16px`, item `bodyMedium` 48dp, lebar
   intrinsik ~2px lebih sempit dari emulator (156.6 vs 158.9dp). Material3 1.3.1
   menganimasikan skala masuk 120ms (`LinearOutSlowInEasing`) dan alpha masuk 30ms, keluar
   skala ~74ms+1ms dan alpha 75ms; prototipe menganimasikan skala+alpha bersama 120ms dan
   keluar instan (didokumentasikan).
7. **Panel Share**: backdrop netral `#071021` + scrim 50% (sudut preview emulator cocok
   `(4,11,23)`), tanpa halaman Tokopedia/Shopee palsu. `preview-SharePanelLandscapePreview`
   emulator sebenarnya portrait karena metadata diabaikan; route landscape prototipe tetap
   891×411.
8. Animasi CSS (sumber, tombol gulir, item pesan, spinner, shadow elevasi, ripple) adalah
   pendekatan; tanpa keyboard Android tiruan; tutup panel Share lewat Back/gestur langsung
   tanpa menunggu animasi (kecuali tombol/pegangan yang memutar 300ms); fallback Toast/chooser
   Android tidak disimulasikan; `retryAfterSeconds` 60 detik; `WorkingView` tanpa timer detik
   sesuai Kotlin. `notice`/`feedback` ViewModel sudah dipisah Main vs Share; state lokal
   `ChatRoute`/`ChatScreen` Main di-snapshot saat membuka Share dan dipulihkan saat kembali
   (Share sendiri selalu mulai fresh), dan `isRatingFailed` tetap dibagi bersama karena di
   Kotlin berada di `ChatState` repository. Jika feedback Main sedang dalam status
   `isSending` saat Share dibuka lewat toolbar, prototipe menormalkan `isSending` Main menjadi
   `false` (timer tunggal) lalu memulihkan draft/teks saat kembali.

## Verifikasi

Lihat [`VERIFICATION.md`](VERIFICATION.md) untuk matriks audit 1:1 lengkap, hasil perintah
verifikasi, dan status review skeptis (putaran visual, review independen, dan verifikasi lead).
