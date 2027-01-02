# F-001 — Aplikasi dasar

- **Tujuan:** aplikasi sudah jalan utuh dengan tampilan polos, sehingga desainnya bisa dikerjakan tanpa menyentuh logika.
- **Keputusan terkait:** D-003, D-007, D-008, D-010, D-024, D-025, D-026, D-031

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

### T-026 — Chat baru yang langsung terlihat
- **Tujuan:** user bisa bertanya soal barang yang tidak berhubungan dengan chat terakhir tanpa mencari ikon pensil.
- **Cara tes mandiri:** tanya soal satu barang, Share barang lain, lalu tekan "Chat baru" di atas kartunya. Ulangi dari Beranda.
- **Bergantung pada:** T-013, T-016, T-018
- **Keputusan terkait:** D-012, D-031
- **Branch:** `feat/t-026-new-chat`

#### Acceptance criteria
- [x] **AC-1 (Beranda):** Ketika chat yang sedang dibuka berisi pesan, maka "Chat baru" terlihat di bawah "Lanjutkan chat" atau "Lanjut tanya N barang". Ketika tidak ada, maka tombolnya hanya satu.
- [x] **AC-2 (panel, lanjut):** Ketika barang di-Share dan chat-nya sudah berisi, maka "Lanjut di “judul chat”" dan "Chat baru" ada di atas kartu, dan pertanyaan yang langsung dikirim tetap masuk ke chat itu.
- [x] **AC-3 (panel, baru):** Ketika "Chat baru" ditekan, maka chat-nya kosong, kartu dan ketikannya tetap ada, pilihannya hilang, dan tidak ada yang terkirim sendiri. Pertanyaan berikutnya hanya membawa barang yang belum pernah ditanyakan.
- [x] **AC-4 (tanpa pilihan):** Ketika chat-nya kosong, atau semua kartunya sudah dikirim atau dihapus, maka pilihannya tidak ada.
- [x] **AC-5 (sedang menjawab):** Ketika "Chat baru" ditekan saat SiPasti masih menjawab, atau tepat saat koneksinya gagal, maka jawaban dan errornya tidak masuk ke chat baru. Pertanyaan lamanya ada di Riwayat dengan "Coba lagi".
- [x] **AC-6 (Riwayat):** Ketika "Chat baru" ditekan tanpa bertanya, maka Riwayat tidak bertambah. Chat lama, termasuk yang disematkan, tetap bisa dibuka.
- [x] **AC-7 (cara pakai):** Ketika cara pakai dibuka lagi dari Pengaturan atau menu chat, maka tombolnya "Selesai" dan kembali ke layar asalnya, juga sesudah HP diputar. Chat dan kartunya tidak berubah. Kunjungan pertama tetap "Mulai".
- [x] **AC-8 (layar sempit):** Ketika lebar layarnya 320dp, judulnya panjang, atau font HP 200%, maka "Chat baru" tetap utuh.

#### Di luar ticket ini
- Panel layar penuh, membuka panel di aplikasi, perilaku di daftar aplikasi terakhir, dan perubahan server.
