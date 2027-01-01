# F-006 — Rencana teknis

## Pendekatan
- Agent mendapat satu alat baru, `ajukan_pantauan`. Alat itu hanya menyimpan pengajuan berstatus `proposed`. Memulai pemantauan hanya bisa lewat endpoint `approve`, yang dipanggil aplikasi saat user menekan "Setujui".
- Pengecekan berjalan di proses server yang sama, tanpa layanan tambahan. Jadwalnya ada di PostgreSQL, jadi tidak hilang saat server dinyalakan ulang.
- Harga dibaca dengan pembaca halaman Tokopedia yang sudah ada, langsung dari toko.
- Tanpa akun: aplikasi membuat satu UUID acak dan mengirimnya sebagai `X-Device-Id`. Yang memegang UUID itu yang bisa melihat pantauannya.
- Aplikasi mengambil status dari server saat dibuka, dan tiap jam lewat `JobScheduler` bawaan Android. Tidak ada library baru (D-014).

## Kontrak
Yang berlaku ada di `backend/docs/android.md` bagian 12. Di bawah ini rancangannya.

Semua endpoint di bawah butuh `X-API-Key` dan `X-Device-Id` (UUID). Waktu ditulis ISO 8601 UTC, harga dalam rupiah bulat. Batasnya 60 permintaan per menit per IP, terpisah dari batas pertanyaan.

### Pengajuan di jawaban chat
`/api/v1/chat` dan event `done` di `/api/v1/chat/stream` mendapat field `proposal`. Isinya `null` kalau tidak ada.

```json
{
  "proposal": {
    "id": "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11",
    "type": "price_watch",
    "product": { "title": "Logitech Pebble 2 M350s", "price_idr": 373000, "variant": "White", "marketplace": "Tokopedia", "url": "https://www.tokopedia.com/…" },
    "target_price_idr": 350000,
    "check_every_hours": 6,
    "days": 14,
    "expires_at": "2027-01-02T10:00:00Z"
  }
}
```
`product` memakai bentuk yang sama dengan `cards`.

### Endpoint
| Endpoint | Body | Jawaban |
|---|---|---|
| `POST /api/v1/watches/{id}/approve` | `{ "target_price_idr": 340000, "days": 14 }`, dua-duanya boleh tidak ada | `200` pantauan, sesudah cek pertama |
| `POST /api/v1/watches/{id}/reject` | — | `204`, selalu |
| `GET /api/v1/watches` | — | `200` `{ "watches": [ … ] }`, yang aktif dulu, lalu yang terbaru |
| `POST /api/v1/watches/{id}/check` | — | `200` pantauan. Kurang dari satu menit sejak cek terakhir: keadaan terakhir, tanpa membuka toko lagi |
| `DELETE /api/v1/watches/{id}` | — | `204`, selalu |

`target_price_idr` 1 sampai 2.000.000.000, `days` 7, 14, atau 30. Isi yang salah dijawab `422` seperti endpoint lain.

| Status | `code` | Kapan |
|---|---|---|
| `400` | `DEVICE_ID_REQUIRED` | `X-Device-Id` tidak ada atau bukan UUID |
| `404` | `WATCH_NOT_FOUND` | `approve` dan `check`: tidak dikenal, sudah ditolak, lewat 24 jam, atau milik HP lain |
| `409` | `WATCH_LIMIT` | Sudah ada 5 pantauan aktif di HP itu |
| `503` | `DATABASE_UNAVAILABLE` | Sama dengan endpoint lain |

Pengajuan terikat ke HP pertama yang menyetujui atau menolaknya.

Semua tombol aman ditekan ulang, karena jawaban server bisa hilang di jalan:
- Menyetujui ulang dari HP yang sama menjawab pantauan yang sama. Kalau batas atau lamanya berubah, pantauan itu diperbarui.
- `reject` dan `DELETE` menjawab `204` juga untuk pantauan yang sudah tidak ada atau milik HP lain, tanpa mengubah punya HP lain.
- `reject` dari HP yang sama menghentikan pantauan yang ternyata sudah aktif. Pilihan terakhir user yang berlaku.
- Kalau daftar pantauan memuat id pengajuan yang masih menunggu, aplikasi menampilkan kartunya sebagai "Dipantau".

### Pantauan
```json
{
  "id": "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11",
  "status": "active",
  "product": { "title": "Logitech Pebble 2 M350s", "price_idr": 373000, "url": "https://www.tokopedia.com/…" },
  "start_price_idr": 373000,
  "target_price_idr": 350000,
  "last_price_idr": 373000,
  "check_every_hours": 6,
  "approved_at": "2027-01-01T10:05:00Z",
  "last_checked_at": "2027-01-01T10:05:01Z",
  "next_check_at": "2027-01-01T16:05:01Z",
  "ends_at": "2027-01-15T10:05:00Z",
  "reached_at": null
}
```

| `status` | Artinya | `next_check_at` |
|---|---|---|
| `active` | Sedang dipantau | Ada |
| `reached` | Harga di batas atau di bawahnya, dan stoknya ada | `null` |
| `unavailable` | Barangnya dihapus, atau 8 kali berturut-turut gagal dibuka | `null` |
| `ended` | Waktunya habis sebelum harganya tercapai | `null` |

Kalau cek pertama gagal, pantauannya tetap `active` dengan `last_price_idr` dan `last_checked_at` `null`.

## Data
Satu tabel, `price_watches`, dari pengajuan sampai selesai, dengan status tambahan `proposed` dan `rejected` yang tidak pernah dikirim ke aplikasi. `session_id` dipakai supaya SiPasti tahu keadaan pantauan di chat itu waktu ditanya, tapi tidak terikat ke tabel chat, karena pantauan hidup lebih lama. Pengajuan yang tidak disetujui dihapus setelah 24 jam, pantauan yang selesai setelah 30 hari.

## Risiko
- **Harga varian lain terbaca:** cocokkan varian yang sama dengan saat diajukan. Varian yang tidak ketemu dihitung sebagai gagal, bukan memakai harga varian lain.
- **Toko membatasi permintaan:** pengecekan memakai antrean toko yang sama dengan chat dan berjalan satu per satu, supaya pertanyaan user tidak kalah.
- **Android menunda pekerjaan di belakang layar:** notifikasi bisa terlambat. Beranda selalu mengambil status terbaru saat dibuka.

## File per ticket
| Ticket | File dibuat / diubah |
|---|---|
| T-019 | `backend/**` |
| T-020 | `app/**`, `tools/emulator/**`, `docs/design/DESIGN.md` |
| T-021 | `ui/chat/WatchProposalCard.kt`, `ui/home/WatchList.kt` |
