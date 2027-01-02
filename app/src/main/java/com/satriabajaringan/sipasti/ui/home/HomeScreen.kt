package com.satriabajaringan.sipasti.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.ui.components.TopBar
import com.satriabajaringan.sipasti.ui.components.TopBarButton
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors

@Composable
fun HomeScreen(
    state: HomeUiState,
    onAsk: () -> Unit,
    onOpenChat: (id: String) -> Unit,
    onOpenSettings: () -> Unit,
    onOpenWatchProduct: (ProductCard) -> Unit = {},
    onCheckWatch: (id: String) -> Unit = {},
    onStopWatch: (id: String) -> Unit = {},
    onDismissWatchError: () -> Unit = {},
    onNewChat: () -> Unit = {},
) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            TopBar(
                title = "SiPasti",
                showLogo = true,
                rightButton = TopBarButton(R.drawable.ic_settings, "Pengaturan", onOpenSettings),
            )
            if (state.watches.isEmpty() && state.chats.isEmpty()) {
                EmptyHistory(Modifier.weight(1f))
            } else {
                LazyColumn(
                    modifier = Modifier
                        .fillMaxWidth()
                        .weight(1f),
                    contentPadding = PaddingValues(horizontal = 20.dp, vertical = 12.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    // Pantauan dan judul Riwayat digabung di item pertama yang selalu ada supaya daftar tetap menempel di atas saat pantauan muncul.
                    item(key = "home-top") {
                        Column(modifier = Modifier.fillMaxWidth()) {
                            if (state.watches.isNotEmpty()) {
                                WatchList(
                                    watches = state.watches,
                                    errorMessage = state.watchError,
                                    onOpenProduct = onOpenWatchProduct,
                                    onCheckNow = onCheckWatch,
                                    onStop = onStopWatch,
                                    onDismissError = onDismissWatchError,
                                    modifier = Modifier.padding(bottom = 20.dp),
                                )
                            }
                            HistoryTitle(Modifier.padding(bottom = 4.dp))
                        }
                    }
                    if (state.chats.isEmpty()) {
                        item(key = "history-empty") {
                            Text(
                                text = "Belum ada riwayat cek. Share barang dari Tokopedia atau Shopee buat mulai.",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(vertical = 8.dp),
                            )
                        }
                    } else {
                        items(state.chats, key = { it.id }) { chat ->
                            HistoryRow(chat, onClick = { onOpenChat(chat.id) })
                        }
                    }
                }
            }
            AskButtons(state, onAsk = onAsk, onNewChat = onNewChat)
        }
    }
}

/** "Chat baru" hanya ada kalau tombol utamanya melanjutkan chat. Tanpa itu, tombol utamanya sudah memulai chat. */
@Composable
private fun AskButtons(state: HomeUiState, onAsk: () -> Unit, onNewChat: () -> Unit) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = if (state.hasOpenChat) 8.dp else 24.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        Button(
            onClick = onAsk,
            modifier = Modifier
                .fillMaxWidth()
                .heightIn(min = 52.dp),
            shape = CircleShape,
            contentPadding = PaddingValues(horizontal = 24.dp, vertical = 14.dp),
        ) {
            Text(
                text = when {
                    state.waitingProducts > 0 -> "Lanjut tanya ${state.waitingProducts} barang"
                    state.hasOpenChat -> "Lanjutkan chat"
                    else -> "Chat dengan SiPasti"
                },
                textAlign = TextAlign.Center,
            )
        }
        if (state.hasOpenChat) {
            TextButton(
                onClick = onNewChat,
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp),
            ) {
                Text("Chat baru")
            }
        }
    }
}

@Composable
private fun HistoryTitle(modifier: Modifier = Modifier) {
    Text(
        text = "Riwayat cek",
        modifier = modifier,
        style = MaterialTheme.typography.titleMedium,
        color = MaterialTheme.colorScheme.onSurface,
    )
}

/** Pesannya di tengah, dan bisa digulung kalau layarnya pendek atau font HP-nya besar. */
@Composable
private fun EmptyHistory(modifier: Modifier = Modifier) {
    BoxWithConstraints(modifier.fillMaxWidth()) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .heightIn(min = maxHeight)
                .padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            HistoryTitle()
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 24.dp, vertical = 12.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Surface(
                    modifier = Modifier.size(64.dp),
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(
                            painter = painterResource(R.drawable.ic_share),
                            contentDescription = null,
                            modifier = Modifier.size(28.dp),
                        )
                    }
                }
                Text(
                    text = "Belum ada riwayat cek. Share barang dari Tokopedia atau Shopee buat mulai.",
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    textAlign = TextAlign.Center,
                )
            }
            Spacer(Modifier)
        }
    }
}

@Composable
private fun HistoryRow(chat: HomeChat, onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        contentColor = MaterialTheme.colorScheme.onSurface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                Text(
                    text = chat.title,
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                Text(
                    text = chat.time,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }
            if (chat.isPinned) {
                Icon(
                    painter = painterResource(R.drawable.ic_pin),
                    contentDescription = "Disematkan",
                    modifier = Modifier.size(20.dp),
                    tint = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

/** Satu yang disematkan, judul panjang, dan cukup banyak untuk digulung di layar pendek. */
private val PreviewHistory = SampleData.home.copy(
    chats = SampleData.home.chats + listOf(
        HomeChat("3", SampleData.cheapEarphone.title.orEmpty(), "26 Des, 09.12"),
        HomeChat("4", "Kado buat ibu", "25 Des, 18.40"),
    ),
)

@Preview
@Composable
private fun HomeScreenEmptyPreview() {
    SiPastiTheme { HomeScreen(HomeUiState(), onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview(fontScale = 2f)
@Composable
private fun HomeScreenEmptyLargeFontPreview() {
    SiPastiTheme { HomeScreen(HomeUiState(), onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview
@Composable
private fun HomeScreenHistoryPreview() {
    SiPastiTheme { HomeScreen(PreviewHistory, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview(fontScale = 2f)
@Composable
private fun HomeScreenHistoryLargeFontPreview() {
    SiPastiTheme { HomeScreen(PreviewHistory, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview(widthDp = 740, heightDp = 360)
@Composable
private fun HomeScreenHistoryLandscapePreview() {
    SiPastiTheme { HomeScreen(PreviewHistory, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview
@Composable
private fun HomeScreenWithWatchesPreview() {
    SiPastiTheme { HomeScreen(SampleData.homeWithWatches, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview(fontScale = 2f)
@Composable
private fun HomeScreenWithWatchesLargeFontPreview() {
    SiPastiTheme { HomeScreen(SampleData.homeWithWatches, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}

@Preview(widthDp = 740, heightDp = 360)
@Composable
private fun HomeScreenWithWatchesLandscapePreview() {
    SiPastiTheme { HomeScreen(SampleData.homeWithWatches, onAsk = {}, onOpenChat = {}, onOpenSettings = {}) }
}
