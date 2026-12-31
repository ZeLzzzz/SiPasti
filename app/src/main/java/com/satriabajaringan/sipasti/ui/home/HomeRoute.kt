package com.satriabajaringan.sipasti.ui.home

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalContext
import androidx.core.net.toUri
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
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
        onOpenSettings = onOpenSettings,
        onOpenWatchLink = context::openLink,
        onCheckWatch = viewModel::checkWatch,
        onStopWatch = viewModel::stopWatch,
        onDismissWatchError = viewModel::dismissWatchError,
    )
}

private fun Context.openLink(url: String) {
    try {
        startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "Tidak ada aplikasi untuk membuka link ini.", Toast.LENGTH_SHORT).show()
    }
}
