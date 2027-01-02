package com.satriabajaringan.sipasti.data.repository

import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ChatRequest
import com.satriabajaringan.sipasti.data.model.FeedbackRequest
import com.satriabajaringan.sipasti.data.model.MAX_TITLE_LENGTH
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.ProposalState
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.SavedChat
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.remote.StreamEvent
import com.satriabajaringan.sipasti.data.remote.chatStream
import java.util.UUID
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Job
import kotlinx.coroutines.ensureActive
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
    val customTitle: String? = null,
    val isPinned: Boolean = false,
    /** Jempol terakhir gagal terkirim, dan sudah dikembalikan seperti semula. */
    val isRatingFailed: Boolean = false,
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
    private val watches: WatchRepository? = null,
) {
    private val archive = MutableStateFlow(file.read() ?: ChatArchive())
    private val _state = MutableStateFlow(savedState(archive.value.currentId) ?: ChatState())
    private val _pendingRatings = MutableStateFlow(emptyMap<String, Rating>())
    private var job: Job? = null

    val state = _state.asStateFlow()
    val history = archive.asStateFlow()

    /** Jempol yang sedang dikirim, menurut feedbackId. Masuk ke jawabannya sesudah diterima server. */
    val pendingRatings = _pendingRatings.asStateFlow()

    init {
        watches?.let { repo ->
            reconcileWithWatches(WatchSyncEvent(watches = repo.watches.value))
            repo.addListener(::reconcileWithWatches)
        }
    }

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

    /** Menghapus chat yang sedang dibuka dari HP ini, termasuk yang jawabannya masih ditulis. */
    fun delete() {
        val id = state.value.id
        newChat()
        setArchive(archive.value.copy(chats = archive.value.chats.filter { it.id != id }))
    }

    /** Nama yang kosong diabaikan. */
    fun rename(title: String) {
        val name = title.replace(SPACES, " ").trim().take(MAX_TITLE_LENGTH).trimEnd()
        if (name.isEmpty()) return
        _state.update { it.copy(customTitle = name) }
        changeSaved(state.value.id) { it.copy(customTitle = name) }
    }

    fun setPinned(isPinned: Boolean) {
        _state.update { it.copy(isPinned = isPinned) }
        changeSaved(state.value.id) { it.copy(isPinned = isPinned) }
    }

    /** Menilai jawaban di urutan ke-index. Langsung terlihat, dan dikembalikan kalau gagal terkirim. */
    fun rate(index: Int, rating: Rating) {
        val chat = state.value
        val answer = chat.messages.getOrNull(index) as? ChatMessage.FromSiPasti ?: return
        val question = chat.messages.take(index).lastOrNull { it is ChatMessage.FromUser } as? ChatMessage.FromUser
        val id = answer.feedbackId ?: UUID.randomUUID().toString().also { newId ->
            changeAnswer(chat.id, index) { it.copy(feedbackId = newId) }
        }
        _state.update { it.copy(isRatingFailed = false) }
        val isSending = id in pendingRatings.value
        _pendingRatings.update { it + (id to rating) }
        // Ketukan selama mengirim diambil oleh putaran di bawah, supaya sampai di server sesuai urutan.
        if (isSending) return
        scope.launch {
            try {
                do {
                    val sent = pendingRatings.value.getValue(id)
                    client.sendFeedback(
                        FeedbackRequest(
                            id = id,
                            kind = "answer",
                            rating = sent,
                            sessionId = chat.sessionId,
                            question = question?.text,
                            answer = answer.answer.take(MAX_ANSWER_LENGTH),
                        ),
                    )
                    changeAnswer(chat.id, index) { it.copy(rating = sent) }
                } while (pendingRatings.value[id] != sent)
            } catch (e: SiPastiException) {
                _state.update { if (it.id == chat.id) it.copy(isRatingFailed = true) else it }
            }
            _pendingRatings.update { it - id }
        }
    }

    fun dismissRatingFailure() = _state.update { it.copy(isRatingFailed = false) }

    /** Masukan bebas untuk tim. Kegagalan dilempar sebagai SiPastiException. */
    suspend fun sendFeedback(id: String, comment: String) =
        client.sendFeedback(
            FeedbackRequest(id = id, kind = "general", comment = comment, sessionId = state.value.sessionId),
        )

    /** Menyetujui pengajuan pantauan pada jawaban di urutan ke-index. */
    fun approveProposal(index: Int, targetPriceIdr: Long? = null, days: Int? = null) {
        val chat = state.value
        val answer = chat.messages.getOrNull(index) as? ChatMessage.FromSiPasti ?: return
        val proposal = answer.proposal ?: return
        if (answer.proposalState != ProposalState.WAITING) return
        val watchRepo = watches ?: return
        scope.launch {
            val approved = watchRepo.approve(proposal.id, targetPriceIdr, days) ?: return@launch
            changeAnswer(chat.id, index) { current ->
                // Jangan menimpa state yang sudah lebih baru (misalnya sudah dihentikan saat refresh masih berjalan).
                if (current.proposalState == ProposalState.WAITING) {
                    current.copy(
                        proposalState = ProposalState.APPROVED,
                        approvedWatch = approved,
                        firstCheckedAt = current.firstCheckedAt ?: approved.lastCheckedAt.orEmpty(),
                    )
                } else {
                    current
                }
            }
        }
    }

    /** Menolak pengajuan pantauan pada jawaban di urutan ke-index. */
    fun rejectProposal(index: Int) {
        val chat = state.value
        val answer = chat.messages.getOrNull(index) as? ChatMessage.FromSiPasti ?: return
        val proposal = answer.proposal ?: return
        if (answer.proposalState != ProposalState.WAITING) return
        val watchRepo = watches ?: return
        scope.launch {
            if (!watchRepo.reject(proposal.id)) return@launch
            changeAnswer(chat.id, index) {
                it.copy(proposalState = ProposalState.REFUSED)
            }
        }
    }

    /**
     * Menjaga kartu di chat selalu sesuai keadaan terbaru di server:
     * - Pengajuan yang masih menunggu tapi sudah muncul di server diubah jadi disetujui.
     * - Kartu yang sudah disetujui ikut diperbarui saat harga, waktu cek, atau statusnya berubah.
     * - Pantauan aktif yang dihentikan user di Beranda berubah jadi "Pantauan dihentikan".
     * - Pantauan aktif yang sudah hilang dari daftar utuh server tidak lagi tampil berjalan.
     */
    private fun reconcileWithWatches(event: WatchSyncEvent) {
        if (event.watches.isEmpty() && !event.isFullServerList && event.stoppedId == null) return
        val byId = event.watches.associateBy { it.id }

        fun reconcileMessage(message: ChatMessage): ChatMessage {
            if (message !is ChatMessage.FromSiPasti) return message
            val proposal = message.proposal ?: return message
            val match = byId[proposal.id]

            if (event.stoppedId == proposal.id && message.proposalState == ProposalState.APPROVED) {
                return if (message.approvedWatch == null || message.approvedWatch.isActive) {
                    message.copy(proposalState = ProposalState.STOPPED)
                } else {
                    message
                }
            }

            if (match != null) {
                return when (message.proposalState) {
                    ProposalState.WAITING -> message.copy(
                        proposalState = ProposalState.APPROVED,
                        approvedWatch = match,
                        firstCheckedAt = if (event.isFullServerList) null else match.lastCheckedAt.orEmpty(),
                    )
                    ProposalState.APPROVED -> if (message.approvedWatch != match) {
                        message.copy(approvedWatch = match)
                    } else {
                        message
                    }
                    ProposalState.REFUSED, ProposalState.STOPPED -> message
                }
            }

            if (event.isFullServerList && message.proposalState == ProposalState.APPROVED) {
                val existing = message.approvedWatch
                if (existing == null) {
                    return message.copy(proposalState = ProposalState.STOPPED)
                }
                if (existing.isActive) {
                    return message.copy(approvedWatch = existing.copy(status = "ended", nextCheckAt = null))
                }
            }
            return message
        }

        fun reconcile(messages: List<ChatMessage>): List<ChatMessage>? {
            var changed = false
            val updated = messages.map { message ->
                val next = reconcileMessage(message)
                if (next !== message) changed = true
                next
            }
            return if (changed) updated else null
        }

        reconcile(_state.value.messages)?.let { updated ->
            _state.update { it.copy(messages = updated) }
        }
        var archiveChanged = false
        val updatedChats = archive.value.chats.map { chat ->
            val updated = reconcile(chat.messages)
            if (updated != null) {
                archiveChanged = true
                chat.copy(messages = updated)
            } else {
                chat
            }
        }
        if (archiveChanged) {
            setArchive(archive.value.copy(chats = updatedChats))
        }
    }

    private fun ask() {
        _state.update {
            it.copy(
                isWorking = true,
                steps = emptyList(),
                writing = "",
                suggestions = emptyList(),
                error = null,
                isRatingFailed = false,
            )
        }
        save()
        val request = requestFor(state.value)
        job = scope.launch {
            try {
                client.chatStream(request).collect(::onEvent)
            } catch (e: SiPastiException) {
                // Bisa sudah mengantre waktu chat-nya diganti; jangan sampai masuk ke chat baru.
                ensureActive()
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
                        messages = it.messages + ChatMessage.FromSiPasti(
                            answer = response.answer,
                            cards = response.cards,
                            sources = response.sources,
                            proposal = response.proposal,
                        ),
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
            SavedChat(
                id = it.id,
                sessionId = it.sessionId,
                messages = it.messages,
                suggestions = it.suggestions,
                lastUsedAt = System.currentTimeMillis(),
                customTitle = it.customTitle,
                isPinned = it.isPinned,
            )
        }
        val others = archive.value.chats.filter { it.id != chat.id }
        setArchive(ChatArchive(chat.id, (listOf(chat) + others).withinLimit()))
    }

    private fun changeAnswer(
        chatId: String,
        index: Int,
        change: (ChatMessage.FromSiPasti) -> ChatMessage.FromSiPasti,
    ) {
        fun changed(messages: List<ChatMessage>) = messages.mapIndexed { i, message ->
            if (i == index && message is ChatMessage.FromSiPasti) change(message) else message
        }
        _state.update { if (it.id == chatId) it.copy(messages = changed(it.messages)) else it }
        changeSaved(chatId) { it.copy(messages = changed(it.messages)) }
    }

    /** Mengubah satu chat di riwayat tanpa memindahkan urutannya. Chat yang sudah dihapus tidak muncul lagi. */
    private fun changeSaved(id: String, change: (SavedChat) -> SavedChat) =
        setArchive(archive.value.copy(chats = archive.value.chats.map { if (it.id == id) change(it) else it }))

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
            customTitle = chat.customTitle,
            isPinned = chat.isPinned,
        )
    }

    private companion object {
        const val MAX_LENGTH = 4000
        const val MAX_LINKS = 3

        /** Batas dari server. */
        const val MAX_ANSWER_LENGTH = 20_000
        val SPACES = Regex("""\s+""")
    }
}

private const val MAX_CHATS = 20

/** Yang disematkan tidak pernah dibuang dan tidak ikut dihitung, jadi chat baru selalu punya tempat. */
private fun List<SavedChat>.withinLimit(): List<SavedChat> {
    var unpinned = 0
    return filter { it.isPinned || unpinned++ < MAX_CHATS }
}

private fun List<Step>.withStep(step: Step): List<Step> =
    if (any { it.id == step.id }) map { if (it.id == step.id) step else it } else this + step
