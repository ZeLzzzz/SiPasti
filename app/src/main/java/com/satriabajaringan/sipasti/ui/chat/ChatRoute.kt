package com.satriabajaringan.sipasti.ui.chat

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel

/** Menyambungkan ChatViewModel ke ChatScreen. Tampilannya ada di ChatScreen.kt. */
@Composable
fun ChatRoute(
    closeText: String,
    onClose: () -> Unit,
    viewModel: ChatViewModel = viewModel(factory = ChatViewModel.Factory),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    // rememberSaveable: ketikan tetap ada saat layar diputar.
    var input by rememberSaveable { mutableStateOf("") }
    val context = LocalContext.current
    val focusManager = LocalFocusManager.current

    ChatScreen(
        state = state,
        input = input,
        closeText = closeText,
        actions = ChatActions(
            onInputChange = { input = it },
            onSend = {
                if (viewModel.send(input)) {
                    input = ""
                    focusManager.clearFocus() // keyboard tertutup, supaya jawabannya terlihat
                }
            },
            onSuggestionClick = { viewModel.send(it) },
            onRetry = viewModel::retry,
            onNewChat = viewModel::newChat,
            onClose = onClose,
            onOpenLink = context::openLink,
            onRemoveProduct = viewModel::removeProduct,
            onReloadProduct = viewModel::reloadProduct,
            onProductNameChange = viewModel::typeProductName,
            onDismissNotice = viewModel::dismissNotice,
        ),
    )
}

/** Membuka aplikasi toko kalau terpasang, atau browser. */
private fun Context.openLink(url: String) {
    try {
        startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
    } catch (e: ActivityNotFoundException) {
        Toast.makeText(this, "Tidak ada aplikasi untuk membuka link ini.", Toast.LENGTH_SHORT).show()
    }
}
