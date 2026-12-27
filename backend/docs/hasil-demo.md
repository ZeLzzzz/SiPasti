# Hasil demo SiPasti

Isi halaman ini jawaban asli SiPasti dari percobaan tanggal 27 Desember 2026, untuk tim dan persiapan demo hackathon. Tanda `…` berarti dipotong. Cara memakai API-nya ada di [android.md](android.md).

Semua jawaban dari versi backend tepat sebelum perbaikan teks Share dan foto barang; bagian yang dicoba di sini tidak berubah. Beberapa pesan pertama memakai ulang temuan yang sudah tersimpan, jadi lebih cepat; itu ditandai **(tersimpan)**.

Screenshot-nya dari demo web. Demo web itu sendiri **tidak ada di branch ini**.

## Ringkasnya

| Kasus | Waktu per pesan | Yang ditunjukkan |
|---|---|---|
| [Charger, IdeaPad 3, A54, lalu T480](#1-charger-untuk-laptop-dan-hp) | 2 sampai 10 detik | Bertanya dulu, jujur kalau belum pasti, kesimpulan berubah saat laptopnya berubah |
| [Foto label laptop](#2-foto-label-laptop) | 19 detik | Membaca foto dan mengubah kuning jadi merah |
| [Moondrop Chu 2 vs "eqz q1 pro"](#3-membandingkan-earphone) | 2 sampai 9 detik | Paham salah ketik, membandingkan, menjawab soal gaming |
| [Pindah ke barang lain](#4-pindah-ke-barang-lain) | 15 detik | Obrolan baru dimulai sendiri |
| [Celana baggy 166 cm / 44 kg](#5-celana-baggy) | 2 sampai 20 detik | Mengaku tidak tahu kalau tabel ukurannya tidak ada |
| [Link Shopee](#6-link-shopee-yang-tidak-terbaca) | 1 sampai 5 detik | Meminta judul atau screenshot, bukan mengarang |

## 1. Charger untuk laptop dan HP

Barangnya: Charger GaN 65W 3 port, Rp189.000, dikirim sebagai teks.

**User:** "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu." (2,0 detik)

> Biar aku bisa cek pasnya, laptop dan HP kamu merek dan tipe apa?

<img src="img/1-pertanyaan.png" width="260" alt="SiPasti menanyakan merek laptop dan HP">

**User:** "Lenovo IdeaPad 3, HP Samsung A54" (6,4 detik, tersimpan)

> 🟡 **Cocok buat HP, tapi laptop tergantung varian IdeaPad 3 kamu**
>
> Untuk HP Samsung A54 jelas cocok: HP-nya pakai USB-C dengan PD maksimal 25W, jadi charger PD 3.0 ini lebih dari cukup. Untuk laptop belum pasti, karena IdeaPad 3 ada dua varian pengisian: sebagian model bisa lewat USB-C PD, sebagian model lama hanya pakai colokan barrel 4.0x1.7mm. …

<img src="img/2-hasil.png" width="260" alt="Hasil cek charger: tergantung varian laptop">

**User:** "aku barusan cek, label di bawah laptop tulisannya 20V 3.25A" (3,0 detik)

> Label 20V 3.25A itu cuma bilang laptopmu butuh 65W, bukan soal colokannya — jadi belum menjawab apakah laptopmu bisa dicas lewat USB-C. …

**User:** "ada opsi lain yang beneran bisa buat laptopku?" (7,1 detik)

> Kalau laptopmu ternyata cuma bisa dicas lewat colokan barrel, opsi paling aman adalah adaptor Lenovo 20V 3.25A 65W dengan colokan 4.0x1.7mm — harganya jauh di bawah budget, misalnya yang Rp150.000 di Tokopedia. Tapi ini cuma buat varian barrel, jadi cek dulu bentuk colokan di laptopmu …

Ada tiga kartu barang asli dari Tokopedia: Rp150.000, Rp115.000, dan Rp77.000.

<img src="img/3-alternatif.png" width="260" alt="Dua kartu alternatif dari Tokopedia">

**User:** "budgetku naik jadi 500rb deh" (3,9 detik)

> Oke, budgetmu sekarang Rp500.000, tapi itu belum mengubah jawabannya: charger GaN 65W tadi tetap cuma pasti buat HP A54, dan buat laptopmu masih tergantung apakah port USB-C-nya mendukung Power Delivery. …

**User:** "eh ternyata laptopku ThinkPad T480" (10,0 detik)

> 🟢 **Charger GaN 65W cocok untuk ThinkPad T480 dan Galaxy A54** (kesimpulan berubah)
>
> Kabar baik: ThinkPad T480 bisa dicas lewat USB-C Power Delivery, jadi charger GaN 65W tadi cocok buat laptopmu — dan sekaligus buat HP A54. … adaptor barrel 4.0x1.7mm yang tadi kusarankan untuk IdeaPad 3 tidak relevan lagi buat T480 — colokan T480 kalau bukan USB-C ya slim-tip, bukan barrel bulat. …

**Yang terlihat:** SiPasti tidak asal bilang cocok, tidak tertipu label yang belum membuktikan apa-apa, mengingat budget baru, dan mengubah kesimpulannya begitu laptopnya jelas.

Gambar 2 dan 3 dari obrolan yang mirip di demo web, jadi kata-kata dan kartunya sedikit beda dari teks di atas.

## 2. Foto label laptop

Melanjutkan obrolan charger yang sama di demo web. Fotonya gambar label buatan kami (IdeaPad 3 15ITL6, 82H8, 20V 3.25A), bukan foto kamera sungguhan.

**User:** mengirim foto, "ini foto label di bawah laptopku" (19 detik)

> 🔴 **Charger GaN tidak bisa mengisi IdeaPad 3 15ITL6** (kesimpulan berubah)
>
> Dari labelnya, laptopmu IdeaPad 3 15ITL6 (82H8) dengan adaptor 20V 3.25A 65W — dan menurut spesifikasi resmi Lenovo, port USB-C di seri ini hanya untuk transfer data, jadi laptopmu hanya bisa diisi lewat colokan bulat. Artinya charger GaN 65W tadi tidak bisa mengisi laptopmu. Solusinya adaptor colokan bulat 4.0x1.7mm 65W seperti dua link di bawah (Rp77–119 ribu, masih di bawah budget) …

**Yang terlihat:** satu foto cukup untuk mengubah "tergantung" jadi jawaban pasti, lengkap dengan barang penggantinya.

## 3. Membandingkan earphone

Barangnya: Moondrop Chu 2 DSP di Tokopedia, Rp565.000, dikirim sebagai link pendek.

**User:** "mending ini atau eqz q1 pro ya ?" (4,3 detik, tersimpan)

> 🟡 **Tergantung: Chu 2 DSP buat bass, Q1 Pro buat detail, dan colokanmu.**
>
> Aku anggap "eqz q1 pro" itu EPZ Q1 Pro, koreksi ya kalau salah. Dua-duanya earphone kabel satu driver, tapi beda karakter: Chu 2 DSP lebih ke bass dan seru, Q1 Pro lebih netral dan detail. …

<img src="img/4-perbandingan.png" width="260" alt="Perbandingan Chu 2 DSP dan EPZ Q1 Pro">

**User:** "Kalau buat main game enak yang mana?" (2,0 detik)

> Buat main game, aku pilih EPZ Q1 Pro. Di IEMRanking skor gaming-nya lebih tinggi (6,1/10) dibanding Chu II, dan suaranya netral-terang jadi langkah kaki dan detail kecil lebih gampang kedengeran. …

**User:** "kalau dibanding yang ini?" + link Moondrop Quark 2 DSP (8,9 detik)

> Kalau dibanding Quark 2 DSP, aku tetap pilih Chu 2 DSP untuk kamu, kecuali kamu memang mau yang paling murah. Quark 2 DSP di toko itu Rp635.800, malah lebih mahal dari Chu 2 DSP yang kamu lihat (Rp565.000), padahal Quark 2 itu kelasnya di bawah …

**Yang terlihat:** salah ketik dipahami tapi tetap dikonfirmasi, dan link kedua dianggap pembanding, bukan pengganti. Kalimat "kecuali kamu memang mau yang paling murah" itu keliru, karena Quark 2 di toko tersebut justru lebih mahal.

## 4. Pindah ke barang lain

Lanjutan obrolan earphone.

**User:** "udah, sekarang cek ini aja" + link Poco X8 Pro (15,2 detik)

> 🟡 **Layak kalau itu X8 Pro Max, tapi cek dulu variannya**
>
> Kalau Rp7.849.000 itu untuk POCO X8 Pro Max 12/512, harganya masih wajar — bahkan di bawah harga toko resmi yang tercatat Rp8.999.000 di Desember 2026. Tapi kalau masih bisa dapat harga rilis Rp7.199.000 atau promo Rp6.599.000, kamu kemahalan sekitar Rp650 ribu sampai Rp1,2 juta. …

**Yang terlihat:** karena user jelas pindah barang, server membuka sesi baru sendiri. Aplikasi harus menyimpan `session_id` yang baru.

## 5. Celana baggy

Barangnya: celana baggy katun twill Rp149.000, ukuran M, L, XL, dikirim sebagai teks tanpa tabel ukuran.

**User:** "cocok gak buat gue? tinggi 166 cm berat 44 kg" (19,6 detik)

> 🟡 **Belum bisa dipastikan cocok, ukuran M kemungkinan kebesaran.**
>
> Data produk cuma menyebut ukuran M, L, XL tanpa tabel ukuran, jadi aku belum bisa memastikan cocok atau tidak buat tubuhmu. Tapi dengan berat 44 kg, ukuran M kemungkinan besar kebesaran.

**User:** "terus aku mending ambil ukuran apa?" (2,2 detik)

> Ambil M, karena itu ukuran terkecil yang tersedia di produk ini — L dan XL pasti lebih besar lagi. Tapi jujur, M kemungkinan masih kebesaran buat pinggangmu di 44 kg …

**User:** "ada yang lebih pas gak?" (18,8 detik)

> Belum ada yang jelas lebih pas — aku sudah cari lagi dan hasilnya sama: tidak ada toko yang menyebut ukuran S atau lingkar pinggang kecil untuk celana baggy pria. Yang paling mendekati ada dua: … (Rp50.000) dan … (Rp144.500) — dua-duanya bisa dikencangkan, tapi halaman mereka tidak mencantumkan angka lingkar pinggang, jadi tetap tanya penjual dulu. …

**Yang terlihat:** SiPasti bukan cuma untuk elektronik, dan tidak mengarang ukuran yang tidak ada.

## 6. Link Shopee yang tidak terbaca

Link contoh yang cuma berisi angka, tanpa nama barang.

**User:** link Shopee, "Aman buat cas laptop?" (5,2 detik)

> Link Shopee ini mengarah ke URL ID produk (…) tanpa nama produk di tautannya, dan halaman Shopee memblokir pembacaan otomatis. Boleh paste judul produknya atau unggah screenshot halaman produknya supaya aku bisa analisis secara akurat?

**User:** "Charger GaN 65W 3 Port Fast Charging Rp189.000" (1,0 detik)

> Biar aku bisa cek pasnya, laptop kamu merek dan tipe apa?

**Yang terlihat:** kalau halamannya tidak terbaca, SiPasti bilang terus terang dan tetap bisa lanjut dari judulnya.

## Yang masih lemah

- **Kecepatan.** Pesan yang perlu mencari bisa 15 sampai 20 detik: celana baggy, foto label, dan ganti barang. Pesan yang tidak perlu mencari cuma 1 sampai 4 detik.
- **Penilaian harga bisa beda antar percobaan**, karena sumber harganya sendiri bertentangan. Di versi sebelum ini, Poco yang sama pernah dibilang kemahalan; di versi ini dibilang masih wajar. Jangan jadikan "murah atau mahal" sebagai inti demo.
- **Foto barang kadang kosong.** Kalau halaman tokonya tidak terbaca atau link fotonya sudah mati, tidak ada foto yang ditampilkan. Di percobaan ini banyak yang kosong karena link-nya kedaluwarsa; itu sudah diperbaiki sesudahnya.
- **Ulasan pembeli tidak dibaca sama sekali.** Jangan bilang SiPasti merangkum ulasan.
- **Shopee sering memblokir**, jadi user harus menempel judul. Untuk demo, link Tokopedia lebih aman.
- **Kalimatnya beda tiap kali.** Kesimpulannya biasanya sama, kata-katanya tidak. Sesekali ada kalimat yang kurang tepat, seperti di kasus earphone.

## Saran naskah demo

Kira-kira 3 menit, dengan dua kasus paling kuat.

**A. Charger, kesimpulan yang berubah (utama)**

1. Kirim: "Charger GaN 65W 3 Port Fast Charging, Putih Rp189.000. 2x USB-C, 1x USB-A. 65W saat 1 port, 45W saat 2 port atau lebih. PD 3.0. Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu."
2. Jawab: "Lenovo IdeaPad 3, HP Samsung A54". Tunjukkan bahwa jawabannya "tergantung", bukan asal "cocok".
3. Kirim: "eh ternyata laptopku ThinkPad T480". Tunjukkan warnanya berubah jadi hijau.

Punya foto label laptop yang jelas? Langkah 3 bisa diganti dengan foto itu. Lebih mengesankan, tapi siapkan cerita untuk mengisi sekitar 20 detik.

**B. Earphone, paham maksud user**

1. Kirim link Moondrop Chu 2 DSP + "mending ini atau eqz q1 pro ya ?". Tunjukkan salah ketiknya dipahami.
2. Kirim: "Kalau buat main game enak yang mana?" Jawabannya datang dalam beberapa detik.

**Tips**

- **Latihan sesaat sebelum tampil.** Pertanyaan pertama yang sama persis (barang, kata-kata, dan jawaban atas pertanyaan SiPasti) memakai ulang temuan selama 6 jam. Hasilnya lebih cepat dan hemat kredit pencarian. Salin-tempel teksnya, jangan diketik ulang.
- Pertanyaan lanjutan tidak dijamin cepat, karena SiPasti bisa memilih mencari lagi.
- Batasnya 15 permintaan per menit per Wi-Fi. Jangan sampai satu tim mencoba bareng saat demo berjalan.
- Siapkan screenshot di halaman ini sebagai cadangan kalau internetnya bermasalah.
