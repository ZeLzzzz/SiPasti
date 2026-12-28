package com.satriabajaringan.sipasti.data.remote

import com.satriabajaringan.sipasti.data.model.FeedbackRequest
import com.satriabajaringan.sipasti.data.model.ProductCard
import java.io.IOException
import java.io.InterruptedIOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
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
class SiPastiClient(private val baseUrl: String, private val apiKey: String) {
    internal val http = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        // Satu jawaban bisa sampai 75 detik; bawaan OkHttp cuma 10.
        .readTimeout(120, TimeUnit.SECONDS)
        .build()

    /** Nama, foto, dan harga untuk kartu barang. Biasanya sekitar satu detik. */
    suspend fun preview(url: String): ProductCard = withContext(Dispatchers.IO) {
        val body = SiPastiJson.encodeToString(PreviewRequest.serializer(), PreviewRequest(url))
        try {
            http.newCall(post("/api/v1/preview", body)).await().use { response ->
                if (!response.isSuccessful) throw response.toException()
                SiPastiJson.decodeFromString(ProductCard.serializer(), response.body!!.string())
            }
        } catch (e: IOException) {
            throw e.toSiPasti()
        } catch (e: SerializationException) {
            throw SiPastiException.ServerError("Jawaban server tidak terbaca")
        }
    }

    /** Mengirim jempol atau masukan. Selesai tanpa exception berarti sudah diterima server. */
    suspend fun sendFeedback(request: FeedbackRequest) = withContext(Dispatchers.IO) {
        val body = SiPastiJson.encodeToString(FeedbackRequest.serializer(), request)
        val call = http.newCall(post("/api/v1/feedback", body))
        // Tidak menunggu model AI, jadi tidak perlu menunggu selama chat.
        call.timeout().timeout(20, TimeUnit.SECONDS)
        try {
            call.await().use { response -> if (!response.isSuccessful) throw response.toException() }
        } catch (e: IOException) {
            throw e.toSiPasti()
        }
    }

    internal fun post(path: String, json: String): Request {
        if (apiKey.isBlank()) throw SiPastiException.MissingKey()
        return Request.Builder()
            .url(baseUrl + path)
            .header("X-API-Key", apiKey)
            .post(json.toRequestBody("application/json".toMediaType()))
            .build()
    }
}

@Serializable
private data class PreviewRequest(val url: String)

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
