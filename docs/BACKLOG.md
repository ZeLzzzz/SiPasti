# Backlog

Baru pertama kali di sini? Baca [`README.md`](../README.md) dulu.

## Siapa mengerjakan apa

| Orang | Bagian | Urutan |
|---|---|---|
| **Hazel** | Pantau harga, perbaikan dari tes HP, APK di GitHub Release, review dan merge PR, unggah semua berkas | T-019, T-020 → T-022, T-023 → T-010 |
| **Adit** *(usulan)* | Desain kartu persetujuan dan Pantauan harga, lalu kartu dan judul chat saat layar sempit | T-021 → T-024 |
| **Zaki** *(usulan)* | Proposal teknis, dan cek semua layar di HP | Proposal → cek di HP 3 Januari |
| **Sabri** *(usulan)* | Poster dan video demonstrasi, tanpa coding | Poster → video 5 Januari |

Semua yang ikut presentasi harus bisa menjelaskan kodenya di final, jadi sisihkan waktu untuk membacanya.

Mau bertukar ticket? Bilang ke Hazel dulu.

## Jadwal

| Hari | Zaki | Adit | Hazel | Sabri | Selesai kalau |
|---|---|---|---|---|---|
| Jum 1 Jan | Libur | Libur | T-019 dan T-020 mulai | Libur | — |
| Sab 2 Jan | Draf proposal: masalah, solusi, dampak | T-021 | T-019, T-020, T-022, dan T-023 digabung | Draf poster | Pantau harga jalan di HP asli |
| Min 3 Jan | Cek semua layar di HP | T-021 selesai, lalu T-024 | Bagian teknis proposal, README | Poster | Semua layar sudah dicek di HP |
| Sen 4 Jan | Proposal selesai | Perbaikan terakhir | Perbaikan terakhir | Latihan rekam video | **Fitur dibekukan pukul 20.00** |
| Sel 5 Jan | Periksa semua berkas | Periksa semua berkas | T-010, surat orisinalitas | Video dari APK rilis | Semua berkas siap |
| Rab 6 Jan | Cadangan waktu | Cadangan waktu | Unggah sebelum pukul 12.00 | Cadangan waktu | **Terkumpul. Dashboard tutup pukul 23.59** |

Jadwal ini *(usulan)*, menunggu pembagian tugas disetujui.

**Kalau telat:** yang dilepas duluan T-024, lalu T-021; kartunya tetap jalan dengan komponen yang sudah ada. T-019 dan T-020 jangan sampai lepas, karena tanpa persetujuan user karyanya tidak memenuhi syarat lomba.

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
| T-021 | [Kartu pengajuan dan Pantauan harga](specs/F-006-pantau-harga/spec.md) | Adit *(usulan)* | `ui/chat/WatchProposalCard.kt`, `ui/home/WatchList.kt` | `style/t-021-price-watch` | draft |
| T-024 | [Kartu dan judul chat saat layar sempit](specs/F-005-desain-layar/spec.md) | Adit *(usulan)* | `ui/chat/ChatScreen.kt`, `ui/chat/BasketCards.kt` | `style/t-024-narrow-chat` | draft |

### Aplikasi dan rilis

| ID | Judul | Siapa | Bergantung pada | Branch | Status |
|---|---|---|---|---|---|
| T-001 | [Aplikasi lengkap dengan tampilan polos](specs/F-001-aplikasi-dasar/spec.md) | Hazel | — | [PR #2](https://github.com/ZeLzzzz/SiPasti/pull/2) | done |
| T-017 | [Alur utama jalan di HP dengan toko asli](specs/F-004-rilis-demo/spec.md) | Hazel | T-001 | `test/t-017-real-phone` | in-progress |
| T-018 | [Tombol di chat berfungsi](specs/F-005-desain-layar/spec.md) | Hazel | T-014, T-016 | `feat/t-018-chat-actions` | done |
| T-019 | [Pantau harga: server](specs/F-006-pantau-harga/spec.md) | Hazel | — | `feat/t-019-price-watch-server` | in-progress |
| T-020 | [Pantau harga: aplikasi](specs/F-006-pantau-harga/spec.md) | Hazel | kontrak di F-006 | `feat/t-020-price-watch-app` | in-progress |
| T-022 | [Perbaikan server dari tes HP](specs/F-004-rilis-demo/spec.md) | Hazel | T-017 | `fix/t-022-phone-test-server` | ready |
| T-023 | [Perbaikan aplikasi dari tes HP](specs/F-004-rilis-demo/spec.md) | Hazel | T-017, T-020 | `fix/t-023-phone-test-app` | ready |
| T-010 | [APK release, gladi, dan video cadangan](specs/F-004-rilis-demo/spec.md) | Hazel, dibantu semua | semua ticket di atas | `build/t-010-release-demo` | draft |

### Berkas lomba

Ketentuannya di [PRD, bagian "Syarat lomba"](PRD.md#syarat-lomba). Nama berkas mengikuti guidebook: `SoftDev_Nama Tim_Nama Ketua Tim_…`.

| Berkas | Siapa *(usulan)* | Status |
|---|---|---|
| Proposal teknis | Zaki, bagian teknis dibantu Hazel | belum |
| Poster | Sabri | belum |
| Video demonstrasi | Sabri, direkam dari HP Hazel | belum |
| README sembilan bagian dan lisensi | Hazel | belum |
| Surat Pernyataan Orisinalitas | Ketua tim | belum |
| APK di GitHub Release | Hazel (T-010) | belum |

## Ide

| Urutan | Ide | Dicatat | Catatan |
|---|---|---|---|
| 1 | Foto (label, kemasan) sebagai pertanyaan | 2026-12-27 | D-004: paling akhir atau tidak sama sekali |
| 2 | Link yang ditempel di kolom chat jadi kartu | 2026-12-27 | Tanpa ini pun link di dalam pesan tetap dibuka server |
| 3 | Login Google dan riwayat tersinkron | 2026-12-29 | Sesudah lomba. Tanda tangan APK beda di tiap laptop, jadi login Google harus didaftarkan satu per satu, dan langkah login muncul sebelum alur utama demo |
| 4 | Link afiliasi di barang yang direkomendasikan SiPasti | 2026-12-31 | Sesudah lomba, Shopee dulu. Sebelum menulis kode, tanyakan [aturannya](https://help.shopee.co.id/portal/4/article/71217) soal link ke toko online lain dan pengambilan data otomatis; akunnya atas nama satu orang. API afiliasinya juga memberi harga barang. Link otomatis Tokopedia [butuh perusahaan](https://partner.tiktokshop.com/docv2/page/tts-affiliate-creator-collaboration-developer-onboarding-termination-rules) yang terdaftar minimal setahun. Syarat: AI tidak tahu soal komisi, kartu menyebutkannya, dan link yang di-Share user tidak diubah |
