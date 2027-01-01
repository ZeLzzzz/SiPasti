# F-001 — Rencana teknis

Peta file untuk tim ada di `CONTRIBUTING.md` bagian 5; tidak diulang di sini.

## Susunan
| Folder | Isi |
|---|---|
| `data/model` | Bentuk data dari `android.md`, dan yang disimpan di HP |
| `data/remote` | `SiPastiClient` dan stream, satu-satunya yang bicara dengan server |
| `data/local` | File JSON dan `SharedPreferences` |
| `data/repository` | `BasketRepository` dan `ChatRepository`, satu untuk seluruh aplikasi |
| `ui/<layar>` | `Screen` (gambar), `UiState` (isi), `ViewModel` (penghubung), `Route` (menyambungkan ketiganya) |
| `ui/components`, `ui/theme`, `ui/preview` | Bagian yang dipakai bersama, tema, data contoh Preview |

- **Garis batas (D-026):** `Screen` hanya menerima `UiState` dan fungsi. Tidak pernah menerima ViewModel, client, atau Context.
- **Repository di `SiPastiApplication`:** panel Share dan aplikasi adalah dua Activity yang harus melihat chat dan kartu yang sama.
- Layar penjelasan dan Pengaturan tidak punya ViewModel, karena isinya tidak berubah.

## Beda dari contoh kode di `android.md`
| Di panduan | Di sini | Kenapa |
|---|---|---|
| Keadaan chat di ViewModel | `ChatRepository` | D-012: chat sama di panel dan aplikasi, jawaban tetap jalan saat panel ditutup |
| Kartu hanya di memori | Ditulis ke `keranjang.json` | D-013 |
| Share di `MainActivity` | `ShareActivity` yang tembus pandang, dengan panel buatan sendiri di `ui/share/` | D-011: toko tetap terlihat, Tutup = kembali ke toko |
| Foto, bubble, `chat()` tanpa stream | Tidak ada | Tidak dipakai |

## Panel Share
- `SharePanel.kt` = tampilan (T-016). `SharePanelRoute.kt` = gerakan, tidak perlu disentuh.
- Bukan `ModalBottomSheet` Material 3 (1.3.1): dari kodenya, panel itu ikut bergeser saat keyboard terbuka, dan sisa gulungan cepat bisa menutupnya.
- `AnswerService` (foreground service, tanpa izin yang ditanyakan ke user) menjaga jawaban tetap ditulis sesudah panel ditutup. Tanpa itu Android 15 membekukan aplikasi beberapa detik kemudian. Notifikasinya "SiPasti sedang menjawab".
- Jalan mundur ke layar penuh: `SHOW_AS_PANEL = false` di `ShareActivity.kt`.

## Versi (D-014)
Gradle 9.1.0, Android Gradle Plugin 8.13.2, Kotlin 2.3.21. Alasannya: Android Studio terbaru membawa JDK 25, dan Gradle 8.10.2 yang lama tidak bisa jalan di situ. Library Compose, minSdk, dan targetSdk tidak diubah.
