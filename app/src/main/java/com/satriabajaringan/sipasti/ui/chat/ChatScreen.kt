package com.satriabajaringan.sipasti.ui.chat

import android.content.Intent
import android.widget.Toast
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.BorderStroke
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
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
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
import kotlinx.coroutines.launch

/** Layar chat, dipakai panel Share dan aplikasi. Bagian-bagiannya ada di file lain di folder ini. */
@Composable
fun ChatScreen(
    state: ChatUiState,
    input: String,
    actions: ChatActions,
    closeText: String = "Tutup",
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
    ) { innerPadding ->
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .consumeWindowInsets(innerPadding)
                .imePadding(), // naik saat keyboard terbuka
        ) {
            // Keyboard terbuka di HP yang diputar: hanya cukup untuk obrolan dan kolom ketik.
            val isVeryShort = maxHeight < 300.dp
            // Kartu mengecil saat keyboard terbuka, supaya obrolan dan kolom ketik tetap terlihat.
            val basketHeight = ((maxHeight - 300.dp) / 2).coerceIn(88.dp, 240.dp)

            Column(Modifier.fillMaxSize()) {
                Box(Modifier.weight(1f)) {
                    MessageList(
                        state = state,
                        actions = actions,
                        showSuggestions = !isVeryShort,
                        topInset = if (isVeryShort) 16.dp else 76.dp,
                        modifier = Modifier.fillMaxSize(),
                    )
                    if (!isVeryShort) {
                        val lastAnswer = state.messages
                            .filterIsInstance<ChatMessage.FromSiPasti>()
                            .lastOrNull()
                            ?.answer
                        FloatingChatHeader(
                            title = state.productName ?: "SiPasti",
                            subtitle = if (state.productName != null) "SiPasti" else "Cek cocok sebelum beli",
                            closeDescription = closeText,
                            showMenu = state.messages.isNotEmpty(),
                            lastAnswer = lastAnswer,
                            onClose = actions.onClose,
                            onNewChat = actions.onNewChat,
                            modifier = Modifier.align(Alignment.TopCenter),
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
                    BasketCards(state.basket, actions, Modifier.heightIn(max = basketHeight))
                }
                ChatInput(
                    text = input,
                    onTextChange = actions.onInputChange,
                    canSend = state.canSend && input.isNotBlank(),
                    onSend = actions.onSend,
                )
            }
        }
    }
}

/** Header mengambang semi-transparan dengan tombol bulat kembali & menu aksi chat. */
@Composable
private fun FloatingChatHeader(
    title: String,
    subtitle: String,
    closeDescription: String,
    showMenu: Boolean,
    lastAnswer: String?,
    onClose: () -> Unit,
    onNewChat: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val bg = MaterialTheme.colorScheme.background
    val context = LocalContext.current
    val clipboard = LocalClipboardManager.current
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
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            HeaderCircleButton(
                iconRes = R.drawable.ic_back,
                contentDescription = closeDescription,
                onClick = onClose,
            )
            Column(
                modifier = Modifier.weight(1f),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = title,
                    style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.Bold),
                    color = MaterialTheme.colorScheme.onSurface,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = subtitle,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            if (showMenu) {
                Box {
                    HeaderCircleButton(
                        iconRes = R.drawable.ic_more_horiz,
                        contentDescription = "Menu chat",
                        onClick = { menuOpen = true },
                    )
                    DropdownMenu(
                        expanded = menuOpen,
                        onDismissRequest = { menuOpen = false },
                        shape = MaterialTheme.shapes.medium,
                        containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    ) {
                        DropdownMenuItem(
                            text = { Text("Chat baru", style = MaterialTheme.typography.bodyMedium) },
                            leadingIcon = {
                                Icon(
                                    painter = painterResource(R.drawable.ic_plus),
                                    contentDescription = null,
                                    modifier = Modifier.size(18.dp),
                                    tint = MaterialTheme.colorScheme.onSurface,
                                )
                            },
                            onClick = {
                                menuOpen = false
                                onNewChat()
                            },
                        )
                        if (lastAnswer != null) {
                            DropdownMenuItem(
                                text = { Text("Salin jawaban terakhir", style = MaterialTheme.typography.bodyMedium) },
                                leadingIcon = {
                                    Icon(
                                        painter = painterResource(R.drawable.ic_copy),
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                        tint = MaterialTheme.colorScheme.onSurface,
                                    )
                                },
                                onClick = {
                                    menuOpen = false
                                    clipboard.setText(AnnotatedString(lastAnswer))
                                    Toast.makeText(context, "Jawaban disalin", Toast.LENGTH_SHORT).show()
                                },
                            )
                            DropdownMenuItem(
                                text = { Text("Bagikan jawaban terakhir", style = MaterialTheme.typography.bodyMedium) },
                                leadingIcon = {
                                    Icon(
                                        painter = painterResource(R.drawable.ic_share),
                                        contentDescription = null,
                                        modifier = Modifier.size(18.dp),
                                        tint = MaterialTheme.colorScheme.onSurface,
                                    )
                                },
                                onClick = {
                                    menuOpen = false
                                    val intent = Intent(Intent.ACTION_SEND).apply {
                                        type = "text/plain"
                                        putExtra(Intent.EXTRA_TEXT, lastAnswer)
                                    }
                                    context.startActivity(Intent.createChooser(intent, "Bagikan jawaban"))
                                },
                            )
                        }
                    }
                }
            } else {
                Spacer(Modifier.size(48.dp))
            }
        }
    }
}

@Composable
private fun HeaderCircleButton(
    iconRes: Int,
    contentDescription: String,
    onClick: () -> Unit,
) {
    Box(
        modifier = Modifier
            .size(48.dp)
            .clip(CircleShape)
            .clickable(role = Role.Button, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            modifier = Modifier.size(42.dp),
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.82f),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f)),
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

/** Isi obrolan, dari yang paling lama, plus chip saran di akhir dan tombol cepat ke bawah. */
@Composable
private fun MessageList(
    state: ChatUiState,
    actions: ChatActions,
    showSuggestions: Boolean,
    topInset: androidx.compose.ui.unit.Dp,
    modifier: Modifier = Modifier,
) {
    val listState = rememberLazyListState()
    val scope = rememberCoroutineScope()
    val showScrollDown by remember { derivedStateOf { listState.canScrollForward } }
    ChatAutoScroll(listState, state)

    Box(modifier = modifier) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            state = listState,
            contentPadding = PaddingValues(top = topInset, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            items(state.messages) { message ->
                Box(
                    Modifier
                        .animateItem()
                        .padding(horizontal = 20.dp),
                ) {
                    when (message) {
                        is ChatMessage.FromUser -> QuestionView(message)
                        is ChatMessage.FromSiPasti -> AnswerView(message, actions.onOpenLink)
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
            if (showSuggestions && state.suggestions.isNotEmpty()) {
                item(key = "suggestions") {
                    Suggestions(
                        suggestions = state.suggestions,
                        enabled = state.canSend,
                        onClick = actions.onSuggestionClick,
                    )
                }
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
                .align(Alignment.BottomEnd)
                .padding(end = 20.dp, bottom = 12.dp),
        ) {
            Surface(
                modifier = Modifier
                    .size(48.dp)
                    .clip(CircleShape)
                    .clickable(role = Role.Button) {
                        val lastIndex = (listState.layoutInfo.totalItemsCount - 1).coerceAtLeast(0)
                        scope.launch { listState.animateScrollToItem(lastIndex) }
                    },
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                contentColor = MaterialTheme.colorScheme.onSurface,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                shadowElevation = 4.dp,
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(
                        painter = painterResource(R.drawable.ic_chevron_down),
                        contentDescription = "Ke pesan terbaru",
                        modifier = Modifier.size(20.dp),
                        tint = MaterialTheme.colorScheme.primary,
                    )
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
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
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
