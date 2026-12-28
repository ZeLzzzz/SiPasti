package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.ui.components.MessageBox
import com.satriabajaringan.sipasti.ui.components.TopBar
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.util.messageFor

/** Layar chat, dipakai panel Share dan aplikasi. Bagian-bagiannya ada di file lain di folder ini. */
@Composable
fun ChatScreen(
    state: ChatUiState,
    input: String,
    actions: ChatActions,
    closeText: String = "Tutup",
) {
    Scaffold { innerPadding ->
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
                if (!isVeryShort) {
                    TopBar(
                        title = "SiPasti",
                        subtitle = state.productName ?: "Cek cocok sebelum beli",
                        leftButton = closeText,
                        onLeftClick = actions.onClose,
                        rightButton = if (state.messages.isEmpty()) null else "Chat baru",
                        onRightClick = actions.onNewChat,
                    )
                }
                MessageList(state, actions, Modifier.weight(1f))
                if (state.notice != null) {
                    MessageBox(
                        message = state.notice,
                        modifier = Modifier.padding(horizontal = 16.dp),
                        buttonText = "Oke",
                        onClick = actions.onDismissNotice,
                    )
                }
                if (!isVeryShort) {
                    BasketCards(state.basket, actions, Modifier.heightIn(max = basketHeight))
                    Suggestions(state.suggestions, enabled = state.canSend, onClick = actions.onSuggestionClick)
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

/** Isi obrolan, dari yang paling lama. */
@Composable
private fun MessageList(state: ChatUiState, actions: ChatActions, modifier: Modifier = Modifier) {
    val listState = rememberLazyListState()
    ChatAutoScroll(listState, state)

    LazyColumn(
        modifier = modifier,
        state = listState,
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        items(state.messages) { message ->
            when (message) {
                is ChatMessage.FromUser -> QuestionView(message)
                is ChatMessage.FromSiPasti -> AnswerView(message, actions.onOpenLink)
            }
        }
        if (state.messages.isEmpty()) {
            item {
                Text(
                    "Share barang dari Tokopedia atau Shopee, terus tanya apa aja. " +
                        "Bisa sampai tiga barang sekaligus kalau mau dibandingin.",
                )
            }
        }
        if (state.isWorking) {
            item { WorkingView(state.steps, state.writing, actions.onOpenLink) }
        }
        if (state.error != null) {
            item {
                MessageBox(
                    message = state.error.message,
                    isError = true,
                    buttonText = state.error.buttonText,
                    onClick = actions.onRetry,
                )
            }
        }
        if (state.isKeyMissing && state.error == null) {
            item { MessageBox(messageFor(SiPastiException.MissingKey()), isError = true) }
        }
    }
}

@Preview
@Composable
private fun ChatScreenEmptyPreview() {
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
