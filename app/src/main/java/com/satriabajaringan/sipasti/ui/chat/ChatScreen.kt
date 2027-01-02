package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.ime
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalWindowInfo
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.ui.components.MessageBox
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.messageFor
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch

/** Layar chat, dipakai panel Share dan aplikasi. Bagian-bagiannya ada di file lain di folder ini. */
@Composable
fun ChatScreen(
    state: ChatUiState,
    input: String,
    actions: ChatActions,
    closeText: String = "Tutup",
    feedbackText: String = "",
    isSharePanel: Boolean = false,
    headerModifier: Modifier = Modifier,
) {
    var dialog by rememberSaveable { mutableStateOf<ChatDialog?>(null) }
    var isInputFocused by remember { mutableStateOf(false) }
    val isWindowFocused = LocalWindowInfo.current.isWindowFocused
    val focusManager = LocalFocusManager.current
    val ime = WindowInsets.ime
    val density = LocalDensity.current
    var wasApplyingIme by remember { mutableStateOf(false) }
    // Ruang keyboard hanya untuk kolom ketik chat, sampai keyboard-nya selesai turun.
    val isTyping = isInputFocused && isWindowFocused
    val applyIme = isTyping || wasApplyingIme

    LaunchedEffect(isWindowFocused, isInputFocused) {
        if (!isWindowFocused && isInputFocused) {
            focusManager.clearFocus(force = true)
        }
    }
    LaunchedEffect(isTyping, ime, density) {
        if (isTyping) {
            wasApplyingIme = true
        } else if (wasApplyingIme) {
            snapshotFlow { ime.getBottom(density) }.first { it == 0 }
            wasApplyingIme = false
        }
    }

    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
    ) { innerPadding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .consumeWindowInsets(innerPadding)
                // Hanya memberi ruang untuk keyboard milik kolom ketik chat, bukan dialog di atasnya.
                .then(if (applyIme) Modifier.imePadding() else Modifier),
        ) {
            // Keyboard terbuka di HP yang diputar: hanya cukup untuk obrolan dan kolom ketik.
            val isVeryShort = maxHeight < 300.dp
            // Kartu mengecil saat keyboard terbuka, supaya obrolan dan kolom ketik tetap terlihat.
            val basketHeight = ((maxHeight - 300.dp) / 2).coerceIn(88.dp, 240.dp)
            // Kalau tidak muat, obrolan dan kartunya didahulukan. "Chat baru" tetap ada di kepala chat.
            val isLargeFont = density.fontScale > 1.5f
            val choiceHeight = if (isLargeFont) 88.dp else 48.dp
            val noticeHeight = if (state.notice == null) 0.dp else 112.dp
            val hasRoomForChatChoice = maxHeight >= 300.dp + choiceHeight + noticeHeight

            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f)) {
                    MessageList(
                        state = state,
                        actions = actions,
                        topInset = if (isVeryShort) 16.dp else 76.dp,
                        followKeyboard = applyIme,
                        modifier = Modifier.fillMaxSize(),
                    )
                    if (!isVeryShort) {
                        FloatingChatHeader(
                            state = state,
                            actions = actions,
                            closeDescription = closeText,
                            isSharePanel = isSharePanel,
                            onOpenDialog = { dialog = it },
                            modifier = Modifier
                                .align(Alignment.TopCenter)
                                .then(headerModifier),
                        )
                    }
                }
                if (state.notice != null) {
                    MessageBox(
                        message = state.notice,
                        modifier = Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
                        buttonText = "Oke",
                        onClick = actions.onDismissNotice,
                    )
                }
                if (!isVeryShort) {
                    if (isSharePanel && state.canMoveBasketToNewChat && hasRoomForChatChoice) {
                        ChatChoice(
                            title = state.savedTitle,
                            maxLines = if (isLargeFont) 2 else 1,
                            onNewChat = actions.onNewChat,
                        )
                    }
                    BasketCards(state.basket, actions, Modifier.heightIn(max = basketHeight))
                    Suggestions(state.suggestions, enabled = state.canSend, onClick = actions.onSuggestionClick)
                }
                ChatInput(
                    text = input,
                    onTextChange = actions.onInputChange,
                    canSend = state.canSend && input.isNotBlank(),
                    onSend = actions.onSend,
                    onFocusChange = { isInputFocused = it },
                )
            }
        }
    }

    val closeDialog = { dialog = null }
    when (dialog) {
        ChatDialog.HELP -> HelpDialog(onDismiss = closeDialog)
        ChatDialog.RENAME -> RenameDialog(state.savedTitle, actions.onRename, onDismiss = closeDialog)
        ChatDialog.DELETE -> DeleteDialog(actions.onDelete, onDismiss = closeDialog)
        null -> Unit
    }
    if (state.feedback.isOpen) {
        FeedbackDialog(
            state = state.feedback,
            text = feedbackText,
            onTextChange = actions.onFeedbackTextChange,
            onSend = actions.onSendFeedback,
            onDismiss = actions.onCloseFeedback,
        )
    }
}

/** Di atas kartu yang baru di-Share: chat mana yang dilanjutkan, dan jalan keluarnya. */
@Composable
private fun ChatChoice(title: String, maxLines: Int, onNewChat: () -> Unit) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = "Lanjut di “$title”",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = maxLines,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        TextButton(onClick = onNewChat, modifier = Modifier.heightIn(min = 48.dp)) {
            Text("Chat baru")
        }
    }
}

/** Header mengambang ala Gemini mobile: tombol bulat kiri + judul tengah + pil aksi kanan. */
@Composable
private fun FloatingChatHeader(
    state: ChatUiState,
    actions: ChatActions,
    closeDescription: String,
    isSharePanel: Boolean,
    onOpenDialog: (ChatDialog) -> Unit,
    modifier: Modifier = Modifier,
) {
    val bg = MaterialTheme.colorScheme.background
    val title = state.customTitle ?: state.productName
    val lastAnswer = state.messages.filterIsInstance<ChatMessage.FromSiPasti>().lastOrNull()?.answer
    var menuOpen by remember { mutableStateOf(false) }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .background(
                Brush.verticalGradient(
                    0f to bg.copy(alpha = 0.94f),
                    0.65f to bg.copy(alpha = 0.72f),
                    1f to Color.Transparent,
                ),
            )
            .padding(horizontal = 16.dp, vertical = 10.dp),
    ) {
        Box(modifier = Modifier.fillMaxWidth()) {
            HeaderCircleButton(
                iconRes = R.drawable.ic_back,
                contentDescription = closeDescription,
                onClick = actions.onClose,
                modifier = Modifier.align(Alignment.CenterStart),
            )
            Column(
                modifier = Modifier
                    .align(Alignment.Center)
                    .padding(start = 56.dp, end = if (isSharePanel) 146.dp else 104.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = title ?: "SiPasti",
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = if (title != null) "SiPasti" else "Cek cocok sebelum beli",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Box(modifier = Modifier.align(Alignment.CenterEnd)) {
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.85f),
                    shadowElevation = 6.dp,
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        if (isSharePanel) {
                            Box(
                                modifier = Modifier
                                    .size(width = 46.dp, height = 42.dp)
                                    .clip(CircleShape)
                                    .clickable(role = Role.Button, onClick = actions.onOpenInApp),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    painter = painterResource(R.drawable.ic_expand),
                                    contentDescription = "Buka di aplikasi",
                                    modifier = Modifier.size(19.dp),
                                    tint = MaterialTheme.colorScheme.onSurface,
                                )
                            }
                        }
                        Box(
                            modifier = Modifier
                                .size(width = 46.dp, height = 42.dp)
                                .clip(CircleShape)
                                .clickable(role = Role.Button, onClick = actions.onNewChat),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_compose),
                                contentDescription = "Chat baru",
                                modifier = Modifier.size(19.dp),
                                tint = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Box(
                            modifier = Modifier
                                .size(width = 46.dp, height = 42.dp)
                                .clip(CircleShape)
                                .clickable(role = Role.Button) { menuOpen = true },
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_more_horiz),
                                contentDescription = "Menu chat",
                                modifier = Modifier.size(20.dp),
                                tint = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                    }
                }
                DropdownMenu(
                    expanded = menuOpen,
                    onDismissRequest = { menuOpen = false },
                    shape = MaterialTheme.shapes.large,
                    containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    shadowElevation = 8.dp,
                ) {
                    // Yang butuh isi obrolan tidak ditampilkan selama chat-nya masih kosong.
                    if (state.messages.isNotEmpty()) {
                        if (lastAnswer != null) {
                            ChatMenuItem(
                                label = "Bagikan",
                                iconRes = R.drawable.ic_share,
                                onClick = {
                                    menuOpen = false
                                    actions.onShareAnswer(lastAnswer)
                                },
                            )
                        }
                        ChatMenuItem(
                            label = if (state.isPinned) "Lepas sematan" else "Sematkan",
                            iconRes = R.drawable.ic_pin,
                            onClick = {
                                menuOpen = false
                                actions.onPin(!state.isPinned)
                            },
                        )
                        ChatMenuItem(
                            label = "Ganti nama",
                            iconRes = R.drawable.ic_edit,
                            onClick = {
                                menuOpen = false
                                onOpenDialog(ChatDialog.RENAME)
                            },
                        )
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
                    }
                    ChatMenuItem(
                        label = "Cara pakai",
                        iconRes = R.drawable.ic_help,
                        onClick = {
                            menuOpen = false
                            onOpenDialog(ChatDialog.HELP)
                        },
                    )
                    ChatMenuItem(
                        label = "Kirim masukan",
                        iconRes = R.drawable.ic_chat_bubble,
                        onClick = {
                            menuOpen = false
                            actions.onOpenFeedback()
                        },
                    )
                    if (state.messages.isNotEmpty()) {
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f))
                        ChatMenuItem(
                            label = "Hapus chat",
                            iconRes = R.drawable.ic_trash,
                            tint = MaterialTheme.colorScheme.error,
                            onClick = {
                                menuOpen = false
                                onOpenDialog(ChatDialog.DELETE)
                            },
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun ChatMenuItem(
    label: String,
    iconRes: Int,
    tint: Color = MaterialTheme.colorScheme.onSurface,
    onClick: () -> Unit,
) {
    DropdownMenuItem(
        text = { Text(label, style = MaterialTheme.typography.bodyMedium, color = tint) },
        leadingIcon = {
            Icon(
                painter = painterResource(iconRes),
                contentDescription = null,
                modifier = Modifier.size(19.dp),
                tint = tint,
            )
        },
        onClick = onClick,
    )
}

@Composable
private fun HeaderCircleButton(
    iconRes: Int,
    contentDescription: String,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Box(
        modifier = modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier.size(42.dp),
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.85f),
            shadowElevation = 6.dp,
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    painter = painterResource(iconRes),
                    contentDescription = contentDescription,
                    modifier = Modifier.size(20.dp),
                    tint = MaterialTheme.colorScheme.onSurface,
                )
            }
        }
    }
}

internal val SCROLL_DOWN_MIN_HIDDEN = 200.dp

/**
 * Menentukan apakah tombol "Ke pesan terbaru" perlu tampil.
 * Dihitung dari sisa tinggi item isi terakhir (sebelum penanda `chat-bottom`) di bawah viewport,
 * supaya tidak menutupi tombol kartu saat yang tertinggal hanya baris aksi dan catatan kaki,
 * dan tidak bergantung jumlah pesan sebelumnya.
 */
internal fun shouldShowScrollDown(
    canScrollForward: Boolean,
    totalItemsCount: Int,
    lastVisibleIndex: Int,
    lastVisibleEndOffset: Int,
    viewportEndOffset: Int,
    minHiddenPx: Int,
): Boolean {
    if (!canScrollForward || totalItemsCount <= 1 || lastVisibleIndex < 0) return false
    val lastIndex = totalItemsCount - 1
    if (lastVisibleIndex >= lastIndex) return false
    val lastContentIndex = lastIndex - 1
    if (lastVisibleIndex < lastContentIndex) return true
    return (lastVisibleEndOffset - viewportEndOffset) > minHiddenPx
}

/** Isi obrolan, dari yang paling lama, plus tombol cepat ke bawah. */
@Composable
private fun MessageList(
    state: ChatUiState,
    actions: ChatActions,
    topInset: androidx.compose.ui.unit.Dp,
    followKeyboard: Boolean,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val lastQuestion = state.messages.indexOfLast { it is ChatMessage.FromUser }
    var follow by remember(lastQuestion) { mutableStateOf(ScrollFollow.QUESTION) }
    val proposalButtons = remember { ProposalButtons() }
    val density = LocalDensity.current
    val minHiddenPx = with(density) { SCROLL_DOWN_MIN_HIDDEN.roundToPx() }
    val showScrollDown by remember(minHiddenPx) {
        derivedStateOf {
            val layoutInfo = listState.layoutInfo
            val lastVisible = layoutInfo.visibleItemsInfo.lastOrNull()
            shouldShowScrollDown(
                canScrollForward = listState.canScrollForward,
                totalItemsCount = layoutInfo.totalItemsCount,
                lastVisibleIndex = lastVisible?.index ?: -1,
                lastVisibleEndOffset = lastVisible?.let { it.offset + it.size } ?: 0,
                viewportEndOffset = layoutInfo.viewportEndOffset,
                minHiddenPx = minHiddenPx,
            )
        }
    }
    ChatAutoScroll(
        listState = listState,
        state = state,
        follow = follow,
        followKeyboard = followKeyboard,
        proposalButtons = proposalButtons,
        onUserDrag = { follow = ScrollFollow.MANUAL },
    )

    Box(modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = listState,
            contentPadding = PaddingValues(top = topInset, bottom = 8.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            itemsIndexed(state.messages) { index, message ->
                Box(
                    Modifier
                        .animateItem()
                        .padding(horizontal = 20.dp),
                ) {
                    when (message) {
                        is ChatMessage.FromUser -> QuestionView(message)
                        is ChatMessage.FromSiPasti -> {
                            val attachButtons = index == state.messages.lastIndex && message.hasWaitingProposal()
                            AnswerView(
                                answer = message,
                                onOpenLink = actions.onOpenLink,
                                onOpenProduct = actions.onOpenProduct,
                                proposalAction = message.proposal?.let { state.proposalActions[it.id] },
                                nowMillis = state.nowMillis,
                                proposalButtonsModifier = if (attachButtons) proposalButtons.modifier else Modifier,
                                onApproveProposal = { targetPriceIdr, days ->
                                    actions.onApproveProposal(index, targetPriceIdr, days)
                                },
                                onRefuseProposal = { actions.onRefuseProposal(index) },
                                onCopy = { actions.onCopyAnswer(message.answer) },
                                onShare = { actions.onShareAnswer(message.answer) },
                                onRate = { actions.onRate(index, it) },
                            )
                        }
                    }
                }
            }
            if (state.messages.isEmpty()) {
                item {
                    Box(Modifier.padding(horizontal = 20.dp)) { EmptyChatGreeting() }
                }
            }
            if (state.isWorking) {
                item {
                    Box(Modifier.padding(horizontal = 20.dp)) {
                        WorkingView(state.steps, state.writing, actions.onOpenLink)
                    }
                }
            }
            if (state.error != null) {
                item {
                    Box(Modifier.padding(horizontal = 20.dp)) {
                        MessageBox(
                            message = state.error.message,
                            isError = true,
                            buttonText = state.error.buttonText,
                            onClick = actions.onRetry,
                        )
                    }
                }
            }
            if (state.isKeyMissing && state.error == null) {
                item {
                    Box(Modifier.padding(horizontal = 20.dp)) {
                        MessageBox(messageFor(SiPastiException.MissingKey()), isError = true)
                    }
                }
            }
            // Penanda paling bawah: animateScrollToItem ke sini selalu sampai ujung jawaban terakhir.
            item(key = "chat-bottom") {
                Spacer(Modifier.height(0.dp))
            }
        }

        val bg = MaterialTheme.colorScheme.background
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(24.dp)
                .background(Brush.verticalGradient(listOf(Color.Transparent, bg))),
        )

        AnimatedVisibility(
            visible = showScrollDown,
            enter = fadeIn() + scaleIn(initialScale = 0.85f),
            exit = fadeOut() + scaleOut(targetScale = 0.85f),
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .padding(bottom = 8.dp),
        ) {
            Box(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .clickable(role = Role.Button) {
                        follow = ScrollFollow.BOTTOM
                        scope.launch {
                            val lastIndex = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
                            listState.animateScrollToItem(lastIndex)
                            if (listState.canScrollForward) {
                                listState.scrollToItem(lastIndex)
                            }
                        }
                    },
                contentAlignment = Alignment.Center,
            ) {
                Surface(
                    modifier = Modifier.size(38.dp),
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    contentColor = MaterialTheme.colorScheme.onSurface,
                    shadowElevation = 6.dp,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            painter = painterResource(R.drawable.ic_chevron_down),
                            contentDescription = "Ke pesan terbaru",
                            modifier = Modifier.size(18.dp),
                            tint = MaterialTheme.colorScheme.primary,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun EmptyChatGreeting() {
    Row(
        modifier = Modifier.padding(end = 24.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.Bottom,
    ) {
        Image(
            painter = painterResource(R.drawable.ic_sipasti_logo),
            contentDescription = null,
            modifier = Modifier.size(32.dp),
        )
        Surface(
            color = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            shape = SiPastiBubbleShape,
            shadowElevation = 4.dp,
        ) {
            Text(
                text = "Share barang dari Shopee atau Tokopedia, terus tanya apa aja. " +
                    "Bisa sampai tiga barang sekaligus kalau mau dibandingin.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp),
            )
        }
    }
}

@Preview
@Composable
private fun ChatScreenEmptyPreview() {
    SiPastiTheme { ChatScreen(ChatUiState(), input = "", actions = ChatActions()) }
}

@Preview(fontScale = 2f)
@Composable
private fun ChatScreenEmptyLargeFontPreview() {
    SiPastiTheme { ChatScreen(ChatUiState(), input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenLoadingCardPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatLoadingCard, input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenTwoCardsPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatTwoCards, input = "mending mana?", actions = ChatActions()) }
}

@Preview(widthDp = 320)
@Composable
private fun ChatScreenChatChoicePreview() {
    SiPastiTheme { ChatScreen(SampleData.chatWithNewCard, input = "", actions = ChatActions(), isSharePanel = true) }
}

@Preview(widthDp = 320, fontScale = 2f)
@Composable
private fun ChatScreenChatChoiceLargeFontPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatWithNewCard, input = "", actions = ChatActions(), isSharePanel = true) }
}

@Preview
@Composable
private fun ChatScreenWorkingPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatWorking, input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenStreamingPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatStreaming, input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenAnswerPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatAnswer, input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenErrorPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatError, input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenKeyMissingPreview() {
    SiPastiTheme { ChatScreen(ChatUiState(isKeyMissing = true), input = "", actions = ChatActions()) }
}

@Preview
@Composable
private fun ChatScreenProposalPreview() {
    SiPastiTheme { ChatScreen(SampleData.chatProposal, input = "", actions = ChatActions()) }
}
