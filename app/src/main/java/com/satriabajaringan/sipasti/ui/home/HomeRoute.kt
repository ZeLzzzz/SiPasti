package com.satriabajaringan.sipasti.ui.home

import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.satriabajaringan.sipasti.util.openProduct

/** Menyambungkan HomeViewModel ke HomeScreen. Tampilannya ada di HomeScreen.kt. */
@Composable
fun HomeRoute(
    onOpenChat: () -> Unit,
    onOpenSettings: () -> Unit,
    viewModel: HomeViewModel = viewModel(factory = HomeViewModel.Factory),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val context = LocalContext.current

    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) {
        viewModel.refreshWatches()
    }

    HomeScreen(
        state = state,
        onAsk = onOpenChat,
        onOpenChat = { id ->
            viewModel.openChat(id)
            onOpenChat()
        },
        onNewChat = {
            viewModel.newChat()
            onOpenChat()
        },
        onOpenSettings = onOpenSettings,
        onOpenWatchProduct = context::openProduct,
        onCheckWatch = viewModel::checkWatch,
        onStopWatch = viewModel::stopWatch,
        onDismissWatchError = viewModel::dismissWatchError,
    )
}
