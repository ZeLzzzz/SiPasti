# F-004 — Rencana teknis

## Pendekatan
- Satu keystore dibuat Hazel dan disimpan di luar repo. Lokasi dan kata sandinya dibaca dari `local.properties`; build debug tetap jalan tanpa itu.
- `isMinifyEnabled` tetap `false`, supaya APK release berperilaku sama dengan yang sudah dites.

## Naskah demo (`docs/demo.md`, dibuat di T-010)
- Isinya: urutan ketukan, link Tokopedia utama dan pengganti, pertanyaan persisnya, dan kapan beralih ke cadangan.
- Pakai barang Tokopedia, karena ulasan Shopee tidak terbaca dan pantau harga hanya untuk Tokopedia.
- **Jangan pindah aplikasi selama demo.** Kalau SiPasti dibuka lagi dari daftar aplikasi terakhir, yang terlihat di belakang panel adalah layar utama HP, bukan Tokopedia. Itu perilaku yang wajar, tapi membingungkan penonton.

## Hitungan Wi-Fi
Batasnya 15 permintaan per menit untuk satu Wi-Fi. Satu alur dua barang = 2 kartu + 1 pertanyaan = 3 permintaan, dan tiap pertanyaan lanjutan +1. Selama demo, HP lain tidak memakai SiPasti di Wi-Fi yang sama.

## Batas harian (T-025)
- Yang dihitung hanya yang memanggil model: `/chat`, `/chat/stream`, dan `/identify-device`, tepat sebelum pertanyaannya diproses. Mengecek dan menambah hitungan dilakukan dalam satu langkah di database, supaya pertanyaan yang datang bersamaan tidak lolos.
- Satu jaringan berarti satu alamat IPv4, atau satu blok `/64` untuk IPv6. Yang disimpan hash-nya, dengan rahasia yang hanya ada di server.
- Jawabannya `429` dengan `code` `DAILY_LIMIT`, dan `Retry-After` sampai pukul 00.00 WIB. Batas per menit tetap `429` tanpa `code`.
- Angkanya dari `DAILY_LIMIT_TOTAL` (300) dan `DAILY_LIMIT_PER_NETWORK` (40) di `.env` server. Tanpa database, misalnya server di laptop, batas ini tidak berlaku.
- Juri bisa memakai satu Wi-Fi yang sama. Kalau 40 terlalu sempit waktu penilaian, angkanya dinaikkan di server tanpa merilis ulang APK.

## File per ticket
| Ticket | File dibuat / diubah |
|---|---|
| T-017 | `app/src/test/java/com/satriabajaringan/sipasti/util/FormatTest.kt` (teks Share Shopee) |
| T-010 | `app/build.gradle.kts`, `docs/demo.md` |
| T-022 | `backend/**` |
| T-023 | `app/**`, `tools/emulator/**` |
| T-025 | `backend/**`, `data/remote/`, `util/ErrorMessages.kt`, `docs/demo.md` |
