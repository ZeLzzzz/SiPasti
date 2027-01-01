package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.MutableFloatState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.platform.LocalDensity
import com.satriabajaringan.sipasti.data.model.ChatMessage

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
 * Layar chat hanya memberi ruang keyboard (`imePadding`) saat kolom ketik chat sendiri yang fokus
 * di jendela aktif, atau sampai keyboard milik chat itu selesai turun sesudah fokus dilepas.
 * Keyboard milik dialog (Ubah, Ganti nama, Kirim masukan) terbuka saat kolom chat tidak fokus,
 * sehingga chat di belakang dialog tidak mengecil maupun bergeser.
 */
internal fun shouldApplyChatIme(
    isInputFocused: Boolean,
    isWindowFocused: Boolean,
    imeBottomPx: Int,
    wasApplyingIme: Boolean,
): Boolean = (isInputFocused && isWindowFocused) || (wasApplyingIme && imeBottomPx > 0)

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
 * Berhenti begitu user menggulung sendiri, sampai pertanyaan berikutnya. Juga menjaga letaknya saat keyboard terbuka.
 */
@Composable
internal fun ChatAutoScroll(
    listState: LazyListState,
    state: ChatUiState,
    follow: ScrollFollow,
    followKeyboard: Boolean,
    onUserDrag: () -> Unit,
) {
    val lastQuestion = state.messages.indexOfLast { it is ChatMessage.FromUser }
    val isDragged by listState.interactionSource.collectIsDraggedAsState()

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
    LaunchedEffect(listState, density, enabled) {
        if (!enabled) {
            shift.floatValue = 0f
            return@LaunchedEffect
        }
        var lastHeight = 0
        var lastKeyboard = 0
        var lastOffsets = emptyMap<Int, Int>()
        snapshotFlow {
            val info = listState.layoutInfo
            info.viewportSize.height to info.visibleItemsInfo.associate { it.index to it.offset }
        }.collect { (height, offsets) ->
            val keyboardHeight = keyboard.getBottom(density)
            if (lastHeight != 0 && height != lastHeight && (keyboardHeight > 0 || lastKeyboard > 0)) {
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
