package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconToggleButton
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
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.Rating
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

/**
 * Menyaring kartu barang di jawaban: bila jawaban membawa pengajuan pantauan, kartu dengan url
 * yang sama tidak diulang karena barang itu sudah ada di kartu pengajuan.
 */
internal fun cardsForAnswer(answer: ChatMessage.FromSiPasti): List<ProductCard> {
    val proposedUrl = answer.proposal
        ?.takeIf { it.type == "price_watch" }
        ?.product?.url?.takeIf { it.isNotBlank() }
        ?: return answer.cards
    return answer.cards.filterNot { it.url == proposedUrl }
}

/** Satu jawaban yang sudah selesai (gaya bersih ala Gemini mobile: tanpa bubble, aksi ikon, disclaimer). */
@Composable
fun AnswerView(
    answer: ChatMessage.FromSiPasti,
    onOpenLink: (String) -> Unit,
    modifier: Modifier = Modifier,
    onOpenProduct: (ProductCard) -> Unit = { product -> product.url?.let(onOpenLink) },
    proposalAction: ProposalActionUiState? = null,
    nowMillis: Long = System.currentTimeMillis(),
    proposalButtonsModifier: Modifier = Modifier,
    onApproveProposal: (targetPriceIdr: Long?, days: Int?) -> Unit = { _, _ -> },
    onRefuseProposal: () -> Unit = {},
    onCopy: () -> Unit = {},
    onShare: () -> Unit = {},
    onRate: (Rating) -> Unit = {},
) {
    val priceWatchProposal = answer.proposal?.takeIf { it.type == "price_watch" }
    val cards = cardsForAnswer(answer)

    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MarkdownText(
            text = answer.answer,
            onOpenLink = onOpenLink,
            modifier = Modifier.fillMaxWidth(),
        )
        priceWatchProposal?.let { proposal ->
            WatchProposalCard(
                state = ProposalUiState(
                    proposal = proposal,
                    state = answer.proposalState,
                    approvedWatch = answer.approvedWatch,
                    firstCheckedAt = answer.firstCheckedAt,
                    nowMillis = nowMillis,
                    isBusy = proposalAction?.isBusy == true,
                    errorMessage = proposalAction?.errorMessage,
                ),
                onApprove = onApproveProposal,
                onRefuse = onRefuseProposal,
                buttonsModifier = proposalButtonsModifier,
            )
        }
        cards.forEach { product ->
            ProductCardView(product, onClick = { onOpenProduct(product) })
        }
        if (answer.sources.isNotEmpty()) {
            val label = if (cards.isEmpty() && priceWatchProposal == null) {
                "${answer.sources.size} halaman dibuka"
            } else {
                "${answer.sources.size} halaman lain dibuka"
            }
            Sources(label = label, sources = answer.sources, onOpenLink = onOpenLink)
        }
        AnswerActionRow(answer.rating, onCopy, onShare, onRate)
        // Jawaban tidak boleh terlihat seperti kepastian, jadi kalimat ini jangan dihapus.
        Text(
            text = "Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.sipastiColors.onSurfaceMuted,
        )
    }
}

/** Baris aksi ala Gemini mobile: Salin, Bagikan, Jempol atas, Jempol bawah. */
@Composable
private fun AnswerActionRow(
    rating: Rating,
    onCopy: () -> Unit,
    onShare: () -> Unit,
    onRate: (Rating) -> Unit,
) {
    val muted = MaterialTheme.sipastiColors.onSurfaceMuted

    Row(
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        IconButton(
            onClick = onCopy,
            modifier = Modifier.size(48.dp),
        ) {
            Icon(
                painter = painterResource(R.drawable.ic_copy),
                contentDescription = "Salin jawaban",
                modifier = Modifier.size(20.dp),
                tint = muted,
            )
        }
        IconButton(
            onClick = onShare,
            modifier = Modifier.size(48.dp),
        ) {
            Icon(
                painter = painterResource(R.drawable.ic_share),
                contentDescription = "Bagikan jawaban",
                modifier = Modifier.size(20.dp),
                tint = muted,
            )
        }
        // Terisi kalau dipilih, supaya tidak hanya dibedakan lewat warna.
        IconToggleButton(
            checked = rating == Rating.UP,
            onCheckedChange = { onRate(if (it) Rating.UP else Rating.NONE) },
            modifier = Modifier.size(48.dp),
        ) {
            Icon(
                painter = painterResource(
                    if (rating == Rating.UP) R.drawable.ic_thumb_up_filled else R.drawable.ic_thumb_up,
                ),
                contentDescription = "Jawaban membantu",
                modifier = Modifier.size(20.dp),
                tint = if (rating == Rating.UP) MaterialTheme.colorScheme.primary else muted,
            )
        }
        IconToggleButton(
            checked = rating == Rating.DOWN,
            onCheckedChange = { onRate(if (it) Rating.DOWN else Rating.NONE) },
            modifier = Modifier.size(48.dp),
        ) {
            Icon(
                painter = painterResource(
                    if (rating == Rating.DOWN) R.drawable.ic_thumb_down_filled else R.drawable.ic_thumb_down,
                ),
                contentDescription = "Jawaban kurang membantu",
                modifier = Modifier.size(20.dp),
                tint = if (rating == Rating.DOWN) MaterialTheme.colorScheme.error else muted,
            )
        }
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
        shadowElevation = 4.dp,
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
        Surface { AnswerView(SampleData.answer, onOpenLink = {}, modifier = Modifier.padding(20.dp)) }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun AnswerViewLargeFontPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answerTextOnly, onOpenLink = {}, modifier = Modifier.padding(20.dp)) }
    }
}

@Preview
@Composable
private fun AnswerViewTextOnlyPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answerTextOnly, onOpenLink = {}, modifier = Modifier.padding(20.dp)) }
    }
}

@Preview
@Composable
private fun AnswerViewWithProposalAndOtherCardPreview() {
    SiPastiTheme {
        Surface {
            AnswerView(
                SampleData.answerWithProposalAndCards,
                onOpenLink = {},
                modifier = Modifier.padding(20.dp),
            )
        }
    }
}
