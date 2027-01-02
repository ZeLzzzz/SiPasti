# F-001 — Aplikasi dasar

- **Tujuan:** aplikasi sudah jalan utuh dengan tampilan polos, sehingga desainnya bisa dikerjakan tanpa menyentuh logika.
- **Keputusan terkait:** D-003, D-007, D-008, D-010, D-024, D-025, D-026, D-031, D-032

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

### T-027 — Panel Share bisa dibuka penuh di aplikasi
- **Tujuan:** sesudah barang yang dicari ketemu, user bisa memindahkan chat dari panel Share ke aplikasi layar penuh tanpa gangguan toko di belakang dan tanpa dua kartu SiPasti di daftar aplikasi terakhir.
- **Cara tes mandiri:** Share barang dari toko, ketik pertanyaan (jangan kirim), tarik pegangan atau kepala chat ke atas atau tekan ikon "Buka di aplikasi". Ulangi juga saat jawaban sedang mengalir dan saat aplikasi belum pernah dibuka dari ikonnya.
- **Bergantung pada:** T-001, T-016, T-026
- **Keputusan terkait:** D-011, D-012, D-032
- **Branch:** `feat/t-027-open-in-app`

#### Acceptance criteria
- [ ] **AC-1 (geser ke atas):** Ketika jalur atas panel (pegangan atau kepala chat, selebar panel) ditarik ke atas melewati sekitar 64dp atau disentak cepat, maka panel mengikuti jari lalu aplikasi terbuka penuh di chat yang sama. Tarikan lebih pendek dan lambat mengembalikan panel. Geseran dari isi obrolan, kartu barang, saran, atau kolom ketik tidak pernah membuka aplikasi.
- [ ] **AC-2 (tombol):** Ketika chat tampil di panel Share (termasuk varian layar penuh `SHOW_AS_PANEL = false`), maka tombol ikon "Buka di aplikasi" ada di kepala chat sebelah kiri ikon "Chat baru". Tombol ini tidak muncul di aplikasi utama. Pada layar 320dp dan font 200%, semua tombol di kepala chat tetap utuh.
- [ ] **AC-3 (yang ikut pindah):** Ketika pindah ke aplikasi, maka barang di keranjang, isi obrolan, ketikan yang belum dikirim, dan jawaban yang masih mengalir ikut tanpa permintaan kedua dan tanpa terkirim sendiri. Ketikan dari panel menang kalau berisi; kalau kosong, ketikan yang sudah ada di aplikasi tetap dipakai.
- [ ] **AC-4 (pemakaian pertama):** Ketika penjelasan Share belum pernah dilihat lalu user pindah dari panel ke aplikasi, maka chat langsung terbuka tanpa kilasan layar penjelasan, dan penjelasan Share tetap muncul saat aplikasi dibuka dari ikonnya berikutnya.
- [ ] **AC-5 (sesudahnya):** Ketika pindah ke aplikasi, maka tugas panel tertutup tanpa kilasan toko di antaranya, tombol kembali dari chat menuju Beranda, dan keluar dari Beranda tidak membuka panel lama. Ketukan ganda atau ketukan saat panel sedang menutup membuka aplikasi paling banyak sekali.
- [ ] **AC-6 (permintaan terbaru & stabil):** Ketika aplikasi sebelumnya ditinggal di layar mana pun (Penjelasan, Beranda, Chat, atau Pengaturan), maka pindah dari panel tetap membuka Chat. Notifikasi pantauan harga sesudahnya tetap membuka Beranda, dan sebaliknya. Rotasi, proses mati, atau buka dari daftar aplikasi terakhir tidak memaksa Chat lagi atau mengisi ketikan lama.
- [ ] **AC-7 (daftar aplikasi terakhir):** Ketika panel sudah pindah ke aplikasi, hanya ada satu tugas SiPasti di daftar aplikasi terakhir. Ketika panel ditinggal lewat Home dan aplikasi lain dibuka di depan, `ShareActivity` tidak muncul di daftar aplikasi terakhir yang terlihat, sementara keranjang dan jawaban yang sedang berjalan tetap hidup (`AnswerService`) dan bisa dilanjutkan dari ikon aplikasi atau Share berikutnya.

#### Di luar ticket ini
- Perubahan server, penataan ulang judul panjang di layar sempit (T-024), dan perubahan izin atau alur Share di luar panel.
