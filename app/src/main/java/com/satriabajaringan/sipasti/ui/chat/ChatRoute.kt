package com.satriabajaringan.sipasti.ui.chat

import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import android.widget.Toast
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.AnnotatedString
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.satriabajaringan.sipasti.data.model.MAX_COMMENT_LENGTH
import com.satriabajaringan.sipasti.util.openLink
import com.satriabajaringan.sipasti.util.openProduct
import com.satriabajaringan.sipasti.util.plainText

/** Menyambungkan ChatViewModel ke ChatScreen. Tampilannya ada di ChatScreen.kt. */
@Composable
fun ChatRoute(
    closeText: String,
    onClose: () -> Unit,
    isSharePanel: Boolean = false,
    onOpenInApp: () -> Unit = {},
    headerModifier: Modifier = Modifier,
    viewModel: ChatViewModel = viewModel(factory = ChatViewModel.Factory),
) {
    val state by viewModel.uiState.collectAsStateWithLifecycle()
    val handedOffDraft by viewModel.handedOffDraft.collectAsStateWithLifecycle()
    // rememberSaveable: ketikan tetap ada saat layar diputar.
    var input by rememberSaveable { mutableStateOf("") }
    var feedbackText by rememberSaveable(state.feedback.draftId) { mutableStateOf("") }
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
    val focusManager = LocalFocusManager.current
    val notificationPermissionLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.RequestPermission(),
    ) { _ ->
        // Kalau ditolak, pantauan tetap jalan tanpa notifikasi.
    }

    if (isSharePanel) {
        SideEffect { viewModel.rememberPanelInput(input) }
    } else {
        LaunchedEffect(handedOffDraft) {
            if (handedOffDraft != null) {
                input = viewModel.applyHandedOffDraft(input)
            }
        }
    }

    LaunchedEffect(state.askNotificationPermission) {
        if (state.askNotificationPermission) {
            viewModel.consumeNotificationPermissionRequest()
            if (
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
                PackageManager.PERMISSION_GRANTED
            ) {
                notificationPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            }
        }
    }

    ChatScreen(
        state = state,
        input = input,
        feedbackText = feedbackText,
        closeText = closeText,
        isSharePanel = isSharePanel,
        headerModifier = headerModifier,
        actions = ChatActions(
            onInputChange = {
                input = it
                if (isSharePanel) viewModel.rememberPanelInput(it)
            },
            onSend = {
                if (viewModel.send(input)) {
                    input = ""
                    if (isSharePanel) viewModel.rememberPanelInput("")
                    focusManager.clearFocus() // keyboard tertutup, supaya jawabannya terlihat
                }
            },
            onSuggestionClick = { viewModel.send(it) },
            onRetry = viewModel::retry,
            onNewChat = viewModel::newChat,
            onOpenInApp = onOpenInApp,
            onClose = onClose,
            onOpenLink = { url -> context.openLink(url) },
            onOpenProduct = context::openProduct,
            onRemoveProduct = viewModel::removeProduct,
            onReloadProduct = viewModel::reloadProduct,
            onProductNameChange = viewModel::typeProductName,
            onDismissNotice = viewModel::dismissNotice,
            onRate = viewModel::rate,
            onCopyAnswer = { answer ->
                clipboard.setText(AnnotatedString(plainText(answer)))
                context.toast("Jawaban disalin")
            },
            onShareAnswer = { answer -> context.shareText(plainText(answer)) },
            onPin = viewModel::setPinned,
            onRename = viewModel::rename,
            onDelete = {
                viewModel.deleteChat()
                context.toast("Chat dihapus")
            },
            onOpenFeedback = viewModel::openFeedback,
            onCloseFeedback = viewModel::closeFeedback,
            onFeedbackTextChange = { feedbackText = it.take(MAX_COMMENT_LENGTH) },
            onSendFeedback = { viewModel.sendFeedback(feedbackText) },
            onApproveProposal = viewModel::approveProposal,
            onRefuseProposal = viewModel::refuseProposal,
        ),
    )
}

private fun Context.shareText(text: String) {
    val intent = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    startActivity(Intent.createChooser(intent, "Bagikan jawaban"))
}

private fun Context.toast(text: String) = Toast.makeText(this, text, Toast.LENGTH_SHORT).show()
