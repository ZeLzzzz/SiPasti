# F-004 — Rencana teknis

## Pendekatan
- Satu keystore dibuat Hazel dan disimpan di luar repo. Lokasi dan kata sandinya dibaca dari `local.properties`; build debug tetap jalan tanpa itu.
- `isMinifyEnabled` tetap `false`, supaya APK release berperilaku sama dengan yang sudah dites.

## Naskah demo (`docs/demo.md`, dibuat di T-010)
- Isinya: urutan ketukan, link Tokopedia utama dan pengganti, pertanyaan persisnya, dan kapan beralih ke cadangan.
- Pakai barang Tokopedia, karena harga Shopee tidak terbaca.
- **Jangan pindah aplikasi selama demo.** Kalau SiPasti dibuka lagi dari daftar aplikasi terakhir, yang terlihat di belakang panel adalah layar utama HP, bukan Tokopedia. Itu perilaku yang wajar, tapi membingungkan penonton.

## Hitungan Wi-Fi
Batasnya 15 permintaan per menit untuk satu Wi-Fi. Satu alur dua barang = 2 kartu + 1 pertanyaan = 3 permintaan, dan tiap pertanyaan lanjutan +1. Selama demo, HP lain tidak memakai SiPasti di Wi-Fi yang sama.

## File per ticket
| Ticket | File dibuat / diubah |
|---|---|
| T-017 | `app/src/test/java/com/satriabajaringan/sipasti/util/FormatTest.kt` (teks Share Shopee) |
| T-010 | `app/build.gradle.kts`, `docs/demo.md` |
