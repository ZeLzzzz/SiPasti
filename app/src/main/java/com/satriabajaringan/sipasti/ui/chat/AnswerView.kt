package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.Source
import com.satriabajaringan.sipasti.ui.components.MarkdownText
import com.satriabajaringan.sipasti.ui.components.ProductCardView
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors

internal val SiPastiBubbleShape = RoundedCornerShape(
    topStart = 18.dp,
    topEnd = 18.dp,
    bottomStart = 6.dp,
    bottomEnd = 18.dp,
)

/** Satu jawaban yang sudah selesai: gelembung teks, kartu barang (sampai 10), lalu sumber. */
@Composable
fun AnswerView(answer: ChatMessage.FromSiPasti, onOpenLink: (String) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Surface(
            modifier = Modifier.padding(end = 24.dp),
            color = MaterialTheme.colorScheme.primaryContainer,
            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
            shape = SiPastiBubbleShape,
            border = BorderStroke(0.5.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f)),
        ) {
            MarkdownText(
                text = answer.answer,
                onOpenLink = onOpenLink,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
            )
        }
        answer.cards.forEach { product ->
            ProductCardView(product, onClick = { product.url?.let(onOpenLink) })
        }
        if (answer.sources.isNotEmpty()) {
            val label = if (answer.cards.isEmpty()) {
                "${answer.sources.size} halaman dibuka"
            } else {
                "${answer.sources.size} halaman lain dibuka"
            }
            Sources(label = label, sources = answer.sources, onOpenLink = onOpenLink)
        }
        // Jawaban tidak boleh terlihat seperti kepastian, jadi kalimat ini jangan dihapus.
        Text(
            text = "Bisa salah. Cek lagi di halaman toko sebelum checkout.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.sipastiColors.onSurfaceMuted,
        )
    }
}

/** Terlipat; diketuk untuk melihat daftarnya. */
@Composable
private fun Sources(label: String, sources: List<Source>, onOpenLink: (String) -> Unit) {
    var isOpen by rememberSaveable { mutableStateOf(false) }
    val rotation by animateFloatAsState(if (isOpen) 180f else 0f, label = "sourcesChevron")

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .clickable { isOpen = !isOpen }
                    .padding(horizontal = 14.dp, vertical = 10.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(
                    painter = painterResource(R.drawable.ic_link),
                    contentDescription = null,
                    modifier = Modifier.size(18.dp),
                    tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.weight(1f),
                )
                Icon(
                    painter = painterResource(R.drawable.ic_chevron_down),
                    contentDescription = if (isOpen) "Tutup daftar sumber" else "Buka daftar sumber",
                    modifier = Modifier
                        .size(18.dp)
                        .rotate(rotation),
                    tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }
            AnimatedVisibility(visible = isOpen) {
                Column {
                    sources.forEach { source ->
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(4.dp))
                                .clickable { onOpenLink(source.url) }
                                .padding(horizontal = 14.dp, vertical = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = source.title,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Icon(
                                painter = painterResource(R.drawable.ic_external_link),
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                                tint = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }
            }
        }
    }
}

@Preview
@Composable
private fun AnswerViewPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answer, onOpenLink = {}, modifier = Modifier.padding(16.dp)) }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun AnswerViewLargeFontPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answerTextOnly, onOpenLink = {}, modifier = Modifier.padding(16.dp)) }
    }
}

@Preview
@Composable
private fun AnswerViewTextOnlyPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answerTextOnly, onOpenLink = {}, modifier = Modifier.padding(16.dp)) }
    }
}
