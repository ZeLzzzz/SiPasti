package com.satriabajaringan.sipasti.data.remote

import com.satriabajaringan.sipasti.data.model.FeedbackRequest
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.WatchApproveRequest
import com.satriabajaringan.sipasti.data.model.WatchListResponse
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.json.Json
import okhttp3.Call
import okhttp3.Callback
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response

/** Field baru dari server diabaikan, field null tidak ikut dikirim. */
val SiPastiJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
}

/** Satu-satunya tempat yang bicara dengan server. Jawaban chat ada di SiPastiStream.kt. */
class SiPastiClient(
    private val baseUrl: String,
    private val apiKey: String,
    private val deviceId: String = "",
    internal val watchActionTimeoutMillis: Long = DEFAULT_WATCH_ACTION_TIMEOUT_MS,
    internal val previewTimeoutMillis: Long = DEFAULT_PREVIEW_TIMEOUT_MS,
) {
    internal val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        // Satu jawaban bisa sampai 75 detik; bawaan OkHttp cuma 10.
        .readTimeout(120, TimeUnit.SECONDS)
        // Deteksi sambungan HTTP/2 yang mati saat HP berpindah jaringan, tanpa mengganggu stream jawaban.
        .pingInterval(PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
        .build()

    /** Nama, foto, dan harga untuk kartu barang. Dibatasi 25 detik supaya kartu tidak macet lama. */
    suspend fun preview(url: String, rawText: String? = null): ProductCard = executeJson(
        request = post(
            "/api/v1/preview",
            SiPastiJson.encodeToString(PreviewRequest.serializer(), PreviewRequest(url = url, rawText = rawText)),
        ),
        serializer = ProductCard.serializer(),
        timeoutMillis = previewTimeoutMillis,
    )

    /** Mengirim jempol atau masukan. Selesai tanpa exception berarti sudah diterima server. */
    suspend fun sendFeedback(request: FeedbackRequest) = executeEmpty(
        request = post("/api/v1/feedback", SiPastiJson.encodeToString(FeedbackRequest.serializer(), request)),
        timeoutMillis = 20_000L,
    )

    /** Menyetujui pengajuan pantauan, opsional dengan batas harga dan lama baru. */
    suspend fun approveWatch(
        id: String,
        targetPriceIdr: Long? = null,
        days: Int? = null,
    ): PriceWatch {
        val body = SiPastiJson.encodeToString(
            WatchApproveRequest.serializer(),
            WatchApproveRequest(targetPriceIdr = targetPriceIdr, days = days),
        )
        return executeJson(
            request = post("/api/v1/watches/$id/approve", body, withDeviceId = true),
            serializer = PriceWatch.serializer(),
            timeoutMillis = watchActionTimeoutMillis,
        )
    }

    /** Menolak pengajuan pantauan. */
    suspend fun rejectWatch(id: String) = executeEmpty(
        request = postEmpty("/api/v1/watches/$id/reject", withDeviceId = true),
        timeoutMillis = 20_000L,
    )

    /** Daftar pantauan milik HP ini, yang aktif dulu lalu yang terbaru. */
    suspend fun listWatches(): List<PriceWatch> = executeJson(
        request = get("/api/v1/watches", withDeviceId = true),
        serializer = WatchListResponse.serializer(),
        timeoutMillis = 20_000L,
    ).watches

    /** Mengecek harga sebuah pantauan sekarang. */
    suspend fun checkWatch(id: String): PriceWatch = executeJson(
        request = postEmpty("/api/v1/watches/$id/check", withDeviceId = true),
        serializer = PriceWatch.serializer(),
        timeoutMillis = watchActionTimeoutMillis,
    )

    /** Menghentikan dan menghapus pantauan dari HP ini. */
    suspend fun deleteWatch(id: String) = executeEmpty(
        request = delete("/api/v1/watches/$id", withDeviceId = true),
        timeoutMillis = 20_000L,
    )

    private suspend fun <T> executeJson(
        request: Request,
        serializer: KSerializer<T>,
        timeoutMillis: Long? = null,
    ): T = withContext(Dispatchers.IO) {
        val call = http.newCall(request)
        if (timeoutMillis != null) call.timeout().timeout(timeoutMillis, TimeUnit.MILLISECONDS)
        try {
            call.await().use { response ->
                if (!response.isSuccessful) throw response.toException()
                SiPastiJson.decodeFromString(serializer, response.body!!.string())
            }
        } catch (e: IOException) {
            throw e.toSiPasti()
        } catch (e: SerializationException) {
            throw SiPastiException.ServerError("Jawaban server tidak terbaca")
        }
    }

    private suspend fun executeEmpty(
        request: Request,
        timeoutMillis: Long? = null,
    ) = withContext(Dispatchers.IO) {
        val call = http.newCall(request)
        if (timeoutMillis != null) call.timeout().timeout(timeoutMillis, TimeUnit.MILLISECONDS)
        try {
            call.await().use { response -> if (!response.isSuccessful) throw response.toException() }
        } catch (e: IOException) {
            throw e.toSiPasti()
        }
    }

    private fun requestBuilder(path: String, withDeviceId: Boolean): Request.Builder {
        if (apiKey.isBlank()) throw SiPastiException.MissingKey()
        return Request.Builder()
            .url(baseUrl + path)
            .header("X-API-Key", apiKey)
            .apply {
                if (withDeviceId && deviceId.isNotBlank()) {
                    header("X-Device-Id", deviceId)
                }
            }
    }

    internal fun post(path: String, json: String, withDeviceId: Boolean = false): Request =
        requestBuilder(path, withDeviceId)
            .post(json.toRequestBody(JSON_MEDIA_TYPE))
            .build()

    internal fun postEmpty(path: String, withDeviceId: Boolean = false): Request =
        requestBuilder(path, withDeviceId)
            .post(EMPTY_BODY)
            .build()

    internal fun get(path: String, withDeviceId: Boolean = false): Request =
        requestBuilder(path, withDeviceId)
            .get()
            .build()

    internal fun delete(path: String, withDeviceId: Boolean = false): Request =
        requestBuilder(path, withDeviceId)
            .delete()
            .build()

    internal companion object {
        const val DEFAULT_WATCH_ACTION_TIMEOUT_MS = 30_000L
        const val DEFAULT_PREVIEW_TIMEOUT_MS = 25_000L
        const val PING_INTERVAL_SECONDS = 20L
        val JSON_MEDIA_TYPE = "application/json".toMediaType()
        val EMPTY_BODY = ByteArray(0).toRequestBody(null)
    }
}

@Serializable
private data class PreviewRequest(
    val url: String,
    @SerialName("raw_text") val rawText: String? = null,
)

/** Bentuk error dari server. */
@Serializable
internal data class ErrorBody(
    val error: String? = null,
    val detail: String? = null,
    val code: String? = null,
)

/** Menunggu tanpa memblokir thread, dan membatalkan permintaan kalau coroutine-nya dibatalkan. */
private suspend fun Call.await(): Response = suspendCancellableCoroutine { continuation ->
    continuation.invokeOnCancellation { cancel() }
    enqueue(object : Callback {
        override fun onResponse(call: Call, response: Response) =
            continuation.resume(response) { _, _, _ -> response.close() }

        override fun onFailure(call: Call, e: IOException) = continuation.resumeWithException(e)
    })
}

internal fun Response.toException(): SiPastiException {
    val text = body?.string().orEmpty()
    // Error dari proxy di depan server bisa berupa HTML, bukan JSON.
    val parsed = runCatching { SiPastiJson.decodeFromString(ErrorBody.serializer(), text) }.getOrNull()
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
    "WATCH_NOT_FOUND" -> SiPastiException.WatchNotFound()
    "WATCH_LIMIT" -> SiPastiException.WatchLimitReached()
    "DATABASE_UNAVAILABLE" -> SiPastiException.StorageDown()
    else -> SiPastiException.ServerError(body?.detail ?: body?.error ?: "HTTP $status")
}

internal fun IOException.toSiPasti(): SiPastiException =
    if (this is InterruptedIOException) SiPastiException.TooSlow() else SiPastiException.NoConnection()
