# Cara kerja SiPasti

Perjalanan satu pertanyaan di dalam kode, dari tombol Share sampai notifikasi harga. Paling mudah diikuti sambil membuka file yang disebut.

File aplikasi dihitung dari `app/src/main/java/com/satriabajaringan/sipasti/`, file server dari `backend/src/`.

## 1. Tiga bagian

```mermaid
flowchart TB
  toko["Tokopedia, Shopee"] -->|Share| app["Aplikasi Android<br/>app/"]
  app -->|pertanyaan| server["Server<br/>backend/"]
  server -->|jawaban mengalir| app
  server -->|baca halaman dan ulasan| toko
  server -->|percakapan dan daftar alat| model["Model AI"]
  server -->|cari di web| tavily["Tavily"]
  server --- db[("PostgreSQL")]
```

- **Aplikasi** menerima Share, menampilkan chat, dan menyimpan riwayat di HP. Aplikasi tidak membaca toko, dan tidak bicara dengan model AI.
- **Server** yang bekerja: membuka halaman toko, menjalankan agent, dan mengecek harga yang dipantau.
- **Model AI** memutuskan langkah berikutnya dan menulis jawaban. Kuncinya hanya ada di server, dan modelnya bisa diganti di sana tanpa merilis ulang aplikasi (`agent/models.ts`).

## 2. Share jadi kartu

1. Tombol Share di Tokopedia mengirim teks biasa yang ada link-nya. `ShareActivity.kt` menerimanya dan membuka panel di atas halaman toko.
2. `BasketRepository.add()` mencari link di teks itu dan menaruh barangnya di keranjang, paling banyak tiga.
3. `BasketRepository.load()` meminta isi kartunya ke server lewat `POST /api/v1/preview`.
4. Di server, `previewProduct()` (`services/pages.ts`) membuka halamannya dan mengambil nama, harga, varian, rating, dan foto. Yang mengerti susunan halaman Tokopedia dan Shopee adalah `services/shopPage.ts`. Langkah ini tidak memakai AI, dan paling lama 20 detik.
5. Kalau dua link pendek ternyata barang yang sama, `BasketRepository.applyPreview()` menyisakan satu kartu.

Keranjang, chat, dan titipan ketikan (`DraftRepository`) dibuat di `SiPastiApplication.kt`, bukan di ViewModel. Panel Share (`ShareActivity`, tugas terpisah dengan `taskAffinity` kosong dan `excludeFromRecents`) dan aplikasi utama (`MainActivity`) adalah dua Activity, supaya menutup panel selalu kembali ke toko sementara panel yang ditinggal tidak menjadi kartu kedua di daftar aplikasi terakhir. Keduanya melihat chat dan keranjang yang sama; saat user menarik panel ke atas atau menekan "Buka di aplikasi", `ShareActivity` menitipkan ketikan yang belum dikirim lewat `DraftRepository`, membuka `MainActivity` langsung ke layar chat (`EXTRA_OPEN_CHAT`), lalu menutup tugas panelnya di `onStop()` sesudah `MainActivity` menutupi layar.

## 3. Pertanyaan jadi jawaban

```mermaid
sequenceDiagram
  participant A as Aplikasi
  participant S as Server
  participant M as Model AI
  participant T as Toko
  A->>S: POST /api/v1/chat/stream
  S->>T: buka halaman barangnya
  S->>M: pertanyaan, isi halaman, daftar alat
  M->>S: tolong baca_ulasan
  S-->>A: step "Membaca 50 ulasan"
  S->>T: ambil ulasan
  S->>M: hasilnya
  M-->>S: jawaban
  S-->>A: text, sepotong demi sepotong
  S-->>A: done
```

### Di aplikasi
`ChatRepository.send()` mengambil isi keranjang dan mengirimnya bersama pertanyaan. `data/remote/SiPastiStream.kt` membaca jawabannya satu event demi satu event:

| Event | Yang dilakukan aplikasi |
|---|---|
| `step` | Menampilkan langkah yang sedang dikerjakan |
| `text` | Menambah potongan jawaban |
| `reset` | Menghapus teks yang sudah tampil, karena jawabannya ditulis ulang |
| `done` | Menyimpan jawaban utuh, kartu, saran, dan pengajuan pantauan |
| `error` | Menampilkan alasannya dan tombol "Coba lagi" |

Kalau panelnya ditutup di tengah jawaban, pekerjaannya tetap jalan. `AnswerService.kt` menjaganya, karena Android 15 memutus internet aplikasi yang sudah tidak terlihat.

### Di server
`runChat()` (`agent/chat.ts`) membuka link yang dilampirkan, lalu menyerahkan percakapannya ke model bersama daftar alat. Model boleh memakai alat, membaca hasilnya, lalu memutuskan langkah berikutnya, sampai siap menjawab. Inilah bagian agent-nya. Batasnya 12 langkah, 30 detik untuk mencari, dan 75 detik seluruhnya (`CHAT_LIMITS`).

| Alat (`agent/tools.ts`) | Gunanya |
|---|---|
| `buka_halaman` | Membaca halaman web publik |
| `baca_ulasan` | Membaca ulasan Tokopedia; yang berbintang 1 dan 2 diambil terpisah supaya tidak terlewat |
| `cari_barang` | Mencari barang yang dijual, dengan batas harga dan kondisi |
| `cek_barang` | Membuka beberapa calon sekaligus: varian, stok, harga, dan rating |
| `cari_web` | Mencari spesifikasi, uji pemakaian, dan harga pasaran |
| `hitung_harga` | Menghitung harga per satuan dan selisihnya |
| `ajukan_pantauan` | Menyiapkan pengajuan pantau harga |

### Yang tidak diserahkan ke model
- **Isi kartu** diambil dari halaman toko (`buildCards()`), bukan dari tulisan model.
- **Hitungan harga** dikerjakan kode (`describePrices()`), lalu diberikan ke model sebagai hasil jadi.
- **Perbandingan** dibaca kalimat demi kalimat sebelum dikirim (`PriceGate` di `agent/prices.ts`). Kalau "lebih murah" atau "lebih ringan"-nya terbalik, jawabannya dihentikan dan ditulis ulang. Dari sinilah event `reset` datang.
- **Rating, barang rusak, dan kartu pengajuan** dicocokkan lagi sesudah jawabannya selesai (`checkOffer()`). Kalau jawabannya menyuruh menekan "Setujui" padahal pengajuannya belum dibuat, jawabannya ditulis ulang.

Semua ini mengurangi kesalahan, bukan menghilangkannya. Karena itu di bawah tiap jawaban tertulis bahwa SiPasti bisa salah.

## 4. Pantau harga

Agent mengajukan, user memutuskan, server yang mengecek.

```mermaid
stateDiagram-v2
  [*] --> proposed: agent mengajukan
  proposed --> active: user menekan Setujui
  proposed --> rejected: user menekan Nggak usah
  proposed --> [*]: 24 jam tidak dijawab
  active --> reached: harganya masuk batas dan stoknya ada
  active --> ended: waktunya habis
  active --> unavailable: barangnya dihapus, atau 8 kali berturut-turut gagal dibaca
  active --> [*]: user menekan Berhenti
```

1. User bilang "kabarin kalau di bawah 350 ribu". Model memakai `ajukan_pantauan`, yang mengecek barang, varian, dan batasnya, lalu hanya mencatat pengajuannya.
2. Sesudah jawabannya selesai, `app.ts` menyimpan pengajuan itu dengan status `proposed`. Belum ada yang dipantau.
3. Aplikasi menampilkannya di `ui/chat/WatchProposalCard.kt`. "Setujui" memanggil `WatchRepository.approve()`, yang mengirim `POST /api/v1/watches/{id}/approve`.
4. Server mengubah statusnya jadi `active` dan langsung mengecek harganya sekali (`PriceWatchService.approve()` di `services/priceWatch.ts`).
5. Sesudah itu `WatchScheduler` melihat tiap menit pantauan mana yang sudah waktunya dicek, yaitu tiap 6 jam, lalu membaca harga varian yang sama langsung dari halaman toko, tanpa AI.
6. HP menanyakan keadaannya tiap jam lewat `WatchCheckJobService.kt`. `decideWatchNotifications()` memastikan tiap kabar hanya muncul sekali.

**Kenapa agent tidak bisa menyetujui sendiri:** status `active` hanya bisa datang dari endpoint `approve`, dan tidak ada alat yang memanggilnya. Endpoint itu juga meminta `X-Device-Id`, kode acak milik HP yang tidak pernah dilihat model. Mengetik "ya, setujui" di chat pun tidak memulai apa-apa. Itu dijaga tes di `backend/tests/priceWatch.test.ts`.

## 5. Data disimpan di mana

| Tempat | Isinya | Berapa lama |
|---|---|---|
| HP, `riwayat.json` | Chat dan jawabannya | 20 chat terakhir, ditambah yang disematkan |
| HP, `keranjang.json` | Barang yang belum ditanyakan | Sampai ditanyakan atau dihapus |
| HP, `pantauan.json` | Salinan daftar pantauan, dan kabar yang sudah dilihat | Selama pantauannya ada |
| Server, `chat_sessions` | Percakapan seperti yang dibaca model, termasuk hasil alatnya | 7 hari sesudah terakhir dipakai |
| Server, `price_watches` | Pengajuan dan pantauan | Pengajuan 24 jam, pantauan yang selesai 30 hari |
| Server, `search_cache` | Halaman toko dan hasil pencarian, dipakai bersama semua user | 6 jam, atau 7 hari kalau bukan soal harga |
| Server, `feedback` | Jempol dan masukan | Tidak dihapus otomatis |
| Server, `daily_questions` | Jumlah pertanyaan per jaringan, tanpa alamat aslinya | Sampai harinya lewat |

Tidak ada login. HP punya satu kode acak, dan kode itu hanya dikirim ke endpoint pantauan.

File di HP ditulis lewat `data/local/JsonFile.kt`: ke file sementara dulu, baru menggantikan yang lama, supaya tidak rusak kalau aplikasinya mati di tengah jalan.

## 6. Alasan di balik rancangannya

**Apa bedanya dengan chatbot biasa?**
Chatbot biasa menjawab dari ingatannya. SiPasti membuka halaman barangnya, memilih sendiri apa lagi yang perlu dibaca, baru menjawab. Langkahnya terlihat di layar. Buka `createTools()` dan `runChat()`.

**Kenapa aplikasinya tidak langsung bicara dengan model AI?**
Kunci model tidak perlu ikut di dalam APK, halaman toko cukup dibaca sekali untuk banyak user, dan perbaikan jawaban tidak menunggu user memperbarui aplikasi.

**Bagaimana pemakaiannya dibatasi?**
Satu jaringan bisa mengirim 15 permintaan per menit dan 40 pertanyaan sehari, dan semua orang bersama-sama 300 sehari. Buka `middleware/security.ts` dan `db/dailyLimitStore.ts`.

**Kalau banyak orang bertanya bersamaan?**
Permintaan ke satu toko diberi jeda setengah detik dan bergiliran antar-user, jadi yang membandingkan banyak barang tidak menghalangi yang lain. Buka `services/shopQueue.ts`.

**Kalau susunan halaman tokonya berubah?**
SiPasti bilang halamannya tidak terbaca, bukan mengarang isinya. Yang diperbaiki cukup `services/shopPage.ts`, dan tesnya memakai halaman toko yang disimpan di `backend/tests/fixtures/`.

**Kenapa harganya bisa beda dengan yang di HP?**
SiPasti membaca harga publik. Kalau teks Share menyebut harga lain, misalnya karena promo satu akun, SiPasti menyebut dua-duanya. Kartu, perbandingan, dan pantauan tetap memakai harga publik, karena hanya itu yang bisa dicek ulang. Buka `resolveAppSharedPrice()` di `services/pages.ts`.

**Kenapa pantau harga hanya untuk Tokopedia?**
Halaman Shopee tidak menampilkan harga ke pembaca otomatis. Harga Shopee di kartu datang dari teks Share, jadi tidak bisa dicek ulang.

**Kenapa notifikasinya bisa telat?**
HP yang bertanya ke server tiap jam, lewat `JobScheduler` bawaan Android, dan Android boleh menundanya. Gantinya, tidak perlu akun atau layanan tambahan. Notifikasi seketika butuh layanan push seperti Firebase.

**Kenapa tanpa Room dan Hilt?**
Yang disimpan di HP hanya tiga file kecil, dan yang dipakai bersama antar-Activity hanya beberapa repository di `SiPastiApplication.kt`. Alasan lengkapnya di D-014, [`PRD.md`](PRD.md).

## 7. Tes

Cara menjalankannya ada di [`CONTRIBUTING.md`](../CONTRIBUTING.md#8-tes) untuk aplikasi, dan [`backend/README.md`](../backend/README.md) untuk server. Tes otomatis memakai server dan halaman toko tiruan, tidak pernah yang asli.
