<p align="center"><img src="docs/images/logo.png" width="96" alt="Logo SiPasti"></p>

<h1 align="center">SiPasti</h1>

<p align="center">
  Asisten belanja berbasis agen AI untuk Android.<br>
  Bagikan barang dari Tokopedia atau Shopee, tanyakan apa saja, lalu putuskan sebelum <em>checkout</em>.
</p>

| | |
|---|---|
| **Kompetisi** | Tech League 2026, GDG on Campus IPB University, cabang Software Development |
| **Tim** | Satria Baja Ringan: Hazel, Zaki, Adit, dan Sabri |
| **Aplikasi** | [Unduh APK di GitHub Release](https://github.com/ZeLzzzz/SiPasti/releases/latest) |
| **Server** | `https://sipasti-api.zelzz.dev` ([status](https://sipasti-api.zelzz.dev/health), [dokumentasi API](https://sipasti-api.zelzz.dev/docs)) |

**Daftar isi:** [1. Tentang SiPasti](#1-tentang-sipasti-project-header) · [2. Fitur utama](#2-fitur-utama-key-features) · [3. Teknologi](#3-teknologi-tech-stack) · [4. Prasyarat sistem](#4-prasyarat-sistem-system-prerequisites) · [5. Variabel lingkungan](#5-variabel-lingkungan-environment-variables) · [6. Memulai](#6-memulai-getting-started) · [7. Contoh penggunaan](#7-contoh-penggunaan-usage-example) · [8. Akun demo](#8-akun-demo-demo-credentials) · [9. Lisensi dan penghargaan](#9-lisensi-dan-penghargaan-license--acknowledgments)

## 1. Tentang SiPasti (*project header*)

Tepat sebelum *checkout*, pembeli sering ragu. Apakah barangnya cocok dengan yang sudah dimiliki? Apakah harganya wajar? Mana yang lebih baik di antara dua pilihan? Jawabannya ada, tetapi tersebar di deskripsi, varian, dan puluhan ulasan.

SiPasti membaca semua itu langsung dari halaman toko, lalu menjawab dengan bahasa sehari-hari. Kalau harganya masih terlalu tinggi, SiPasti dapat mengajukan pemantauan harga, dan pengguna yang memutuskan.

| Bagikan dari toko | Bandingkan | Setujui atau tolak | Pantau |
|---|---|---|---|
| <img src="docs/images/1-share.webp" width="200" alt="Panel SiPasti terbuka di atas halaman toko dengan satu kartu barang"> | <img src="docs/images/2-banding.webp" width="200" alt="Jawaban yang membandingkan dua barang beserta kartunya"> | <img src="docs/images/3-pengajuan.webp" width="200" alt="Kartu pengajuan pantau harga dengan tombol Setujui, Ubah, dan Nggak usah"> | <img src="docs/images/4-pantauan.webp" width="200" alt="Beranda dengan daftar pantauan harga"> |

*Gambar di atas memakai data contoh.*

## 2. Fitur utama (*key features*)

- **Bagikan langsung dari toko.** Tombol Share di Tokopedia atau Shopee membuka panel SiPasti di atas halaman barang. Tidak perlu menyalin tautan atau berpindah aplikasi.
- **Agen yang bekerja, bukan sekadar menjawab.** Agen memilih sendiri alat yang diperlukan (*tool calling*): membuka halaman barang, membaca ulasan, mencari pembanding, menelusuri web, dan menghitung harga. Setiap langkahnya terlihat di layar.
- **Perbandingan yang diperiksa.** Hingga tiga barang dalam satu pertanyaan. Selisih harga dihitung oleh kode, dan kalimat perbandingan yang terbalik ditulis ulang sebelum sampai ke pengguna.
- **Pantau harga dengan persetujuan pengguna (*human-in-the-loop*).** Agen hanya dapat mengajukan. Pemantauan baru berjalan setelah pengguna menekan **Setujui**, dan batas itu dijaga oleh kode server, bukan hanya oleh instruksi kepada model.
- **Pengecekan berkala.** Setelah disetujui, server mengecek harga setiap enam jam, dan ponsel memberi tahu ketika harganya tercapai.
- **Tanpa akun.** Riwayat percakapan tersimpan di ponsel.

Pembagian perannya:

| Agen AI | Pengguna |
|---|---|
| Menyusun langkah, memakai alat, dan menarik kesimpulan | Menentukan tujuan dan mengambil keputusan membeli |
| Mengajukan pemantauan harga beserta batasnya | Menyetujui, mengubah, atau menolak pengajuan, dan dapat menghentikannya kapan saja |

## 3. Teknologi (*tech stack*)

| Bagian | Teknologi |
|---|---|
| Aplikasi Android | Kotlin 2.3.21, Jetpack Compose (BOM 2024.10.01), Material 3, arsitektur MVVM |
| Jaringan dan data di ponsel | OkHttp 4.12.0, kotlinx.serialization 1.7.3, kotlinx.coroutines 1.9.0, Coil 2.7.0, JobScheduler |
| Server | Node.js 22, TypeScript 5.9, Hono 5, Vercel AI SDK 7, Zod 3.25 |
| Basis data | PostgreSQL 16 |
| Model AI | DeepSeek V4.1 Flash melalui Arnict. Dapat diganti dengan Gemini, OpenAI, atau OpenRouter |
| Pencarian web | Tavily |
| Pengujian | JUnit 4 dan MockWebServer, Vitest 5, serta emulator Android 10 dan 15 di GitHub Actions |
| Alat pembangun | Gradle 9.1.0, Android Gradle Plugin 8.13.2 |

```mermaid
flowchart LR
  toko["Tokopedia, Shopee"] -->|Share| app["Aplikasi Android"]
  app <-->|pertanyaan dan jawaban| server["Server dan agen"]
  server -->|halaman dan ulasan| toko
  server <-->|percakapan dan pemanggilan alat| model["Model AI"]
  server -->|pencarian| web["Tavily"]
  server --- db[("PostgreSQL")]
```

Cara kerja setiap bagian dijelaskan di [`docs/cara-kerja.md`](docs/cara-kerja.md).

## 4. Prasyarat sistem (*system prerequisites*)

| Keperluan | Yang dibutuhkan |
|---|---|
| Memakai aplikasi | Android 8.0 (API 26) atau lebih baru, koneksi internet, dan aplikasi Tokopedia atau Shopee |
| Membangun aplikasi | Android Studio versi terbaru dengan Android SDK 35, JDK 17 sampai 25, dan RAM minimal 8 GB |
| Menjalankan server | Node.js 22 atau lebih baru. PostgreSQL 16 untuk melanjutkan percakapan dan memantau harga, serta kunci API salah satu penyedia model |

## 5. Variabel lingkungan (*environment variables*)

Kedua berkas di bawah ini tidak ikut ke Git.

**Aplikasi**, di `local.properties`:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `SIPASTI_API_KEY` | Untuk bertanya | Kunci server. Tanpa kunci, aplikasi tetap dapat dibuka |
| `SIPASTI_BASE_URL` | Tidak | Alamat server lain, hanya untuk build *debug* |
| `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD` | Untuk build rilis | Tanda tangan APK |

**Server**, di `backend/.env`. Contohnya ada di [`backend/.env.example`](backend/.env.example):

| Variabel | Wajib | Keterangan |
|---|---|---|
| `LLM_PROVIDER` | Untuk menjawab | `gemini`, `openai`, `openrouter`, atau `arnict` |
| `GEMINI_API_KEY`, `OPENAI_API_KEY`, `OPENROUTER_API_KEY`, `ARNICT_API_KEY` | Satu saja | Sesuai `LLM_PROVIDER` |
| `DATABASE_URL` | Untuk pantau harga | Alamat PostgreSQL. Tabelnya dibuat otomatis saat server menyala |
| `SIPASTI_API_KEY` | Untuk server publik | Jika diisi, setiap permintaan harus membawa `X-API-Key` |
| `TAVILY_API_KEY` | Tidak | Pencarian web. Halaman toko tetap terbaca tanpa ini |
| `RATE_LIMIT_MAX_REQUESTS` | Tidak | Permintaan per menit per jaringan, bawaannya 15 |
| `DAILY_LIMIT_TOTAL`, `DAILY_LIMIT_PER_NETWORK` | Tidak | Pertanyaan per hari, bawaannya 300 dan 40 |
| `PORT` | Tidak | Bawaannya 8000 |

Penjelasan lengkapnya ada di [`backend/README.md`](backend/README.md).

## 6. Memulai (*getting started*)

### Memasang aplikasi

1. Di ponsel, buka [GitHub Release](https://github.com/ZeLzzzz/SiPasti/releases/latest) dan unduh berkas `.apk`.
2. Buka berkasnya. Jika Android bertanya, izinkan pemasangan dari sumber ini.
3. Buka **SiPasti** sekali, lalu tekan **Mulai**.

### Membangun aplikasi dari kode

```bash
git clone https://github.com/ZeLzzzz/SiPasti.git
cd SiPasti
echo "SIPASTI_API_KEY=isi_kunci_di_sini" >> local.properties
./gradlew installDebug
```

Perintah terakhir membutuhkan ponsel yang tersambung dengan *USB debugging* aktif. Jika `SDK location not found` muncul, buka proyeknya sekali lewat Android Studio.

### Menjalankan server

```bash
cd backend
npm ci
cp .env.example .env
npm run dev
```

Server langsung menyala di `http://localhost:8000` tanpa basis data dan tanpa kunci. Kartu barang sudah dapat dicoba. Untuk menjawab pertanyaan, isi `LLM_PROVIDER` dan kuncinya; untuk pantau harga, isi juga `DATABASE_URL`.

### Menjalankan tes

```bash
./gradlew testDebugUnitTest lintDebug     # aplikasi
cd backend && npm run typecheck && npm test   # server
```

## 7. Contoh penggunaan (*usage example*)

### Di aplikasi

1. Di Tokopedia, buka sebuah barang, tekan **Share**, lalu pilih **SiPasti**.
2. Tanyakan keraguan Anda, misalnya `laptopku cuma ada port USB-C. ini cocok gak?`. Langkah agen terlihat saat bekerja, kemudian jawabannya muncul beserta kartu barang.
3. Bagikan barang kedua, lalu tekan **Mending yang mana?**.
4. Ketik `kemahalan, kabarin kalau di bawah 350 ribu`. Agen menampilkan kartu pengajuan, dan belum ada yang dipantau.
5. Tekan **Setujui**, **Ubah**, atau **Nggak usah**. Setelah disetujui, pantauannya terlihat di Beranda.

### Lewat API

Membaca kartu barang dari sebuah tautan:

```bash
curl -X POST http://localhost:8000/api/v1/preview \
  -H 'Content-Type: application/json' \
  -d '{"url":"https://www.tokopedia.com/logitech-indonesia/logitech-b170-mouse-wireless-untuk-computer-komputer-laptop-windows-mac-linux-dan-chromeos-dilengkapi-dengan-baterai-1729593428398803184"}'
```

```json
{
  "title": "Logitech B170 Mouse Wireless untuk Computer/ Komputer Laptop Windows, Mac, Linux …",
  "price_idr": 126000,
  "marketplace": "Tokopedia",
  "shop": "Logitech Indonesia",
  "rating": 4.9,
  "page_status": "read"
}
```

Bertanya, lalu menyetujui pengajuan yang dikembalikan di `proposal`:

```bash
curl -X POST http://localhost:8000/api/v1/chat \
  -H 'Content-Type: application/json' \
  -d '{"message":"kabarin kalau di bawah 100 ribu","links":[{"url":"<tautan barang>"}]}'

curl -X POST http://localhost:8000/api/v1/watches/<proposal.id>/approve \
  -H 'Content-Type: application/json' \
  -H 'X-Device-Id: <UUID acak>' \
  -d '{"target_price_idr":100000,"days":14}'
```

Seluruh *endpoint* ada di [dokumentasi interaktif](https://sipasti-api.zelzz.dev/docs) dan [`backend/docs/android.md`](backend/docs/android.md).

## 8. Akun demo (*demo credentials*)

**Tidak diperlukan.** SiPasti tidak memiliki akun atau *login*. APK di GitHub Release sudah siap dipakai tanpa pengaturan tambahan.

Agar server tetap tersedia untuk semua orang, satu jaringan internet dapat mengirim 15 permintaan per menit dan 40 pertanyaan per hari. Jika jatahnya habis, aplikasi akan memberi tahu, dan jaringan lain seperti data seluler tetap dapat dipakai.

## 9. Lisensi dan penghargaan (*license & acknowledgments*)

Kode SiPasti dirilis dengan [lisensi MIT](LICENSE).

| Yang dipakai | Lisensi |
|---|---|
| AndroidX, Jetpack Compose, Material 3, Kotlin, kotlinx, OkHttp, Coil | Apache 2.0 |
| Vercel AI SDK, TypeScript | Apache 2.0 |
| Hono, Zod, node-postgres, undici, html-to-text, Vitest | MIT |
| dotenv | BSD 2-Clause |
| JUnit 4 | EPL 1.0 |
| Huruf [Figtree](https://github.com/erikdkennedy/figtree) | [SIL OFL 1.1](licenses/Figtree-OFL.txt) |

Informasi barang dibaca dari halaman publik Tokopedia dan Shopee. Nama dan merek dagang adalah milik pemiliknya masing-masing, dan SiPasti tidak berafiliasi dengan keduanya.

Terima kasih kepada GDG on Campus IPB University sebagai penyelenggara Tech League 2026.

---

Ingin ikut mengembangkan? Mulai dari [`CONTRIBUTING.md`](CONTRIBUTING.md).
