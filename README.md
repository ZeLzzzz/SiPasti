# SiPasti

Aplikasi Android untuk mengecek barang sebelum checkout. Share barang dari Tokopedia atau Shopee ke SiPasti, tanya apa saja, atau bandingkan sampai tiga barang.

Aplikasinya **sudah jalan, tapi tampilannya masih polos**. Tugas kita sekarang mendesain. Logikanya tidak perlu disentuh.

> Tanda *(belum dicoba)* berarti langkahnya diambil dari dokumentasi Android dan belum dicoba di laptop atau HP kita. Kalau ternyata beda, betulkan README ini.

README ini untuk aplikasi Android di `app/`. Server-nya ada di `backend/`, dengan panduan sendiri di [`backend/README.md`](backend/README.md).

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
2. *(belum dicoba)* Di HP: **Settings > About phone**, ketuk **Build number** tujuh kali. Lalu buka **Developer options** dan nyalakan **USB debugging**. Letaknya beda-beda tiap merek.
3. *(belum dicoba)* Sambungkan HP dengan kabel, setujui pertanyaan di layar HP, pilih HP-nya di atas, lalu klik **Run** (segitiga hijau).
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

## 6. Contoh dari awal sampai PR

Misalnya: harga di kartu barang mau diberi warna utama.

1. Ambil kode terbaru dan buat branch:
   ```
   git fetch origin
   git switch --no-track -c style/warna-harga origin/main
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
   git push -u origin style/warna-harga
   ```
5. Buka link yang muncul di terminal untuk membuat PR ke `main`. Tempel screenshot sebelum dan sesudah.
6. Tunggu centang hijau **Android** di PR. Itu berarti aplikasinya bisa dibangun dan semua tes lulus. Hazel yang merge.

Tulis sendiri nama file di `git add`, supaya file lain tidak ikut terkirim.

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

- **Otomatis** ([Actions](https://github.com/ZeLzzzz/SiPasti/actions)) kalau push atau PR-nya mengubah file Android (`app/`, `gradle/`, `*.gradle.kts`): build, tes unit, dan lint. Yang hanya mengubah README tidak memicunya. APK-nya bisa diunduh dari sana, tapi sengaja tanpa kunci API, jadi tidak bisa bertanya.
- **Di laptop**: `./gradlew assembleDebug testDebugUnitTest lintDebug` (Windows: `gradlew ...`). Sudah dicoba di laptop Arch Linux Hazel dengan JDK 17; yang pertama makan waktu 4 menit 24 detik. Tes memakai server tiruan, bukan server asli.
- **Seluruh alur di emulator** Android 10 dan 15: Actions > Emulator > Run workflow, sekitar 20 menit, hasilnya screenshot tiap layar dan tiap Preview. Juga jalan sendiri kalau file di `tools/emulator/` atau `.github/workflows/emulator.yml` berubah.
