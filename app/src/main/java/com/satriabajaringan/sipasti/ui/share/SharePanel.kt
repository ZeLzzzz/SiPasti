package com.satriabajaringan.sipasti.ui.share

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.consumeWindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.chat.ChatActions
import com.satriabajaringan.sipasti.ui.chat.ChatScreen
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Dipasang oleh SharePanelRoute.kt supaya panelnya bisa digeser dan ditutup. Di Preview cukup PanelMotion(). */
data class PanelMotion(
    val dimming: Modifier = Modifier,
    val panel: Modifier = Modifier,
    val topDrag: Modifier = Modifier,
    val handle: Modifier = Modifier,
    val expandDp: Dp = 0.dp,
    val onMaxGapChanged: (Float) -> Unit = {},
)

/** Tampilan panel di atas Tokopedia atau Shopee: tinggi, sudut, pegangan, dan gelapnya toko di belakang. */
@Composable
fun SharePanel(motion: PanelMotion = PanelMotion(), content: @Composable () -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val density = LocalDensity.current
        val statusBarTop = WindowInsets.statusBars.asPaddingValues().calculateTopPadding()
        val belowStatusBar = (maxHeight - statusBarTop).coerceAtLeast(0.dp)
        // Di layar pendek, misalnya HP yang diputar, panelnya memakai seluruh tinggi.
        val baseHeight = if (maxHeight < 600.dp) belowStatusBar else belowStatusBar * 0.9f
        val maxGap = (maxHeight - baseHeight).coerceAtLeast(0.dp)
        val maxGapPx = with(density) { maxGap.toPx() }
        SideEffect { motion.onMaxGapChanged(maxGapPx) }

        val panelHeight = (baseHeight + motion.expandDp).coerceAtMost(maxHeight)
        val expandProgress = if (maxGap > 0.dp) {
            ((panelHeight - baseHeight) / maxGap).coerceIn(0f, 1f)
        } else {
            0f
        }
        val cornerRadius = 28.dp * (1f - expandProgress)
        val overlapStatusBar = (panelHeight - belowStatusBar).coerceAtLeast(0.dp)

        // Gelapnya 50% sesuai DESIGN.md, lalu makin pekat saat panel ditarik naik memenuhi layar.
        Box(
            motion.dimming
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.scrim.copy(alpha = 0.5f + 0.5f * expandProgress)),
        )
        Box(
            modifier = Modifier.fillMaxSize(),
            contentAlignment = Alignment.BottomCenter,
        ) {
            Surface(
                modifier = motion.panel
                    .fillMaxWidth()
                    .height(panelHeight)
                    .consumeWindowInsets(WindowInsets.statusBars),
                shape = RoundedCornerShape(topStart = cornerRadius, topEnd = cornerRadius),
                color = MaterialTheme.colorScheme.background,
                border = if (expandProgress < 1f) {
                    BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 1f - expandProgress))
                } else {
                    null
                },
            ) {
                Column(Modifier.padding(top = overlapStatusBar)) {
                    Box(
                        modifier = motion.topDrag.fillMaxWidth(),
                        contentAlignment = Alignment.Center,
                    ) {
                        Handle(motion.handle)
                    }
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
        SharePanel {
            ChatScreen(SampleData.chatTwoCards, input = "", actions = ChatActions(), isSharePanel = true)
        }
    }
}

@Preview(widthDp = 411, heightDp = 891)
@Composable
private fun SharePanelPulledUpPreview() {
    SiPastiTheme {
        SharePanel(motion = PanelMotion(expandDp = 48.dp)) {
            ChatScreen(SampleData.chatTwoCards, input = "mending mana?", actions = ChatActions(), isSharePanel = true)
        }
    }
}

@Preview(widthDp = 891, heightDp = 411)
@Composable
private fun SharePanelLandscapePreview() {
    SiPastiTheme {
        SharePanel {
            ChatScreen(SampleData.chatAnswer, input = "", actions = ChatActions(), isSharePanel = true)
        }
    }
}
