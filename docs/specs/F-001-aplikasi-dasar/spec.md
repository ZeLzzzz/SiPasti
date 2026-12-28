# F-001 — Aplikasi dasar

- **Tujuan:** aplikasi sudah jalan utuh dengan tampilan polos, sehingga desainnya bisa dikerjakan tanpa menyentuh logika.
- **Keputusan terkait:** D-003, D-007, D-008, D-010, D-024, D-025, D-026

## Alur
1. Share barang → panel di atas toko → kartu → bertanya → langkah kerja → jawaban mengalir → kartu, sumber, saran.
2. Tutup → Share barang kedua → kedua barang ada → "mending mana?" → perbandingan.
3. Buka dari ikon → penjelasan Share (sekali) → Beranda → riwayat atau chat → Pengaturan.

## Di luar fitur ini
- Desain (F-005), foto, login, dan ingatan soal user antar-chat.

## Tickets

### T-001 — Aplikasi lengkap dengan tampilan polos
- **Tujuan:** semua yang dilakukan aplikasi sudah jalan sebelum ada yang mulai mendesain.
- **Cara tes mandiri:** isi kunci di `local.properties`, Run di HP, Share dua barang Tokopedia bergantian, lalu tanya "mending mana?".
- **Bergantung pada:** —
- **Keputusan terkait:** D-011 sampai D-016, D-025, D-026
- **Di-merge lewat:** [PR #2](https://github.com/ZeLzzzz/SiPasti/pull/2), 2026-12-28

#### Acceptance criteria
Centang = lulus di tes unit atau di emulator Android 10 dan 15 dengan server tiruan. HP sungguhan dan toko asli dicek di T-017.
- [x] **AC-1 (Share):** Ketika teks Share Tokopedia dikirim ke SiPasti lewat daftar Share Android, maka kartu dengan foto, nama, harga, dan toko tampil, dan tidak ada pertanyaan yang terkirim sendiri.
- [x] **AC-2 (jawaban):** Ketika bertanya, maka langkah kerja dan teks jawaban mengalir, teks sebelum `reset` hilang, lalu kartu, sumber, dan saran tampil.
- [x] **AC-3 (banding):** Ketika barang pertama sudah atau belum ditanyakan, proses aplikasinya dimatikan, lalu barang kedua di-Share, maka keduanya masih ada dan "Mending yang mana?" dijawab di chat yang sama.
- [x] **AC-4 (gagal):** Ketika server membalas 401, 429, atau 5xx, stream putus, atau tidak ada internet, maka alasannya tampil dan "Coba lagi" mengirim pertanyaan yang sama; tidak ada percobaan ulang otomatis.
- [x] **AC-5 (tanpa kunci):** Ketika dibangun tanpa kunci API, maka build berhasil dan aplikasi menulis "Kunci API belum diisi".
- [x] **AC-6 (layar lain):** Ketika dibuka dari ikon, maka penjelasan Share tampil sekali, dan riwayat bisa dibuka lagi dari Beranda.
- [x] **AC-7 (panel):** Ketika barang di-Share, maka panel naik di atas aplikasi asal yang tetap terlihat, dan "Tutup", geser ke bawah, ketukan di bagian gelap, serta tombol kembali mengembalikan pengguna ke halaman yang sama.

#### Di luar ticket ini
- Warna, font, logo, dan ikon.
