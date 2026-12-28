package com.satriabajaringan.sipasti.data.remote

import com.satriabajaringan.sipasti.data.model.ChatRequest
import com.satriabajaringan.sipasti.data.model.ChatResponse
import com.satriabajaringan.sipasti.data.model.Step
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.channels.awaitClose
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.callbackFlow
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import okio.BufferedSource

/** Kabar yang datang satu per satu selama SiPasti menjawab. */
sealed interface StreamEvent {
    data class Working(val step: Step) : StreamEvent
    data class Text(val delta: String) : StreamEvent

    /** Teks yang sudah tampil harus dihapus: jawabannya ditulis ulang. */
    data object Reset : StreamEvent
    data class Done(val response: ChatResponse) : StreamEvent
}

@Serializable
private data class TextPiece(val delta: String)

/** Diakhiri satu Done. Kegagalan dilempar sebagai SiPastiException. */
fun SiPastiClient.chatStream(request: ChatRequest): Flow<StreamEvent> = callbackFlow {
    val body = SiPastiJson.encodeToString(ChatRequest.serializer(), request)
    val call = http.newCall(post("/api/v1/chat/stream", body))
    launch(Dispatchers.IO) {
        try {
            call.execute().use { response ->
                if (!response.isSuccessful) throw response.toException()
                var finished = false
                response.body!!.source().readEvents { event, data ->
                    when (event) {
                        "step" -> send(StreamEvent.Working(SiPastiJson.decodeFromString(Step.serializer(), data)))
                        "text" -> send(StreamEvent.Text(SiPastiJson.decodeFromString(TextPiece.serializer(), data).delta))
                        "reset" -> send(StreamEvent.Reset)
                        "done" -> {
                            finished = true
                            send(StreamEvent.Done(SiPastiJson.decodeFromString(ChatResponse.serializer(), data)))
                        }
                        "error" -> throw errorFor(SiPastiJson.decodeFromString(ErrorBody.serializer(), data))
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

/** Satu event = baris `event:`, `data:`, lalu satu baris kosong. */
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
