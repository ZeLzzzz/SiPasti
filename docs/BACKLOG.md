# Backlog

Baru pertama kali di sini? Baca [`CONTRIBUTING.md`](../CONTRIBUTING.md) dulu.

## Siapa mengerjakan apa

| Orang | Bagian | Urutan |
|---|---|---|
| **Zaki** | Layar penjelasan Share (selesai), cek semua layar di HP, perbaikan terakhir, gladi | T-011 |
| **Adit** | Tema, lalu desain chat | T-002, T-015, T-014, T-016 (semuanya di [PR #4](https://github.com/ZeLzzzz/SiPasti/pull/4)) |
| **Hazel** | Kunci API, review dan merge PR, tes di HP, APK release, perbaikan logika, desain Pengaturan dan Beranda | T-017 → T-018 → T-012, T-013 → T-010 |
| **Sabri** | Desain, tanpa coding: logo dan ikon (SVG) untuk Adit, cek screenshot di tiap PR, teks layar, video | Cek screenshot PR, lalu video |

Mau bertukar ticket? Bilang ke Hazel dulu.

## Jadwal

| Hari | Zaki | Adit | Hazel | Sabri | Selesai kalau |
|---|---|---|---|---|---|
| Sel 29 Des | Pasang Android Studio, buka project, lihat Preview, T-011 | T-002, T-014, T-015, T-016 di PR #4 | Bagikan kunci API, review PR #4 bersama T-018, lanjut T-017 | Cek screenshot PR #4 | Preview terbuka di laptop Zaki, PR #4 dan T-018 di `main` |
| Rab 30 Des | — | — | T-012, T-013, T-017 selesai | Cek screenshot PR | Dua barang dari Tokopedia bisa dibandingkan di HP |
| Kam 31 Des (setengah hari) | — | — | Review | Cek screenshot PR | T-011 dan T-012 di `main` |
| Jum 1 Jan | Libur | Libur | Libur | Libur | — |
| Sab 2 Jan | — | — | Review, video kasar alur utama | Cek screenshot dan teks layar | **Titik cek: semua ticket desain di `main`** |
| Min 3 Jan | Cek semua layar di HP, betulkan yang terpotong | Sama | Review | Cek semua layar, siapkan video | Semua layar sudah dicek di HP |
| Sen 4 Jan | Perbaikan terakhir | Perbaikan terakhir | Bangun APK release pertama | Cek semua layar | **Fitur dibekukan pukul 20.00** |
| Sel 5 Jan | Gladi | Gladi | T-010 | Video | APK, gladi, dan video beres |
| Rab 6 Jan | Cadangan waktu | Cadangan waktu | Pengumpulan | Cadangan waktu | Terkumpul |

**Kalau telat:** aplikasinya sudah jalan, jadi tidak ada fitur yang hilang. Layar yang belum selesai saat pembekuan ikut rilis dengan warna dan font dari T-002. Yang dilepas duluan: T-012, lalu T-013, lalu T-011. PR #4 dan T-018 jangan sampai telat, karena T-013 baru bisa dimulai sesudah keduanya di `main`.

## Ticket

Status hanya dicatat di tabel ini, dan **hanya Hazel yang mengubahnya**, waktu me-merge PR. File di `ui/` ada di `app/src/main/java/com/satriabajaringan/sipasti/ui/`, dan `res/` ada di `app/src/main/res/`.

### Desain

Rinciannya di [F-005](specs/F-005-desain-layar/spec.md). Tidak ada dua ticket yang memakai file yang sama.

| ID | Yang didesain | Siapa | File | Branch | Status |
|---|---|---|---|---|---|
| T-002 | Warna, font, dan logo | Adit | `ui/theme/*`, `res/font/*`, `res/drawable/*`, `res/mipmap-anydpi-v26/*`, `res/values/colors.xml`, `res/values/themes.xml`, `res/values-night/themes.xml`, `licenses/Figtree-OFL.txt` | `style/t-002-theme` | done |
| T-011 | Layar penjelasan Share | Zaki | `ui/onboarding/OnboardingScreen.kt` | `style/t-011-onboarding` | done |
| T-012 | Pengaturan | Hazel | `ui/settings/SettingsScreen.kt` | `style/t-012-t-013-settings-home` | done |
| T-013 | Beranda dan baris atas | Hazel | `ui/home/HomeScreen.kt`, `ui/components/TopBar.kt` | `style/t-012-t-013-settings-home` | done |
| T-014 | Pertanyaan dan jawaban | Adit | `ui/chat/QuestionView.kt`, `ui/chat/AnswerView.kt`, `ui/chat/WorkingView.kt`, `ui/components/MarkdownText.kt` | `style/t-014-messages` | done |
| T-015 | Kartu barang | Adit | `ui/chat/BasketCards.kt`, `ui/components/ProductCardView.kt`, `ui/components/ProductImage.kt` | `style/t-015-product-cards` | done |
| T-016 | Panel Share, susunan chat, dan kolom ketik | Adit | `ui/share/SharePanel.kt`, `ui/chat/ChatScreen.kt`, `ui/chat/ChatInput.kt`, `ui/components/MessageBox.kt` | `style/t-016-chat-layout` | done |
| T-021 | [Kartu pengajuan dan Pantauan harga](specs/F-006-pantau-harga/spec.md) | belum dibagi | `ui/chat/WatchProposalCard.kt`, `ui/home/WatchList.kt` | `style/t-021-price-watch` | draft |
| T-024 | [Kartu dan judul chat saat layar sempit](specs/F-005-desain-layar/spec.md) | belum dibagi | `ui/chat/ChatScreen.kt`, `ui/chat/BasketCards.kt` | `style/t-024-narrow-chat` | draft |

### Aplikasi dan rilis

| ID | Judul | Siapa | Bergantung pada | Branch | Status |
|---|---|---|---|---|---|
| T-001 | [Aplikasi lengkap dengan tampilan polos](specs/F-001-aplikasi-dasar/spec.md) | Hazel | — | [PR #2](https://github.com/ZeLzzzz/SiPasti/pull/2) | done |
| T-017 | [Alur utama jalan di HP dengan toko asli](specs/F-004-rilis-demo/spec.md) | Hazel | T-001 | `test/t-017-real-phone` | in-progress |
| T-018 | [Tombol di chat berfungsi](specs/F-005-desain-layar/spec.md) | Hazel | T-014, T-016 | `feat/t-018-chat-actions` | done |
| T-019 | [Pantau harga: server](specs/F-006-pantau-harga/spec.md) | Hazel | — | `feat/t-019-price-watch-server` | done |
| T-020 | [Pantau harga: aplikasi](specs/F-006-pantau-harga/spec.md) | Hazel | kontrak di F-006 | `feat/t-020-price-watch-app` | done |
| T-022 | [Perbaikan server dari tes HP](specs/F-004-rilis-demo/spec.md) | Hazel | T-017 | `fix/t-022-phone-test-server` | done |
| T-023 | [Perbaikan aplikasi dari tes HP](specs/F-004-rilis-demo/spec.md) | Hazel | T-017, T-020 | `fix/t-023-phone-test-app` | done |
| T-025 | [Batas pertanyaan harian](specs/F-004-rilis-demo/spec.md) | Hazel | T-019, T-020 | `feat/t-025-daily-limit` | done |
| T-026 | [Chat baru yang langsung terlihat](specs/F-001-aplikasi-dasar/spec.md) | Hazel | T-013, T-016, T-018 | `feat/t-026-new-chat` | done |
| T-027 | [Panel Share bisa dibuka penuh di aplikasi](specs/F-001-aplikasi-dasar/spec.md) | Hazel | T-001, T-016, T-026 | `feat/t-027-open-in-app` | in-progress |
| T-010 | [APK release, gladi, dan video cadangan](specs/F-004-rilis-demo/spec.md) | Hazel, dibantu semua | semua ticket di atas | `build/t-010-release-demo` | in-progress |

### Berkas lomba

Ketentuannya di [PRD, bagian "Syarat lomba"](PRD.md#syarat-lomba). Nama berkas mengikuti guidebook: `SoftDev_Nama Tim_Nama Ketua Tim_…`.

| Berkas | Status |
|---|---|
| Proposal teknis | belum |
| Poster | belum |
| Video demonstrasi | belum direkam, naskahnya disimpan tim di luar repo |
| README sembilan bagian dan lisensi | selesai |
| Surat Pernyataan Orisinalitas | belum |
| APK di GitHub Release | belum |

## Ide

| Urutan | Ide | Dicatat | Catatan |
|---|---|---|---|
| 1 | Foto (label, kemasan) sebagai pertanyaan | 2026-12-27 | D-004: paling akhir atau tidak sama sekali |
| 2 | Link yang ditempel di kolom chat jadi kartu | 2026-12-27 | Tanpa ini pun link di dalam pesan tetap dibuka server |
| 3 | Login Google dan riwayat tersinkron | 2026-12-29 | Sesudah lomba. Tanda tangan APK beda di tiap laptop, jadi login Google harus didaftarkan satu per satu, dan langkah login muncul sebelum alur utama demo |
| 4 | Link afiliasi di barang yang direkomendasikan SiPasti | 2026-12-31 | Sesudah lomba, Shopee dulu. Sebelum menulis kode, tanyakan [aturannya](https://help.shopee.co.id/portal/4/article/71217) soal link ke toko online lain dan pengambilan data otomatis; akunnya atas nama satu orang. API afiliasinya juga memberi harga barang. Link otomatis Tokopedia [butuh perusahaan](https://partner.tiktokshop.com/docv2/page/tts-affiliate-creator-collaboration-developer-onboarding-termination-rules) yang terdaftar minimal setahun. Syarat: AI tidak tahu soal komisi, kartu menyebutkannya, dan link yang di-Share user tidak diubah |
