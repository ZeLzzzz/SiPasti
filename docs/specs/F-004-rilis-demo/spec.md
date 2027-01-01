# F-004 — Rilis demo

- **Tujuan:** tim punya APK, naskah, dan video cadangan yang sudah dicoba, sehingga demo tidak bergantung pada satu HP atau satu jaringan.
- **Keputusan terkait:** D-010, D-011, D-012, D-013, D-019, D-020, D-021, D-022, D-029

## Alur
1. Tes di HP dengan toko asli → bangun APK release → pasang di dua HP → gladi tiga kali → rekam video → kumpulkan.

## Di luar fitur ini
- Rilis ke Play Store, dan fitur baru. Yang rusak diperbaiki lewat branch `fix/...`.

## Tickets

### T-017 — Alur utama jalan di HP dengan toko asli
- **Tujuan:** yang tidak bisa dites dengan emulator dan server tiruan ketahuan sebelum hari demo.
- **Cara tes:** ikuti daftar di bawah dengan server asli, di tiap merek HP yang ada di tim.
- **Bergantung pada:** T-001

| HP | Android | Tanggal | Yang sudah terlihat |
|---|---|---|---|
| Infinix X6815D | 13 | 2026-12-28 | Panel terbuka di atas Tokopedia asli; kartu dan jawaban datang dari server asli |
| Realme RMX3085 | 13 | 2027-01-01 | Shopee dan Tokopedia asli: panel, satu & dua barang, empat cara tutup, tutup saat menjawab, dan jaringan putus jalan. Pantau harga jalan dari pengajuan sampai notifikasi. Ketukan di kartu Tokopedia membuka varian bawaannya, jadi SiPasti mengingatkan variannya (T-023) |

#### Acceptance criteria
- [x] **AC-1 (satu barang):** Ketika satu barang di-Share dari aplikasi Tokopedia, maka panel terbuka dengan halaman Tokopedia terlihat di belakangnya, dan kartu serta jawabannya datang dari server asli.
- [x] **AC-2 (dua barang):** Ketika dua barang di-Share bergantian, maka keduanya ada dan "mending mana?" dijawab untuk keduanya.
- [x] **AC-3 (menutup panel):** Ketika panel ditutup dengan digeser, ketukan di bagian gelap, "Tutup", dan tombol atau gestur kembali, maka tiap kali halaman Tokopedia yang tadi kembali. Kalau ada merek yang gagal, putuskan apakah `SHOW_AS_PANEL` dimatikan.
- [x] **AC-4 (ditutup saat menjawab):** Ketika panel ditutup di tengah jawaban lalu dibuka lagi, maka jawabannya sudah ada, atau pertanyaannya masih ada dengan "Coba lagi".
- [x] **AC-5 (Shopee):** Ketika barang di-Share dari aplikasi Shopee, maka kartunya tampil dengan harga dari teks Share, dan teks Share aslinya disimpan jadi data tes.
- [x] **AC-6 (buka toko):** Ketika kartu di jawaban diketuk, maka barang yang sama terbuka di aplikasi toko, dan untuk Tokopedia SiPasti mengingatkan varian yang harus dipilih.
- [x] **AC-7 (jaringan putus):** Ketika internet dimatikan di tengah jawaban, maka "Coba lagi" muncul dan mengirim pertanyaan yang sama.

### T-010 — APK release, gladi, dan video cadangan
- **Tujuan:** siapa pun di tim bisa menjalankan demo dari HP yang sudah dites, dan punya cadangan kalau jaringan bermasalah.
- **Cara tes:** pasang APK release di dua HP, jalankan `docs/demo.md` dari awal sampai akhir, lalu putar videonya tanpa internet.
- **Bergantung pada:** semua ticket lain, kecuali yang dilepas

#### Acceptance criteria
- [ ] **AC-1 (alur utama):** Ketika APK release dipasang di dua HP, maka alur utama dua barang Tokopedia selesai di keduanya.
- [ ] **AC-2 (gladi):** Ketika `docs/demo.md` dijalankan tiga kali berturut-turut di satu Wi-Fi, maka ketiganya selesai tanpa melewati 15 permintaan per menit.
- [ ] **AC-3 (batas tercapai):** Ketika batas itu sengaja dilewati saat gladi, maka aplikasi menampilkan waktu tunggu, dan penyaji beralih ke cadangan sesuai naskah.
- [ ] **AC-4 (video):** Ketika internet dimatikan, maka video alur utama tetap bisa diputar dari laptop dan satu HP.
- [ ] **AC-5 (link demo):** Ketika hari demo tiba, maka semua link di naskah sudah dibuka ulang, dan ada satu pasang link pengganti.
- [ ] **AC-6 (rahasia):** Ketika `git ls-files` diperiksa, maka tidak ada APK, keystore, kata sandi, atau kunci API, dan kunci API tidak terlihat di video.

### T-022 — Perbaikan server dari tes HP
- **Tujuan:** yang salah waktu dites di HP asli tidak muncul lagi saat dinilai juri.
- **Cara tes:** tes otomatis, ditambah beberapa pertanyaan ke model asli dengan barang yang sama seperti di HP.
- **Bergantung pada:** T-017 · **Branch:** `fix/t-022-phone-test-server`

#### Acceptance criteria
- [x] **AC-1 (harga Shopee):** Ketika teks Share dari Shopee memuat "seharga Rp…", maka kartu dan perbandingannya memakai harga itu. SiPasti tidak lagi menyebut barang yang lebih mahal di Tokopedia sebagai pilihan yang lebih murah.
- [x] **AC-2 (dua barang):** Ketika dua barang dilampirkan dan user bertanya "mending mana?", maka yang dibandingkan dua barang itu, bukan barang ketiga hasil pencarian.
- [x] **AC-3 (rating):** Ketika sebuah barang belum punya penilaian, maka jawabannya tidak bilang tokonya belum punya rating.
- [x] **AC-4 (saran):** Ketika saran pertanyaan tampil, maka tidak ada kode dalam seperti "BRG8" di dalamnya.
- [x] **AC-5 (kartu macet):** Ketika link barang lama dibuka, maka server tetap menjawab paling lama 20 detik.

### T-023 — Perbaikan aplikasi dari tes HP
- **Tujuan:** sama dengan T-022, untuk bagian aplikasinya.
- **Cara tes:** tes unit dan emulator, lalu diulang di HP asli.
- **Bergantung pada:** T-017, T-020 · **Branch:** `fix/t-023-phone-test-app`

#### Acceptance criteria
- [x] **AC-1 (ke bawah):** Ketika tombol panah ke bawah ditekan, maka chat bergulir sampai akhir jawaban terakhir dan tombolnya hilang.
- [x] **AC-2 (kartu macet):** Ketika kartu barang belum terbuka dalam 25 detik, maka muncul "Coba lagi" dengan pesan soal barangnya, bukan soal jawaban.
- [x] **AC-3 (barang yang sama):** Ketika barang yang sama di-Share dua kali, maka kartunya tetap satu, walaupun link pendeknya berbeda.
- [x] **AC-4 (varian):** Ketika kartu dengan varian dibuka di Tokopedia, maka SiPasti mengingatkan varian mana yang harus dipilih. Aplikasi Tokopedia 45.4.15 selalu membuka varian bawaannya, sudah dicoba dengan enam bentuk link.
- [x] **AC-5 (harga Shopee):** Ketika teks Share Shopee memuat harga, maka harganya tampil di kartu sebelum user bertanya.

### T-025 — Batas pertanyaan harian
- **Tujuan:** saldo AI tidak habis sebelum penilaian selesai, walaupun kunci API-nya diambil orang dari APK publik (D-029).
- **Cara tes:** tes otomatis di server dan aplikasi, lalu server uji dengan batas kecil.
- **Bergantung pada:** T-019, T-020 · **Branch:** `feat/t-025-daily-limit`

#### Acceptance criteria
- [ ] **AC-1 (batas):** Ketika satu jaringan internet sudah mengirim 40 pertanyaan hari itu, atau semua orang bersama-sama sudah 300, maka pertanyaan berikutnya ditolak tanpa memanggil model dan mesin pencari.
- [ ] **AC-2 (yang dihitung):** Ketika kartu barang dibuka, pantauan dicek, jempol dikirim, atau pertanyaannya ditolak sebelum diproses, maka hitungannya tidak bertambah.
- [ ] **AC-3 (hari baru):** Ketika lewat pukul 00.00 WIB, maka hitungannya mulai dari nol. Ketika server dinyalakan ulang, hitungannya tidak hilang.
- [ ] **AC-4 (pesan):** Ketika batasnya tercapai, maka aplikasi bilang jatah hari ini habis dan bisa dicoba lagi besok, bukan hitungan detik. Pertanyaannya tidak hilang, dan kartu, Riwayat, serta pantauan tetap bisa dipakai.
- [ ] **AC-5 (angka):** Ketika angkanya diganti di `.env` server, maka batasnya ikut berubah. Pemakaian hari ini terlihat di `/health`.
- [ ] **AC-6 (privasi):** Alamat internet user tidak disimpan apa adanya, dan hitungannya dihapus sesudah harinya lewat.
