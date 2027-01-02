package com.satriabajaringan.sipasti.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.satriabajaringan.sipasti.SiPastiApplication
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.defaultTitle
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.data.repository.ChatState
import com.satriabajaringan.sipasti.data.repository.DraftRepository
import com.satriabajaringan.sipasti.data.repository.ProposalActionState
import com.satriabajaringan.sipasti.data.repository.WatchRepository
import com.satriabajaringan.sipasti.util.feedbackMessageFor
import com.satriabajaringan.sipasti.util.messageFor
import com.satriabajaringan.sipasti.util.millisUntilCheckTimeAges
import java.util.UUID
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

/**
 * Mengubah isi repository jadi ChatUiState, dan meneruskan ketukan user ke repository.
 * Chat dan keranjangnya sendiri tidak disimpan di sini, lihat ChatRepository.
 */
class ChatViewModel(
    private val chat: ChatRepository,
    private val basket: BasketRepository,
    private val watch: WatchRepository,
    private val draft: DraftRepository,
    private val isKeyMissing: Boolean,
) : ViewModel() {
    private val notice = MutableStateFlow<String?>(null)
    private var panelInput: String = ""

    val handedOffDraft = draft.handoff

    private val feedback = MutableStateFlow(newFeedback())
    private var feedbackJob: Job? = null
    private val clockTick = MutableStateFlow(System.currentTimeMillis())

    init {
        // Memperbarui waktu sekali begitu kartu pantauan melewati satu menit ("Dicek barusan" -> jam).
        viewModelScope.launch {
            chat.state.collectLatest { state ->
                val checkedTimes = state.messages
                    .filterIsInstance<ChatMessage.FromSiPasti>()
                    .mapNotNull { it.approvedWatch?.lastCheckedAt }
                while (true) {
                    val now = System.currentTimeMillis()
                    clockTick.value = now
                    val nextDelay = checkedTimes
                        .mapNotNull { millisUntilCheckTimeAges(it, now) }
                        .minOrNull()
                        ?: break
                    delay(nextDelay + 50L)
                }
            }
        }
    }

    private data class Overlay(
        val pendingRatings: Map<String, Rating>,
        val notice: String?,
        val feedback: FeedbackUiState,
        val proposalStates: Map<String, ProposalActionState>,
        val askNotificationPermission: Boolean,
    )

    private val overlay = combine(
        chat.pendingRatings,
        notice,
        feedback,
        watch.proposalStates,
        watch.needsNotificationPermission,
        ::Overlay,
    )

    val uiState = combine(chat.state, basket.items, overlay, clockTick, ::toUiState).stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = toUiState(
            chat.state.value,
            basket.items.value,
            Overlay(
                pendingRatings = chat.pendingRatings.value,
                notice = notice.value,
                feedback = feedback.value,
                proposalStates = watch.proposalStates.value,
                askNotificationPermission = watch.needsNotificationPermission.value,
            ),
            clockTick.value,
        ),
    )

    /** Teks yang datang dari tombol Share. */
    fun onShared(text: String) {
        notice.value = when (basket.add(text)) {
            BasketRepository.AddResult.ADDED -> null
            BasketRepository.AddResult.FULL -> "Maksimal tiga barang sekali tanya. Hapus salah satu dulu, ya."
            BasketRepository.AddResult.NO_LINK -> "Tidak ada link barang di teks itu."
        }
    }

    /** true kalau pertanyaannya terkirim, jadi kolom ketik boleh dikosongkan. */
    fun send(text: String): Boolean {
        notice.value = null
        return chat.send(text)
    }

    fun retry() = chat.retry()
    fun newChat() = chat.newChat()
    fun removeProduct(url: String) = basket.remove(url)
    fun reloadProduct(url: String) = basket.load(url)
    fun typeProductName(url: String, name: String) = basket.typeName(url, name)

    fun rename(title: String) = chat.rename(title)
    fun setPinned(isPinned: Boolean) = chat.setPinned(isPinned)
    fun deleteChat() = chat.delete()
    fun rate(index: Int, rating: Rating) = chat.rate(index, rating)
    fun approveProposal(index: Int, targetPriceIdr: Long?, days: Int?) =
        chat.approveProposal(index, targetPriceIdr, days)
    fun refuseProposal(index: Int) = chat.rejectProposal(index)
    fun consumeNotificationPermissionRequest() = watch.consumeNotificationPermissionRequest()

    fun rememberPanelInput(text: String) {
        panelInput = text
    }

    fun handOffDraft() = draft.handOff(panelInput)

    fun applyHandedOffDraft(existing: String): String = draft.applyTo(existing)

    fun dismissNotice() {
        notice.value = null
        chat.dismissRatingFailure()
    }

    fun openFeedback() = feedback.update { it.copy(isOpen = true, errorMessage = null) }

    /** Yang sedang dikirim dibatalkan. draftId-nya tetap, jadi kalau dikirim lagi tidak tercatat dua kali. */
    fun closeFeedback() {
        feedbackJob?.cancel()
        feedback.update { it.copy(isOpen = false, isSending = false) }
    }

    fun sendFeedback(text: String) {
        val comment = text.trim()
        if (comment.isEmpty() || feedback.value.isSending) return
        feedback.update { it.copy(isSending = true, errorMessage = null) }
        feedbackJob = viewModelScope.launch {
            try {
                chat.sendFeedback(feedback.value.draftId, comment)
                feedback.value = newFeedback()
                notice.value = "Masukan terkirim. Makasih, ya!"
            } catch (e: SiPastiException) {
                feedback.update { it.copy(isSending = false, errorMessage = feedbackMessageFor(e)) }
            }
        }
    }

    private fun newFeedback() = FeedbackUiState(draftId = UUID.randomUUID().toString())

    private fun toUiState(
        chat: ChatState,
        basket: List<BasketItem>,
        overlay: Overlay,
        nowMillis: Long,
    ): ChatUiState {
        val askedProducts = chat.messages.filterIsInstance<ChatMessage.FromUser>().flatMap { it.products }
        return ChatUiState(
            productName = askedProducts.firstOrNull()?.title,
            customTitle = chat.customTitle,
            savedTitle = chat.customTitle ?: defaultTitle(chat.messages),
            isPinned = chat.isPinned,
            messages = chat.messages.withRatings(overlay.pendingRatings),
            isWorking = chat.isWorking,
            steps = chat.steps,
            writing = chat.writing,
            error = chat.error?.let { ChatError(messageFor(it), buttonTextFor(it)) },
            suggestions = when {
                chat.isWorking -> emptyList()
                basket.isEmpty() -> chat.suggestions
                basket.size + askedProducts.size > 1 -> COMPARE_SUGGESTIONS
                else -> FIRST_SUGGESTIONS
            },
            basket = basket,
            notice = overlay.notice ?: "Penilaianmu belum terkirim. Coba lagi, ya.".takeIf { chat.isRatingFailed },
            isKeyMissing = isKeyMissing,
            feedback = overlay.feedback,
            proposalActions = overlay.proposalStates.mapValues { (_, action) ->
                ProposalActionUiState(
                    isBusy = action.isBusy,
                    errorMessage = action.error?.let(::messageFor),
                )
            },
            askNotificationPermission = overlay.askNotificationPermission,
            nowMillis = nowMillis,
        )
    }

    private fun List<ChatMessage>.withRatings(pending: Map<String, Rating>): List<ChatMessage> =
        if (pending.isEmpty()) this else map { message ->
            if (message is ChatMessage.FromSiPasti) {
                message.copy(rating = pending[message.feedbackId.orEmpty()] ?: message.rating)
            } else {
                message
            }
        }

    private fun buttonTextFor(error: SiPastiException) =
        if (error is SiPastiException.SessionExpired) "Mulai ulang" else "Coba lagi"

    companion object {
        private val FIRST_SUGGESTIONS = listOf("Worth it gak?", "Ada yang lebih murah?", "Cocok buat aku?")
        private val COMPARE_SUGGESTIONS = listOf("Mending yang mana?", "Bedanya apa?", "Mana yang lebih worth it?")

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as SiPastiApplication
                ChatViewModel(
                    app.chatRepository,
                    app.basketRepository,
                    app.watchRepository,
                    app.draftRepository,
                    app.isKeyMissing,
                )
            }
        }
    }
}
