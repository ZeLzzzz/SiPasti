# Desain

- **Status visual:** final (tanpa mockup, D-006)
- **Acuan:** [demo web](https://sipasti-api.zelzz.dev/demo/) dan [prototipe Sabri](https://github.com/ZeLzzzz/SiPasti/tree/ui-prototype/docs/research/design/prototype). Gambar layar chat dan kartu ada di [`hasil-demo.md`](https://github.com/ZeLzzzz/SiPasti/blob/b380bb574e2389cb2c6d5ccb8226e1fe59b2adf8/backend/docs/hasil-demo.md).

## Arah visual
Biru gelap dengan aksen biru langit, tenang, satu aksi utama per layar. Bentuknya mengikuti demo web. Yang **tidak** ditiru: tombol mengambang, langkah izin overlay dan baca layar, halaman Shopee simulasi, kolom kunci API, tombol foto, halaman dan pesan soal hal yang diingat (D-024), dan warna verdict sebagai tanda "cocok/tidak cocok" (jawaban sekarang teks bebas).

Aplikasinya sudah jalan dengan tampilan polos (T-001). Dokumen ini menjelaskan bentuk akhirnya; file yang diubah untuk tiap bagian ada di [`BACKLOG.md`](../BACKLOG.md).

## Layar
| Layar | Tujuan | Isi utama | Ticket |
|---|---|---|---|
| Panel SiPasti (dari Share) | Bertanya soal barang yang baru dibagikan | Layar chat yang sama di dalam panel dari bawah, dengan toko yang digelapkan di belakangnya (D-011). Tutup kembali ke toko, atau tarik bagian atas panel ke atas / tekan "Buka di aplikasi" untuk lanjut penuh di aplikasi (D-032) | T-014, T-015, T-016, T-027 |
| Chat | Bertanya dan membaca jawaban | Kepala (tombol kembali/tutup, judul, pil kanan: "Buka di aplikasi" hanya di panel Share, "Chat baru", menu), isi obrolan, kartu, saran, kolom ketik | T-014, T-015, T-016, T-027 |
| Penjelasan Share | Mengajari satu hal: pakai tombol Share | Logo 76dp, "Cek dulu cocoknya, baru checkout.", tiga langkah Share, tombol "Mulai", atau "Selesai" kalau dibuka lagi dari Pengaturan | T-011 |
| Beranda | Masuk ke chat dan melihat riwayat | Logo, tombol Pengaturan, "Riwayat cek", tombol "Chat dengan SiPasti". Kalau ada chat yang berisi: "Lanjutkan chat" atau "Lanjut tanya 2 barang", dan tombol teks "Chat baru" di bawahnya | T-013 |
| Pengaturan | Melihat lagi cara pakai dan info aplikasi | "Cara pakai Share", "Tentang" | T-012 |

Teks langkah di layar penjelasan: "Buka barang di Tokopedia atau Shopee" → "Tekan Share, pilih SiPasti" → "Tanya apa saja, bisa sampai tiga barang".

## Komponen
- **Panel Share:** tinggi 90% layar di bawah status bar, dan seluruhnya saat HP diputar; sudut atas 28dp; pegangan 32×4dp; toko di belakang digelapkan 50%. Sabri boleh mengubah angkanya. Ditutup dengan digeser ke bawah, ketukan di bagian gelap, ketukan pegangan, "Tutup", atau tombol kembali. Untuk lanjut penuh di aplikasi (D-032), bagian atas panel (pegangan dan kepala chat, selebar panel) bisa ditarik ke atas mengikuti jari sampai layar penuh, atau lewat tombol ikon `ic_expand` ("Buka di aplikasi") di sebelah kiri ikon "Chat baru" di kepala chat.
- **Kartu barang di kolom ketik:** tinggi minimal 64dp, foto 48dp radius 12, nama satu baris, harga + varian, "Tokopedia · nama toko", tombol hapus 48dp.
- **Pilihan chat di panel Share:** satu baris di atas kartu barang, hanya kalau chat-nya sudah berisi: "Lanjut di “judul chat”" satu baris (dua kalau font HP besar), disingkat kalau panjang, dan tombol teks "Chat baru" yang selalu utuh. Disembunyikan kalau ruangnya terlalu pendek, misalnya waktu HP diputar; ikon pensil di kepala chat tetap ada.
- **Gelembung user:** latar `primary`, rata kanan, lebar maksimal 88%. Barang yang ikut terkirim tampil di dalamnya. Radius 18dp, sudut kanan bawah 6dp.
- **Jawaban SiPasti:** tanpa gelembung, selebar layar. Di bawahnya "Salin", "Bagikan", dan dua jempol; jempol yang dipilih ikonnya terisi. Hanya sapaan di chat kosong yang memakai gelembung `primaryContainer`.
- **Menu chat:** "Bagikan", "Sematkan", "Ganti nama", "Cara pakai", "Kirim masukan", "Hapus chat". Yang butuh isi obrolan tidak tampil di chat kosong.
- **Kartu di jawaban:** foto 64dp, nama maksimal dua baris, harga, "Varian: …", toko dan "Rating 4,9 (583)", lalu "Buka di Tokopedia", atau "Lihat harga di Shopee" kalau harganya tidak ada. Satu jawaban bisa membawa sampai 10 kartu; semuanya tersusun ke bawah sesuai urutan dari server.
- **Kartu pengajuan pantauan:** di bawah jawaban saat SiPasti mengajukan pantauan harga; foto dan nama barang, harga sekarang, batas harga, jadwal cek, tombol "Setujui", "Ubah", dan "Nggak usah", lalu berubah jadi "Dipantau" dengan hasil cek pertama atau "Nggak dipantau".
- **Pantauan harga di Beranda:** di atas "Riwayat cek", hanya tampil kalau ada pantauan; tiap kartu memuat nama barang, harga terakhir, batas harga, status, waktu cek terakhir, "Cek sekarang", dan "Berhenti".
- **Sumber:** satu baris terlipat, "2 halaman dibuka". Halaman yang sudah punya kartu tidak ada di daftar ini, jadi kalau jawabannya punya kartu, tulisannya "2 halaman lain dibuka".
- **Saran:** pil 48dp yang bisa digeser ke samping, di atas kolom ketik.
- **Kolom ketik:** radius 27dp, tombol kirim bulat 44dp dengan area sentuh 48dp, bertambah tinggi sampai 88dp.
- **Catatan di bawah tiap jawaban**: "Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout." 12sp, warna `onSurfaceMuted`.

## State penting
- **Kartu dimuat:** lingkaran berputar, "Membuka produk…".
- **Kartu gagal:** "Produk belum bisa dibuka", alasannya, "Coba lagi", tombol hapus.
- **Barang hilang:** "Produk ini sudah tidak ada. Hapus, lalu coba link lain".
- **Nama tidak terbaca:** kolom "Ketik nama barangnya".
- **Harga atau foto tidak ada:** baris harga dihilangkan, foto diganti ikon label. Jangan pernah "Rp0".
- **Keranjang penuh:** "Maksimal tiga barang sekali tanya. Hapus salah satu dulu, ya."
- **Belum bertanya:** gelembung pembuka "Share barang dari Shopee atau Tokopedia, terus tanya apa aja. Bisa sampai tiga barang sekaligus kalau mau dibandingin.". Satu kartu: "Worth it gak?", "Ada yang lebih murah?", "Cocok buat aku?". Dua atau lebih: "Mending yang mana?", "Bedanya apa?", "Mana yang lebih worth it?".
- **Sedang bekerja:** daftar langkah dari server; baris terakhir memuat detik yang sudah lewat. Hilang begitu jawaban mulai tampil.
- **Gagal menjawab:** kartu `errorPanel` di dalam obrolan, dengan alasan dan satu tombol.
- **Riwayat kosong:** "Belum ada riwayat cek. Share barang dari Tokopedia atau Shopee buat mulai."

## Aksesibilitas & responsif
- Area sentuh minimal 48dp; tombol ikon punya `contentDescription`.
- Ukuran font sistem 200% tetap terbaca tanpa teks terpotong di tombol.
- Animasi berhenti kalau animasi sistem dimatikan.
- Tidak ada informasi yang hanya dibedakan lewat warna.

## Token
Diambil dari `:root` di `assets/app.css` demo web; isinya sama dengan prototipe Sabri.

| Token Compose | Nilai | Kegunaan |
|---|---|---|
| `primary` / `onPrimary` | `#38BDF8` / `#041E2E` | Aksi utama, gelembung user |
| `primaryContainer` / `onPrimaryContainer` | `#12315A` / `#CFEBFF` | Gelembung sapaan di chat kosong |
| `secondaryContainer` / `onSecondaryContainer` | `#0F2F38` / `#BDF4EC` | Aksen kedua |
| `surface`, `background` / `onSurface`, `onBackground` | `#071021` / `#EAF3FF` | Latar dan teks |
| `surfaceContainerLowest` | `#0C1730` | Kartu, kolom ketik |
| `surfaceContainerLow` | `#101F3D` | Kartu ditekan |
| `surfaceContainer` | `#15284A` | Latar ikon pengganti foto |
| `surfaceContainerHigh` | `#1B345C` | Tombol nonaktif |
| `onSurfaceVariant` | `#B6CAE8` | Teks kedua |
| `onSurfaceMuted` (di luar Material) | `#8AA3CA` | Keterangan kecil |
| `outline` / `outlineVariant` | `#4A679B` / `#243A63` | Garis |
| `inverseSurface` / `inverseOnSurface` / `inversePrimary` | `#EAF3FF` / `#071021` / `#0369A1` | Snackbar |
| `scrim` | `#01050E`, alpha 62% | Lapisan gelap |
| `error` / `errorContainer` / `onErrorContainer` | `#FFB4AB` / `#5C1A14` / `#FFDAD6` | Error Material |
| `errorPanel` / `errorPanelBorder` (di luar Material) | `#4A1F1A` / `#7A342C` | Kartu gagal di chat |
| `success` (di luar Material) | `#7BE8B0` | Centang langkah selesai |

Role Material lain diisi dari tabel ini, jangan dibiarkan ungu bawaan.

| Teks (Figtree) | Ukuran / tinggi baris / tebal |
|---|---|
| Judul besar | 28 / 34 / 800 |
| Judul layar | 22 / 28 / 800 |
| Judul bagian | 18 / 24 / 700 |
| Isi | 16 / 24 / 400 |
| Isi chat | 15 / 22 / 400 |
| Label | 14 / 20 / 600 |
| Keterangan | 12 / 16 / 500 |

- **Jarak:** 4, 8, 12, 16, 20, 24, 32dp; tepi layar 20dp.
- **Radius:** 8, 12, 16 (kartu kecil), 20 (kartu), 24, 28dp, dan penuh (pil).
- **Gerak:** 150, 220, 300 ms; easing `cubic-bezier(0.2, 0, 0, 1)`.
- **Font:** file di prototipe berformat WOFF2, yang tidak bisa dipakai sebagai font Android. Ambil TTF Figtree dari Google Fonts dan sertakan lisensi OFL-nya.
