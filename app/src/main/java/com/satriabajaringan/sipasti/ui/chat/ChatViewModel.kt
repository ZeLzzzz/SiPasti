package com.satriabajaringan.sipasti.ui.chat

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.satriabajaringan.sipasti.SiPastiApplication
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.data.repository.ChatState
import com.satriabajaringan.sipasti.util.messageFor
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

/**
 * Mengubah isi repository jadi ChatUiState, dan meneruskan ketukan user ke repository.
 * Chat dan keranjangnya sendiri tidak disimpan di sini, lihat ChatRepository.
 */
class ChatViewModel(
    private val chat: ChatRepository,
    private val basket: BasketRepository,
    private val isKeyMissing: Boolean,
) : ViewModel() {
    private val notice = MutableStateFlow<String?>(null)

    val uiState = combine(chat.state, basket.items, notice, ::toUiState).stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = toUiState(chat.state.value, basket.items.value, notice.value),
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

    fun dismissNotice() {
        notice.value = null
    }

    private fun toUiState(chat: ChatState, basket: List<BasketItem>, notice: String?): ChatUiState {
        val askedProducts = chat.messages.filterIsInstance<ChatMessage.FromUser>().flatMap { it.products }
        return ChatUiState(
            productName = askedProducts.firstOrNull()?.title,
            messages = chat.messages,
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
            notice = notice,
            isKeyMissing = isKeyMissing,
        )
    }

    private fun buttonTextFor(error: SiPastiException) =
        if (error is SiPastiException.SessionExpired) "Mulai ulang" else "Coba lagi"

    companion object {
        private val FIRST_SUGGESTIONS = listOf("Worth it gak?", "Ada yang lebih murah?", "Cocok buat aku?")
        private val COMPARE_SUGGESTIONS = listOf("Mending yang mana?", "Bedanya apa?", "Mana yang lebih worth it?")

        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as SiPastiApplication
                ChatViewModel(app.chatRepository, app.basketRepository, app.isKeyMissing)
            }
        }
    }
}
