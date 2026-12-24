# SiPasti — Prototipe Mobile

Prototipe UI SiPasti berupa HTML, CSS, dan JavaScript statis. Tidak perlu install dependency atau build.

## Jalankan di localhost

1. Buka terminal di folder ini:

   ```sh
   cd docs/research/design/prototype
   ```

2. Nyalakan server lokal:

   ```sh
   python3 -m http.server 4173 --bind 127.0.0.1
   ```

   Kalau `python3` tidak tersedia, pakai `python -m http.server 4173 --bind 127.0.0.1`.

3. Buka di browser:

   ```text
   http://localhost:4173/index.html
   ```

4. Untuk menghentikan server, tekan `Ctrl+C` di terminal.

Kalau port `4173` sudah dipakai, ganti ke port lain, misalnya:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Lalu buka `http://localhost:8080/index.html`.

Dari root workspace, bisa juga langsung dengan:

```sh
python3 -m http.server 4173 --directory docs/research/design/prototype --bind 127.0.0.1
```

## Halaman dan deep link

- `index.html`: Beranda "Riwayat cek"
- `index.html#chat`: chat full-screen tanpa produk
- `index.html#marketplace`: halaman produk simulasi + bubble overlay
- `index.html#d1` sampai `index.html#d5`: state chat
- `index.html#settings`: Pengaturan
- `index.html#start`: alur onboarding dari langkah 1

Tambahkan `?mode=full` sebelum hash untuk memaksa chat full-screen, misalnya `index.html?mode=full#d4`.

## Isi folder

```text
index.html                # markup dan shell Android
assets/app.css            # token warna, tipografi, komponen
assets/app.js             # alur demo, chat, bubble, state
assets/fonts/             # Figtree
assets/img/               # ilustrasi SVG produk
assets/stock/credits.json # catatan sumber aset
```

Semua produk, harga, dan ulasan di prototipe adalah data simulasi demo.
