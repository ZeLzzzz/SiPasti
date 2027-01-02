package com.satriabajaringan.sipasti.ui.home

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider.AndroidViewModelFactory.Companion.APPLICATION_KEY
import androidx.lifecycle.viewModelScope
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.satriabajaringan.sipasti.SiPastiApplication
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.data.repository.WatchRepository
import com.satriabajaringan.sipasti.util.checkedTimeLabel
import com.satriabajaringan.sipasti.util.messageFor
import com.satriabajaringan.sipasti.util.millisUntilCheckTimeAges
import com.satriabajaringan.sipasti.util.timeText
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.collectLatest
import kotlinx.coroutines.flow.combine
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch

class HomeViewModel(
    private val chat: ChatRepository,
    basket: BasketRepository,
    private val watch: WatchRepository,
) : ViewModel() {
    private val clockTick = MutableStateFlow(System.currentTimeMillis())

    init {
        // Memperbarui label sekali saat pantauan melewati satu menit ("Dicek barusan" -> jam).
        viewModelScope.launch {
            watch.watches.collectLatest { list ->
                while (true) {
                    val now = System.currentTimeMillis()
                    clockTick.value = now
                    val nextDelay = list
                        .mapNotNull { it.lastCheckedAt?.let { iso -> millisUntilCheckTimeAges(iso, now) } }
                        .minOrNull()
                        ?: break
                    delay(nextDelay + 50L)
                }
            }
        }
    }

    private data class WatchOverlay(
        val watches: List<PriceWatch>,
        val checkingIds: Set<String>,
        val stoppingIds: Set<String>,
        val error: SiPastiException?,
    )

    private val watchOverlay = combine(
        watch.watches,
        watch.checkingIds,
        watch.stoppingIds,
        watch.lastError,
        ::WatchOverlay,
    )

    val uiState = combine(chat.history, basket.items, watchOverlay, clockTick, ::toUiState).stateIn(
        scope = viewModelScope,
        started = SharingStarted.WhileSubscribed(5_000),
        initialValue = toUiState(
            chat.history.value,
            basket.items.value,
            WatchOverlay(
                watches = watch.watches.value,
                checkingIds = watch.checkingIds.value,
                stoppingIds = watch.stoppingIds.value,
                error = watch.lastError.value,
            ),
            clockTick.value,
        ),
    )

    fun openChat(id: String) = chat.open(id)
    fun newChat() = chat.newChat()
    fun refreshWatches() = watch.refresh()
    fun checkWatch(id: String) = watch.checkNow(id)
    fun stopWatch(id: String) = watch.stop(id)
    fun dismissWatchError() = watch.dismissError()

    private fun toUiState(
        archive: ChatArchive,
        basket: List<BasketItem>,
        watchState: WatchOverlay,
        nowMillis: Long,
    ) = HomeUiState(
        watches = watchState.watches.map { item ->
            HomeWatch(
                watch = item,
                lastCheckedText = item.lastCheckedAt?.let { checkedTimeLabel(it, nowMillis) },
                isChecking = item.id in watchState.checkingIds,
                isStopping = item.id in watchState.stoppingIds,
            )
        },
        watchError = watchState.error?.let(::messageFor),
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
                HomeViewModel(app.chatRepository, app.basketRepository, app.watchRepository)
            }
        }
    }
}
