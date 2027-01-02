# SiPasti Android — PRD

## Masalah
Orang sering ragu tepat sebelum checkout: cocok gak sama barang yang sudah dipunya, harganya wajar gak, mending yang ini atau yang satu lagi. Jawabannya tersebar di deskripsi, varian, dan ulasan. SiPasti menerima link Tokopedia/Shopee yang dibagikan, membaca halamannya, lalu menjawab pertanyaan soal barang itu.

Tanpa SiPasti, pembeli pindah-pindah halaman, membaca banyak ulasan, atau menyalin nama dan screenshot ke tempat lain. Dengan SiPasti, dari tombol Share langsung ke jawaban, termasuk membandingkan dua barang.

## Pengguna
- **Calon pembeli di Tokopedia/Shopee yang memakai Android:** mau tahu cocok atau tidak sebelum bayar.

## Tujuan & ukuran sukses
- Alur utama di bawah selesai dari awal sampai akhir di dua HP Android, dengan link Tokopedia asli dan APK release.
- Alur yang sama berhasil tiga kali berturut-turut saat gladi di satu Wi-Fi.

## Alur utama
1. Tekan **Share** di Tokopedia → pilih SiPasti → panel SiPasti naik dari bawah di atas halaman toko, dengan kartu barang → ketik pertanyaan atau ketuk saran → jawaban mengalir.
2. Tutup panel, kembali ke halaman toko yang tadi → Share barang kedua → kedua barang ada → "mending mana?" → jawaban membandingkan keduanya.
3. Harganya kemahalan → "kabarin kalau di bawah 350 ribu" → SiPasti mengajukan pemantauan → user menyetujui → server mengecek sendiri, dan HP memberi kabar kalau harganya tercapai (F-006).

## Dalam scope
- Share, kartu barang, chat yang mengalir, dan membandingkan dua barang (T-001, selesai)
- Penjelasan Share, Beranda dengan riwayat, dan Pengaturan (T-001, selesai)
- Desain semua layar (T-002, T-011 sampai T-016)
- Alur utama di HP dengan toko asli (T-017)
- Hapus, ganti nama, sematkan, jempol, dan masukan di chat, tanpa login (T-018)
- Pantau harga dengan persetujuan user (T-019, T-020, T-021)
- Batas pertanyaan harian, sebelum APK-nya dibagikan (T-025)
- "Chat baru" yang langsung terlihat di Beranda dan panel Share (T-026)
- Panel Share bisa dibuka penuh di aplikasi (T-027)
- APK release, gladi, dan video cadangan (T-010)

## Di luar scope
- Tombol mengambang, izin overlay, dan membaca layar.
- Checkout atau pembayaran, iOS, login/akun.
- Mengingat hal soal user dari satu chat ke chat lain (D-024). Di dalam satu chat, yang sudah dikatakan user tetap diketahui.
- Fitur backend baru, selain jempol dan masukan (D-027), pantau harga (D-028), dan batas harian (D-029).

## Batasan
- **Deadline:** 6 Januari 2027 pukul 23.59 WIB, diunggah lewat Dashboard Peserta (D-020). Telat satu menit ditolak, dan sesudah itu kode, arsitektur, dan fitur inti tidak boleh diubah.
- **Stack:** Kotlin + Jetpack Compose, minSdk 26, package `com.satriabajaringan.sipasti`. UI berbahasa Indonesia santai.
- **API:** `https://sipasti-api.zelzz.dev`, kontraknya hanya `backend/docs/android.md`.
- **Batas permintaan:** 15 per menit untuk satu Wi-Fi. Membuka kartu juga dihitung, jadi satu alur dua barang memakai minimal 3 permintaan. Dengan T-025 ada juga batas harian: 40 pertanyaan per jaringan internet, dan 300 untuk semua orang.
- **Kunci API** hanya ada di `local.properties` dan tidak pernah masuk git.
- **Waktu jawab:** biasanya 3–20 detik, paling lama 75.
- **Jawaban bisa salah:** UI tidak boleh menampilkannya sebagai kepastian.
- **Isi jawaban:** biasanya 2–5 kartu barang, sampai 10 kalau user minta. Link barang hanya ada di kartu.
- **Shopee:** harganya hanya terbaca dari teks Share, dan isi ulasannya tidak terbaca.

## Syarat lomba
[Tech League 2026](https://league.gdgocipb.com), cabang Software Development. Aturan lengkapnya di [guidebook](https://league.gdgocipb.com/league/guidebook/software-development.pdf).

| Yang dikumpulkan | Ketentuan utama |
|---|---|
| Proposal teknis | PDF, maksimal 10 halaman isi, pakai template sampul dari panitia |
| Poster | 1080 × 1350 piksel, dengan QR code ke karya |
| Surat Pernyataan Orisinalitas | Template dari panitia, tanda tangan ketua dan meterai. Pemakaian AI wajib disebutkan |
| Repositori | Publik, dan README memuat sembilan bagian yang diminta guidebook |
| Aplikasi | APK di GitHub Release, dengan cara pasang di README |
| Video | 90 detik sampai 3 menit, minimal 720p, satu rekaman tanpa potongan: alur utama, kerja agent, lalu persetujuan user |

- **Agent AI** harus memakai tool, menyusun langkahnya sendiri, dan menunggu persetujuan user sebelum aksi penting. Yang terakhir dikerjakan di F-006 (D-028).
- Aplikasi, server, dan semua link harus hidup sampai 19 Januari 2027.
- Finalis diumumkan 11 Januari. Final 17 Januari lewat Zoom: 10 menit presentasi dan demo langsung, lalu 10 menit tanya jawab. Semua yang presentasi harus bisa menjelaskan kodenya.

## Yang sudah dan belum dites
| Yang dites | Hasil |
|---|---|
| Build, tes unit, dan lint | Lulus di GitHub Actions, dan di laptop Arch Linux dengan JDK 17 |
| Seluruh alur di emulator Android 10 dan 15, dengan server tiruan | Lulus |
| Tokopedia asli dan server asli di Infinix X6815D, Android 13 | Panel, kartu, dan jawaban jalan |
| Tokopedia dan Shopee asli di Realme RMX3085, Android 13 | Alur utama dan pantau harga jalan, sampai notifikasinya. Rinciannya di T-017 |
| Notifikasi sesudah HP dinyalakan ulang, TalkBack, dan aplikasi yang dimatikan paksa oleh sistem | Belum |
| Membuka project di Android Studio | **Belum ada yang mencoba.** Jadi langkah pertama Zaki dan Adit |

## Sumber
1. Keputusan di bawah dan guardrail di `AGENTS.md`
2. `backend/docs/android.md`: kontrak API. Masuk `main` lewat [PR #1](https://github.com/ZeLzzzz/SiPasti/pull/1) (D-023)
3. [Demo web](https://sipasti-api.zelzz.dev/demo/) dan [prototipe Sabri](https://github.com/ZeLzzzz/SiPasti/tree/ui-prototype/docs/research/design/prototype): desain, diringkas di `docs/design/DESIGN.md`

## Keputusan

### Sudah diputuskan
| ID | Keputusan | Alasan | Oleh / tanggal | Dampak |
|---|---|---|---|---|
| D-001 | Dikerjakan tim, di repo publik, lewat PR | Dikerjakan beberapa orang | Hazel / 2026-12-27 | `AGENTS.md` |
| D-002 | Dokumen dibuat ringkas, dan tiap ticket menyebut file-nya | Beberapa orang bekerja bersamaan | Hazel / 2026-12-27 | `BACKLOG.md` |
| D-003 | Share satu-satunya jalan masuk selain membuka aplikasi; tanpa tombol mengambang, overlay, atau baca layar | Alur Share yang sudah dites | Hazel / 2026-12-27 | T-001, G-002 |
| D-004 | Wajib: Share, chat, banding dua barang. Sesudahnya: riwayat. Foto paling akhir atau tidak sama sekali | Waktu 10 hari | Hazel / 2026-12-27 | `BACKLOG.md` |
| D-005 | Tanpa checkout, iOS, dan login | Di luar masalah yang diselesaikan | Hazel / 2026-12-27 | scope |
| D-006 | Desain mengikuti demo web, tanpa mockup baru; onboarding jadi satu layar yang menjelaskan Share | Desain Sabri dengan alur yang sudah dites | Hazel / 2026-12-27 | `DESIGN.md`, F-005 |
| D-007 | Kotlin + Compose, Material 3 dengan token biru gelap Sabri | Project dan desainnya sudah ada | Hazel / 2026-12-27 | T-002 |
| D-008 | Backend tidak ditambah fitur, kecuali D-027, D-028, dan D-029; kontraknya `android.md` | Sudah cukup | Hazel / 2026-12-27 | G-003 |
| D-009 | Hazel, Zaki, dan Adit menulis kode; Sabri mendesain | Pembagian tim | Hazel / 2026-12-28 | `BACKLOG.md` |
| D-010 | Kunci API dibaca dari `local.properties` dan dibagikan lewat chat pribadi | Repo publik | Hazel / 2026-12-27 | G-001 |
| D-011 | Share membuka panel dari bawah di atas toko; tokonya tetap terlihat dan digelapkan. Dari ikon aplikasi tetap layar penuh. **Diubah oleh D-032:** panel bisa ditarik ke atas atau dibuka lewat tombol "Buka di aplikasi" supaya lanjut layar penuh di aplikasi, dan panel yang ditinggal tidak masuk daftar aplikasi terakhir | Arahan Hazel sesudah melihat aplikasi dasarnya | Hazel / 2026-12-28 | T-001, T-016, T-017, T-027 |
| D-012 | Chat yang sama berlanjut antar-Share sampai "Chat baru" ditekan | Barang yang sudah ditanyakan ikut terbanding | Hazel / 2026-12-28 | T-001 |
| D-013 | Kartu yang belum ditanyakan, dan chat yang sedang dibuka, disimpan di HP | Tidak hilang saat Android mematikan aplikasi | Hazel / 2026-12-28 | T-001 |
| D-014 | OkHttp, kotlinx.serialization, coroutines, lifecycle-compose, Coil, JUnit, MockWebServer; Gradle 9.1.0, AGP 8.13.2, Kotlin 2.3.21; tanpa Hilt, Room, atau library navigasi | Cukup untuk empat layar, dan jalan di Android Studio terbaru | Hazel / 2026-12-28 | T-001 |
| D-015 | Selalu gelap, warna dinamis Android dimatikan, font Figtree | Tampilannya sama di semua HP | Hazel / 2026-12-28 | T-002 |
| D-016 | Cadangan otomatis Android dimatikan | Riwayat tidak ikut ke akun Google | Hazel / 2026-12-28 | T-001 |
| D-017 | Pembagian dan jadwal seperti di `BACKLOG.md`; fitur dibekukan 4 Januari 2027 pukul 20.00 | Ada waktu untuk gladi | Hazel / 2026-12-28 | semua |
| D-018 | Kalau desainnya telat, yang dilepas duluan T-012, lalu T-013, lalu T-011 | Layarnya tetap jalan dengan warna dan font dari T-002 | Hazel / 2026-12-28 | `BACKLOG.md` |
| D-019 | Hazel yang me-merge PR dan memegang kunci tanda tangan APK, disimpan di luar repo | Satu penanggung jawab | Hazel / 2026-12-28 | T-010 |
| D-020 | Karya dikumpulkan 6 Januari 2027 pukul 23.59 WIB | Guidebook panitia | Hazel / 2027-01-01 | jadwal |
| D-021 | Yang dikumpulkan: proposal, poster, surat orisinalitas, repositori, APK di GitHub Release, dan video. Demo langsung hanya di final | Guidebook panitia | Hazel / 2027-01-01 | T-010 |
| D-023 | Backend masuk `main` lewat [PR #1](https://github.com/ZeLzzzz/SiPasti/pull/1), sebelum 5 Januari | Tidak menghambat desain | Hazel / 2026-12-28 | `backend/` |
| D-024 | SiPasti tidak mengingat apa pun soal user antar-chat | Catatan yang disimpan bisa salah, dan waktunya 10 hari | Hazel / 2026-12-28 | scope |
| D-025 | Aplikasi dibangun lengkap dulu dengan tampilan polos, baru didesain | Logika dan desain bisa dikerjakan terpisah | Hazel / 2026-12-28 | T-001, F-005 |
| D-026 | MVVM; layar hanya menerima `UiState` dan fungsi, sehingga mendesain tidak pernah menyentuh logika | Sama dengan D-025 | Hazel / 2026-12-28 | F-001, F-005, G-008 |
| D-027 | Satu tambahan backend: `POST /api/v1/feedback` untuk jempol dan masukan. Hapus, ganti nama, dan sematkan cukup di HP | Tim perlu tahu jawaban mana yang salah, dan semuanya jalan tanpa login | Hazel / 2026-12-29 | T-018, D-008 |
| D-028 | Aksi agent yang menunggu persetujuan user: pantau harga. Agent hanya mengajukan, dan backend boleh ditambah untuk ini | Syarat wajib lomba, dan beneran berguna buat yang belanja | Hazel / 2027-01-01 | F-006, D-008 |
| D-029 | Server membatasi 300 pertanyaan sehari untuk semua orang, dan 40 per jaringan internet | Tiap pertanyaan berbayar, jadi pemakaian aplikasi publik perlu dibatasi | Hazel / 2027-01-01 | T-025, D-008 |
| D-030 | Kalau teks Share Tokopedia menyebut harga lain dari halaman publik, SiPasti menyebut dua-duanya. Kartu, perbandingan, dan pantauan tetap memakai harga publik | Promo satu akun tidak terbaca dari halaman publik, dan hanya harga publik yang bisa dicek ulang | Hazel / 2027-01-01 | F-006 |
| D-031 | Share tetap melanjutkan chat (D-012), tapi "Chat baru" terlihat di Beranda dan di atas kartu di panel Share. Barang yang belum ditanyakan ikut ke chat baru. Jawaban yang masih ditulis dihentikan, dan pertanyaannya bisa dicoba lagi dari Riwayat | Barang yang tidak berhubungan, misalnya laptop lalu gamepad, tidak harus masuk chat yang sama | Hazel / 2027-01-02 | T-026 |
| D-032 | Panel Share bisa dibuka penuh di aplikasi lewat tarikan ke atas di jalur atas panel atau tombol "Buka di aplikasi" di kepala chat; keranjang, chat, ketikan, dan jawaban yang sedang berjalan ikut tanpa kilasan toko. `ShareActivity` memakai `excludeFromRecents` supaya panel yang ditinggal tidak menjadi kartu kedua di daftar aplikasi terakhir | User ingin membaca chat penuh sesudah barangnya ketemu tanpa gangguan toko di belakang dan tanpa dua kartu SiPasti di daftar aplikasi terakhir | Hazel / 2027-01-02 | T-027, D-011 |

### Masih terbuka
| ID | Pertanyaan | Rekomendasi *(usulan)* | Pemilik | Menghambat? |
|---|---|---|---|---|
| D-022 | HP apa yang dipakai untuk demo? | Dua HP beda merek dan versi Android | Hazel | T-010 |
