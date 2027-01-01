package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.MAX_WATCH_TARGET_PRICE_IDR
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.PriceWatchProposal
import com.satriabajaringan.sipasti.data.model.ProposalState
import com.satriabajaringan.sipasti.data.model.WATCH_DAY_OPTIONS
import com.satriabajaringan.sipasti.data.model.WatchStatus
import com.satriabajaringan.sipasti.ui.components.ProductImage
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.checkedTimeLabel
import com.satriabajaringan.sipasti.util.rupiah
import java.time.Duration
import java.time.Instant

/** Data yang digambar oleh WatchProposalCard. Logikanya ada di ChatViewModel dan WatchRepository. */
data class ProposalUiState(
    val proposal: PriceWatchProposal,
    val state: ProposalState = ProposalState.WAITING,
    val approvedWatch: PriceWatch? = null,
    val firstCheckedAt: String? = null,
    val nowMillis: Long = System.currentTimeMillis(),
    val isBusy: Boolean = false,
    val errorMessage: String? = null,
)

/** Kartu pengajuan pantauan harga di bawah jawaban SiPasti. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun WatchProposalCard(
    state: ProposalUiState,
    onApprove: (targetPriceIdr: Long?, days: Int?) -> Unit,
    onRefuse: () -> Unit,
    modifier: Modifier = Modifier,
    buttonsModifier: Modifier = Modifier,
) {
    var showEditDialog by rememberSaveable(state.proposal.id) { mutableStateOf(false) }
    val proposal = state.proposal

    Card(
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(14.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                ProductImage(url = proposal.product.imageUrl, size = 48.dp)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = proposal.product.title?.takeIf { it.isNotBlank() } ?: "Pantau harga barang",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    proposal.product.variant?.takeIf { it.isNotBlank() }?.let { variant ->
                        Text(
                            text = "Varian: $variant",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.sipastiColors.onSurfaceMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }

            when (state.state) {
                ProposalState.WAITING -> {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        proposal.product.priceIdr?.takeIf { it > 0 }?.let { currentPrice ->
                            Text(
                                text = "Harga sekarang ${rupiah(currentPrice)}",
                                style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
                                color = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        Text(
                            text = "Kabari kalau ${rupiah(proposal.targetPriceIdr)} atau kurang",
                            style = MaterialTheme.typography.bodyMedium.copy(
                                fontWeight = FontWeight.SemiBold,
                                fontFeatureSettings = "tnum",
                            ),
                            color = MaterialTheme.colorScheme.primary,
                        )
                        Text(
                            text = "Dicek tiap ${proposal.checkEveryHours} jam selama ${proposal.days} hari",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }

                    if (state.errorMessage != null) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.Top,
                        ) {
                            Icon(
                                painter = painterResource(R.drawable.ic_alert_circle),
                                contentDescription = null,
                                modifier = Modifier
                                    .padding(top = 2.dp)
                                    .size(16.dp),
                                tint = MaterialTheme.colorScheme.error,
                            )
                            Text(
                                text = state.errorMessage,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.error,
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }

                    if (state.isBusy) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            CircularProgressIndicator(
                                modifier = Modifier.size(16.dp),
                                strokeWidth = 2.dp,
                            )
                            Text(
                                text = "Memproses…",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }

                    FlowRow(
                        modifier = buttonsModifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            onClick = { onApprove(null, null) },
                            enabled = !state.isBusy,
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text("Setujui")
                        }
                        OutlinedButton(
                            onClick = { showEditDialog = true },
                            enabled = !state.isBusy,
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text("Ubah")
                        }
                        TextButton(
                            onClick = onRefuse,
                            enabled = !state.isBusy,
                            modifier = Modifier.heightIn(min = 48.dp),
                        ) {
                            Text(
                                text = "Nggak usah",
                                color = if (!state.isBusy) MaterialTheme.colorScheme.onSurfaceVariant else Color.Unspecified,
                            )
                        }
                    }
                }

                ProposalState.APPROVED -> {
                    ApprovedSummary(
                        proposal = proposal,
                        watch = state.approvedWatch,
                        firstCheckedAt = state.firstCheckedAt,
                        nowMillis = state.nowMillis,
                    )
                }

                ProposalState.REFUSED -> {
                    StatusTextRow(
                        iconRes = R.drawable.ic_close,
                        label = "Nggak dipantau",
                        tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                        textColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                ProposalState.STOPPED -> {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        StatusTextRow(
                            iconRes = R.drawable.ic_close,
                            label = "Pantauan dihentikan",
                            tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                            textColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        val target = state.approvedWatch?.targetPriceIdr ?: proposal.targetPriceIdr
                        Text(
                            text = "Batas sebelumnya ${rupiah(target)}",
                            style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                            color = MaterialTheme.sipastiColors.onSurfaceMuted,
                        )
                    }
                }
            }
        }
    }

    if (showEditDialog && state.state == ProposalState.WAITING) {
        EditWatchProposalDialog(
            initialTargetPriceIdr = proposal.targetPriceIdr,
            initialDays = proposal.days,
            isBusy = state.isBusy,
            onConfirm = { newPrice, newDays ->
                showEditDialog = false
                onApprove(newPrice, newDays)
            },
            onDismiss = { showEditDialog = false },
        )
    }
}

@Composable
private fun StatusTextRow(
    iconRes: Int,
    label: String,
    tint: Color,
    textColor: Color = tint,
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
            modifier = Modifier.size(18.dp),
            tint = tint,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.titleSmall,
            color = textColor,
        )
    }
}

/** true selama pantauan masih berada di hasil cek pertama saat baru disetujui. */
internal fun isFirstWatchCheck(watch: PriceWatch, firstCheckedAt: String?): Boolean {
    val checked = watch.lastCheckedAt
    if (firstCheckedAt != null) {
        return checked.orEmpty() == firstCheckedAt
    }
    if (checked == null) return true
    val approvedInstant = runCatching { Instant.parse(watch.approvedAt) }.getOrNull() ?: return true
    val checkedInstant = runCatching { Instant.parse(checked) }.getOrNull() ?: return true
    return Duration.between(approvedInstant, checkedInstant).abs().seconds <= 60
}

@Composable
private fun ApprovedSummary(
    proposal: PriceWatchProposal,
    watch: PriceWatch?,
    firstCheckedAt: String?,
    nowMillis: Long,
) {
    val status = watch?.parsedStatus ?: WatchStatus.ACTIVE
    val (iconRes, heading, tint) = when (status) {
        WatchStatus.ACTIVE -> Triple(R.drawable.ic_search, "Dipantau", MaterialTheme.colorScheme.primary)
        WatchStatus.REACHED -> Triple(R.drawable.ic_check_circle, "Harga tercapai", MaterialTheme.sipastiColors.success)
        WatchStatus.UNAVAILABLE -> Triple(R.drawable.ic_warning, "Tidak tersedia", MaterialTheme.colorScheme.error)
        WatchStatus.ENDED -> Triple(R.drawable.ic_info, "Selesai", MaterialTheme.sipastiColors.onSurfaceMuted)
        WatchStatus.UNKNOWN -> Triple(
            R.drawable.ic_info,
            watch?.status ?: "Dipantau",
            MaterialTheme.sipastiColors.onSurfaceMuted,
        )
    }

    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        StatusTextRow(iconRes = iconRes, label = heading, tint = tint)
        val target = watch?.targetPriceIdr ?: proposal.targetPriceIdr
        val lastPrice = watch?.lastPriceIdr?.takeIf { it > 0 }
        val isFirst = watch == null || isFirstWatchCheck(watch, firstCheckedAt)

        val detail = when {
            watch == null -> "Kabari kalau ${rupiah(target)} atau kurang"
            status == WatchStatus.UNAVAILABLE -> "Barang tidak lagi tersedia atau gagal dibuka."
            isFirst && status == WatchStatus.REACHED && lastPrice != null ->
                "Cek pertama ${rupiah(lastPrice)}, sudah masuk batas ${rupiah(target)}"
            isFirst && lastPrice != null ->
                "Cek pertama ${rupiah(lastPrice)}, kabari kalau ${rupiah(target)} atau kurang"
            isFirst ->
                "Cek pertama belum berhasil, kabari kalau ${rupiah(target)} atau kurang"
            status == WatchStatus.REACHED && lastPrice != null ->
                "Harga terakhir ${rupiah(lastPrice)}, sudah masuk batas ${rupiah(target)}"
            lastPrice != null ->
                "Harga terakhir ${rupiah(lastPrice)}, batas ${rupiah(target)}"
            else ->
                "Harga terakhir belum terbaca, batas ${rupiah(target)}"
        }
        Text(
            text = detail,
            style = MaterialTheme.typography.bodyMedium.copy(fontFeatureSettings = "tnum"),
            color = MaterialTheme.colorScheme.onSurface,
        )

        val hours = watch?.checkEveryHours ?: proposal.checkEveryHours
        val checkedLabel = watch?.lastCheckedAt?.let { iso ->
            checkedTimeLabel(
                iso = iso,
                nowMillis = nowMillis,
                prefix = if (status == WatchStatus.ACTIVE && isFirst) "Dicek " else "Dicek terakhir ",
            )
        }
        val timeLine = when {
            status == WatchStatus.ACTIVE && checkedLabel != null -> "$checkedLabel, tiap $hours jam"
            status == WatchStatus.ACTIVE -> "Dicek tiap $hours jam"
            else -> checkedLabel
        }
        if (timeLine != null) {
            Text(
                text = timeLine,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.sipastiColors.onSurfaceMuted,
            )
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun EditWatchProposalDialog(
    initialTargetPriceIdr: Long,
    initialDays: Int,
    isBusy: Boolean,
    onConfirm: (targetPriceIdr: Long, days: Int) -> Unit,
    onDismiss: () -> Unit,
) {
    var priceDigits by rememberSaveable { mutableStateOf(initialTargetPriceIdr.toString()) }
    var selectedDays by rememberSaveable {
        mutableIntStateOf(if (initialDays in WATCH_DAY_OPTIONS) initialDays else 14)
    }
    val parsedPrice = priceDigits.toLongOrNull()
    val isValidPrice = parsedPrice != null && parsedPrice in 1L..MAX_WATCH_TARGET_PRICE_IDR

    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
        titleContentColor = MaterialTheme.colorScheme.onSurface,
        textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        title = { Text("Ubah pantauan harga", style = MaterialTheme.typography.titleMedium) },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                OutlinedTextField(
                    value = priceDigits,
                    onValueChange = { raw -> priceDigits = raw.filter { it.isDigit() }.take(10) },
                    modifier = Modifier.fillMaxWidth(),
                    enabled = !isBusy,
                    singleLine = true,
                    label = { Text("Batas harga") },
                    prefix = { Text("Rp") },
                    isError = !isValidPrice,
                    supportingText = {
                        val hint = when {
                            parsedPrice != null && parsedPrice in 1L..MAX_WATCH_TARGET_PRICE_IDR ->
                                "Kabari kalau ${rupiah(parsedPrice)} atau kurang"
                            parsedPrice != null && parsedPrice > MAX_WATCH_TARGET_PRICE_IDR ->
                                "Maksimal ${rupiah(MAX_WATCH_TARGET_PRICE_IDR)}"
                            else -> "Isi batas harga lebih dari 0"
                        }
                        Text(hint)
                    },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    shape = MaterialTheme.shapes.small,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = MaterialTheme.colorScheme.primary,
                        unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                    ),
                )

                Text(
                    text = "Lama pantauan",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    WATCH_DAY_OPTIONS.forEach { days ->
                        val selected = selectedDays == days
                        FilterChip(
                            selected = selected,
                            onClick = { selectedDays = days },
                            enabled = !isBusy,
                            modifier = Modifier.heightIn(min = 48.dp),
                            label = { Text("$days hari") },
                            leadingIcon = if (selected) {
                                {
                                    Icon(
                                        painter = painterResource(R.drawable.ic_check),
                                        contentDescription = null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                            } else {
                                null
                            },
                        )
                    }
                }
            }
        },
        confirmButton = {
            TextButton(
                onClick = { parsedPrice?.let { onConfirm(it, selectedDays) } },
                enabled = isValidPrice && !isBusy,
            ) {
                Text(
                    text = "Setujui",
                    color = if (isValidPrice && !isBusy) MaterialTheme.colorScheme.primary else Color.Unspecified,
                )
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss) {
                Text("Batal", color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        },
    )
}

@Preview
@Composable
private fun WatchProposalCardWaitingPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalWaiting,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun WatchProposalCardWaitingLargeFontPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalWaiting,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardBusyPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalBusy,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardErrorPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalError,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardApprovedPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalApproved,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardApprovedJustNowPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalApprovedJustNow,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardApprovedFailedCheckPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalApprovedFailedCheck,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardRefusedPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalRefused,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardReachedPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalReached,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchProposalCardStoppedPreview() {
    SiPastiTheme {
        Surface {
            WatchProposalCard(
                state = SampleData.proposalStopped,
                onApprove = { _, _ -> },
                onRefuse = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun EditWatchProposalDialogPreview() {
    SiPastiTheme {
        EditWatchProposalDialog(
            initialTargetPriceIdr = 350_000,
            initialDays = 14,
            isBusy = false,
            onConfirm = { _, _ -> },
            onDismiss = {},
        )
    }
}
