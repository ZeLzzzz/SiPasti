package com.satriabajaringan.sipasti.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.satriabajaringan.sipasti.SiPastiApplication
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.util.timeText
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn

class HomeViewModel(
    private val chat: ChatRepository,
    basket: BasketRepository,
) : ViewModel() {
    val uiState = combine(chat.history, basket.items, ::toUiState).stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = toUiState(chat.history.value, basket.items.value),
    )

    fun openChat(id: String) = chat.open(id)

    private fun toUiState(archive: ChatArchive, basket: List<BasketItem>) = HomeUiState(
        chats = archive.chats
            .sortedByDescending { it.isPinned } // selain itu urutannya tetap
            .map { HomeChat(it.id, it.title, timeText(it.lastUsedAt), it.isPinned) },
        hasOpenChat = archive.currentId != null,
        waitingProducts = basket.size,
    )

    companion object {
        val Factory = viewModelFactory {
            initializer {
                val app = this[APPLICATION_KEY] as SiPastiApplication
                HomeViewModel(app.chatRepository, app.basketRepository)
            }
        }
    }
}
