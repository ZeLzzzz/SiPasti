package com.satriabajaringan.sipasti.ui.share

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.chat.ChatActions
import com.satriabajaringan.sipasti.ui.chat.ChatScreen
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Dipasang oleh SharePanelRoute.kt supaya panelnya bisa digeser dan ditutup. Di Preview cukup PanelMotion(). */
data class PanelMotion(
    val dimming: Modifier = Modifier,
    val panel: Modifier = Modifier,
    val handle: Modifier = Modifier,
)

/** Tampilan panel di atas Tokopedia atau Shopee: tinggi, sudut, pegangan, dan gelapnya toko di belakang. */
@Composable
fun SharePanel(motion: PanelMotion = PanelMotion(), content: @Composable () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        // Di layar pendek, misalnya HP yang diputar, panelnya memakai seluruh tinggi.
        val height = if (maxHeight < 600.dp) 1f else 0.9f

        // Gelapnya 50% sesuai DESIGN.md. copy(alpha) mengganti alpha bawaan scrim (62%), bukan mengalikannya.
        Box(
            motion.dimming
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.5f)),
        )
        Box(
            modifier = Modifier
                .fillMaxSize()
                .statusBarsPadding(),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Surface(
                modifier = motion.panel
                    .fillMaxWidth()
                    .fillMaxHeight(height),
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
                color = MaterialTheme.colorScheme.background,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
            ) {
                Column {
                    Handle(motion.handle.align(Alignment.CenterHorizontally))
                    Box(Modifier.weight(1f)) { content() }
                }
            }
        }
    }
}

/** Garis kecil di atas panel, tanda bahwa panelnya bisa digeser. */
@Composable
private fun Handle(modifier: Modifier = Modifier) {
    Box(modifier.padding(horizontal = 24.dp, vertical = 12.dp)) {
        Box(
            Modifier
                .size(width = 32.dp, height = 4.dp)
                .background(MaterialTheme.colorScheme.outline.copy(alpha = 0.6f), CircleShape),
        )
    }
}

@Preview(widthDp = 411, heightDp = 891)
@Composable
private fun SharePanelPreview() {
    SiPastiTheme {
        SharePanel { ChatScreen(SampleData.chatTwoCards, input = "", actions = ChatActions()) }
    }
}

@Preview(widthDp = 891, heightDp = 411)
@Composable
private fun SharePanelLandscapePreview() {
    SiPastiTheme {
        SharePanel { ChatScreen(SampleData.chatAnswer, input = "", actions = ChatActions()) }
    }
}
