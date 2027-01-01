package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.relocation.BringIntoViewRequester
import androidx.compose.foundation.relocation.bringIntoViewRequester
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableFloatState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ProposalState

private val PROPOSAL_BUTTONS_SPACE_BELOW = 64.dp

/** Baris tombol di kartu pengajuan yang masih menunggu, supaya chat bisa digulung sampai tombolnya kelihatan. */
@OptIn(ExperimentalFoundationApi::class)
internal class ProposalButtons {
    private val requester = BringIntoViewRequester()
    private var size = IntSize.Zero
    val modifier: Modifier = Modifier.bringIntoViewRequester(requester).onSizeChanged { size = it }

    /** Menyisakan [spaceBelow] px di bawah tombol, untuk panah "Ke pesan terbaru". */
    suspend fun bringIntoView(spaceBelow: Float) {
        if (size.width <= 0 || size.height <= 0) return
        requester.bringIntoView(Rect(0f, 0f, size.width.toFloat(), size.height + spaceBelow))
    }
}

/** true bila pesan ini adalah jawaban dengan pengajuan pantauan yang masih menunggu persetujuan. */
internal fun ChatMessage.hasWaitingProposal(): Boolean =
    this is ChatMessage.FromSiPasti &&
        proposal?.type == "price_watch" &&
        proposalState == ProposalState.WAITING

/** Mode gulungan otomatis di daftar pesan chat. */
internal enum class ScrollFollow {
    /** Menjaga pertanyaan terakhir di atas layar, supaya jawaban terbaca dari awal. */
    QUESTION,

    /** Mengikuti ujung paling bawah daftar, sesudah user menekan "Ke pesan terbaru". */
    BOTTOM,

    /** User menggulung sendiri. */
    MANUAL,
}

/** Hasil hitungan gulungan untuk mengimbangi perubahan tinggi viewport saat keyboard chat naik/turun. */
internal data class KeyboardResizeScroll(
    /** Piksel yang masih perlu dikirim ke `dispatchRawDelta` (> 0 ke bawah, < 0 ke atas). */
    val delta: Float,
    /** Sisa geseran sebelum `dispatchRawDelta` diterapkan (sudah dikurangi tarikan otomatis LazyColumn). */
    val baseShift: Float,
)

/**
 * Seberapa banyak `LazyColumn` sudah menarik daftar ke atas (konten turun, offset bertambah) saat
 * tinggi viewport membesar di ujung bawah daftar, diukur dari item yang sama sebelum dan sesudah resize.
 */
internal fun measuredAutoPullBack(
    previousOffsets: Map<Int, Int>,
    currentOffsets: Map<Int, Int>,
): Int {
    val shared = previousOffsets.keys.firstOrNull { it in currentOffsets } ?: return 0
    return (currentOffsets.getValue(shared) - previousOffsets.getValue(shared)).coerceAtLeast(0)
}

/**
 * Menghitung berapa piksel yang perlu digulung saat tinggi viewport berubah karena keyboard chat.
 * Saat viewport membesar (keyboard turun), `LazyColumn` di ujung bawah daftar sudah otomatis menarik
 * konten kembali sebanyak `autoPulledBack`; nilai itu dikurangkan dulu supaya tidak menggulung balik dua kali.
 */
internal fun keyboardResizeScroll(
    lastHeight: Int,
    height: Int,
    shift: Float,
    autoPulledBack: Int,
): KeyboardResizeScroll {
    if (lastHeight <= 0 || height == lastHeight) {
        return KeyboardResizeScroll(delta = 0f, baseShift = shift)
    }
    if (height < lastHeight) {
        return KeyboardResizeScroll(delta = (lastHeight - height).toFloat(), baseShift = shift)
    }
    val gained = (height - lastHeight).toFloat()
    val pulled = autoPulledBack.coerceAtLeast(0).toFloat()
    val remainingShift = (shift - pulled).coerceAtLeast(0f)
    val remainingGain = (gained - pulled).coerceAtLeast(0f)
    val undo = minOf(remainingGain, remainingShift)
    return KeyboardResizeScroll(delta = -undo, baseShift = remainingShift)
}

/**
 * Menggulung daftar supaya pertanyaan terakhir naik ke atas dan jawabannya terbaca dari awal,
 * atau mengikuti ujung bawah sesudah user menekan "Ke pesan terbaru".
 * Bila jawaban terakhir membawa pengajuan pantauan yang masih menunggu, gulung secukupnya
 * sampai baris tombolnya terlihat di atas panah "Ke pesan terbaru".
 * Berhenti begitu user menggulung sendiri, sampai pertanyaan berikutnya. Juga menjaga letaknya saat keyboard terbuka.
 */
@Composable
internal fun ChatAutoScroll(
    listState: LazyListState,
    state: ChatUiState,
    follow: ScrollFollow,
    followKeyboard: Boolean,
    proposalButtons: ProposalButtons,
    onUserDrag: () -> Unit,
) {
    val lastQuestion = state.messages.indexOfLast { it is ChatMessage.FromUser }
    val isDragged by listState.interactionSource.collectIsDraggedAsState()
    val density = LocalDensity.current

    // Seberapa jauh daftarnya sudah digeser karena keyboard chat terbuka.
    val keyboardShift = remember { mutableFloatStateOf(0f) }

    LaunchedEffect(isDragged) {
        if (isDragged) {
            keyboardShift.floatValue = 0f
            onUserDrag()
        }
    }
    LaunchedEffect(lastQuestion, state.messages.size, state.steps, state.writing, state.error) {
        when (follow) {
            ScrollFollow.QUESTION -> if (lastQuestion >= 0) {
                listState.scrollToItem(lastQuestion)
                keyboardShift.floatValue = 0f
                if (state.messages.lastOrNull()?.hasWaitingProposal() == true) {
                    // Tunggu satu frame supaya scrollToItem(lastQuestion) selesai layout dulu sebelum mengecek visibilitas.
                    withFrameNanos {}
                    val answerIndex = state.messages.lastIndex
                    if (listState.layoutInfo.visibleItemsInfo.none { it.index == answerIndex }) {
                        listState.scrollToItem(answerIndex)
                        withFrameNanos {}
                    }
                    proposalButtons.bringIntoView(with(density) { PROPOSAL_BUTTONS_SPACE_BELOW.toPx() })
                }
            }
            ScrollFollow.BOTTOM -> {
                val lastIndex = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
                listState.scrollToItem(lastIndex)
                keyboardShift.floatValue = 0f
            }
            ScrollFollow.MANUAL -> Unit
        }
    }
    KeepBottomAboveKeyboard(listState, keyboardShift, enabled = followKeyboard)
}

/** Saat keyboard chat terbuka, yang tadinya di atas kolom ketik tetap di sana. Saat ditutup, kembali seperti semula. */
@Composable
private fun KeepBottomAboveKeyboard(
    listState: LazyListState,
    shift: MutableFloatState,
    enabled: Boolean,
) {
    val keyboard = WindowInsets.ime
    val density = LocalDensity.current
    val followKeyboard by rememberUpdatedState(enabled)
    LaunchedEffect(listState, density) {
        var lastHeight = 0
        var lastKeyboard = 0
        var lastOffsets = emptyMap<Int, Int>()
        snapshotFlow {
            val info = listState.layoutInfo
            info.viewportSize.height to info.visibleItemsInfo.associate { it.index to it.offset }
        }.collect { (height, offsets) ->
            val keyboardHeight = keyboard.getBottom(density)
            val shrinkingForChatKeyboard = height < lastHeight && followKeyboard && (keyboardHeight > 0 || lastKeyboard > 0)
            val growingWithShift = height > lastHeight && shift.floatValue > 0f
            if (lastHeight != 0 && (shrinkingForChatKeyboard || growingWithShift)) {
                val autoPulledBack = if (height > lastHeight) {
                    measuredAutoPullBack(lastOffsets, offsets)
                } else {
                    0
                }
                val step = keyboardResizeScroll(
                    lastHeight = lastHeight,
                    height = height,
                    shift = shift.floatValue,
                    autoPulledBack = autoPulledBack,
                )
                val consumed = if (step.delta != 0f) listState.dispatchRawDelta(step.delta) else 0f
                shift.floatValue = (step.baseShift + consumed).coerceAtLeast(0f)
                lastOffsets = listState.layoutInfo.visibleItemsInfo.associate { it.index to it.offset }
            } else {
                lastOffsets = offsets
            }
            lastHeight = height
            lastKeyboard = keyboardHeight
        }
    }
}
