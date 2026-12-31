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
    onUserDrag: () -> Unit,
) {
    val lastQuestion = state.messages.indexOfLast { it is ChatMessage.FromUser }
    val isDragged by listState.interactionSource.collectIsDraggedAsState()

    // Seberapa jauh daftarnya sudah digeser karena keyboard terbuka.
    val keyboardShift = remember { mutableFloatStateOf(0f) }

    LaunchedEffect(isDragged) {
        if (isDragged) onUserDrag()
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
    KeepBottomAboveKeyboard(listState, keyboardShift)
}

/** Saat keyboard terbuka, yang tadinya di atas kolom ketik tetap di sana. Saat ditutup, kembali seperti semula. */
@Composable
private fun KeepBottomAboveKeyboard(listState: LazyListState, shift: MutableFloatState) {
    val keyboard = WindowInsets.ime
    val density = LocalDensity.current
    LaunchedEffect(listState, density) {
        var lastHeight = 0
        var lastKeyboard = 0
        snapshotFlow { listState.layoutInfo.viewportSize.height }.collect { height ->
            val keyboardHeight = keyboard.getBottom(density)
            if (lastHeight != 0 && (keyboardHeight > 0 || lastKeyboard > 0)) {
                val lost = (lastHeight - height).toFloat()
                shift.floatValue += listState.dispatchRawDelta(lost.coerceAtLeast(-shift.floatValue))
            }
            lastHeight = height
            lastKeyboard = keyboardHeight
        }
    }
}
