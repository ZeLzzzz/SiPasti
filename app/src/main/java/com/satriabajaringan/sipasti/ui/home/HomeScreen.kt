package com.satriabajaringan.sipasti.ui.home

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.Button
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.components.TopBar
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

@Composable
fun HomeScreen(
    state: HomeUiState,
    onAsk: () -> Unit,
    onOpenChat: (id: String) -> Unit,
    onOpenSettings: () -> Unit,
) {
    Scaffold { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            TopBar(title = "SiPasti", rightButton = "Pengaturan", onRightClick = onOpenSettings)
            Button(
                onClick = onAsk,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
            ) {
                Text(
                    when {
                        state.waitingProducts > 0 -> "Lanjut tanya ${state.waitingProducts} barang"
                        state.hasOpenChat -> "Lanjutkan chat"
                        else -> "Mulai chat"
                    },
                )
            }
            Text(
                text = "Riwayat",
                modifier = Modifier.padding(horizontal = 16.dp),
                style = MaterialTheme.typography.titleMedium,
            )
            if (state.chats.isEmpty()) {
                Text(
                    text = "Belum ada riwayat. Share barang dari Tokopedia atau Shopee buat mulai.",
                    modifier = Modifier.padding(16.dp),
                )
            } else {
                LazyColumn(Modifier.weight(1f)) {
                    items(state.chats, key = { it.id }) { chat ->
                        HistoryRow(chat, onClick = { onOpenChat(chat.id) })
                        HorizontalDivider()
                    }
                }
            }
        }
    }
}

@Composable
private fun HistoryRow(chat: HomeChat, onClick: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .clickable(onClick = onClick)
            .padding(16.dp),
    ) {
        Text(chat.title, maxLines = 2, overflow = TextOverflow.Ellipsis)
        Text(chat.time, style = MaterialTheme.typography.bodySmall)
    }
}

@Preview
@Composable
private fun HomeScreenEmptyPreview() {
    SiPastiTheme { HomeScreen(HomeUiState(), onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview
@Composable
private fun HomeScreenHistoryPreview() {
    SiPastiTheme { HomeScreen(SampleData.home, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}
