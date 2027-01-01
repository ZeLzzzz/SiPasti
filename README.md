# SiPasti

Aplikasi Android untuk mengecek barang sebelum checkout. Share barang dari Tokopedia atau Shopee ke SiPasti, tanya apa saja, atau bandingkan sampai tiga barang.

Aplikasinya **sudah jalan, tapi tampilannya masih polos**. Tugas kita sekarang mendesain. Logikanya tidak perlu disentuh.

**Untuk tim, mulai dari sini:**
1. Pasang dan buka project-nya (bagian 1 sampai 3 di bawah).
2. Lihat ticket dan jadwalmu di [`docs/BACKLOG.md`](docs/BACKLOG.md).
3. Kerjakan seperti contoh di [bagian 6](#6-mengerjakan-satu-ticket). Bentuk akhirnya ada di [`docs/design/DESIGN.md`](docs/design/DESIGN.md).

> **Yang sudah dicoba:** build, tes, dan pasang ke HP lewat terminal, di laptop Arch Linux dengan JDK 17 dan HP Infinix (Android 13). **Belum ada yang membuka project ini di Android Studio.** Langkah yang ditandai *(belum dicoba)* diambil dari dokumentasi Android. Kalau ternyata beda, bilang ke Hazel supaya README ini dibetulkan.

README ini untuk aplikasi Android di `app/`. Kode server-nya menyusul lewat [PR #1](https://github.com/ZeLzzzz/SiPasti/pull/1).

## 1. Pasang dulu

1. **Android Studio** versi terbaru dari [developer.android.com/studio](https://developer.android.com/studio). Butuh RAM minimal 8 GB. JDK dan Gradle tidak perlu dipasang sendiri.
2. **Git**, lalu ambil kodenya:
   ```
   git clone https://github.com/ZeLzzzz/SiPasti.git
   ```

## 2. Buka project *(belum dicoba)*

1. Android Studio > **Open** > pilih folder `SiPasti` (yang berisi `settings.gradle.kts`), bukan folder `app`.
2. Tunggu tulisan sync di bawah selesai. Yang pertama lama karena mengunduh banyak file.
3. Kalau ditawari **upgrade Android Gradle Plugin**, tolak. Versinya sengaja disamakan untuk semua orang.

## 3. Melihat tampilan tanpa HP: Preview *(belum dicoba)*

Ini cara kerja utama waktu mendesain. Tidak perlu HP, internet, atau kunci API.

1. Buka misalnya `ui/onboarding/OnboardingScreen.kt`.
2. Klik **Split** di kanan atas editor. Kode di kiri, gambar layarnya di kanan.
3. Kalau diminta, klik **Build & Refresh**.
4. Ubah kodenya, gambarnya ikut berubah.

Fungsi yang diberi `@Preview` ada di bagian bawah setiap file tampilan, satu untuk tiap keadaan (kosong, memuat, menjawab, gagal). Data contohnya dari `ui/preview/SampleData.kt`.

## 4. Menjalankan di HP

1. **Kunci API**: minta ke Hazel lewat chat pribadi. Buka file `local.properties` di folder paling atas project (dibuat otomatis oleh Android Studio; buat sendiri kalau tidak ada), lalu tambahkan satu baris:
   ```
   SIPASTI_API_KEY=isi_kunci_di_sini
   ```
   File ini tidak ikut ke GitHub. **Jangan pernah** menaruh kuncinya di kode, issue, PR, atau screenshot. Tanpa kunci pun aplikasinya bisa dibuka, cuma tidak bisa bertanya.
2. Di HP: **Settings > About phone**, ketuk **Build number** tujuh kali. Lalu buka **Developer options** dan nyalakan **USB debugging**. Nama dan letak menunya beda-beda tiap merek.
3. Sambungkan HP dengan kabel, dan setujui pertanyaan di layar HP. Lalu pilih salah satu:
   - Di Android Studio: pilih HP-nya di atas, klik **Run** (segitiga hijau) *(belum dicoba)*.
   - Di terminal: `./gradlew installDebug` (Windows: `gradlew installDebug`), lalu buka SiPasti di HP.
4. Coba: buka Tokopedia > pilih barang > Share > SiPasti.

Tiap pertanyaan dan tiap kartu barang dihitung server: **15 per menit untuk satu Wi-Fi**. Waktu mendesain, pakai Preview saja.

## 5. Mau ubah apa, buka file mana

Semua ada di `app/src/main/java/com/satriabajaringan/sipasti/`.

| Mau ubah | Buka |
|---|---|
| Warna, font, bentuk seluruh aplikasi | `ui/theme/Theme.kt` |
| Layar penjelasan Share | `ui/onboarding/OnboardingScreen.kt` |
| Beranda dan riwayat | `ui/home/HomeScreen.kt` |
| Pengaturan | `ui/settings/SettingsScreen.kt` |
| Panel di atas toko: tinggi, sudut, pegangan, gelapnya toko | `ui/share/SharePanel.kt` |
| Susunan layar chat, di panel dan di aplikasi | `ui/chat/ChatScreen.kt` |
| Dialog dari menu chat | `ui/chat/ChatDialogs.kt` |
| Gelembung pertanyaan | `ui/chat/QuestionView.kt` |
| Jawaban, daftar sumber | `ui/chat/AnswerView.kt` |
| Tampilan waktu SiPasti sedang bekerja | `ui/chat/WorkingView.kt` |
| Kartu di atas kolom ketik | `ui/chat/BasketCards.kt` |
| Kolom ketik, tombol Kirim, saran | `ui/chat/ChatInput.kt` |
| Kartu barang di jawaban | `ui/components/ProductCardView.kt` |
| Foto barang | `ui/components/ProductImage.kt` |
| Baris paling atas semua layar | `ui/components/TopBar.kt` |
| Kotak pesan gagal | `ui/components/MessageBox.kt` |
| Tebal, daftar, link di jawaban | `ui/components/MarkdownText.kt` |
| Data contoh untuk Preview | `ui/preview/SampleData.kt` |
| Kalimat pesan gagal | `util/ErrorMessages.kt` |
| Ikon aplikasi | `app/src/main/res/drawable/ic_launcher_foreground.xml` |

### Jangan disentuh waktu mendesain

- `data/`: bicara dengan server dan menyimpan ke HP.
- File `...ViewModel.kt`, `...UiState.kt`, `...Route.kt`, dan `ChatAutoScroll.kt`.
- `ui/navigation/`, `MainActivity.kt`, `ShareActivity.kt`, `SiPastiApplication.kt`, `AnswerService.kt`.
- `build.gradle.kts` dan folder `gradle/`.

Kalau rasanya desainnya butuh data baru dari sana, tanya Hazel dulu.

### Cara file-file itu terhubung (MVVM)

```
server  <->  data/repository  ->  ViewModel  ->  UiState  ->  Screen (yang didesain)
                    ^                                             |
                    +----------------  ketukan user  -------------+
```

- **Screen** cuma menggambar isi `UiState`, dan memanggil fungsi seperti `onSend` saat diketuk.
- **ViewModel** mengubah data jadi `UiState`.
- **Repository** menyimpan chat dan kartu untuk seluruh aplikasi. Satu saja, karena panel Share dan aplikasi adalah dua Activity yang harus melihat chat yang sama.

### Share memakai panel, bukan layar penuh

Barang yang di-Share membuka panel dari bawah, dengan toko tetap terlihat di belakangnya. Dari ikon aplikasi, semuanya layar penuh. Isinya satu file yang sama, `ChatScreen.kt`.

Kalau panelnya bermasalah di HP merek tertentu, ubah **satu baris** di `ShareActivity.kt`, lalu Run lagi:

```kotlin
private const val SHOW_AS_PANEL = false
```

## 6. Mengerjakan satu ticket

**Singkatnya:** ambil ticket-mu → buat branch → ubah hanya file yang tertulis di ticket → lihat Preview → buka PR dengan screenshot → Hazel yang me-merge.

Contohnya T-015, kartu barang. Misalnya harganya mau diberi warna utama.

1. Lihat ticket-nya di [`docs/BACKLOG.md`](docs/BACKLOG.md): nama branch dan file-nya ada di sana. Lalu ambil kode terbaru dan buat branch itu:
   ```
   git fetch origin
   git switch --no-track -c style/t-015-product-cards origin/main
   ```
2. Buka `ui/components/ProductCardView.kt`, cari:
   ```kotlin
   product.priceIdr?.let { Text(rupiah(it), fontWeight = FontWeight.Bold) }
   ```
   Ubah jadi:
   ```kotlin
   product.priceIdr?.let {
       Text(rupiah(it), fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
   }
   ```
   Ambil warna dari `MaterialTheme`, jangan menulis kode warna langsung di layar.
3. Lihat hasilnya di Preview, termasuk Preview kartu yang tidak punya harga.
4. Simpan ke Git dan kirim:
   ```
   git add app/src/main/java/com/satriabajaringan/sipasti/ui/components/ProductCardView.kt
   git commit -m "style(card): color the price"
   git push -u origin style/t-015-product-cards
   ```
5. Buka link yang muncul di terminal untuk membuat PR ke `main`. Judulnya `T-015: kartu barang`, lalu isi kolomnya dan tempel screenshot sebelum dan sesudah.
6. Tunggu centang hijau **Android** di PR. Itu berarti aplikasinya bisa dibangun dan semua tes lulus. Hazel yang me-merge, dan Hazel juga yang mengubah status ticket-nya.

Tulis sendiri nama file di `git add`, supaya file lain tidak ikut terkirim. Bingung, atau butuh mengubah file di luar ticket? Tanya Hazel dulu.

## 7. Kalau ada yang error

| Yang muncul | Artinya | Yang dilakukan |
|---|---|---|
| "Kunci API belum diisi" di aplikasi | `SIPASTI_API_KEY` kosong waktu dibangun | Isi `local.properties`, lalu Run lagi |
| "Kunci API salah" | Kuncinya tidak cocok | Salin ulang, tanpa spasi, lalu Run lagi |
| "Kebanyakan pertanyaan. Coba lagi … detik lagi." | Jatah 15 per menit habis, dipakai bersama satu Wi-Fi | Tunggu, atau pakai data seluler |
| `Unresolved reference` | Salah ketik, atau `import`-nya belum ada | Klik kata yang merah, tekan Alt+Enter, pilih Import *(belum dicoba)* |
| `SDK location not found` | `local.properties` tidak punya `sdk.dir` | Buka project lewat Android Studio, bukan dari terminal *(belum dicoba)* |
| `Incompatible Gradle JVM version` | Android Studio memakai JDK yang tidak cocok | Settings > Build, Execution, Deployment > Build Tools > Gradle > Gradle JDK, pilih versi 17 sampai 25 *(belum dicoba)* |
| `INSTALL_FAILED_UPDATE_INCOMPATIBLE` | Di HP ada SiPasti yang dibangun dari laptop lain | Hapus SiPasti dari HP, lalu Run lagi *(belum dicoba)* |
| Preview kosong | Belum pernah dibangun, atau kodenya masih error | Build > Make Project, lalu Build & Refresh *(belum dicoba)* |
| Tanda silang merah di PR | Build atau tes gagal | Klik **Details**, cari baris yang diawali `e:` |

## 8. Tes

- **Otomatis** ([Actions](https://github.com/ZeLzzzz/SiPasti/actions)) kalau push atau PR-nya mengubah file Android (`app/`, `gradle/`, `*.gradle.kts`): build, tes unit, dan lint. Yang hanya mengubah README tidak memicunya. APK-nya bisa diunduh dari sana, tapi tanpa kunci API, jadi tidak bisa bertanya.
- **Di laptop**: `./gradlew assembleDebug testDebugUnitTest lintDebug` (Windows: `gradlew ...`). Sudah dicoba di laptop Arch Linux dengan JDK 17; yang pertama makan waktu 4 menit 24 detik. Tes memakai server tiruan, bukan server asli.
- **Seluruh alur di emulator** Android 10 dan 15: Actions > Emulator > Run workflow, sekitar 20 menit, hasilnya screenshot tiap layar dan tiap Preview. Juga jalan sendiri kalau file di `tools/emulator/` atau `.github/workflows/emulator.yml` berubah.
- **Server uji di HP asli** (hanya build debug, build release tetap HTTPS): sambungkan HP dengan kabel, jalankan `adb reverse tcp:<port> tcp:<port>`, lalu tulis `SIPASTI_BASE_URL=http://127.0.0.1:<port>` di `local.properties` sebelum `./gradlew installDebug`.
