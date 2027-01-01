# F-005 — Desain layar

Aplikasinya sudah jalan dengan tampilan polos. Tujuan di sini cuma satu: membuatnya terlihat seperti desain di [`DESIGN.md`](../../design/DESIGN.md).

## Cara kerja
1. Ambil ticket-mu di [`BACKLOG.md`](../../BACKLOG.md), lalu buat branch-nya.
2. Ubah hanya file yang tertulis di ticket itu.
3. Lihat hasilnya di Preview.
4. Buka PR dengan screenshot sebelum dan sesudah. Hazel yang me-merge.

Contoh lengkap dengan perintahnya ada di `CONTRIBUTING.md` bagian 6.

## Berlaku untuk semua ticket
- Warna dan font diambil dari `MaterialTheme`, bukan kode warna yang ditulis di layar.
- Semua Preview di file yang diubah tampil tanpa teks terpotong. Untuk mengecek font HP yang besar, tambahkan `@Preview(fontScale = 2f)`.
- Jangan mengganti nama atau parameter fungsi yang dipakai file lain, misalnya `TopBar` dan `MessageBox`.
- Butuh file lain, library baru, atau data yang belum ada? Tanya Hazel dulu.

## T-002 — Warna, font, dan logo
Selesai kalau:
- [ ] Latar aplikasi `#071021`, warna utama `#38BDF8`, dan warna lain sama dengan tabel token di `DESIGN.md`.
- [ ] Tetap gelap walaupun HP-nya bertema terang.
- [ ] Semua teks memakai Figtree, dan file lisensinya ada di repo.
- [ ] Logo tas bercentang tampil utuh di daftar aplikasi.
- [ ] Ikon untuk semua layar sudah ada di `res/drawable`, supaya ticket lain tinggal memakainya.

Font di prototipe berformat WOFF2, yang tidak bisa dipakai Android. Ambil TTF-nya dari Google Fonts.

Ikon status bar yang selalu terang di `MainActivity.kt` dan `ShareActivity.kt` dikerjakan Hazel di T-018.

## T-011 — Layar penjelasan Share
Selesai kalau:
- [ ] Logo, judul, tiga langkah Share, dan tombol "Mulai" tampil sesuai `DESIGN.md`. Logonya datang dari T-002.
- [ ] Waktu HP diputar, isinya bisa digulung sampai tombol "Mulai" terlihat.

## T-012 — Pengaturan
Selesai kalau:
- [ ] "Cara pakai Share", "Tentang", dan versi tampil sesuai `DESIGN.md`.
- [ ] Pesan "Kunci API belum diisi" tetap terlihat di Preview yang tanpa kunci.

## T-013 — Beranda dan baris atas
Dimulai dari `main` sesudah PR #4 dan T-018 di-merge.

Selesai kalau:
- [ ] Tiap baris riwayat menampilkan nama barang atau pertanyaan, dan waktunya.
- [ ] Chat yang disematkan (`HomeChat.isPinned`) diberi ikon `ic_pin` di Riwayat. Urutannya sudah diatur di luar layar ini.
- [ ] Teks untuk riwayat kosong sesuai `DESIGN.md`.
- [ ] Tombol yang diganti ikon tetap punya `contentDescription`, supaya dibacakan TalkBack.

## T-014 — Pertanyaan dan jawaban
Selesai kalau:
- [ ] Pertanyaan di gelembung kanan dan jawaban tanpa gelembung, sesuai `DESIGN.md`. Tebal, daftar, dan link tetap terbaca.
- [ ] Langkah yang selesai dan yang masih berjalan dibedakan dengan tanda, bukan warna saja.
- [ ] Kalimat "Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout." masih ada.

## T-015 — Kartu barang
Selesai kalau:
- [ ] Foto, nama, harga, varian, dan toko tampil sesuai `DESIGN.md`, di atas kolom ketik dan di jawaban.
- [ ] Kalau harga tidak ada, barisnya hilang. Kalau foto tidak ada, gantinya ikon. "Rp0" tidak pernah tampil.
- [ ] Kartu yang dimuat, gagal, atau barangnya hilang punya tulisan yang jelas dan tombol "Hapus".

## T-016 — Panel Share, susunan chat, dan kolom ketik
Selesai kalau:
- [ ] Kolom ketik, tombol kirim, dan saran sesuai `DESIGN.md`.
- [ ] Tinggi, sudut, dan pegangan panel sesuai `DESIGN.md`, dan toko di belakangnya tetap terlihat.
- [ ] Waktu keyboard terbuka dengan dua kartu, kolom ketik dan tombol kirim tetap terlihat. Ini dicek di HP.
- [ ] Waktu gagal, alasannya dan tombol "Coba lagi" tampil di dalam obrolan.

## T-018 — Tombol di chat berfungsi
Bukan ticket desain: Hazel yang mengerjakan, dan logikanya ikut berubah (D-027).

Selesai kalau:
- [ ] "Hapus chat" meminta konfirmasi, menghentikan jawaban, dan menghapus chat dari riwayat di HP.
- [ ] Nama baru tampil di kepala chat dan Riwayat, juga sesudah bertanya lagi dan aplikasi dimatikan.
- [ ] Chat yang disematkan ada di atas Riwayat. Batas 20 chat hanya menghitung yang tidak disematkan, jadi yang disematkan tidak pernah dibuang.
- [ ] Jempol tersimpan di jawabannya dan terkirim ke server. Kalau gagal, kembali seperti semula dan ada pesannya.
- [ ] "Kirim masukan" yang gagal tidak menghapus ketikan.
- [ ] Teks yang disalin dan dibagikan tidak memuat tanda Markdown.

## T-024 — Kartu dan judul chat saat layar sempit
Ketahuan di HP Realme, Android 13, ukuran huruf normal.

Selesai kalau:
- [ ] Judul chat di atas tidak menumpuk dengan tulisan yang lewat di belakangnya.
- [ ] Waktu keyboard terbuka dengan dua kartu, dua-duanya bisa dikenali, bukan cuma yang pertama.
- [ ] Pesan "Maksimal tiga barang sekali tanya" tidak mendorong judul chat keluar dari layar.
