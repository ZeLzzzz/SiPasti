# F-006 — Pantau harga

- **Tujuan:** user yang merasa barangnya kemahalan tidak perlu bolak-balik mengecek. SiPasti mengajukan, user memutuskan, server yang bekerja.
- **Kenapa sekarang:** lomba mewajibkan satu aksi agent yang menunggu persetujuan user, dan terlihat di video (D-028).
- **Keputusan terkait:** D-005, D-014, D-024, D-028. Bentuk data dan endpoint ada di [`plan.md`](plan.md).

## Alur
1. User bilang "kemahalan, kabarin kalau di bawah 350 ribu" → SiPasti membuka halaman barangnya → kartu pengajuan muncul di bawah jawaban.
2. User menekan **Setujui**, mengubah batas harga atau lamanya lewat **Ubah**, atau menekan **Nggak usah**.
3. Setelah disetujui, server langsung mengecek sekali, lalu tiap 6 jam sampai harganya tercapai atau waktunya habis.
4. Harga tercapai → notifikasi di HP, dan statusnya terlihat di Beranda.

## Aturan
- SiPasti hanya bisa **mengajukan**. Yang bisa memulai pemantauan cuma ketukan user, dan itu dijaga kode server, bukan cuma instruksi ke model.
- Hanya barang Tokopedia, karena halaman Shopee tidak menampilkan harga.
- Barang yang punya beberapa varian baru diajukan sesudah variannya jelas.
- Bawaannya dicek tiap 6 jam selama 14 hari. User bisa memilih 7, 14, atau 30 hari.
- Paling banyak 5 pantauan aktif per HP.
- Satu pengecekan tidak memanggil model AI dan tidak memakai kuota pencarian.

## Di luar fitur ini
- Membeli atau memasukkan ke keranjang, Shopee, akun, notifikasi lewat server Google, dan grafik harga.

## Tickets

### T-019 — Server: pengajuan, persetujuan, dan pengecekan harga
- **Tujuan:** server menyimpan pengajuan, menunggu persetujuan, lalu mengecek harganya sendiri.
- **Cara tes:** tes otomatis dengan halaman toko tiruan, ditambah beberapa obrolan ke model asli dari server uji.
- **Bergantung pada:** — · **Branch:** `feat/t-019-price-watch-server`

#### Acceptance criteria
- [x] **AC-1 (pengajuan):** Ketika user minta dikabari kalau harganya turun, maka jawabannya membawa satu pengajuan berisi barang, harga sekarang, batas harga, jarak cek, dan lamanya. Belum ada yang dipantau, dan jawabannya tidak mengaku sudah memantau.
- [x] **AC-2 (tanpa persetujuan):** Ketika pengajuan ditolak, atau 24 jam tidak dijawab, maka harganya tidak pernah dicek. Tidak ada alat yang membuat agent bisa menyetujuinya sendiri.
- [x] **AC-3 (disetujui):** Ketika user menyetujui, dengan atau tanpa mengubah batas harga dan lamanya, maka harganya langsung dicek sekali dan jadwal berikutnya tersimpan. Menyetujui dua kali tidak membuat dua pantauan.
- [x] **AC-4 (tercapai):** Ketika harga varian yang sama sudah di batas atau di bawahnya dan stoknya ada, maka statusnya `reached` dan pengecekan berhenti.
- [x] **AC-5 (halaman bermasalah):** Ketika halamannya gagal dibuka, maka dicoba lagi satu jam kemudian. Ketika barangnya sudah dihapus, atau gagal 8 kali berturut-turut, maka statusnya `unavailable`.
- [x] **AC-6 (milik siapa):** Ketika HP lain mencoba melihat, menyetujui, mengecek, atau menghentikan sebuah pantauan, maka isinya tidak terlihat dan pantauannya tidak berubah.
- [x] **AC-7 (tidak perlu dipantau):** Ketika batas harganya tidak di bawah harga sekarang, atau barangnya dari Shopee, maka tidak ada pengajuan dan SiPasti menjelaskan alasannya.
- [x] **AC-8 (restart):** Ketika server dinyalakan ulang, maka pantauan yang sudah disetujui tetap dicek sesuai jadwalnya.

### T-020 — Aplikasi: kartu pengajuan, Pantauan harga, dan notifikasi
- **Tujuan:** user bisa menyetujui, mengubah, menolak, dan menghentikan pemantauan dari HP.
- **Cara tes:** tes unit dengan server tiruan, seluruh alur di emulator Android 10 dan 15, lalu di HP asli.
- **Bergantung pada:** kontrak di `plan.md`; server asli dari T-019 untuk tes di HP · **Branch:** `feat/t-020-price-watch-app`

#### Acceptance criteria
- [x] **AC-1 (kartu):** Ketika jawaban membawa pengajuan, maka di bawahnya ada kartu berisi nama barang, harga sekarang, batas harga, jarak cek, lamanya, dan tombol "Setujui", "Ubah", dan "Nggak usah".
- [x] **AC-2 (ubah):** Ketika "Ubah" ditekan, maka batas harga dan lamanya bisa diganti sebelum disetujui. Batas kosong atau nol tidak bisa disetujui.
- [x] **AC-3 (hasil):** Ketika disetujui, maka kartunya berubah jadi "Dipantau" dengan hasil cek pertama. Ketika ditolak, kartunya jadi "Nggak dipantau". Dua-duanya tetap begitu saat chat dibuka lagi dari Riwayat.
- [x] **AC-4 (gagal):** Ketika internet putus atau server error saat menekan tombol, maka kartunya tetap bisa ditekan lagi dan alasannya terlihat.
- [x] **AC-5 (Beranda):** Ketika ada pantauan, maka Beranda menampilkan "Pantauan harga" di atas "Riwayat cek": nama barang, harga terakhir, batas harga, status, waktu cek terakhir, "Cek sekarang", dan "Berhenti". Tanpa pantauan, bagian itu tidak ada.
- [x] **AC-6 (notifikasi):** Ketika harga tercapai, maka muncul satu notifikasi walaupun aplikasinya ditutup, dan ketukannya membuka SiPasti. Izin notifikasi baru diminta setelah user menyetujui pantauan pertamanya, dan kalau ditolak semuanya tetap jalan tanpa notifikasi.
- [x] **AC-7 (panel Share):** Ketika chat dibuka lewat panel Share, maka kartu pengajuan dan tombolnya sama dengan di aplikasi.
- [x] **AC-8 (tombol terlihat):** Ketika jawaban yang membawa pengajuan selesai, maka ketiga tombolnya terlihat tanpa menggulir dan tidak tertutup panah, juga di panel Share.

### T-021 — Desain kartu pengajuan dan Pantauan harga
- **Tujuan:** langkah persetujuannya paling jelas di layar, karena di situ user memegang kendali.
- **Cara tes:** Preview semua keadaan, dan screenshot sebelum dan sesudah di PR.
- **Bergantung pada:** T-020 · **Branch:** `style/t-021-price-watch`
- **File:** `ui/chat/WatchProposalCard.kt`, `ui/home/WatchList.kt`

#### Acceptance criteria
- [ ] **AC-1:** "Setujui" adalah tombol paling menonjol di kartu, dan "Nggak usah" tetap mudah ditemukan.
- [ ] **AC-2:** Menunggu persetujuan, dipantau, tercapai, tidak tersedia, dan selesai bisa dibedakan tanpa mengandalkan warna saja.
- [ ] **AC-3:** Tidak ada teks yang terpotong di ukuran huruf 200% dan saat HP diputar.
