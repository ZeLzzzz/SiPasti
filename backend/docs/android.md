# Memakai API SiPasti dari aplikasi Android

Panduan ini untuk project Android di branch `main` (package `com.satriabajaringan.sipasti`, minSdk 26, Kotlin 2.0.21, Jetpack Compose). Kamu cukup paham dasar Kotlin dan Compose.

> **API-nya berubah total.** `/api/v1/analyze` dan `/api/v1/analyze/stream` sudah tidak ada (404). Gantinya `/api/v1/chat` dan `/api/v1/chat/stream`. Tidak ada lagi `verdict`, `headline`, `needs_clarification`, atau `profile`: setiap jawaban adalah satu teks bebas, kadang dengan kartu barang. Kalau kamu sudah memakai versi lama, lihat [bagian 10](#10-pindah-dari-versi-lama).

> **Berubah 28 Desember 2026** (kalau kamu sudah memakai `/chat`):
> - `about_user` hilang dari permintaan dan jawaban. SiPasti tidak lagi mengingat user antar chat. Hapus `ProfileStore`, halaman "Yang SiPasti ingat", dan file `catatan-user.json` di HP. Aplikasi yang masih mengirimnya tidak ditolak, tapi isinya diabaikan. Kalau modelmu mewajibkan `about_user` di jawaban, parsing-nya gagal.
> - `cards` bisa sampai 10, dan link barang cuma ada di kartu, tidak di teks jawaban.
> - `sources` tidak lagi memuat barang yang sudah punya kartu, jadi sering kosong.
> - Bentuk API tidak berubah lagi setelah itu. `reset` sekarang lebih sering datang di pencarian barang, karena jawaban yang salah ditulis ulang. Jumlah kartu bisa kurang dari yang diminta user.

> **Baru 29 Desember 2026:** `POST /api/v1/feedback` untuk tombol jempol dan masukan, lihat [bagian 11](#11-jempol-dan-masukan). Endpoint lain tidak berubah, jadi APK lama tetap jalan.

> **Baru 1 Januari 2027:** Pantau harga lewat field `proposal` di `/chat` dan `/chat/stream` serta endpoint `/api/v1/watches/*`, lihat [bagian 12](#12-pantau-harga).

Mau lihat dulu jawabannya seperti apa? Buka [hasil-demo.md](hasil-demo.md), atau coba [demonya](https://sipasti-api.zelzz.dev/demo/).

**Isi:** [1. Jawaban pertama](#1-jawaban-pertama) · [2. Alurnya](#2-alurnya) · [3. Isi jawaban](#3-isi-jawaban) · [4. Jawaban yang mengalir](#4-jawaban-yang-mengalir-stream) · [5. Kartu barang](#5-kartu-barang-dari-share) · [6. ViewModel dan layar](#6-viewmodel-dan-layar) · [7. Foto dan bubble](#7-foto-dan-bubble) · [8. Riwayat](#8-riwayat) · [9. Kalau gagal, dan batasnya](#9-kalau-gagal-dan-batasnya) · [10. Pindah dari versi lama](#10-pindah-dari-versi-lama) · [11. Jempol dan masukan](#11-jempol-dan-masukan) · [12. Pantau harga](#12-pantau-harga)

## 1. Jawaban pertama

Alamat API: `https://sipasti-api.zelzz.dev`. Daftar endpoint yang bisa dicoba langsung ada di [/docs](https://sipasti-api.zelzz.dev/docs).

### a. Minta kunci API

Minta ke pemilik repo, lalu tulis di `local.properties` di folder paling atas project. File itu sudah ada di `.gitignore`, jadi tidak ikut ke GitHub.

```properties
SIPASTI_API_KEY=isi_kunci_dari_pemilik_repo
```

> Kunci yang ikut di dalam APK bisa dibongkar orang. Untuk hackathon tidak apa-apa, tapi jangan dipakai untuk rilis publik. Jangan pernah menaruh kunci di kode, chat umum, atau screenshot.

### b. Tambah library

Semua permintaan memakai satu library HTTP, yaitu OkHttp, dan kotlinx.serialization untuk JSON.

`gradle/libs.versions.toml`, tambahkan di bagian masing-masing:

```toml
[versions]
okhttp = "4.12.0"
serializationJson = "1.7.3"
coroutines = "1.9.0"

[libraries]
okhttp = { group = "com.squareup.okhttp3", name = "okhttp", version.ref = "okhttp" }
kotlinx-serialization-json = { group = "org.jetbrains.kotlinx", name = "kotlinx-serialization-json", version.ref = "serializationJson" }
kotlinx-coroutines-android = { group = "org.jetbrains.kotlinx", name = "kotlinx-coroutines-android", version.ref = "coroutines" }
androidx-lifecycle-viewmodel-ktx = { group = "androidx.lifecycle", name = "lifecycle-viewmodel-ktx", version.ref = "lifecycleRuntimeKtx" }
androidx-lifecycle-runtime-compose = { group = "androidx.lifecycle", name = "lifecycle-runtime-compose", version.ref = "lifecycleRuntimeKtx" }

[plugins]
kotlin-serialization = { id = "org.jetbrains.kotlin.plugin.serialization", version.ref = "kotlin" }
```

`build.gradle.kts` paling atas:

```kotlin
plugins {
    // ...yang sudah ada
    alias(libs.plugins.kotlin.serialization) apply false
}
```

`app/build.gradle.kts`:

```kotlin
import java.util.Properties // baris paling atas file

plugins {
    // ...yang sudah ada
    alias(libs.plugins.kotlin.serialization)
}

val localProperties = Properties().apply {
    val file = rootProject.file("local.properties")
    if (file.exists()) file.inputStream().use { load(it) }
}

android {
    defaultConfig {
        // ...yang sudah ada
        buildConfigField(
            "String",
            "SIPASTI_API_KEY",
            "\"${localProperties.getProperty("SIPASTI_API_KEY", "")}\"",
        )
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
}

dependencies {
    // ...yang sudah ada
    implementation(libs.okhttp)
    implementation(libs.kotlinx.serialization.json)
    implementation(libs.kotlinx.coroutines.android)
    implementation(libs.androidx.lifecycle.viewmodel.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
}
```

Klik **Sync Now**, lalu **Build > Make Project** sekali supaya `BuildConfig` terbentuk.

### c. Izin internet

`app/src/main/AndroidManifest.xml`, di atas `<application>`:

```xml
<uses-permission android:name="android.permission.INTERNET" />
```

### d. Salin dua file ini

Taruh di `app/src/main/java/com/satriabajaringan/sipasti/data/`.

`Models.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json

/** Dipakai untuk semua JSON: field baru dari server diabaikan, field null tidak ikut dikirim. */
val SiPastiJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

/** Minimal satu dari message, links, atau imageBase64. Tanpa sessionId, chat baru dimulai. */
@Serializable
data class ChatRequest(
    @SerialName("session_id") val sessionId: String? = null,
    val message: String = "",
    /** Barang yang dilampirkan sebagai kartu, paling banyak 3. */
    val links: List<ChatLink> = emptyList(),
    @SerialName("image_base64") val imageBase64: String? = null,
)

@Serializable
data class ChatLink(
    val url: String,
    /** Teks yang ikut dibagikan toko, atau nama barang yang diketik user. */
    val text: String? = null,
)

@Serializable
data class ChatResponse(
    /** null kalau chat-nya tidak tersimpan: jawabannya bisa dibaca, tapi tidak bisa dilanjutkan. */
    @SerialName("session_id") val sessionId: String? = null,
    /** Markdown ringan. */
    val answer: String,
    val cards: List<ProductCard> = emptyList(),
    val sources: List<Source> = emptyList(),
    val suggestions: List<String> = emptyList(),
)

/** Barang di jawaban, atau hasil /preview. Isinya dari halaman toko, bukan tulisan AI. */
@Serializable
data class ProductCard(
    /** Hanya null di /preview, saat namanya tidak ketemu. */
    val title: String? = null,
    @SerialName("price_idr") val priceIdr: Long? = null,
    /** Terisi kalau harganya tergantung varian. */
    @SerialName("price_min_idr") val priceMinIdr: Long? = null,
    @SerialName("price_max_idr") val priceMaxIdr: Long? = null,
    /** Varian yang harganya ada di priceIdr. */
    val variant: String? = null,
    val marketplace: String? = null,
    val shop: String? = null,
    val rating: Double? = null,
    /** Jumlah yang memberi bintang, bukan jumlah ulasan tertulis. */
    @SerialName("rating_count") val ratingCount: Int? = null,
    val url: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
    /** Hanya dari /preview. */
    @SerialName("name_found") val nameFound: Boolean = true,
    /** Hanya dari /preview: "read", "unreadable", "gone", atau "no_link". */
    @SerialName("page_status") val pageStatus: String = "read",
)

@Serializable
data class Source(val title: String, val url: String)

@Serializable
data class PreviewRequest(
    val url: String? = null,
    @SerialName("raw_text") val rawText: String? = null,
)

/** Untuk /feedback. Buat dengan forAnswer() atau general(). */
@Serializable
data class FeedbackRequest(
    /** UUID. id yang sama menggantikan seluruh isi kiriman sebelumnya. */
    val id: String,
    /** "answer" atau "general". */
    val kind: String,
    /** "up", "down", atau "none" (batal). Wajib untuk "answer", null untuk "general". */
    val rating: String? = null,
    /** Paling banyak 2.000 huruf. Wajib untuk "general". */
    val comment: String? = null,
    @SerialName("session_id") val sessionId: String? = null,
    val question: String? = null,
    val answer: String? = null,
) {
    companion object {
        /** Dipotong ke batas server, supaya jempolnya tidak ditolak karena teksnya kepanjangan. */
        fun forAnswer(id: String, rating: String, comment: String?, sessionId: String?, question: String, answer: String) =
            FeedbackRequest(id, "answer", rating, comment?.take(2_000), sessionId, question.take(4_000), answer.take(20_000))

        fun general(id: String, comment: String) = FeedbackRequest(id, "general", comment = comment.take(2_000))
    }
}

/** Isi event `step`. Nomor yang sama datang dua kali: "running", lalu "done". */
@Serializable
data class Step(val id: Int, val status: String, val message: String)

/** Isi event `text`. */
@Serializable
data class TextPiece(val delta: String)

/** Isi event `error`, dan bentuk error HTTP. */
@Serializable
data class ErrorBody(
    val error: String? = null,
    val detail: String? = null,
    val code: String? = null,
)
```

`SiPastiClient.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerializationException
import kotlinx.serialization.encodeToString
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

sealed class SiPastiException(message: String) : Exception(message) {
    class WrongKey : SiPastiException("401")
    class SessionExpired : SiPastiException("404 SESSION_NOT_FOUND")
    class DailyLimitReached : SiPastiException("429 DAILY_LIMIT")
    class TooManyRequests(val retryAfterSeconds: Int) : SiPastiException("429")
    class StorageDown : SiPastiException("503 DATABASE_UNAVAILABLE")
    class NoConnection : SiPastiException("tidak tersambung")
    class TooSlow : SiPastiException("timeout")
    class ServerError(detail: String) : SiPastiException(detail)
}

class SiPastiClient(internal val baseUrl: String, internal val apiKey: String) {
    // Satu OkHttpClient untuk seluruh aplikasi.
    internal val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .writeTimeout(60, TimeUnit.SECONDS) // unggah foto di sinyal lemah
        .readTimeout(120, TimeUnit.SECONDS) // satu jawaban bisa sampai 75 detik; bawaan OkHttp cuma 10
        .build()

    /** Satu jawaban sekaligus. Untuk layar chat, pakai chatStream(). */
    suspend fun chat(request: ChatRequest): ChatResponse = send(post("/api/v1/chat", request))

    /** Nama, foto, dan harga untuk kartu barang. Biasanya sekitar satu detik. */
    suspend fun preview(request: PreviewRequest): ProductCard = send(post("/api/v1/preview", request))

    /** Jempol atau masukan. Berhasil kalau tidak melempar SiPastiException; server tidak mengirim isi (204). */
    suspend fun feedback(request: FeedbackRequest) = call(post("/api/v1/feedback", request)) { }

    private suspend inline fun <reified T> send(request: Request): T =
        call(request) { SiPastiJson.decodeFromString<T>(it) }

    private suspend fun <T> call(request: Request, read: (String) -> T): T = withContext(Dispatchers.IO) {
        try {
            http.newCall(request).await().use { response ->
                if (!response.isSuccessful) throw response.toException()
                read(response.body!!.string())
            }
        } catch (e: IOException) {
            throw e.toSiPasti()
        } catch (e: SerializationException) {
            throw SiPastiException.ServerError("Jawaban server tidak terbaca")
        }
    }

    internal inline fun <reified T> post(path: String, body: T): Request = Request.Builder()
        .url(baseUrl + path)
        .header("X-API-Key", apiKey)
        .post(SiPastiJson.encodeToString(body).toRequestBody(JSON_TYPE))
        .build()

    internal companion object {
        val JSON_TYPE = "application/json".toMediaType()
    }
}

/** Menunggu tanpa memblokir thread, dan membatalkan request kalau coroutine-nya dibatalkan. */
private suspend fun Call.await(): Response = suspendCancellableCoroutine { cont ->
    cont.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) =
            cont.resume(response) { _, _, _ -> response.close() }

        override fun onFailure(call: Call, e: IOException) = cont.resumeWithException(e)
    })
}

internal fun Response.toException(): SiPastiException {
    val text = body?.string().orEmpty()
    // Error dari proxy di depan server bisa berupa HTML, bukan JSON.
    val parsed = runCatching { SiPastiJson.decodeFromString<ErrorBody>(text) }.getOrNull()
    return when (code) {
        401 -> SiPastiException.WrongKey()
        429 -> if (parsed?.code == "DAILY_LIMIT") {
            SiPastiException.DailyLimitReached()
        } else {
            SiPastiException.TooManyRequests(header("Retry-After")?.toIntOrNull() ?: 60)
        }
        else -> errorFor(parsed, code)
    }
}

internal fun errorFor(body: ErrorBody?, status: Int? = null): SiPastiException = when (body?.code) {
    "SESSION_NOT_FOUND" -> SiPastiException.SessionExpired()
    "DATABASE_UNAVAILABLE" -> SiPastiException.StorageDown()
    else -> SiPastiException.ServerError(body?.detail ?: body?.error ?: "HTTP $status")
}

internal fun IOException.toSiPasti(): SiPastiException =
    if (this is InterruptedIOException) SiPastiException.TooSlow() else SiPastiException.NoConnection()
```

### e. Coba

Ganti dulu isi `SiPastiApp()` di `MainActivity.kt`, jalankan, dan tunggu beberapa detik:

```kotlin
package com.satriabajaringan.sipasti

import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import com.satriabajaringan.sipasti.data.ChatRequest
import com.satriabajaringan.sipasti.data.SiPastiClient
import com.satriabajaringan.sipasti.data.SiPastiException

@Composable
fun SiPastiApp() {
    var text by remember { mutableStateOf("Menunggu jawaban...") }
    LaunchedEffect(Unit) {
        val client = SiPastiClient("https://sipasti-api.zelzz.dev", BuildConfig.SIPASTI_API_KEY)
        text = try {
            client.chat(ChatRequest(message = "halo, kamu bisa bantu apa?")).answer
        } catch (e: SiPastiException) {
            "Gagal: ${e.message}"
        }
    }
    Scaffold(Modifier.fillMaxSize()) { innerPadding ->
        Text(text, Modifier.padding(innerPadding))
    }
}
```

Kalau SiPasti menjawab sapaanmu, sambungannya sudah benar. `chat()` sengaja dibuat paling sederhana: kirim, tunggu, dapat satu jawaban. Yang dipakai di layar chat adalah versi mengalir di [bagian 4](#4-jawaban-yang-mengalir-stream).

## 2. Alurnya

```mermaid
flowchart TD
    S["User menekan Share di Tokopedia/Shopee<br/>atau menempel link"] --> P["/preview"]
    P --> K["Kartu barang di atas kolom chat,<br/>sampai 3, tetap ada saat panel ditutup"]
    K --> Q["User bertanya"]
    Q --> C["/chat/stream<br/>message + links"]
    C --> T["Langkah yang sedang dikerjakan,<br/>lalu jawabannya mengalir"]
    T --> A["Jawaban + kartu + sumber + saran<br/>simpan session_id"]
    A --> L["Pertanyaan lanjutan:<br/>session_id + message"]
    L --> C
```

| Langkah | Yang dikirim | Yang diterima |
|---|---|---|
| Barang dibagikan | `/preview` dengan `raw_text` | Nama, foto, harga, toko. Belum ada yang dianalisis |
| Pesan pertama | `/chat/stream` dengan `message` dan `links` | `session_id` baru dan jawabannya |
| Pesan berikutnya | `session_id` + `message`, boleh dengan `links` lagi | `session_id` yang sama |

- Semua pesan memakai endpoint yang sama. Tidak ada mode "tanya balik" yang terpisah: kalau SiPasti butuh info, pertanyaannya ada di dalam `answer`, dan user tinggal membalas.
- `session_id` tidak berubah selama satu chat, juga saat user pindah ke barang lain.
- Pesan lanjutan tidak perlu mengirim ulang link atau isi obrolan. Barang baru boleh dilampirkan di pesan mana pun.
- Link yang diketik di dalam `message` juga dibuka.

## 3. Isi jawaban

Contoh asli. Tanda `…` berarti dipotong.

```json
{
  "message": "ini bisa langsung dicolok ke hp yang gaada lubang jack?",
  "links": [
    {
      "url": "https://tk.tokopedia.com/ZStLt9VgT/"
    }
  ]
}
```

```json
{
  "session_id": "ses_9GuZg2Nn…",
  "answer": "Bisa, asal kamu pilih varian **DSP**, itu yang ada di link kamu (Rp565.000), dan di deskripsinya tertulis \"Plug: USB-C\". Jadi langsung dicolok ke port USB-C HP tanpa jack, nggak perlu adapter.\n\nVarian **NON DSP** (Rp449.000) itu plug 3.5mm, jadi nggak akan masuk ke HP tanpa jack. Di ulasan juga ada yang…",
  "cards": [
    {
      "title": "Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP",
      "price_idr": 565000,
      "price_min_idr": 449000,
      "price_max_idr": 565000,
      "variant": "DSP",
      "marketplace": "Tokopedia",
      "shop": "URBAN GEEKS",
      "rating": 4.9,
      "rating_count": 583,
      "url": "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-in-ear-monitor-earphone-with-mic-type-c-plug-dsp-38518",
      "image_url": "https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/f7f2dbdbf7174207bdc18972d3718abf~.jpeg"
    }
  ],
  "sources": [],
  "suggestions": [
    "ada yang lebih murah?",
    "bedanya DSP sama NON DSP apa?",
    "mic-nya bagus buat game?"
  ]
}
```

| Field | Isi | Bisa kosong? | Di layar |
|---|---|---|---|
| `session_id` | Kunci obrolan | `null` kalau chat-nya gagal disimpan | Simpan, jangan ditampilkan |
| `answer` | Jawabannya: **Markdown ringan** (tebal, miring, daftar, link). Tidak ada judul, tabel, atau HTML | Tidak | Gelembung chat, lihat [Markdown](#markdown) |
| `cards` | Barang yang disarankan atau dibandingkan, yang terbaik dulu. Biasanya 2 sampai 5, **paling banyak 10** kalau user minta | **Ya, `[]`** | Kartu di bawah jawaban, ketuk untuk membuka `url` |
| `sources` | Halaman **lain** yang dibuka untuk jawaban ini. Halaman dan ulasan barang yang sudah punya kartu tidak ikut | **Sering, `[]`** | Daftar terlipat, "3 halaman lain dibuka". Kosong: jangan tampilkan apa-apa |
| `suggestions` | Paling banyak 3 pesan lanjutan, dengan kata-kata user | **Ya, `[]`** | Tombol yang langsung mengirim teksnya |

Isi kartu:

- `price_idr` adalah harga varian di `variant`. Di Shopee halamannya tidak menampilkan harga, jadi nilainya `null` kecuali teks Share yang dikirim (`raw_text` di `/preview` atau `links[].text` di `/chat`) memuat harga (kisaran seperti `Rp100.000 - Rp200.000` mengisi `price_min_idr` dan `price_max_idr`). Kalau `null`, sembunyikan saja, jangan tulis Rp0. Harga di HP user juga bisa beda karena voucher dan diskon akun.
- `price_min_idr` dan `price_max_idr` hanya terisi kalau harganya tergantung varian.
- `rating_count` itu jumlah yang memberi bintang, bukan jumlah ulasan. Jangan tulis "583 ulasan".
- `image_url` bisa `null`, dan sebagian link foto cuma hidup satu sampai dua jam. Siapkan gambar pengganti, juga untuk Riwayat. Untuk menampilkan foto, library Coil bisa dipakai.
- Data kartu dibaca dari toko, jadi lebih bisa dipercaya daripada angka di dalam `answer`. Barang yang cuma terlihat di daftar pencarian tidak pernah jadi kartu.
- **`url` membuka varian yang tertulis di `variant`**, misalnya TV 43 inci dan bukan 32. Pakai `url` apa adanya; jangan dipotong atau disusun ulang.
- **`answer` tidak memuat link barang.** User yang minta "10 barang dengan link" mendapatkannya lewat kartu, jadi semua kartu harus tampil dan bisa diketuk, bukan cuma beberapa yang pertama.

Jangan membuat logika dari isi `answer`: kata-katanya beda tiap kali.

### Markdown

Compose tidak punya penampil Markdown bawaan. Untuk yang dipakai SiPasti, ini cukup:

`data/Markdown.kt`

```kotlin
package com.satriabajaringan.sipasti.data

/** Sepotong teks dengan gaya yang sama. */
data class Span(val text: String, val bold: Boolean = false, val italic: Boolean = false, val url: String? = null)

/** Satu baris. marker: "•" atau "1." untuk daftar, null untuk paragraf biasa. */
data class MarkdownLine(val spans: List<Span>, val marker: String? = null)

private val ITEM = Regex("""^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$""")
private val STYLE = Regex(
    """\*\*(.+?)\*\*|\[([^\]]+)]\((https?://[^)\s]+)\)|(?<![\w*])[*_]([^*_\s](?:[^*_]*[^*_\s])?)[*_](?![\w*])""",
)

/** Aman dipanggil untuk teks yang belum selesai: tanda yang belum ditutup tampil apa adanya. */
fun parseMarkdown(text: String): List<MarkdownLine> =
    text.lines().filter { it.isNotBlank() }.map { line ->
        val item = ITEM.find(line)
        if (item == null) MarkdownLine(spansOf(line.trim()))
        else MarkdownLine(spansOf(item.groupValues[2]), item.groupValues[1].let { if (it.isEmpty()) "•" else "$it." })
    }

private fun spansOf(text: String, bold: Boolean = false): List<Span> {
    val spans = mutableListOf<Span>()
    var at = 0
    for (match in STYLE.findAll(text)) {
        if (match.range.first > at) spans += Span(text.substring(at, match.range.first), bold)
        val (strong, label, url, italic) = match.destructured
        when {
            strong.isNotEmpty() -> spans += spansOf(strong, bold = true)
            label.isNotEmpty() -> spans += Span(label, bold, url = url)
            else -> spans += Span(italic, bold, italic = true)
        }
        at = match.range.last + 1
    }
    if (at < text.length) spans += Span(text.substring(at), bold)
    return spans
}
```

## 4. Jawaban yang mengalir (stream)

Satu jawaban biasanya makan waktu 3 sampai 20 detik, paling lama 75. `/api/v1/chat/stream` menerima isi yang sama persis dengan `/api/v1/chat`, tapi mengirim kabar selama bekerja. Formatnya Server-Sent Events: baris teks yang datang satu per satu.

Contoh asli, dipotong:

```text
event: step
data: {"id":1,"status":"running","message":"Membuka tk.tokopedia.com"}

event: step
data: {"id":1,"status":"done","message":"Membaca Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-…"}

event: text
data: {"delta":"Bisa, "}

event: text
data: {"delta":"asal "}

event: text
data: {"delta":"kamu pilih varian "}

…

event: done
data: {"session_id":"ses_9GuZg2Nn…","answer":"Bisa, asal kamu pilih varian **DSP** …","cards":[…],"sources":[…],"suggestions":[…]}
```

| Event | Isi `data` | Yang dilakukan aplikasi |
|---|---|---|
| `step` | `{"id", "status", "message"}` | Tampilkan `message`. `id` yang sama datang lagi dengan `status: "done"`, kadang dengan `message` yang lebih jelas; ganti barisnya |
| `text` | `{"delta"}` | Tambahkan ke teks yang sedang ditulis |
| `reset` | `{}` | **Hapus teks yang sudah tampil.** Itu cuma catatan sebelum memakai alat, atau jawabannya sedang dibetulkan karena ada harga, rating, atau barang yang salah |
| `done` | Sama dengan jawaban `/chat` | Selesai. Ganti teks yang mengalir dengan `answer` |
| `error` | `{"error", "code"}` | Gagal di tengah jalan |

- Selalu ada tepat satu event penutup: `done` atau `error`. Kalau sambungan putus tanpa itu, anggap gagal.
- `reset` wajib ditangani, dan bisa datang lebih dari sekali. Kalau diabaikan, user melihat dua jawaban menempel jadi satu.
- Teks datang per kata, tapi kalimat yang memuat harga ditahan sampai selesai dan sudah dicek. Jeda sebentar di tengah jawaban itu normal.
- 401, 404, 422, 429, dan 503 datang sebagai error HTTP biasa sebelum stream dimulai.

`data/SiPastiStream.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.SerializationException
import okio.BufferedSource

sealed interface StreamEvent {
    data class Working(val step: Step) : StreamEvent
    data class Text(val delta: String) : StreamEvent
    data object Reset : StreamEvent
    data class Done(val response: ChatResponse) : StreamEvent
}

/** Diakhiri satu Done. Kegagalan dilempar sebagai SiPastiException. */
fun SiPastiClient.chatStream(request: ChatRequest): Flow<StreamEvent> = callbackFlow {
    val call = http.newCall(post("/api/v1/chat/stream", request))
    launch(Dispatchers.IO) {
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) throw response.toException()
                var finished = false
                response.body!!.source().readEvents { event, data ->
                    when (event) {
                        "step" -> send(StreamEvent.Working(SiPastiJson.decodeFromString(data)))
                        "text" -> send(StreamEvent.Text(SiPastiJson.decodeFromString<TextPiece>(data).delta))
                        "reset" -> send(StreamEvent.Reset)
                        "done" -> {
                            finished = true
                            send(StreamEvent.Done(SiPastiJson.decodeFromString(data)))
                        }
                        "error" -> throw errorFor(SiPastiJson.decodeFromString(data))
                    }
                }
                // Sambungan ditutup di tengah jalan.
                if (!finished) throw SiPastiException.NoConnection()
            }
            close()
        } catch (e: SiPastiException) {
            close(e)
        } catch (e: IOException) {
            close(e.toSiPasti())
        } catch (e: SerializationException) {
            close(SiPastiException.ServerError("Jawaban server tidak terbaca"))
        }
    }
    awaitClose { call.cancel() }
}

/** Satu event = baris `event:`, `data:`, `id:`, lalu satu baris kosong. */
private suspend fun BufferedSource.readEvents(onEvent: suspend (event: String, data: String) -> Unit) {
    var event = "message"
    val data = StringBuilder()
    while (true) {
        val line = readUtf8Line() ?: return
        when {
            line.isEmpty() -> {
                if (data.isNotEmpty()) onEvent(event, data.toString())
                event = "message"
                data.clear()
            }
            line.startsWith("event:") -> event = line.removePrefix("event:").trim()
            line.startsWith("data:") -> {
                if (data.isNotEmpty()) data.append('\n')
                data.append(line.removePrefix("data:").removePrefix(" "))
            }
        }
    }
}
```

## 5. Kartu barang dari Share

User menekan Share, melihat kartu barangnya, lalu mengetik pertanyaan. Tidak perlu screenshot atau menyalin nama barang, dan tidak ada yang dianalisis sebelum user bertanya.

Supaya SiPasti muncul di daftar Share, ubah `<activity>` di `AndroidManifest.xml`:

```xml
<activity
    android:name=".MainActivity"
    android:exported="true"
    android:launchMode="singleTop"
    android:theme="@style/Theme.SiPasti">
    <intent-filter>
        <action android:name="android.intent.action.MAIN" />
        <category android:name="android.intent.category.LAUNCHER" />
    </intent-filter>
    <intent-filter>
        <action android:name="android.intent.action.SEND" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:mimeType="text/plain" />
    </intent-filter>
    <intent-filter>
        <action android:name="android.intent.action.SEND" />
        <category android:name="android.intent.category.DEFAULT" />
        <data android:mimeType="image/*" />
    </intent-filter>
</activity>
```

Contoh teks Share asli dari Tokopedia. Isinya cuma harga dan link, tanpa nama barang, dan itu cukup:

```json
{ "raw_text": "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan! https://tk.tokopedia.com/ZStLt9VgT/" }
```

`/api/v1/preview` membalas dalam sekitar satu detik, tanpa memanggil model AI:

```json
{
  "title": "Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP",
  "name_found": true,
  "page_status": "read",
  "price_idr": 565000,
  "price_min_idr": 449000,
  "price_max_idr": 565000,
  "variant": "DSP",
  "shop": "URBAN GEEKS",
  "marketplace": "Tokopedia",
  "rating": 4.9,
  "rating_count": 583,
  "image_url": "https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/f7f2dbdbf7174207bdc18972d3718abf~.jpeg",
  "url": "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-in-ear-monitor-earphone-with-mic-type-c-plug-dsp-38518"
}
```

| `page_status` | Artinya | Kartunya |
|---|---|---|
| `read` | Halaman terbaca | Foto, nama, harga, toko |
| `unreadable` | Halaman tidak terbaca. Namanya mungkin tetap ada, diambil dari alamatnya; cek `name_found` | Kalau `name_found` false: kolom untuk mengetik nama barang |
| `gone` | Toko menjawab barangnya sudah tidak ada | "Produk ini sudah tidak ada", tombol Hapus |
| `no_link` | Tidak ada link di teksnya | Jangan jadi kartu; taruh teksnya di kolom chat |

**Sampai 3 kartu.** User sering share satu barang, balik ke toko, lalu share barang lain untuk dibandingkan. Jadi kartunya harus tetap ada saat panel atau Activity ditutup, sampai dikirim atau dihapus. Karena itu simpan di luar ViewModel, di satu tempat untuk seluruh aplikasi:

`data/Basket.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

private val LINK = Regex("""https?://[^\s<>"{}|\\^`\[\]]+""", RegexOption.IGNORE_CASE)

fun findLink(text: String): String? = LINK.find(text)?.value?.trimEnd('.', ',', '!', '?', ';', ':', ')')

/** Barang yang menempel di kolom chat dan ikut terkirim bersama pertanyaan berikutnya. */
data class BasketItem(
    val url: String,
    /** Seluruh teks Share-nya. */
    val sharedText: String,
    /** null selama masih dibuka, atau kalau gagal (lihat error). */
    val preview: ProductCard? = null,
    val error: SiPastiException? = null,
    /** Diketik user kalau namanya tidak terbaca. */
    val typedName: String = "",
) {
    val gone get() = preview?.pageStatus == "gone"
    val ready get() = preview != null && !gone
    val name get() = typedName.trim().ifBlank { preview?.title ?: "Barang dari link" }

    fun toLink() = ChatLink(
        url = preview?.url ?: url,
        text = typedName.trim().ifBlank { sharedText.takeIf { it != url }?.take(1000) },
    )
}

/** Satu untuk seluruh aplikasi, supaya Share berikutnya menambah ke kartu yang sama. */
class Basket(private val client: SiPastiClient, private val scope: CoroutineScope) {
    private val _items = MutableStateFlow<List<BasketItem>>(emptyList())
    val items = _items.asStateFlow()

    enum class Added { YES, FULL, NO_LINK }

    fun add(sharedText: String): Added {
        val text = sharedText.trim()
        val url = findLink(text) ?: return Added.NO_LINK
        if (_items.value.any { it.url == url }) return Added.YES
        if (_items.value.size >= MAX_ITEMS) return Added.FULL
        _items.update { it + BasketItem(url, text) }
        load(url)
        return Added.YES
    }

    fun load(url: String) {
        change(url) { it.copy(preview = null, error = null) }
        scope.launch {
            try {
                val preview = client.preview(PreviewRequest(url = url))
                change(url) { it.copy(preview = preview) }
            } catch (e: SiPastiException) {
                change(url) { it.copy(error = e) }
            }
        }
    }

    fun typeName(url: String, name: String) = change(url) { it.copy(typedName = name) }

    fun remove(url: String) = _items.update { list -> list.filter { it.url != url } }

    /** Mengambil semuanya untuk dikirim; keranjangnya jadi kosong. */
    fun take(): List<BasketItem> = _items.value.also { _items.value = emptyList() }

    private fun change(url: String, change: (BasketItem) -> BasketItem) =
        _items.update { list -> list.map { if (it.url == url) change(it) else it } }

    private companion object {
        const val MAX_ITEMS = 3
    }
}
```

`SiPastiApplication.kt`, tempat menyimpan yang dipakai bersama. Daftarkan di manifest: `<application android:name=".SiPastiApplication" …>`.

```kotlin
package com.satriabajaringan.sipasti

import android.app.Application
import com.satriabajaringan.sipasti.data.Basket
import com.satriabajaringan.sipasti.data.HistoryStore
import com.satriabajaringan.sipasti.data.SiPastiClient
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob

class SiPastiApplication : Application() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    val client by lazy { SiPastiClient("https://sipasti-api.zelzz.dev", BuildConfig.SIPASTI_API_KEY) }
    val basket by lazy { Basket(client, scope) }
    val history by lazy { HistoryStore(File(filesDir, "riwayat.json")) }
}
```

Kartu bertahan selama prosesnya hidup. Kalau Android mematikan aplikasinya, kartu yang belum ditanyakan hilang.

## 6. ViewModel dan layar

`ChatViewModel.kt`

```kotlin
package com.satriabajaringan.sipasti

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.satriabajaringan.sipasti.data.Basket
import com.satriabajaringan.sipasti.data.ChatItem
import com.satriabajaringan.sipasti.data.ChatRequest
import com.satriabajaringan.sipasti.data.HistoryItem
import com.satriabajaringan.sipasti.data.HistoryStore
import com.satriabajaringan.sipasti.data.SiPastiClient
import com.satriabajaringan.sipasti.data.SiPastiException
import com.satriabajaringan.sipasti.data.StreamEvent
import com.satriabajaringan.sipasti.data.chatStream
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

data class ChatState(
    val items: List<ChatItem> = emptyList(),
    val sessionId: String? = null,
    /** Yang sedang dikerjakan; null kalau tidak sedang bekerja. */
    val working: String? = null,
    /** Jawaban yang sedang ditulis. */
    val writing: String = "",
    val suggestions: List<String> = emptyList(),
    val error: String? = null,
)

class ChatViewModel(
    private val client: SiPastiClient,
    val basket: Basket,
    private val history: HistoryStore,
) : ViewModel() {
    private val _state = MutableStateFlow(ChatState())
    val state = _state.asStateFlow()

    private var job: Job? = null
    private var failed: ChatRequest? = null

    /** screenText: teks halaman toko di layar, kalau dibuka dari bubble. */
    fun send(text: String, photoBase64: String? = null, screenText: String? = null) {
        if (_state.value.working != null) return
        val products = basket.take()
        val typed = text.trim()
        val request = ChatRequest(
            sessionId = _state.value.sessionId,
            message = typed + screenText?.let { "\n\n[Teks di layar user saat bertanya: ${it.take(3000)}]" }.orEmpty(),
            links = products.map { it.toLink() },
            imageBase64 = photoBase64,
        )
        val shown = ChatItem.FromUser(typed, products.map { it.name }, hasPhoto = photoBase64 != null, links = request.links)
        _state.update { it.copy(items = it.items + shown) }
        run(request)
    }

    fun retry() {
        failed?.let(::run)
    }

    fun newChat() {
        job?.cancel()
        failed = null
        _state.value = ChatState()
    }

    fun open(item: HistoryItem) {
        newChat()
        _state.value = ChatState(items = item.items, sessionId = item.sessionId)
    }

    private fun run(request: ChatRequest) {
        if (_state.value.working != null) return
        failed = null
        _state.update {
            it.copy(working = "Sebentar ya...", writing = "", suggestions = emptyList(), error = null)
        }
        job = viewModelScope.launch {
            try {
                client.chatStream(request).collect { event ->
                    when (event) {
                        is StreamEvent.Working -> _state.update { it.copy(working = event.step.message) }
                        is StreamEvent.Text -> _state.update { it.copy(writing = it.writing + event.delta) }
                        StreamEvent.Reset -> _state.update { it.copy(writing = "") }
                        is StreamEvent.Done -> {
                            val answer = event.response
                            _state.update {
                                it.copy(
                                    items = it.items + ChatItem.FromSiPasti(answer.answer, answer.cards, answer.sources),
                                    sessionId = answer.sessionId,
                                    suggestions = answer.suggestions,
                                )
                            }
                            answer.sessionId?.let { id -> history.save(HistoryItem.of(id, _state.value.items)) }
                        }
                    }
                }
            } catch (e: SiPastiException) {
                fail(request, e)
            } finally {
                // Kalau dibatalkan oleh chat baru, statusnya sudah milik chat baru itu.
                if (isActive) _state.update { it.copy(working = null, writing = "") }
            }
        }
    }

    private fun fail(request: ChatRequest, e: SiPastiException) {
        failed = request
        if (e is SiPastiException.SessionExpired) {
            // "Coba lagi" memulai chat baru dengan barang-barang terakhir dari chat ini.
            val links = _state.value.items.filterIsInstance<ChatItem.FromUser>().flatMap { it.links }
            failed = request.copy(sessionId = null, links = links.distinctBy { it.url }.takeLast(3))
            _state.update { it.copy(sessionId = null) }
        }
        _state.update { it.copy(error = messageFor(e)) }
    }
}

fun messageFor(e: SiPastiException) = when (e) {
    is SiPastiException.WrongKey -> "Kunci API salah atau belum diisi. Cek local.properties."
    is SiPastiException.SessionExpired -> "Obrolan ini sudah kedaluwarsa. Mau mulai ulang dengan barang yang sama?"
    is SiPastiException.DailyLimitReached -> "Jatah pertanyaan hari ini udah habis. Coba lagi besok ya."
    is SiPastiException.TooManyRequests -> "Kebanyakan pertanyaan. Coba lagi ${e.retryAfterSeconds} detik lagi."
    is SiPastiException.StorageDown -> "Server sedang ada gangguan. Coba lagi sebentar lagi."
    is SiPastiException.NoConnection -> "Koneksi terputus. Cek internetmu, lalu coba lagi."
    is SiPastiException.TooSlow -> "Jawabannya kelamaan. Coba lagi ya."
    is SiPastiException.ServerError -> "Ada yang salah di server. Coba lagi ya."
}
```

`ChatScreen.kt`, layar polos yang sudah lengkap fungsinya. Silakan ganti tampilannya sesuai desain:

```kotlin
package com.satriabajaringan.sipasti

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts.PickVisualMedia
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.satriabajaringan.sipasti.data.Basket
import com.satriabajaringan.sipasti.data.BasketItem
import com.satriabajaringan.sipasti.data.ChatItem
import com.satriabajaringan.sipasti.data.ProductCard
import com.satriabajaringan.sipasti.data.findLink
import com.satriabajaringan.sipasti.data.parseMarkdown
import com.satriabajaringan.sipasti.data.photoAsBase64
import java.text.NumberFormat
import java.util.Locale
import kotlinx.coroutines.launch

@Composable
fun ChatScreen(viewModel: ChatViewModel) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    val basket by viewModel.basket.items.collectAsStateWithLifecycle()
    var input by rememberSaveable { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val canSend = state.working == null && basket.all { it.ready }
    val pickPhoto = rememberLauncherForActivityResult(PickVisualMedia()) { uri ->
        if (uri != null) scope.launch {
            runCatching { context.contentResolver.photoAsBase64(uri) }
                .onSuccess { viewModel.send(input, photoBase64 = it); input = "" }
        }
    }

    Scaffold(Modifier.fillMaxSize()) { innerPadding ->
        Column(Modifier.padding(innerPadding).imePadding().padding(16.dp)) {
            LazyColumn(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                items(state.items) { item ->
                    when (item) {
                        is ChatItem.FromUser -> Text("Kamu: ${(item.products + item.text).joinToString("\n")}")
                        is ChatItem.FromSiPasti -> Answer(item)
                    }
                }
                if (state.writing.isNotEmpty()) item { MarkdownText(state.writing) }
            }
            if (state.writing.isEmpty()) state.working?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            state.error?.let { message ->
                Text(message, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { viewModel.retry() }) { Text("Coba lagi") }
            }
            state.suggestions.forEach { TextButton(onClick = { viewModel.send(it) }, enabled = canSend) { Text(it) } }
            basket.forEach { BasketRow(it, viewModel.basket) }
            OutlinedTextField(
                value = input,
                onValueChange = { text ->
                    // Link yang ditempel jadi kartu; yang diketik huruf demi huruf dibiarkan.
                    val pasted = text.length > input.length + 1 && findLink(text) != null
                    input = if (pasted && viewModel.basket.add(text) == Basket.Added.YES) "" else text
                },
                modifier = Modifier.fillMaxWidth(),
                placeholder = { Text(if (basket.isEmpty()) "Tempel link atau tanya" else "Tanya soal barangnya") },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(
                    enabled = canSend,
                    onClick = { pickPhoto.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) },
                ) { Text("Foto") }
                Button(
                    enabled = canSend && input.isNotBlank(),
                    onClick = { viewModel.send(input); input = "" },
                ) { Text("Kirim") }
            }
        }
    }
}

@Composable
private fun BasketRow(item: BasketItem, basket: Basket) {
    val preview = item.preview
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            when {
                item.error != null -> Text(messageFor(item.error))
                preview == null -> Text("Membuka produk...")
                item.gone -> Text("Produk ini sudah tidak ada.")
                !preview.nameFound -> OutlinedTextField(
                    value = item.typedName,
                    onValueChange = { basket.typeName(item.url, it) },
                    label = { Text("Namanya tidak terbaca, boleh diketik") },
                )
                else -> ProductSummary(preview)
            }
        }
        if (item.error != null) TextButton(onClick = { basket.load(item.url) }) { Text("Coba lagi") }
        TextButton(onClick = { basket.remove(item.url) }) { Text("Hapus") }
    }
}

/** card.imageUrl adalah fotonya; tampilkan dengan Coil (AsyncImage). */
@Composable
private fun ProductSummary(card: ProductCard) {
    Text(card.title.orEmpty(), maxLines = 1)
    card.priceIdr?.let { Text(listOfNotNull(rupiah(it), card.variant).joinToString(" · ")) }
    Text(
        listOfNotNull(card.marketplace, card.shop).joinToString(" · "),
        style = MaterialTheme.typography.bodySmall,
    )
}

@Composable
private fun Answer(item: ChatItem.FromSiPasti) {
    val context = LocalContext.current
    var showSources by rememberSaveable { mutableStateOf(false) }
    fun open(url: String) {
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
    }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        MarkdownText(item.answer)
        item.cards.forEach { card ->
            ProductSummary(card)
            card.url?.let { url -> TextButton(onClick = { open(url) }) { Text("Buka di ${card.marketplace}") } }
        }
        if (item.sources.isNotEmpty()) {
            TextButton(onClick = { showSources = !showSources }) { Text("${item.sources.size} halaman lain dibuka") }
            if (showSources) item.sources.forEach { TextButton(onClick = { open(it.url) }) { Text(it.title) } }
        }
    }
}

@Composable
private fun MarkdownText(text: String) {
    val lines = remember(text) { parseMarkdown(text) }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        lines.forEach { line ->
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                line.marker?.let { Text(it) }
                Text(
                    buildAnnotatedString {
                        line.spans.forEach { span ->
                            val style = SpanStyle(
                                fontWeight = if (span.bold) FontWeight.Bold else null,
                                fontStyle = if (span.italic) FontStyle.Italic else null,
                            )
                            val url = span.url
                            if (url == null) withStyle(style) { append(span.text) }
                            else withLink(LinkAnnotation.Url(url)) { append(span.text) }
                        }
                    },
                )
            }
        }
    }
}

private fun rupiah(value: Long): String =
    "Rp" + NumberFormat.getIntegerInstance(Locale.forLanguageTag("id-ID")).format(value)
```

`withLink` butuh Compose UI 1.7 (BOM 2024.09.00) ke atas.

`MainActivity.kt`

```kotlin
package com.satriabajaringan.sipasti

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.satriabajaringan.sipasti.data.Basket
import com.satriabajaringan.sipasti.data.photoAsBase64
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val app get() = application as SiPastiApplication
    private val viewModel: ChatViewModel by viewModels {
        viewModelFactory {
            initializer { ChatViewModel(app.client, app.basket, app.history) }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Saat layar diputar intent yang sama datang lagi; jangan ditambah dua kali.
        if (savedInstanceState == null) handleShare(intent)
        setContent {
            SiPastiTheme {
                ChatScreen(viewModel)
            }
        }
    }

    /** Aplikasi sudah terbuka saat user menekan Share. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handleShare(intent)
    }

    private fun handleShare(intent: Intent) {
        if (intent.action != Intent.ACTION_SEND) return
        val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
        val photo = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
        if (photo != null && text.isBlank()) {
            lifecycleScope.launch {
                runCatching { contentResolver.photoAsBase64(photo) }.onSuccess { viewModel.send("", photoBase64 = it) }
            }
            return
        }
        when (app.basket.add(text)) {
            Basket.Added.YES -> Unit
            Basket.Added.FULL -> Toast.makeText(this, "Maksimal 3 barang. Hapus salah satu dulu.", Toast.LENGTH_SHORT).show()
            Basket.Added.NO_LINK -> Toast.makeText(this, "Tidak ada link barang di teks itu.", Toast.LENGTH_SHORT).show()
        }
    }
}
```

## 7. Foto dan bubble

Foto dikirim di `image_base64`, boleh di pesan mana pun: label laptop, kemasan, atau screenshot halaman toko. Fotonya dibaca dulu jadi teks, lalu ikut dipertimbangkan.

- Base64 polos sudah cukup. Awalan `data:image/jpeg;base64,` juga diterima. JPEG, PNG, dan WebP dikenali.
- **`/chat` tidak punya batas ukuran foto sendiri**, jadi foto besar tidak ditolak dengan pesan yang jelas: unggahnya lama, lalu bisa gagal. Perkecil di HP: sisi terpanjang 1280 px, JPEG 80, biasanya jadi beberapa ratus KB.
- Endpoint `/api/v1/identify-device` (multipart, field `file`, maksimal 10 MB) tidak perlu dipakai untuk chat.

`data/Photo.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import android.content.ContentResolver
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.util.Base64
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

private const val MAX_SIDE = 1280

/** Foto diperkecil ke sisi terpanjang 1280 px, JPEG 80, lalu base64 tanpa pemisah baris. */
suspend fun ContentResolver.photoAsBase64(uri: Uri): String = withContext(Dispatchers.IO) {
    val bytes = ByteArrayOutputStream()
    readSmall(uri).compress(Bitmap.CompressFormat.JPEG, 80, bytes)
    Base64.encodeToString(bytes.toByteArray(), Base64.NO_WRAP)
}

private fun ContentResolver.readSmall(uri: Uri): Bitmap {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
        // Ikut memutar foto kamera ke arah yang benar.
        return ImageDecoder.decodeBitmap(ImageDecoder.createSource(this, uri)) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val longest = max(info.size.width, info.size.height)
            if (longest > MAX_SIDE) {
                decoder.setTargetSize(
                    max(1, info.size.width * MAX_SIDE / longest),
                    max(1, info.size.height * MAX_SIDE / longest),
                )
            }
        }
    }
    // Android 8 (minSdk 26 dan 27)
    val size = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    openInputStream(uri).use { BitmapFactory.decodeStream(it, null, size) }
    val options = BitmapFactory.Options().apply {
        inSampleSize = max(1, max(size.outWidth, size.outHeight) / MAX_SIDE)
    }
    return openInputStream(uri).use { BitmapFactory.decodeStream(it, null, options) }
        ?: error("Foto tidak bisa dibaca")
}
```

Pemilih foto di `ChatScreen` (`PickVisualMedia`) tidak butuh izin penyimpanan. Di contoh itu, foto langsung terkirim bersama teks yang sudah diketik.

**Dari bubble**, saat user sedang di halaman toko dan aplikasi membaca layarnya: kirim teks layarnya di belakang pesan, setelah satu baris kosong, di dalam kurung siku. `send(…, screenText = …)` sudah melakukannya:

```text
ini cocok buat hp ku?

[Teks di layar user saat bertanya: Charger GaN 65W 3 Port … Rp189.000 …]
```

Bentuk itu penting: yang di dalam kurung siku setelah baris kosong tidak dianggap kata-kata user, jadi angka di halaman toko tidak dikira budget user. Panjang seluruh `message` maksimal 4.000 huruf.

## 8. Riwayat

Server tidak punya daftar obrolan, jadi Riwayat disimpan di HP. Obrolan di server hilang **7 hari setelah terakhir dipakai**. Setelah itu isinya masih bisa dibaca dari HP, tapi pesan baru dijawab 404, dan `retry()` memulai chat baru dengan barang yang sama.

`data/HistoryStore.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
sealed interface ChatItem {
    @Serializable
    @SerialName("user")
    data class FromUser(
        val text: String,
        /** Nama barang yang dilampirkan. */
        val products: List<String> = emptyList(),
        val hasPhoto: Boolean = false,
        /** Untuk memulai ulang saat obrolannya sudah kedaluwarsa. */
        val links: List<ChatLink> = emptyList(),
    ) : ChatItem

    @Serializable
    @SerialName("sipasti")
    data class FromSiPasti(
        val answer: String,
        val cards: List<ProductCard> = emptyList(),
        val sources: List<Source> = emptyList(),
    ) : ChatItem
}

@Serializable
data class HistoryItem(
    val sessionId: String,
    val title: String,
    val items: List<ChatItem>,
    val lastUsedAt: Long,
) {
    companion object {
        fun of(sessionId: String, items: List<ChatItem>): HistoryItem {
            val first = items.filterIsInstance<ChatItem.FromUser>().first()
            val title = first.products.firstOrNull() ?: first.text.ifBlank { "Foto" }
            return HistoryItem(sessionId, title.take(80), items, System.currentTimeMillis())
        }
    }
}

class HistoryStore(private val file: File) {
    private val lock = Mutex()

    suspend fun load(): List<HistoryItem> = withContext(Dispatchers.IO) { lock.withLock { read() } }

    suspend fun save(item: HistoryItem) = withContext(Dispatchers.IO) {
        lock.withLock {
            val others = read().filter { it.sessionId != item.sessionId }
            file.writeText(SiPastiJson.encodeToString((listOf(item) + others).take(20)))
        }
    }

    private fun read(): List<HistoryItem> =
        runCatching { SiPastiJson.decodeFromString<List<HistoryItem>>(file.readText()) }.getOrDefault(emptyList())
}
```

## 9. Kalau gagal, dan batasnya

`SiPastiClient` mengubah semua kegagalan jadi `SiPastiException`, jadi layar cukup menampilkan `messageFor(e)`.

| Yang terjadi | Jawaban server | Di aplikasi |
|---|---|---|
| Kunci salah atau kosong | 401 `{"error": …}` | `WrongKey`. Ini urusan developer, bukan user |
| Obrolan tidak ada atau kedaluwarsa | 404, `SESSION_NOT_FOUND` | `SessionExpired`. Tawarkan mulai ulang |
| Isi request salah | 400 atau 422 `{"detail": …}` | `ServerError`. Bug di aplikasi; baca `detail` di Logcat |
| Terlalu sering | 429 tanpa `code`, dengan header `Retry-After` (detik) | `TooManyRequests` |
| Jatah pertanyaan harian habis | 429, `DAILY_LIMIT`, dengan header `Retry-After` (detik sampai 00.00 WIB) | `DailyLimitReached` |
| Jawaban gagal dibuat | 502, atau event `error`, `CHAT_FAILED` | `ServerError` |
| Database mati | 503, `DATABASE_UNAVAILABLE` | `StorageDown`. Masukan tidak tersimpan. Chat lama tidak bisa dilanjutkan; chat baru masih dijawab, dengan `session_id: null` |
| Model AI belum diatur di server | 503, `LLM_UNAVAILABLE` | `ServerError` |
| Internet putus, atau stream berhenti tanpa `done` | tidak ada | `NoConnection` |
| Lebih dari 120 detik tanpa kabar | tidak ada | `TooSlow` |

Contoh asli:

```json
{"error":"Session not found or expired. Please start a new chat.","code":"SESSION_NOT_FOUND"}
```

```json
{"detail":"Validation error","errors":[{"path":"message","message":"At least one of 'message', 'links', or 'image_base64' must be provided."}]}
```

| Batas | |
|---|---|
| Permintaan | **15 per menit per alamat IP**, termasuk `/preview` dan yang gagal. Satu Wi-Fi biasanya berbagi satu IP, jadi jatahnya dibagi satu tim |
| Pertanyaan harian | **40 per hari per jaringan** (satu IPv4 atau satu blok `/64` IPv6) dan **300 per hari untuk semua user**, reset pukul 00.00 WIB. Hanya menghitung `/chat`, `/chat/stream`, dan `/identify-device` yang lolos validasi. `/preview`, `/watches/*`, dan `/feedback` tidak dihitung dan tetap jalan saat batas harian habis |
| `/feedback` | Jatah sendiri: 60 per menit per alamat IP. Tidak mengurangi jatah pertanyaan, dan tetap jalan saat jatah pertanyaan habis |
| `message` | 4.000 huruf |
| `links` | 3 per pesan; `text`-nya 1.000 huruf |
| Waktu satu jawaban | 75 detik, lalu dijawab dengan yang sudah ada |
| Umur obrolan | 7 hari setelah terakhir dipakai |

Jangan membuat retry otomatis; pakai tombol "Coba lagi". Yang gagal pun dihitung.

Yang juga sering bikin bingung:

- **Timeout.** Bawaan OkHttp cuma 10 detik. Pakai 120 seperti di `SiPastiClient`.
- **Teks dobel di layar.** Event `reset` belum ditangani.
- **Bintang-bintang di jawaban** (`**tebal**`). `answer` itu Markdown, lihat [bagian 3](#markdown).
- **401 padahal kunci sudah diisi.** Cek tidak ada spasi atau tanda kutip di `local.properties`, lalu Sync dan build ulang.
- **`BuildConfig` tidak ditemukan.** Cek `buildConfig = true`, lalu build sekali.

## 10. Pindah dari versi lama

| Dulu | Sekarang |
|---|---|
| `/api/v1/analyze`, `/analyze/stream` | `/api/v1/chat`, `/chat/stream` |
| `url` + `raw_text`, `compare_with` | `links: [{url, text}]`, sampai 3, di pesan mana pun |
| `question` | `message` |
| `profile` | Tidak ada. SiPasti cuma tahu yang ditulis user di chat itu |
| `status`, `clarification_question`, `missing_fields` | Tidak ada. Pertanyaan balik ada di `answer` |
| `verdict`, `verdict_label`, `headline`, `summary`, `reasons`, `evidence` | Satu `answer` |
| `product`, `compared_product`, `alternatives` | `cards` |
| `reviews_checked` | Tidak ada. Ulasan Tokopedia sekarang benar-benar dibaca; ulasan Shopee tidak bisa |
| Event `progress`, `clarification`, `result` | `step`, `text`, `reset`, `done` |
| `session_id` bisa berganti di tengah chat | Tetap sama |

`/preview` masih ada, tapi `variants` dan `review_count` hilang. Obrolan dari versi lama tidak bisa dilanjutkan, jadi kosongkan Riwayat lama saat aplikasinya diperbarui.

## 11. Jempol dan masukan

`POST /api/v1/feedback`, dengan header `X-API-Key` seperti yang lain. Berhasil = **204 tanpa isi**, jadi jangan di-parse sebagai JSON.

| Field | Isi | Wajib |
|---|---|---|
| `id` | UUID buatan aplikasi | Ya |
| `kind` | `"answer"` untuk jempol di satu jawaban, `"general"` untuk masukan umum | Ya |
| `rating` | `"up"`, `"down"`, atau `"none"` (jempolnya dibatalkan) | Untuk `answer`. Jangan dikirim untuk `general` |
| `comment` | Sampai 2.000 huruf | Untuk `general` |
| `session_id` | Sampai 200 huruf. Boleh dari chat yang sudah kedaluwarsa | Tidak |
| `question` | Pertanyaan user, sampai 4.000 huruf | Tidak |
| `answer` | Jawaban yang dinilai, sampai 20.000 huruf | Tidak |

```json
{"id":"7f9c2f0e-3a51-4c0b-9b53-0d5a7c1e2f34","kind":"answer","rating":"down","comment":"harganya beda sama di toko","session_id":"ses_...","question":"mending mana?","answer":"Ambil yang ThinkCentre."}
```

`FeedbackRequest` dan `client.feedback()` sudah ada di [bagian 1](#1-jawaban-pertama):

```kotlin
client.feedback(FeedbackRequest.forAnswer(id, "down", comment, sessionId, question, answer))
client.feedback(FeedbackRequest.general(UUID.randomUUID().toString(), text))
```

- **Satu jawaban, satu `id`.** Buat `UUID.randomUUID().toString()` sekali per jawaban dan simpan bersama jawabannya. Ganti jempol, tambah komentar, atau batal: kirim lagi dengan `id` yang sama.
- **Kiriman baru menggantikan semuanya.** Field yang tidak ikut dikirim jadi kosong. Kalau user sudah menulis komentar lalu mengganti jempolnya, kirim komentarnya lagi.
- **Kirim berurutan.** Kalau user menekan cepat, tunggu kiriman sebelumnya selesai dulu. Yang terakhir sampai di server yang menang.
- **Yang tidak sesuai dijawab 400**, bukan 422, dengan bentuk yang sama: `{"detail":"Validation error","errors":[{"path":"rating","message":"..."}]}`. Teks yang kepanjangan ditolak, bukan dipotong; `forAnswer()` dan `general()` sudah memotongnya.
- Pertanyaan, jawaban, dan komentar disimpan di server sampai dihapus manual, juga setelah chat-nya kedaluwarsa. Tulis itu di dekat tombolnya.

## 12. Pantau harga

Ketika user minta dikabari kalau harga barang Tokopedia turun, `/api/v1/chat` dan event `done` di `/api/v1/chat/stream` mengirim field `proposal` (nilainya `null` kalau tidak ada pengajuan).

```json
{
  "proposal": {
    "id": "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11",
    "type": "price_watch",
    "product": {
      "title": "Logitech Pebble 2 M350s",
      "price_idr": 373000,
      "price_min_idr": 373000,
      "price_max_idr": 399000,
      "variant": "White",
      "marketplace": "Tokopedia",
      "shop": "Logitech Indonesia",
      "rating": 4.9,
      "rating_count": 1200,
      "url": "https://www.tokopedia.com/...",
      "image_url": "https://images.tokopedia.net/..."
    },
    "target_price_idr": 350000,
    "check_every_hours": 6,
    "days": 14,
    "expires_at": "2027-01-02T10:00:00.000Z"
  }
}
```

`product` memakai bentuk yang sama dengan `cards`. Pada tahap ini **belum ada pemantauan yang berjalan**. Satu-satunya cara memulai pemantauan adalah memanggil endpoint `approve` saat user menekan **Setujui**. Pengajuan yang tidak dijawab kedaluwarsa dalam 24 jam.

### Header dan batas

Semua endpoint `/api/v1/watches*` wajib membawa:
- `X-API-Key` seperti endpoint lain.
- `X-Device-Id`: UUID acak buatan aplikasi (buat sekali per instalasi HP dan simpan di penyimpanan lokal). Pengajuan terikat ke HP pertama yang menyetujui atau menolaknya, jadi HP lain tidak bisa melihat atau memakai pantauan itu.

Batasnya **60 permintaan per menit per IP**, terpisah dari batas pertanyaan (`/chat`, `/preview`) dan `/feedback`. Semua waktu ditulis ISO 8601 UTC, dan semua harga dalam rupiah bulat.

### Endpoint

| Endpoint | Body | Jawaban |
|---|---|---|
| `POST /api/v1/watches/{id}/approve` | `{ "target_price_idr": 340000, "days": 14 }`, keduanya opsional (body kosong juga boleh) | `200` pantauan setelah cek pertama |
| `POST /api/v1/watches/{id}/reject` | tanpa body | `204` |
| `GET /api/v1/watches` | tanpa body | `200` `{ "watches": [ ... ] }`, yang `active` dulu lalu terbaru |
| `POST /api/v1/watches/{id}/check` | tanpa body | `200` pantauan. Kurang dari 1 menit sejak cek terakhir: langsung jawab keadaan terakhir tanpa membuka toko lagi |
| `DELETE /api/v1/watches/{id}` | tanpa body | `204`, juga kalau sudah tidak ada |

Validasi `approve`: `target_price_idr` bulat 1 sampai 2.000.000.000, `days` salah satu dari `7`, `14`, atau `30`. Isi yang tidak valid dijawab `422`.

Contoh isi pantauan (`Watch`):

```json
{
  "id": "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11",
  "status": "active",
  "product": {
    "title": "Logitech Pebble 2 M350s",
    "price_idr": 373000,
    "price_min_idr": null,
    "price_max_idr": null,
    "variant": "White",
    "marketplace": "Tokopedia",
    "shop": "Logitech Indonesia",
    "rating": 4.9,
    "rating_count": 1200,
    "url": "https://www.tokopedia.com/...",
    "image_url": "https://images.tokopedia.net/..."
  },
  "start_price_idr": 373000,
  "target_price_idr": 350000,
  "last_price_idr": 373000,
  "check_every_hours": 6,
  "approved_at": "2027-01-01T10:05:00.000Z",
  "last_checked_at": "2027-01-01T10:05:01.000Z",
  "next_check_at": "2027-01-01T16:05:01.000Z",
  "ends_at": "2027-01-15T10:05:00.000Z",
  "reached_at": null
}
```

| `status` | Artinya | `next_check_at` |
|---|---|---|
| `active` | Sedang dipantau tiap 6 jam (kalau gagal dibuka, dicoba lagi 1 jam kemudian) | Ada |
| `reached` | Harga varian yang sama sudah di batas atau di bawahnya dan stoknya ada | `null` |
| `unavailable` | Barangnya dihapus di toko, atau 8 kali berturut-turut gagal dibaca / variannya hilang | `null` |
| `ended` | Waktunya habis sebelum harganya tercapai | `null` |

### Kode error

| Status | `code` | Kapan |
|---|---|---|
| `400` | `DEVICE_ID_REQUIRED` | `X-Device-Id` tidak ada atau bukan UUID |
| `404` | `WATCH_NOT_FOUND` | Di `approve` atau `check`: id tidak dikenal, sudah ditolak, lewat 24 jam, atau milik HP lain |
| `409` | `WATCH_LIMIT` | Sudah ada 5 pantauan `active` di HP ini |
| `422` | — | `target_price_idr` atau `days` di luar aturan |
| `503` | `DATABASE_UNAVAILABLE` | Database sedang tidak tersedia |

### Catatan perilaku

- **Aman diulang saat sinyal putus:** menyetujui ulang dari HP yang sama dengan isi yang sama atau body kosong menjawab `200` dengan pantauan yang sama tanpa membuat duplikat. Jika pantauannya masih `active` dan user mengubah `target_price_idr` atau `days` lalu menekan lagi, nilai baru disimpan dan cek pertama dijalankan ulang. `reject` dan `DELETE` selalu menjawab `204` walau id sudah tidak ada, dan tidak menyentuh pantauan milik HP lain. Jika HP yang sama memanggil `reject` pada pantauan yang sempat aktif (misalnya jawaban `approve` sempat hilang di jalan), pantauan itu dihentikan.
- **Cek pertama di `approve` punya batas waktu ~15 detik.** Jika halaman toko sedang lambat atau gagal dibuka, `approve` tetap menjawab `200` dengan `status: "active"`, `last_price_idr: null`, `last_checked_at: null`, dan mencoba lagi 1 jam kemudian.
- **Cek manual (`POST /check`) yang gagal membaca halaman tidak mengubah jadwal maupun hitungan gagal.** Hanya pengecekan terjadwal yang dihitung menuju batas 8 kali gagal. Barang yang sudah dihapus tetap langsung jadi `unavailable`.
- **Varian dan stok:** server mencocokkan varian yang sama dengan saat diajukan (user juga bisa menyebut varian lain di chat). Varian lain yang lebih murah tidak memicu `reached`, dan harga yang turun saat stok habis tetap `active`.
- **Masa simpan:** pengajuan yang tidak disetujui dihapus setelah 24 jam; pantauan yang sudah selesai (`reached`, `unavailable`, `ended`) dihapus setelah 30 hari.

Model Kotlin tambahan di `Models.kt` (tambahkan juga `val proposal: WatchProposal? = null` di `ChatResponse`):

```kotlin
@Serializable
data class WatchProposal(
    val id: String,
    val type: String,
    val product: ProductCard,
    @SerialName("target_price_idr") val targetPriceIdr: Int,
    @SerialName("check_every_hours") val checkEveryHours: Int,
    val days: Int,
    @SerialName("expires_at") val expiresAt: String,
)

@Serializable
data class ApproveWatchRequest(
    @SerialName("target_price_idr") val targetPriceIdr: Int? = null,
    val days: Int? = null,
)

@Serializable
data class Watch(
    val id: String,
    val status: String,
    val product: ProductCard,
    @SerialName("start_price_idr") val startPriceIdr: Long,
    @SerialName("target_price_idr") val targetPriceIdr: Int,
    @SerialName("last_price_idr") val lastPriceIdr: Long? = null,
    @SerialName("check_every_hours") val checkEveryHours: Int,
    @SerialName("approved_at") val approvedAt: String,
    @SerialName("last_checked_at") val lastCheckedAt: String? = null,
    @SerialName("next_check_at") val nextCheckAt: String? = null,
    @SerialName("ends_at") val endsAt: String,
    @SerialName("reached_at") val reachedAt: String? = null,
)

@Serializable
data class WatchListResponse(val watches: List<Watch> = emptyList())
```
