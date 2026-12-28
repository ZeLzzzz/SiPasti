package com.satriabajaringan.sipasti.ui.home

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

/** Menyambungkan HomeViewModel ke HomeScreen. Tampilannya ada di HomeScreen.kt. */
@Composable
fun HomeRoute(
    onOpenChat: () -> Unit,
    onOpenSettings: () -> Unit,
    viewModel: HomeViewModel = viewModel(factory = HomeViewModel.Factory),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    HomeScreen(
        state = state,
        onAsk = onOpenChat,
        onOpenChat = { id ->
            viewModel.openChat(id)
            onOpenChat()
        },
        onOpenSettings = onOpenSettings,
    )
}
