package com.satriabajaringan.sipasti.data.repository

import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ChatRequest
import com.satriabajaringan.sipasti.data.model.SavedChat
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.remote.StreamEvent
import com.satriabajaringan.sipasti.data.remote.chatStream
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

data class ChatState(
    val id: String = UUID.randomUUID().toString(),
    val sessionId: String? = null,
    val messages: List<ChatMessage> = emptyList(),
    val isWorking: Boolean = false,
    /** Yang sedang dan sudah dikerjakan untuk jawaban ini. */
    val steps: List<Step> = emptyList(),
    /** Jawaban yang sedang ditulis. */
    val writing: String = "",
    val suggestions: List<String> = emptyList(),
    val error: SiPastiException? = null,
)

/**
 * Chat yang sedang dibuka, dan riwayatnya.
 *
 * Satu untuk seluruh aplikasi (dibuat di SiPastiApplication), bukan di ViewModel: chat dari panel
 * Share harus sama dengan chat di aplikasi, dan jawaban tetap jalan saat panelnya ditutup.
 */
class ChatRepository(
    private val client: SiPastiClient,
    private val basket: BasketRepository,
    private val file: JsonFile<ChatArchive>,
    private val scope: CoroutineScope,
) {
    private val archive = MutableStateFlow(file.read() ?: ChatArchive())
    private val _state = MutableStateFlow(savedState(archive.value.currentId) ?: ChatState())
    private var job: Job? = null

    val state = _state.asStateFlow()
    val history = archive.asStateFlow()

    /** Mengirim pertanyaan bersama semua barang di keranjang. false kalau belum bisa dikirim. */
    fun send(text: String): Boolean {
        val message = text.trim().take(MAX_LENGTH)
        if (message.isEmpty() || state.value.isWorking || !basket.isReady) return false
        val items = basket.take()
        val question = ChatMessage.FromUser(
            text = message,
            products = items.mapNotNull { item -> item.preview?.copy(title = item.name) },
            links = items.map { it.toLink() },
        )
        _state.update { it.copy(messages = it.messages + question) }
        ask()
        return true
    }

    /** Mengirim ulang pertanyaan terakhir. Hanya dari tombol: yang gagal pun ikut dihitung server. */
    fun retry() {
        if (!state.value.isWorking && state.value.messages.lastOrNull() is ChatMessage.FromUser) ask()
    }

    fun newChat() {
        job?.cancel()
        _state.value = ChatState()
        setArchive(archive.value.copy(currentId = null))
    }

    /** Membuka chat dari riwayat. */
    fun open(id: String) {
        if (id == state.value.id) return
        val saved = savedState(id) ?: return
        job?.cancel()
        _state.value = saved
        setArchive(archive.value.copy(currentId = id))
    }

    private fun ask() {
        _state.update {
            it.copy(isWorking = true, steps = emptyList(), writing = "", suggestions = emptyList(), error = null)
        }
        save()
        val request = requestFor(state.value)
        job = scope.launch {
            try {
                client.chatStream(request).collect(::onEvent)
            } catch (e: SiPastiException) {
                _state.update {
                    it.copy(
                        // Chat-nya sudah tidak ada di server: "Mulai ulang" memakai session baru.
                        sessionId = if (e is SiPastiException.SessionExpired) null else it.sessionId,
                        isWorking = false,
                        steps = emptyList(),
                        writing = "",
                        error = e,
                    )
                }
                save()
            }
        }
    }

    private fun onEvent(event: StreamEvent) {
        when (event) {
            is StreamEvent.Working -> _state.update { it.copy(steps = it.steps.withStep(event.step)) }
            is StreamEvent.Text -> _state.update { it.copy(writing = it.writing + event.delta) }
            StreamEvent.Reset -> _state.update { it.copy(writing = "") }
            is StreamEvent.Done -> {
                val response = event.response
                _state.update {
                    it.copy(
                        sessionId = response.sessionId,
                        messages = it.messages +
                            ChatMessage.FromSiPasti(response.answer, response.cards, response.sources),
                        isWorking = false,
                        steps = emptyList(),
                        writing = "",
                        suggestions = response.suggestions,
                    )
                }
                save()
            }
        }
    }

    private fun requestFor(state: ChatState): ChatRequest {
        val questions = state.messages.filterIsInstance<ChatMessage.FromUser>()
        val last = questions.last()
        // Tanpa session, server tidak tahu isi chat sebelumnya, jadi barangnya dikirim lagi.
        val links = if (state.sessionId != null) last.links
        else questions.flatMap { it.links }.distinctBy { it.url }.takeLast(MAX_LINKS)
        return ChatRequest(state.sessionId, last.text, links)
    }

    private fun save() {
        val chat = state.value.let {
            SavedChat(it.id, it.sessionId, it.messages, it.suggestions, System.currentTimeMillis())
        }
        val others = archive.value.chats.filter { it.id != chat.id }
        setArchive(ChatArchive(chat.id, (listOf(chat) + others).take(MAX_CHATS)))
    }

    private fun setArchive(value: ChatArchive) {
        archive.value = value
        file.write(value)
    }

    private fun savedState(id: String?): ChatState? {
        val chat = archive.value.chats.find { it.id == id } ?: return null
        return ChatState(
            id = chat.id,
            sessionId = chat.sessionId,
            messages = chat.messages,
            suggestions = chat.suggestions,
            // Pertanyaan tanpa jawaban: aplikasinya mati atau pindah chat sebelum selesai.
            error = if (chat.messages.lastOrNull() is ChatMessage.FromUser) SiPastiException.Interrupted() else null,
        )
    }

    private companion object {
        const val MAX_LENGTH = 4000
        const val MAX_LINKS = 3
        const val MAX_CHATS = 20
    }
}

private fun List<Step>.withStep(step: Step): List<Step> =
    if (any { it.id == step.id }) map { if (it.id == step.id) step else it } else this + step
