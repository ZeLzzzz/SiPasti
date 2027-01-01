# AGENTS.md — SiPasti

**Orang: mulai dari [`CONTRIBUTING.md`](CONTRIBUTING.md)**, lalu lihat bagianmu di [`docs/BACKLOG.md`](docs/BACKLOG.md). File ini terutama untuk coding agent dan perubahan logika.

## Ringkasan
Aplikasi Android yang menerima link Tokopedia/Shopee lewat Share, lalu menjawab pertanyaan sebelum checkout dan membandingkan barang. Logikanya sudah jalan; yang dikerjakan sekarang desainnya. Detail di `docs/PRD.md`. Repo ini publik.

## Stack
- Kotlin 2.3.21, Jetpack Compose, Material 3; minSdk 26, targetSdk 35; JDK 17 sampai 25
- Gradle wrapper 9.1.0, AGP 8.13.2, versi library di `gradle/libs.versions.toml`
- Tes: JUnit 4 + MockWebServer

## Perintah
Sudah jalan di laptop Arch Linux dengan JDK 17, kecuali yang ditandai.

| Tujuan | Perintah |
|---|---|
| Kunci API | tulis `SIPASTI_API_KEY=...` di `local.properties`; minta ke Hazel lewat chat pribadi |
| Build debug | `./gradlew assembleDebug` |
| Pasang di HP | `./gradlew installDebug` (USB debugging aktif) |
| Tes | `./gradlew testDebugUnitTest` |
| Lint | `./gradlew lintDebug` |
| APK release | `./gradlew assembleRelease` (butuh `SIPASTI_API_KEY`, `RELEASE_STORE_FILE`, `RELEASE_STORE_PASSWORD`, `RELEASE_KEY_ALIAS`, `RELEASE_KEY_PASSWORD` di `local.properties`) |
| Seluruh alur di emulator | Actions > Emulator > Run workflow |

## Struktur folder
```
├── README.md        # gambaran produk, cara memasang, dan contoh pemakaian
├── CONTRIBUTING.md  # panduan tim: pasang, buka, Preview, peta file, contoh PR
├── AGENTS.md
├── app/             # aplikasi Android; susunannya di docs/specs/F-001-aplikasi-dasar/plan.md
├── backend/         # server; susunannya di backend/README.md
├── docs/            # cara-kerja, BACKLOG, PRD, design/, specs/
└── tools/           # tes emulator dengan server tiruan
```
Kontrak API: `backend/docs/android.md`.

## Alur kerja: ticket desain (F-005)
Sama untuk orang dan agent.
1. Ambil ticket-mu di `docs/BACKLOG.md`.
2. Buat branch-nya: `git fetch origin`, lalu `git switch --no-track -c <branch di BACKLOG> origin/main`.
3. Ubah hanya file yang tertulis di ticket itu, mengikuti `docs/design/DESIGN.md`.
4. Lihat Preview-nya.
5. Buka PR ke `main` dengan judul `T-###: <yang berubah>` dan screenshot sebelum dan sesudah. Hazel yang me-merge.

Status di `docs/BACKLOG.md` diubah Hazel waktu me-merge, jadi jangan disentuh di PR.

## Alur kerja: perubahan logika
Untuk ticket selain F-005 dan perbaikan bug.
1. `git fetch origin`, lalu baca ticket di `docs/BACKLOG.md`, `spec.md` dan `plan.md`-nya, dan `docs/specs/F-001-aplikasi-dasar/plan.md`.
2. Buat branch dari `origin/main`: nama dari BACKLOG, atau `fix/<slug>` untuk bug.
3. **Rencana dulu.** Agent menunjukkan langkah, tes, dan file yang akan disentuh, lalu menunggu OK orang yang menjalankannya.
4. Untuk bug, tulis dulu tes yang gagal. Perubahan perilaku yang disengaja butuh ticket baru.
5. Jalankan tes dan lint, coba di HP kalau menyangkut layar, lalu buka PR ke `main`.

Butuh file di luar ticket, library baru, atau aturan yang belum tertulis: berhenti dan tanya Hazel, sebutkan apa yang kurang dan pilihannya.

## Konvensi kode
- Nama kelas, fungsi, dan file dalam bahasa Inggris; teks layar bahasa Indonesia santai.
- Warna dan ukuran teks dari `MaterialTheme`, bukan ditulis langsung di layar.
- Tes otomatis memakai server tiruan, tidak pernah API asli.
- `Screen` hanya menerima `UiState` dan fungsi, dan punya `@Preview` untuk tiap keadaan dengan data dari `ui/preview/SampleData.kt`.
- Keadaan yang dipakai dua Activity ada di repository milik `SiPastiApplication`, bukan di ViewModel.

## Aturan Git
- Satu ticket, satu branch, satu PR. Tidak ada push langsung ke `main`. Yang me-merge Hazel.
- Pesan commit bahasa Inggris dengan awalan jenisnya: `style(card): color the price`, `fix(chat): keep the answer`.
- Tanpa `Co-Authored-By`, "Generated with ...", atau atribusi AI lain di commit maupun PR.

## Guardrails (jangan pernah)
| ID | Aturan | Alasan / sumber | Cara cek |
|---|---|---|---|
| G-001 | Jangan masukkan kunci API, `local.properties`, keystore, atau APK ke git, issue, PR, atau screenshot | D-010, repo publik | `git ls-files`, baca diff sebelum push |
| G-002 | Jangan minta izin overlay atau aksesibilitas, dan jangan membaca layar | D-003 | `grep -rnE 'SYSTEM_ALERT_WINDOW\|BIND_ACCESSIBILITY_SERVICE' app/src` kosong |
| G-003 | Jangan mengarang endpoint atau field; satu-satunya kontrak adalah `android.md` | D-008 | cocokkan `data/model/ChatModels.kt` |
| G-004 | Jangan menampilkan jawaban sebagai kepastian (label "pasti cocok", skor, centang) | Jawaban bisa salah | lihat layar jawaban |
| G-005 | Jangan membuat logika dari isi `answer`, dan jangan tampilkan "Rp0" | `android.md` bagian 3 | review |
| G-006 | Jangan mencoba ulang permintaan otomatis | Batas 15 permintaan per menit, yang gagal ikut dihitung | review |
| G-007 | Jangan tulis kontak pribadi atau alamat server selain domain API publik di repo | Repo publik | baca diff |
| G-008 | Ticket desain (F-005) jangan mengubah `data/`, `util/`, `ui/navigation/`, `*ViewModel.kt`, `*UiState.kt`, `*Route.kt`, `*Activity.kt`, atau file Gradle | D-026 | `git diff --name-only origin/main` |

Kalau dokumen bertentangan: Keputusan PRD dan guardrail > `spec.md` > `DESIGN.md` > `plan.md` > bagian lain PRD.
