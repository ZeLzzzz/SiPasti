package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import com.satriabajaringan.sipasti.data.model.ChatMessage

/**
 * Menggulung daftar supaya pertanyaan terakhir naik ke atas dan jawabannya terbaca dari awal.
 * Berhenti begitu user menggulung sendiri, sampai pertanyaan berikutnya.
 */
@Composable
fun ChatAutoScroll(listState: LazyListState, state: ChatUiState) {
    val lastQuestion = state.messages.indexOfLast { it is ChatMessage.FromUser }
    val isDragged by listState.interactionSource.collectIsDraggedAsState()
    var isFollowing by remember(lastQuestion) { mutableStateOf(true) }

    LaunchedEffect(isDragged) {
        if (isDragged) isFollowing = false
    }
    LaunchedEffect(lastQuestion, state.messages.size, state.steps, state.writing, state.error) {
        if (isFollowing && lastQuestion >= 0) listState.scrollToItem(lastQuestion)
    }
}
