# Memakai API SiPasti dari aplikasi Android

Panduan ini untuk project Android di branch `main` (package `com.satriabajaringan.sipasti`, minSdk 26, Kotlin 2.0.21, Jetpack Compose). Kamu cukup paham dasar Kotlin dan Compose.

Mau lihat dulu jawabannya seperti apa? Buka [hasil-demo.md](hasil-demo.md).

**Isi:** [1. Jawaban pertama](#1-jawaban-pertama) · [2. Alur obrolan](#2-alur-obrolan) · [3. Field jawaban](#3-field-jawaban) · [4. Kalau gagal](#4-kalau-gagal) · [5. Repository dan ViewModel](#5-repository-dan-viewmodel) · [6. Teks "sedang apa"](#6-teks-sedang-apa-stream) · [7. Terima Share](#7-terima-share-dari-shopee-dan-tokopedia) · [8. Foto](#8-foto) · [9. Riwayat](#9-riwayat) · [10. Kesalahan yang sering terjadi](#10-kesalahan-yang-sering-terjadi)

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

@Serializable
data class AnalyzeRequest(
    @SerialName("session_id") val sessionId: String? = null,
    val url: String? = null,
    @SerialName("raw_text") val rawText: String? = null,
    /** Barang kedua untuk dibandingkan. Hanya di pesan pertama. */
    @SerialName("compare_with") val compareWith: ProductLink? = null,
    val question: String? = null,
    val profile: UserProfile? = null,
    @SerialName("image_base64") val imageBase64: String? = null,
)

/** Satu barang: link-nya, seluruh teks Share-nya, atau keduanya. Ini juga isi permintaan /preview. */
@Serializable
data class ProductLink(
    val url: String? = null,
    @SerialName("raw_text") val rawText: String? = null,
)

/** Jawaban /preview: isi kartu barang. */
@Serializable
data class ProductPreview(
    val title: String? = null,
    @SerialName("name_found") val nameFound: Boolean,
    /** "read", "unreadable", "gone", atau "no_link". */
    @SerialName("page_status") val pageStatus: String,
    @SerialName("image_url") val imageUrl: String? = null,
    @SerialName("price_idr") val priceIdr: Long? = null,
    @SerialName("price_min_idr") val priceMinIdr: Long? = null,
    @SerialName("price_max_idr") val priceMaxIdr: Long? = null,
    val variant: String? = null,
    val shop: String? = null,
    val marketplace: String,
    val url: String? = null,
)

@Serializable
data class UserProfile(
    @SerialName("height_cm") val heightCm: Double? = null,
    @SerialName("weight_kg") val weightKg: Double? = null,
    @SerialName("budget_idr") val budgetIdr: Long? = null,
    val devices: List<String> = emptyList(),
    val notes: String? = null,
)

@Serializable
enum class Status {
    @SerialName("complete") COMPLETE,
    @SerialName("needs_clarification") NEEDS_CLARIFICATION,
}

@Serializable
enum class Verdict {
    @SerialName("green") GREEN,
    @SerialName("yellow") YELLOW,
    @SerialName("red") RED,
}

@Serializable
data class AnalyzeResponse(
    @SerialName("session_id") val sessionId: String? = null,
    val status: Status = Status.COMPLETE,
    @SerialName("is_follow_up") val isFollowUp: Boolean = false,
    val answer: String? = null,
    @SerialName("clarification_question") val clarificationQuestion: String? = null,
    @SerialName("missing_fields") val missingFields: List<String> = emptyList(),
    val verdict: Verdict,
    @SerialName("verdict_label") val verdictLabel: String? = null,
    @SerialName("verdict_changed") val verdictChanged: Boolean = false,
    val headline: String,
    val summary: String,
    val reasons: List<String> = emptyList(),
    val evidence: List<String> = emptyList(),
    val product: Product,
    @SerialName("compared_product") val comparedProduct: Product? = null,
    val alternatives: List<Alternative> = emptyList(),
    val suggestions: List<String> = emptyList(),
    @SerialName("reviews_checked") val reviewsChecked: Boolean = false,
    @SerialName("analysis_mode") val analysisMode: String,
)

@Serializable
data class Product(
    val title: String,
    @SerialName("price_idr") val priceIdr: Long? = null,
    val marketplace: String,
    val rating: Double? = null,
    @SerialName("review_count") val reviewCount: Int? = null,
    @SerialName("rating_count") val ratingCount: Int? = null,
    val variant: String? = null,
    val shop: String? = null,
    val url: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
)

@Serializable
data class Alternative(
    val title: String,
    @SerialName("price_idr") val priceIdr: Long? = null,
    val reason: String,
    val url: String? = null,
    val marketplace: String,
    @SerialName("image_url") val imageUrl: String? = null,
)

/** Isi `data` pada event `progress`. */
@Serializable
data class Progress(val step: String, val tool: String? = null, val message: String)

/** Isi `data` pada event `error`, dan bentuk error HTTP. Server memakai `error` atau `detail`. */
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
        .readTimeout(120, TimeUnit.SECONDS) // analisis bisa 20 detik atau lebih; bawaan OkHttp cuma 10
        .build()

    suspend fun analyze(request: AnalyzeRequest): AnalyzeResponse = send(post("/api/v1/analyze", request))

    /** Nama, foto, dan harga untuk kartu barang. Biasanya sekitar satu detik. */
    suspend fun preview(link: ProductLink): ProductPreview = send(post("/api/v1/preview", link))

    private suspend inline fun <reified T> send(request: Request): T = withContext(Dispatchers.IO) {
        try {
            http.newCall(request).await().use { response ->
                if (!response.isSuccessful) throw response.toException()
                SiPastiJson.decodeFromString<T>(response.body!!.string())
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
        429 -> SiPastiException.TooManyRequests(header("Retry-After")?.toIntOrNull() ?: 60)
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
import com.satriabajaringan.sipasti.data.AnalyzeRequest
import com.satriabajaringan.sipasti.data.SiPastiClient
import com.satriabajaringan.sipasti.data.SiPastiException

@Composable
fun SiPastiApp() {
    var text by remember { mutableStateOf("Menunggu jawaban...") }
    LaunchedEffect(Unit) {
        val client = SiPastiClient("https://sipasti-api.zelzz.dev", BuildConfig.SIPASTI_API_KEY)
        text = try {
            val response = client.analyze(
                AnalyzeRequest(
                    rawText = "Charger GaN 65W 3 Port Rp189.000. 2x USB-C, 1x USB-A. PD 3.0",
                    question = "Cocok gak buat laptopku?",
                ),
            )
            response.clarificationQuestion ?: response.headline
        } catch (e: SiPastiException) {
            "Gagal: ${e.message}"
        }
    }
    Scaffold(Modifier.fillMaxSize()) { innerPadding ->
        Text(text, Modifier.padding(innerPadding))
    }
}
```

Kalau muncul pertanyaan soal merek laptopmu, sambungannya sudah benar. Itu bukan error: SiPasti memang bertanya dulu kalau ada hal penting yang belum diketahui.

`analyze()` sengaja dibuat paling sederhana: kirim, tunggu, dapat satu jawaban. Versi yang memberi kabar selama menunggu ada di [bagian 6](#6-teks-sedang-apa-stream).

## 2. Alur obrolan

```mermaid
flowchart TD
    S["User menekan Share<br/>atau menempel link"] --> P["/preview:<br/>kartu barang di kolom chat"]
    P --> Q["User mengetik pertanyaan"]
    Q --> A["Pesan pertama<br/>url / raw_text / foto + question<br/>tanpa session_id"]
    A --> B{status}
    B -- needs_clarification --> C["Tampilkan clarification_question"]
    C --> D["Kirim jawaban user:<br/>session_id + question"]
    D --> B
    B -- complete --> E["Tampilkan hasil cek"]
    E --> F["Pertanyaan lanjutan:<br/>session_id + question"]
    F --> G["Tampilkan answer"]
    G --> F
```

| Langkah | Yang dikirim | Yang diterima |
|---|---|---|
| Barang dibagikan | `/preview` dengan `raw_text` atau `url` | Nama, foto, harga, toko. Belum ada yang dianalisis |
| Pesan pertama | `url`, `raw_text`, atau `image_base64` (minimal satu), plus `question` kalau ada | `session_id` dan `status` |
| Menjawab pertanyaan SiPasti | `session_id` + `question` berisi jawaban user | `status` lagi: biasanya `complete` |
| Pertanyaan lanjutan | `session_id` + `question` | `is_follow_up: true` dan `answer` |

Aturan yang wajib diingat:

- **Selalu simpan `session_id` dari jawaban terakhir.** Kalau user bilang "sekarang cek yang ini aja" sambil mengirim link lain, server membuka sesi baru. `session_id` berubah dan `is_follow_up` jadi `false`.
- Pesan lanjutan tidak perlu mengirim ulang link, teks barang, atau isi obrolan. Link pembanding cukup ditulis di dalam `question`.
- Mau membandingkan dua barang dari awal? Barang pertama di `url`/`raw_text`, barang kedua di `compare_with`. `product` tetap barang pertama selama sesinya sama; yang kedua ada di `compared_product`.
- `profile` (tinggi, berat, budget, barang milik user) boleh dikirim di pesan pertama. Yang diketik user di chat juga dibaca, jadi `profile` tidak wajib.

### Contoh nyata

Contoh JSON di panduan ini jawaban asli dari API. Tanda `…` berarti dipotong.

Pesan pertama:

```json
{
  "raw_text": "Charger GaN 65W 3 Port Fast Charging, Putih Rp189.000. 2x USB-C, 1x USB-A. 65W saat 1 port, 45W saat 2 port atau lebih. PD 3.0, QC 4+",
  "question": "Ini cocok gak buat laptop sama HP gue? Budget maksimal 350 ribu."
}
```

SiPasti bertanya dulu:

```json
{
  "session_id": "ses_ZKVian9t…",
  "status": "needs_clarification",
  "is_follow_up": false,
  "answer": null,
  "clarification_question": "Biar aku bisa cek pasnya, laptop dan HP kamu merek dan tipe apa?",
  "missing_fields": [
    "laptop_merek_tipe",
    "hp_merek_tipe"
  ],
  "verdict": "yellow",
  "verdict_label": null,
  "verdict_changed": false,
  "headline": "Butuh info tambahan biar kecocokannya akurat",
  "summary": "Biar aku bisa cek pasnya, laptop dan HP kamu merek dan tipe apa?",
  "reasons": [
    "Hasilnya bisa berubah tergantung ini: laptop, HP."
  ],
  "evidence": [
    "Produk terdeteksi: Charger GaN 65W 3 Port Fast Charging, Putih (Manual Input).",
    "Budget yang disebut: Rp 350.000."
  ],
  "product": {
    "title": "Charger GaN 65W 3 Port Fast Charging, Putih",
    "price_idr": 189000,
    "marketplace": "Manual Input",
    "rating": null,
    "review_count": null,
    "url": null,
    "image_url": null
  },
  "alternatives": [],
  "suggestions": [],
  "reviews_checked": false,
  "analysis_mode": "live"
}
```

User menjawab:

```json
{ "session_id": "ses_ZKVian9t…", "question": "Lenovo IdeaPad 3, HP Samsung A54" }
```

Hasil cek:

```json
{
  "session_id": "ses_ZKVian9t…",
  "status": "complete",
  "is_follow_up": false,
  "answer": null,
  "clarification_question": null,
  "missing_fields": [],
  "verdict": "yellow",
  "verdict_label": "Tergantung varian laptop",
  "verdict_changed": false,
  "headline": "Cocok untuk HP, tapi laptop tergantung varian IdeaPad 3 kamu.",
  "summary": "Untuk HP Samsung A54, charger ini aman: HP-nya pakai USB-C dengan PD maksimal 25W, jadi 45W atau 65W lebih dari cukup. Untuk laptop, belum pasti: IdeaPad 3 ada dua varian, ada yang bisa dicas lewat USB-C PD dan ada yang cuma lewat colokan barrel.",
  "reasons": [
    "Kalau laptop dan HP dicas bersamaan, laptop cuma dapat 45W. Cukup untuk sebagian besar IdeaPad 3, tapi kalau l…",
    "Harga Rp189.000 masih di bawah budget Rp350.000."
  ],
  "evidence": [
    "Galaxy A54 5G pakai USB-C dengan USB Power Delivery maksimal 25W (sumber: phonefactory.com, mobilefun.co.uk).",
    …
  ],
  "product": {
    "title": "Charger GaN 65W 3 Port Fast Charging, Putih",
    "price_idr": 189000,
    "marketplace": "Manual Input",
    "rating": null,
    "review_count": null,
    "url": null,
    "image_url": null
  },
  "alternatives": [],
  "suggestions": [
    "Cara cek port USB-C laptopku",
    "IdeaPad 3 butuh berapa watt?",
    "Ada charger 65W lebih murah?"
  ],
  "reviews_checked": false,
  "analysis_mode": "live"
}
```

Pertanyaan lanjutan. Contoh ini dari obrolan charger lain, setelah user mengirim foto label laptop dan kesimpulannya berubah jadi merah:

```json
{ "session_id": "ses_qKR-pFfh…", "question": "dari dua adaptor tadi, kamu saranin yang mana?" }
```

```json
{
  "session_id": "ses_qKR-pFfh…",
  "status": "complete",
  "is_follow_up": true,
  "answer": "Aku sarankan yang Rp119.000 (itech-pro), karena di situ kamu bisa pilih varian 65W 20V 3.25A yang persis sama dengan adaptor laptopmu, sedangkan yang …",
  "clarification_question": null,
  "missing_fields": [],
  "verdict": "red",
  "verdict_label": "Tidak cocok untuk laptop",
  "verdict_changed": false,
  "headline": "Charger GaN tidak bisa mengisi IdeaPad 3 15ITL6",
  "summary": "Aku sarankan yang Rp119.000 (itech-pro), karena di situ kamu…",
  "reasons": [
    "IdeaPad 3 15ITL6 hanya bisa diisi lewat colokan bulat 65W; port USB-C-nya cuma untuk data.",
    "Untuk HP Samsung A54 charger ini tetap aman dan cepat."
  ],
  "evidence": [],
  "product": {
    "title": "Charger GaN 65W 3 Port Fast Charging, Putih",
    "price_idr": 189000,
    "marketplace": "Manual Input",
    "rating": null,
    "review_count": null,
    "url": null,
    "image_url": null
  },
  "alternatives": [
    {
      "title": "ORI Adaptor Charger Laptop Lenovo Ideapad Slim 3 Slim 1 Slim 5 20V 3.25A 65W 20V 2.25A 45W 4.0 x 1.7 mm - 20V 3.25A 65W",
      "price_idr": 119000,
      "reason": "Varian 65W (20V 3.25A) dengan colokan bulat 4.0x1.7mm, sama persis dengan spesifikasi adaptor IdeaPad 3 15ITL6; tinggal pilih varian 65W saat checkout.",
      "url": "https://www.tokopedia.com/itech-pro/ori-adaptor-charger-laptop-lenovo-…",
      "marketplace": "Tokopedia",
      "image_url": "https://p16-images-sign-sg.tokopedia-static.ne…"
    },
    …
  ],
  "suggestions": [
    "Cara cek ukuran colokan laptopku",
    "Charger GaN buat HP A54",
    "Total harga dua-duanya"
  ],
  "reviews_checked": false,
  "analysis_mode": "live"
}
```

## 3. Field jawaban

| Field | Isi | Bisa kosong? | Tampilkan sebagai |
|---|---|---|---|
| `session_id` | Kunci obrolan | `null` kalau database server mati | Simpan, jangan ditampilkan |
| `status` | `complete` atau `needs_clarification` | Tidak | Penentu tampilan |
| `clarification_question` | Pertanyaan SiPasti | `null` kalau `complete` | Gelembung chat |
| `missing_fields` | Apa yang belum diketahui | Bisa `[]` | Jangan ditampilkan. Isinya bebas, kecuali satu yang tetap: `product_name_or_screenshot` ([bagian 7](#kalau-nama-barangnya-tidak-ketemu)) |
| `is_follow_up` | `true` untuk jawaban lanjutan | Tidak | Penentu tampilan |
| `answer` | Balasan lanjutan | `null` kalau bukan lanjutan | Gelembung chat |
| `verdict` | `green`, `yellow`, `red` | Tidak | Warna |
| `verdict_label` | 2-4 kata, misalnya "Tergantung varian laptop" | **Ya, `null`** | Label kecil |
| `verdict_changed` | `true` kalau jawaban lanjutan mengubah kesimpulan | Tidak | Tampilkan lagi label dan `headline` yang baru |
| `headline` | Kesimpulan satu kalimat | Tidak | Judul hasil |
| `summary` | Penjelasan pendek. Pada jawaban lanjutan isinya sama dengan `answer` | Tidak | Isi hasil |
| `reasons`, `evidence` | Alasan dan sumbernya | **Ya, `[]`** | Daftar; sembunyikan judulnya kalau kosong |
| `product` | Barang yang dicek. Tetap sama selama sesinya sama | Tidak | Kartu barang |
| `compared_product` | Barang kedua dari `compare_with`, bentuknya sama dengan `product` | **Ya, `null`** | Kartu barang kedua |
| `product.price_idr` | Harga di halaman toko, untuk varian di `product.variant`. Kalau halamannya tidak terbaca: harga dari teks user | **Ya, `null`, dan di Shopee hampir selalu** | Sembunyikan kalau kosong, jangan tulis Rp0. Harga di HP user bisa beda karena diskon akun |
| `product.price_min_idr`, `price_max_idr` | Rentang harga, kalau harganya tergantung varian | **Ya, tidak dikirim** | Boleh dilewati |
| `product.rating`, `rating_count` | Bintang dan jumlah yang memberi bintang. Bukan jumlah ulasan tertulis; `review_count` hanya terisi dari jalur cadangan | **Ya, `null`** | Boleh dilewati |
| `product.url`, `image_url` | Link dan foto | **Ya, `null`** | Siapkan gambar pengganti |
| `alternatives` | Barang lain yang disarankan, paling banyak 3 | **Ya, `[]`, dan itu sering** | Kartu, dengan tombol ke `url` |
| `suggestions` | Usulan pertanyaan berikutnya, paling banyak 3 | **Ya, `[]`** | Tombol yang langsung mengirim teksnya |
| `reviews_checked` | Apakah ulasan pembeli dibaca | Tidak | Lihat di bawah |
| `analysis_mode` | `live`, atau `mock` kalau analisisnya gagal dan jawabannya seadanya | Tidak | Kalau `mock`, tawarkan "Coba lagi" |

- **`reviews_checked: false` berarti ulasan pembeli belum dibaca.** Aplikasi tidak boleh menulis "berdasarkan ulasan" atau sejenisnya. Tulis saja "Ulasan pembeli belum dicek". Saat ini nilainya selalu `false`.
- Pada `needs_clarification`, `verdict` tetap terisi `yellow`. Itu bukan hasil cek, jadi jangan ditampilkan.
- `image_url` tidak pernah dikirim kalau sudah kedaluwarsa: isinya link yang masih hidup, atau `null`. Biasanya link itu tahan lama, tapi ada yang cuma berlaku sekitar satu jam. Jadi untuk Riwayat tetap siapkan gambar pengganti. Kalau mau menampilkan foto, library Coil bisa dipakai.
- `title`, `answer`, dan teks lain adalah teks biasa, bukan Markdown atau HTML.

## 4. Kalau gagal

`SiPastiClient` mengubah semua kegagalan jadi `SiPastiException`, jadi layar cukup menampilkan pesannya.

| Yang terjadi | Jawaban server | Di aplikasi | Yang dilihat user |
|---|---|---|---|
| Kunci salah atau kosong | 401 `{"error": …}` | `WrongKey` | "Kunci API salah atau belum diisi." Ini urusan developer, bukan user |
| Sesi tidak ada atau kedaluwarsa | 404, `code: "SESSION_NOT_FOUND"` | `SessionExpired` | "Obrolan ini sudah kedaluwarsa." Hapus `session_id`, tawarkan cek ulang |
| Terlalu sering | 429 dengan header `Retry-After` (detik) | `TooManyRequests` | "Coba lagi N detik lagi." |
| Database server mati | 503, `code: "DATABASE_UNAVAILABLE"` | `StorageDown` | "Coba lagi sebentar lagi." Cek baru masih bisa, tapi `session_id`-nya `null` |
| Internet putus | tidak ada | `NoConnection` | "Cek internetmu, lalu coba lagi." |
| Kelamaan | tidak ada | `TooSlow` | "Jawabannya kelamaan. Coba lagi ya." |
| Isi request salah | 400 atau 422 `{"detail": …}` | `ServerError` | Ini bug di aplikasi; baca `detail`-nya di Logcat |
| Analisis gagal | 502 `{"detail": …}` | `ServerError` | "Coba lagi ya." |

Batasnya **15 permintaan per menit per alamat IP**. Permintaan yang gagal pun dihitung, dan satu Wi-Fi biasanya berbagi satu IP. Kalau satu tim mencoba bareng di Wi-Fi yang sama, jatahnya dibagi. Karena itu jangan membuat retry otomatis; pakai tombol "Coba lagi".

Contoh asli 404:

```json
{"error":"Session not found or expired. Please start a new analysis.","code":"SESSION_NOT_FOUND"}
```

dan 422:

```json
{"detail":"Validation error","errors":[{"path":"url","message":"At least one of 'url', 'raw_text', or 'image_base64' must be provided."}]}
```

## 5. Repository dan ViewModel

Kode di bagian ini memakai stream dari [bagian 6](#6-teks-sedang-apa-stream) dan fungsi dari [bagian 7](#7-terima-share-dari-shopee-dan-tokopedia). Salin semuanya sekaligus, baru build.

`data/CheckRepository.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import kotlinx.coroutines.flow.Flow

class CheckRepository(private val client: SiPastiClient) {
    suspend fun preview(link: ProductLink): ProductPreview = client.preview(link)

    /** Pesan pertama: tanpa session_id. */
    fun start(request: AnalyzeRequest): Flow<StreamEvent> = client.analyzeStream(request)

    /** Pesan berikutnya, termasuk jawaban atas pertanyaan SiPasti: cukup session_id dan isinya. */
    fun reply(sessionId: String, text: String?, photoBase64: String? = null): Flow<StreamEvent> =
        client.analyzeStream(
            AnalyzeRequest(sessionId = sessionId, question = text, imageBase64 = photoBase64),
        )
}
```

`CheckViewModel.kt`

```kotlin
package com.satriabajaringan.sipasti

import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.satriabajaringan.sipasti.data.AnalyzeRequest
import com.satriabajaringan.sipasti.data.AnalyzeResponse
import com.satriabajaringan.sipasti.data.CheckRepository
import com.satriabajaringan.sipasti.data.ProductLink
import com.satriabajaringan.sipasti.data.ProductPreview
import com.satriabajaringan.sipasti.data.SiPastiClient
import com.satriabajaringan.sipasti.data.SiPastiException
import com.satriabajaringan.sipasti.data.Status
import com.satriabajaringan.sipasti.data.StreamEvent
import com.satriabajaringan.sipasti.data.requestFromTyped
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

sealed interface ChatItem {
    data class FromUser(val text: String) : ChatItem
    data class FromSiPasti(val response: AnalyzeResponse) : ChatItem
}

/** Barang yang menempel di kolom chat dan ikut terkirim bersama pertanyaan berikutnya. */
data class ProductCard(
    val link: ProductLink,
    /** null selama masih dibuka, atau kalau gagal (lihat error). */
    val preview: ProductPreview? = null,
    val error: String? = null,
    /** Diketik user kalau namanya tidak terbaca. */
    val typedName: String = "",
) {
    val gone get() = preview?.pageStatus == "gone"
    val ready get() = preview != null && !gone

    fun toRequest() = ProductLink(
        url = preview?.url ?: link.url,
        rawText = typedName.trim().ifBlank { link.rawText },
    )
}

data class CheckState(
    val items: List<ChatItem> = emptyList(),
    val sessionId: String? = null,
    val cards: List<ProductCard> = emptyList(),
    /** Teks "sedang apa" dari server; null kalau tidak sedang bekerja. */
    val working: String? = null,
    val error: String? = null,
    /** SiPasti minta nama barangnya karena halaman tokonya tidak terbaca. */
    val needsProductName: Boolean = false,
)

class CheckViewModel : ViewModel() {
    private val repository =
        CheckRepository(SiPastiClient("https://sipasti-api.zelzz.dev", BuildConfig.SIPASTI_API_KEY))

    private val _state = MutableStateFlow(CheckState())
    val state = _state.asStateFlow()

    private var job: Job? = null
    private var firstRequest: AnalyzeRequest? = null
    private var lastTry: (() -> Unit)? = null

    /** Dari Share atau link yang ditempel: pasang kartunya, belum bertanya apa-apa. */
    fun attach(link: ProductLink) {
        if (_state.value.cards.size >= MAX_CARDS || _state.value.cards.any { it.link == link }) return
        _state.update { it.copy(cards = it.cards + ProductCard(link)) }
        load(link)
    }

    fun load(link: ProductLink) {
        changeCard(link) { it.copy(preview = null, error = null) }
        viewModelScope.launch {
            try {
                val preview = repository.preview(link)
                changeCard(link) { it.copy(preview = preview) }
            } catch (e: SiPastiException) {
                changeCard(link) { it.copy(error = messageFor(e)) }
            }
        }
    }

    fun remove(link: ProductLink) = _state.update { s -> s.copy(cards = s.cards.filter { it.link != link }) }

    fun typeName(link: ProductLink, name: String) = changeCard(link) { it.copy(typedName = name) }

    private fun changeCard(link: ProductLink, change: (ProductCard) -> ProductCard) =
        _state.update { s -> s.copy(cards = s.cards.map { if (it.link == link) change(it) else it }) }

    /** Kolom chat: pesan pertama atau lanjutan, tergantung sudah ada sesi atau belum. */
    fun send(text: String, photoBase64: String? = null) {
        val (_, sessionId, cards) = _state.value
        val products = cards.map { it.toRequest() }
        val names = cards.map { it.preview?.title ?: it.typedName }.filter { it.isNotBlank() }
        val shown = (names + text.ifBlank { "(foto)" }).joinToString("\n")
        if (sessionId != null) {
            // Di obrolan yang sudah jalan, link barangnya cukup ditulis di dalam pesannya.
            val question = (listOf(text) + products.mapNotNull { it.url }).filter { it.isNotBlank() }.joinToString("\n")
            _state.update { it.copy(cards = emptyList()) }
            run(shown) { repository.reply(sessionId, question.ifBlank { null }, photoBase64) }
        } else if (products.isNotEmpty()) {
            val request = AnalyzeRequest(
                url = products[0].url,
                rawText = products[0].rawText,
                compareWith = products.getOrNull(1),
                question = text.ifBlank { null },
                imageBase64 = photoBase64,
            )
            start(request, shownText = shown)
        } else {
            start(requestFromTyped(text, photoBase64), shownText = shown)
        }
    }

    /** Cek baru: obrolan lama ditutup dulu. */
    fun start(request: AnalyzeRequest, shownText: String) {
        job?.cancel()
        firstRequest = request
        _state.value = CheckState()
        run(shownText) { repository.start(request) }
    }

    fun retry() = lastTry?.invoke()

    private fun run(shownText: String, call: () -> Flow<StreamEvent>) {
        if (_state.value.working != null) return
        _state.update { it.copy(items = it.items + ChatItem.FromUser(shownText)) }
        lastTry = { collect(call) }
        collect(call)
    }

    private fun collect(call: () -> Flow<StreamEvent>) {
        if (_state.value.working != null) return
        _state.update { it.copy(working = "Sebentar ya...", error = null) }
        job = viewModelScope.launch {
            try {
                call().collect { event ->
                    when (event) {
                        is StreamEvent.Working -> _state.update { it.copy(working = event.progress.message) }
                        is StreamEvent.Finished -> show(event.response)
                    }
                }
            } catch (e: SiPastiException) {
                fail(e)
            } finally {
                // Kalau dibatalkan oleh cek baru, statusnya sudah milik cek baru itu.
                if (isActive) _state.update { it.copy(working = null) }
            }
        }
    }

    private fun show(response: AnalyzeResponse) = _state.update {
        it.copy(
            items = it.items + ChatItem.FromSiPasti(response),
            // Selalu ditimpa: sesi bisa ganti saat user pindah ke barang lain.
            sessionId = response.sessionId,
            needsProductName = response.status == Status.NEEDS_CLARIFICATION &&
                "product_name_or_screenshot" in response.missingFields,
        )
    }

    private fun fail(e: SiPastiException) {
        if (e is SiPastiException.SessionExpired) {
            // Tombol "Coba lagi" sekarang mengulang cek dari awal.
            _state.update { it.copy(sessionId = null) }
            firstRequest?.let { first -> lastTry = { collect { repository.start(first) } } }
        }
        _state.update { it.copy(error = messageFor(e)) }
    }

    private fun messageFor(e: SiPastiException) = when (e) {
        is SiPastiException.WrongKey -> "Kunci API salah atau belum diisi. Cek local.properties."
        is SiPastiException.SessionExpired -> "Obrolan ini sudah kedaluwarsa. Mau dicek ulang dari awal?"
        is SiPastiException.TooManyRequests -> "Kebanyakan pertanyaan. Coba lagi ${e.retryAfterSeconds} detik lagi."
        is SiPastiException.StorageDown -> "Server sedang ada gangguan. Coba lagi sebentar lagi."
        is SiPastiException.NoConnection -> "Koneksi terputus. Cek internetmu, lalu coba lagi."
        is SiPastiException.TooSlow -> "Jawabannya kelamaan. Coba lagi ya."
        is SiPastiException.ServerError -> "Ada yang salah di server. Coba lagi ya."
    }

    private companion object {
        const val MAX_CARDS = 2
    }
}
```

`CheckScreen.kt`, layar polos yang sudah lengkap fungsinya. Silakan ganti tampilannya sesuai desain:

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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.satriabajaringan.sipasti.data.AnalyzeResponse
import com.satriabajaringan.sipasti.data.Status
import com.satriabajaringan.sipasti.data.photoAsBase64
import com.satriabajaringan.sipasti.data.productFromText
import java.text.NumberFormat
import java.util.Locale
import kotlinx.coroutines.launch

@Composable
fun CheckScreen(viewModel: CheckViewModel) {
    val state by viewModel.state.collectAsStateWithLifecycle()
    var input by rememberSaveable { mutableStateOf("") }
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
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
                        is ChatItem.FromUser -> Text("Kamu: ${item.text}")
                        is ChatItem.FromSiPasti -> Answer(item.response, onSuggestion = { viewModel.send(it) })
                    }
                }
            }
            state.working?.let { Text(it, style = MaterialTheme.typography.bodySmall) }
            state.error?.let { message ->
                Text(message, color = MaterialTheme.colorScheme.error)
                TextButton(onClick = { viewModel.retry() }) { Text("Coba lagi") }
            }
            state.cards.forEach { card ->
                ProductCardRow(
                    card,
                    onRemove = { viewModel.remove(card.link) },
                    onRetry = { viewModel.load(card.link) },
                    onName = { viewModel.typeName(card.link, it) },
                )
            }
            OutlinedTextField(
                value = input,
                onValueChange = { text ->
                    // Link yang ditempel jadi kartu; sisanya tetap di kolom chat.
                    val product = if (text.length > input.length + 1) productFromText(text) else null
                    if (product == null) input = text else { viewModel.attach(product); input = "" }
                },
                modifier = Modifier.fillMaxWidth(),
                placeholder = {
                    Text(if (state.needsProductName) "Ketik nama barangnya" else "Tanya soal barang ini")
                },
            )
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(
                    enabled = state.working == null && state.cards.all { it.ready },
                    onClick = { pickPhoto.launch(PickVisualMediaRequest(PickVisualMedia.ImageOnly)) },
                ) { Text("Foto") }
                Button(
                    enabled = input.isNotBlank() && state.working == null && state.cards.all { it.ready },
                    onClick = { viewModel.send(input); input = "" },
                ) { Text("Kirim") }
            }
        }
    }
}

@Composable
private fun ProductCardRow(
    card: ProductCard,
    onRemove: () -> Unit,
    onRetry: () -> Unit,
    onName: (String) -> Unit,
) {
    val preview = card.preview
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        Column(Modifier.weight(1f)) {
            when {
                card.error != null -> Text(card.error)
                preview == null -> Text("Membuka produk...")
                card.gone -> Text("Produk ini sudah tidak ada.")
                !preview.nameFound -> OutlinedTextField(
                    value = card.typedName,
                    onValueChange = onName,
                    label = { Text("Nama barangnya tidak terbaca, boleh diketik") },
                )
                else -> {
                    // preview.imageUrl adalah fotonya; tampilkan dengan Coil (AsyncImage).
                    Text(preview.title.orEmpty(), maxLines = 1)
                    preview.priceIdr?.let { Text(listOfNotNull(rupiah(it), preview.variant).joinToString(" · ")) }
                    Text(
                        listOfNotNull(preview.marketplace, preview.shop).joinToString(" · "),
                        style = MaterialTheme.typography.bodySmall,
                    )
                }
            }
        }
        if (card.error != null) TextButton(onClick = onRetry) { Text("Coba lagi") }
        TextButton(onClick = onRemove) { Text("Hapus") }
    }
}

@Composable
private fun Answer(response: AnalyzeResponse, onSuggestion: (String) -> Unit) {
    val context = LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        when {
            response.status == Status.NEEDS_CLARIFICATION ->
                Text(response.clarificationQuestion ?: response.summary)
            response.isFollowUp -> {
                if (response.verdictChanged) Text(response.headline, style = MaterialTheme.typography.titleMedium)
                Text(response.answer ?: response.summary)
            }
            else -> {
                Text(response.product.title, style = MaterialTheme.typography.labelLarge)
                response.product.priceIdr?.let { Text(rupiah(it)) }
                response.verdictLabel?.let { Text(it) }
                Text(response.headline, style = MaterialTheme.typography.titleMedium)
                Text(response.summary)
                response.reasons.forEach { Text("• $it") }
                response.evidence.forEach { Text(it, style = MaterialTheme.typography.bodySmall) }
                if (!response.reviewsChecked) {
                    Text("Ulasan pembeli belum dicek.", style = MaterialTheme.typography.bodySmall)
                }
            }
        }
        response.alternatives.forEach { alt ->
            Text("${alt.title} — ${alt.priceIdr?.let(::rupiah) ?: "harga belum diketahui"}")
            Text(alt.reason, style = MaterialTheme.typography.bodySmall)
            alt.url?.let { url ->
                TextButton(onClick = {
                    runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url))) }
                }) { Text("Buka di ${alt.marketplace}") }
            }
        }
        response.suggestions.forEach { TextButton(onClick = { onSuggestion(it) }) { Text(it) } }
    }
}

private fun rupiah(value: Long): String =
    "Rp" + NumberFormat.getIntegerInstance(Locale.forLanguageTag("id-ID")).format(value)
```

## 6. Teks "sedang apa" (stream)

Satu analisis bisa makan waktu 2 sampai 20 detik. `/api/v1/analyze/stream` menerima isi yang sama persis dengan `/api/v1/analyze`, tapi mengirim kabar selama bekerja. Formatnya Server-Sent Events: baris teks yang datang satu per satu.

Contoh asli, bagian akhirnya dipotong:

```text
event: progress
data: {"step":"started","message":"Permintaan diterima, memulai analisis SiPasti..."}
id: 1

event: progress
data: {"step":"resolve_url","message":"Membuka tautan pendek marketplace..."}
id: 2

event: progress
data: {"step":"scrape_product","tool":"scrape_product","message":"Mengambil detail & spesifikasi produk..."}
id: 3

event: progress
data: {"step":"agent_start","message":"Memulai agen SiPasti (arnict)..."}
id: 4

event: progress
data: {"step":"synthesize","message":"Menyusun verdict akhir (arnict)..."}
id: 5

event: progress
data: {"step":"finalize","message":"Menyusun hasil akhir analisis..."}
id: 6

event: result
data: {"session_id":"ses_Gt7Y3Eu9…","status":"complete","is_follow_up":false,"answer":null,"clarification_question":null,"missing_fields":[],"verdict":"yellow","verdict_label":"Tergantung colokan & suara","verdict_changed":false,"headline":"…",…}
id: 7
```

| Event | Isi `data` | Artinya |
|---|---|---|
| `progress` | `{"step", "message"}`, kadang ditambah `"tool"` | Sedang mengerjakan sesuatu. Datang beberapa kali |
| `clarification` | Sama dengan jawaban `/analyze`, `status: "needs_clarification"` | Selesai, SiPasti bertanya |
| `result` | Sama dengan jawaban `/analyze`, `status: "complete"` | Selesai, termasuk untuk jawaban lanjutan |
| `error` | `{"detail", "code"}` | Gagal di tengah jalan. `code`: `ANALYSIS_ERROR`, `SESSION_NOT_FOUND`, atau `DATABASE_UNAVAILABLE` |

- Selalu ada tepat satu event penutup: `clarification`, `result`, atau `error`.
- 401, 404, 422, 429, dan 503 biasanya datang sebagai error HTTP biasa sebelum stream dimulai.
- Isi `message` boleh langsung ditampilkan. Beberapa bunyinya teknis, misalnya "Memulai agen SiPasti (arnict)...". Kalau mau lebih rapi, ganti berdasarkan `step`, dan pakai teks umum untuk `step` yang tidak kamu kenal.
- Nilai `step` yang ada sekarang: `started`, `resolve_url`, `vision_extract`, `scrape_product`, `agent_start`, `search_specs`, `search_alternatives`, `agent_step`, `synthesize`, `finalize`, `needs_clarification`, `follow_up`, `evaluate_compatibility`, `fallback`. Daftar ini bisa bertambah.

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
    data class Working(val progress: Progress) : StreamEvent
    data class Finished(val response: AnalyzeResponse) : StreamEvent
}

/** Mengirim beberapa Working, lalu satu Finished. Kegagalan dilempar sebagai SiPastiException. */
fun SiPastiClient.analyzeStream(request: AnalyzeRequest): Flow<StreamEvent> = callbackFlow {
    val call = http.newCall(post("/api/v1/analyze/stream", request))
    launch(Dispatchers.IO) {
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) throw response.toException()
                var finished = false
                response.body!!.source().readEvents { event, data ->
                    when (event) {
                        "progress" -> send(StreamEvent.Working(SiPastiJson.decodeFromString(data)))
                        "clarification", "result" -> {
                            finished = true
                            send(StreamEvent.Finished(SiPastiJson.decodeFromString(data)))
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

## 7. Terima Share dari Shopee dan Tokopedia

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

Contoh teks Share asli dari aplikasi Tokopedia:

```text
🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan! https://tk.tokopedia.com/ZStLt9VgT/
```

Isinya cuma harga dan link, tanpa nama barang. Tidak apa-apa: kirim **seluruh teksnya sebagai `raw_text`**, apa adanya. Server yang mengurus sisanya:

- Link di dalam teks ditemukan sendiri. Mengirimnya juga sebagai `url` boleh, seperti di kode bawah, tapi tidak wajib.
- Nama barang diambil dari halaman toko, lalu dari link-nya. Kalimat promo tidak akan dikira nama barang. Kalau namanya tidak ketemu di mana pun, SiPasti menanyakannya, bukan menebak.
- Harga di teks dianggap harga yang dilihat user, karena bisa termasuk diskon khusus akunnya. Kalau beda dengan harga di halaman toko, SiPasti diminta menyebut keduanya.

Teks Share dari Shopee yang kami punya cuma link pendek, misalnya `https://id.shp.ee/fFseuwPn`. Itu juga sudah cukup.

### Pasang kartu dulu, jangan langsung menganalisis

User cukup menekan Share, melihat kartu barangnya, lalu mengetik pertanyaan. Tidak perlu screenshot atau menyalin nama barang.

1. Kirim teks Share ke `/api/v1/preview`. Biasanya selesai sekitar satu detik, tidak memanggil model AI, dan tidak memakai jatah pencarian. Kunci dan batas 15 permintaan per menitnya sama dengan `/analyze`.
2. Tampilkan hasilnya sebagai kartu di atas kolom chat.
3. Setelah user bertanya, kirim `url` + `raw_text` yang sama bersama `question` ke `/analyze/stream`. Halaman yang tadi dibaca dipakai lagi.

```json
{ "raw_text": "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya kehabisan! https://tk.tokopedia.com/ZStLt9VgT/" }
```

```json
{
  "title": "Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP",
  "name_found": true,
  "page_status": "read",
  "image_url": "https://images.tokopedia.net/img/cache/700/aphluv/1997/1/1/f7f2dbdbf7174207bdc18972d3718abf~.jpeg",
  "price_idr": 565000,
  "price_min_idr": 449000,
  "price_max_idr": 565000,
  "variant": "DSP",
  "variants": [
    {
      "name": "DSP",
      "price_idr": 565000
    },
    {
      "name": "NON DSP",
      "price_idr": 449000
    },
    {
      "name": "CHU 3 Black Jack 3.5",
      "price_idr": 499000
    }
  ],
  "shop": "URBAN GEEKS",
  "marketplace": "Tokopedia",
  "rating": 4.9,
  "rating_count": 583,
  "review_count": null,
  "url": "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-in-ear-monitor-earphone-with-mic-type-c-plug-dsp-38518"
}
```

| `page_status` | Artinya | Kartunya |
|---|---|---|
| `read` | Halaman terbaca | Foto, nama, harga, toko |
| `unreadable` | Halaman tidak terbaca. Namanya mungkin tetap ada, diambil dari link; cek `name_found` | Kalau `name_found` false: "Namanya tidak terbaca", dengan kolom untuk mengetik nama |
| `gone` | Toko menjawab barangnya sudah tidak ada | "Produk ini sudah tidak ada", tombol Hapus |
| `no_link` | Tidak ada link di teksnya | Sama dengan nama yang tidak terbaca |

- **Shopee tidak menampilkan harga** di halaman yang bisa dibaca server, jadi `price_idr`-nya `null`. Itu normal: kartunya tetap ada nama, foto, dan toko, dan SiPasti tetap menjawab.
- Kalau harga di teks Share sama dengan harga salah satu varian, `variant` dan `price_idr` mengikuti varian itu.
- Nama yang diketik user dikirim sebagai `raw_text`, menggantikan teks Share-nya.

Dua kartu berarti user mau membandingkan. Barang pertama dikirim seperti biasa, yang kedua di `compare_with`:

```json
{
  "url": "https://id.shp.ee/fFseuwPn",
  "compare_with": { "raw_text": "🤩 Ada diskon 40% jadi Rp565.000, nih. … https://tk.tokopedia.com/ZStLt9VgT/" },
  "question": "mending yang mana?"
}
```

Kalau barang kedua tidak terbaca sama sekali, `compared_product` berisi `null` dan SiPasti bilang begitu di jawabannya.

`data/FirstMessage.kt`

```kotlin
package com.satriabajaringan.sipasti.data

private val LINK = Regex("""https?://[^\s<>"{}|\\^`\[\]]+""", RegexOption.IGNORE_CASE)

fun findLink(text: String): String? = LINK.find(text)?.value?.trimEnd('.', ',', '!', '?', ';', ':', ')')

/** Teks dari tombol Share atau yang ditempel: seluruh teks jadi raw_text, link-nya jadi url. */
fun productFromText(text: String): ProductLink? = findLink(text)?.let { link ->
    ProductLink(url = link, rawText = text.trim().takeIf { it != link })
}

/** Pesan pertama yang diketik sendiri, dengan atau tanpa link. */
fun requestFromTyped(text: String, photoBase64: String? = null): AnalyzeRequest {
    val link = findLink(text)
    val rest = text.replace(link.orEmpty(), "").trim().ifBlank { null }
    return AnalyzeRequest(
        url = link,
        // Tanpa link dan foto, teksnya yang menjelaskan barangnya. Kalau hanya ada foto, fotonyalah barangnya.
        rawText = rest.takeIf { link == null && photoBase64 == null },
        question = rest,
        imageBase64 = photoBase64,
    )
}
```

`MainActivity.kt`

```kotlin
package com.satriabajaringan.sipasti

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import androidx.core.content.IntentCompat
import androidx.lifecycle.lifecycleScope
import com.satriabajaringan.sipasti.data.AnalyzeRequest
import com.satriabajaringan.sipasti.data.ProductLink
import com.satriabajaringan.sipasti.data.photoAsBase64
import com.satriabajaringan.sipasti.data.productFromText
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    private val viewModel: CheckViewModel by viewModels()

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Saat layar diputar intent yang sama datang lagi; jangan dicek dua kali.
        if (savedInstanceState == null) handleShare(intent)
        setContent {
            SiPastiTheme {
                CheckScreen(viewModel)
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
        val text = intent.getStringExtra(Intent.EXTRA_TEXT)?.trim().orEmpty()
        val photo = IntentCompat.getParcelableExtra(intent, Intent.EXTRA_STREAM, Uri::class.java)
        when {
            text.isNotEmpty() -> viewModel.attach(productFromText(text) ?: ProductLink(rawText = text))
            photo != null -> lifecycleScope.launch {
                val base64 = runCatching { contentResolver.photoAsBase64(photo) }.getOrNull() ?: return@launch
                viewModel.start(AnalyzeRequest(imageBase64 = base64), shownText = "(screenshot)")
            }
        }
    }
}
```

Share kedua menambah kartu kedua, jadi user bisa membandingkan. Kalau obrolannya sudah berjalan, link barang yang baru ditambahkan ke dalam `question`; server yang menentukan itu pembanding atau barang baru.

### Kalau nama barangnya tidak ketemu

Ini jarang: halamannya tidak terbaca, link-nya cuma berisi angka, dan teksnya tidak menyebut nama barang. Atau barangnya memang sudah dihapus dari toko. Jawaban `/analyze` jadi `needs_clarification` dengan `missing_fields` berisi `product_name_or_screenshot`:

```json
{
  "session_id": "ses_J8bklAdE…",
  "status": "needs_clarification",
  "clarification_question": "Produk di link Shopee ini sudah tidak ada di tokonya. Boleh kirim link lain, atau ketik nama barang yang kamu maksud?",
  "missing_fields": [
    "product_name_or_screenshot"
  ],
  …
}
```

Kirim balasannya sebagai `session_id` + `question`. Isinya cukup nama barang, atau link lain. Screenshot di `image_base64` juga diterima, tapi jangan jadikan itu permintaan utama. Kalau balasannya tetap tidak memuat nama, SiPasti bertanya lagi dengan `missing_fields` yang sama. Di kode atas, `needsProductName` dipakai untuk mengganti petunjuk di kolom chat jadi "Ketik nama barangnya".

Setelah namanya masuk, SiPasti masih bisa bertanya satu kali lagi soal barang milik user, jadi siap-siap menerima `needs_clarification` lebih dari sekali.

## 8. Foto

Foto dikirim di `image_base64`, boleh di pesan pertama atau lanjutan. Contohnya foto label laptop atau screenshot halaman toko.

- Foto tanpa `url` dan `raw_text` dianggap **barang yang mau dicek**. Kalau ada `url` atau `raw_text`, foto dianggap **barang milik user**, misalnya laptopnya, kecuali fotonya jelas halaman toko atau kemasan barang.
- Base64 polos sudah cukup. Awalan `data:image/jpeg;base64,` juga diterima. JPEG, PNG, dan WebP dikenali.
- **`/analyze` tidak punya batas ukuran sendiri**, jadi server tidak akan menolak foto besar dengan pesan yang jelas. Yang terjadi: unggahnya lama, lalu bisa gagal. Perkecil di HP: sisi terpanjang 1280 px, JPEG 80, biasanya jadi beberapa ratus KB.
- Endpoint terpisah `/api/v1/identify-device` (multipart, field `file`) menolak file di atas 10 MB dengan 413. Aplikasi tidak perlu memakainya; `image_base64` sudah cukup untuk obrolan.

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

Pemilih foto di `CheckScreen` (`PickVisualMedia`) tidak butuh izin penyimpanan. Di contoh itu, foto langsung terkirim bersama teks yang sudah diketik.

## 9. Riwayat

Server tidak punya endpoint daftar obrolan, jadi Riwayat disimpan di HP. Sesi di server hilang **7 hari setelah terakhir dipakai**.

Simpan `session_id`, judul, verdict, dan pesan pertamanya. Kalau obrolan dibuka lagi:

- masih di bawah 7 hari: lanjutkan dengan `session_id` + `question`;
- dapat 404: tampilkan isi lama dari HP, lalu tawarkan cek ulang dengan `firstRequest`.

`data/HistoryStore.kt`

```kotlin
package com.satriabajaringan.sipasti.data

import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.encodeToString

@Serializable
data class HistoryItem(
    val sessionId: String,
    val title: String,
    val verdict: Verdict,
    val headline: String,
    /** Untuk mengecek ulang saat sesi di server sudah kedaluwarsa. */
    val firstRequest: AnalyzeRequest,
    val lastUsedAt: Long,
)

/** Di Android: HistoryStore(File(context.filesDir, "riwayat.json")) */
class HistoryStore(private val file: File) {
    suspend fun load(): List<HistoryItem> = withContext(Dispatchers.IO) {
        if (file.exists()) SiPastiJson.decodeFromString(file.readText()) else emptyList()
    }

    suspend fun save(item: HistoryItem) = withContext(Dispatchers.IO) {
        val others = load().filter { it.sessionId != item.sessionId }
        file.writeText(SiPastiJson.encodeToString((listOf(item) + others).take(50)))
    }
}
```

Contoh ini menyimpan ringkasannya saja. Kalau mau menampilkan ulang seluruh obrolan, simpan juga daftar pesannya. Kalau pesan pertamanya berisi foto, kosongkan `imageBase64` sebelum disimpan supaya file-nya tidak membengkak. Panggil `save` satu per satu, jangan bersamaan.

## 10. Kesalahan yang sering terjadi

- **Timeout.** Bawaan OkHttp cuma 10 detik, padahal analisis bisa 20 detik atau lebih. Pakai 120 detik seperti di `SiPastiClient`.
- **`session_id` lama dipakai terus.** Timpa dengan yang dari jawaban terakhir, setiap kali.
- **Mengirim ulang `url` atau `raw_text` di pesan lanjutan.** Cukup `session_id` dan `question`.
- **Menganggap `alternatives` selalu ada.** Sering kosong, dan itu normal: SiPasti hanya menyarankan barang yang halamannya terbaca dan harganya jelas.
- **Menganggap `missing_fields` daftar tetap.** Tampilkan `clarification_question` saja.
- **Membuat request di main thread.** `analyze()` dan `analyzeStream()` sudah pindah thread sendiri; panggil dari `viewModelScope`.
- **`BuildConfig` tidak ditemukan.** Cek `buildConfig = true`, lalu build sekali.
- **401 padahal kunci sudah diisi.** Cek tidak ada spasi atau tanda kutip di `local.properties`, lalu Sync dan build ulang.
- **Pertanyaan sama, kata-kata jawabannya beda.** Normal, jawabannya ditulis ulang tiap kali. Jangan membuat logika dari isi teksnya; pakai `verdict` dan `status`.
