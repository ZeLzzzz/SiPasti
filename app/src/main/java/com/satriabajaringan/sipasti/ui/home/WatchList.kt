package com.satriabajaringan.sipasti.ui.home

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.WatchStatus
import com.satriabajaringan.sipasti.ui.components.MessageBox
import com.satriabajaringan.sipasti.ui.components.ProductImage
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.rupiah

/** Teks tombol dan dialog konfirmasi saat menghentikan atau menghapus pantauan dari Beranda. */
internal data class WatchRemoveCopy(
    val buttonLabel: String,
    val busyLabel: String,
    val dialogTitle: String,
    val dialogConfirm: String,
)

internal fun watchRemoveCopy(watch: PriceWatch): WatchRemoveCopy = if (watch.isActive) {
    WatchRemoveCopy(
        buttonLabel = "Berhenti",
        busyLabel = "Menghentikan…",
        dialogTitle = "Hentikan pantauan?",
        dialogConfirm = "Berhenti",
    )
} else {
    WatchRemoveCopy(
        buttonLabel = "Hapus",
        busyLabel = "Menghapus…",
        dialogTitle = "Hapus dari daftar?",
        dialogConfirm = "Hapus",
    )
}

/** Bagian "Pantauan harga" di Beranda, di atas "Riwayat cek". */
@Composable
fun WatchList(
    watches: List<HomeWatch>,
    errorMessage: String?,
    onOpenProduct: (ProductCard) -> Unit,
    onCheckNow: (id: String) -> Unit,
    onStop: (id: String) -> Unit,
    onDismissError: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var pendingStopId by rememberSaveable { mutableStateOf<String?>(null) }
    val pendingStopWatch = pendingStopId?.let { id -> watches.find { it.watch.id == id }?.watch }

    Column(
        modifier = modifier.fillMaxWidth(),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Text(
            text = "Pantauan harga",
            modifier = Modifier.padding(bottom = 4.dp),
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.onSurface,
        )
        if (errorMessage != null) {
            MessageBox(
                message = errorMessage,
                isError = true,
                buttonText = "Oke",
                onClick = onDismissError,
            )
        }
        watches.forEach { item ->
            WatchItemCard(
                item = item,
                onOpenProduct = onOpenProduct,
                onCheckNow = { onCheckNow(item.watch.id) },
                onRequestStop = { pendingStopId = item.watch.id },
            )
        }
    }

    if (pendingStopWatch != null) {
        StopWatchDialog(
            watch = pendingStopWatch,
            onConfirm = {
                val id = pendingStopWatch.id
                pendingStopId = null
                onStop(id)
            },
            onDismiss = { pendingStopId = null },
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun WatchItemCard(
    item: HomeWatch,
    onOpenProduct: (ProductCard) -> Unit,
    onCheckNow: () -> Unit,
    onRequestStop: () -> Unit,
) {
    val watch = item.watch
    val url = watch.product.url?.takeIf { it.isNotBlank() }
    val isBusy = item.isChecking || item.isStopping

    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.medium,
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
                modifier = Modifier
                    .fillMaxWidth()
                    .then(
                        if (url != null) {
                            Modifier.clickable(role = Role.Button) { onOpenProduct(watch.product) }
                        } else {
                            Modifier
                        },
                    ),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                ProductImage(url = watch.product.imageUrl, size = 48.dp)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = watch.product.title?.takeIf { it.isNotBlank() } ?: "Barang dipantau",
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    watch.product.variant?.takeIf { it.isNotBlank() }?.let { variant ->
                        Text(
                            text = "Varian: $variant",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.sipastiColors.onSurfaceMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (url != null) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "Buka di ${watch.product.marketplace ?: "toko"}",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Icon(
                                painter = painterResource(R.drawable.ic_external_link),
                                contentDescription = null,
                                modifier = Modifier.size(14.dp),
                                tint = MaterialTheme.colorScheme.primary,
                            )
                        }
                    }
                }
            }

            WatchStatusLine(watch)

            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                val lastPrice = watch.lastPriceIdr?.takeIf { it > 0 }
                Text(
                    text = if (lastPrice != null) {
                        "Harga terakhir ${rupiah(lastPrice)}"
                    } else {
                        "Harga terakhir belum terbaca"
                    },
                    style = MaterialTheme.typography.bodyMedium.copy(
                        fontWeight = FontWeight.SemiBold,
                        fontFeatureSettings = "tnum",
                    ),
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    text = "Batas ${rupiah(watch.targetPriceIdr)}",
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = item.lastCheckedText ?: "Belum dicek",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }

            val removeCopy = watchRemoveCopy(watch)
            FlowRow(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (watch.isActive) {
                    OutlinedButton(
                        onClick = onCheckNow,
                        enabled = !isBusy,
                        modifier = Modifier.heightIn(min = 48.dp),
                    ) {
                        Text(if (item.isChecking) "Mengecek…" else "Cek sekarang")
                    }
                }
                TextButton(
                    onClick = onRequestStop,
                    enabled = !isBusy,
                    modifier = Modifier.heightIn(min = 48.dp),
                ) {
                    Text(
                        text = if (item.isStopping) removeCopy.busyLabel else removeCopy.buttonLabel,
                        color = if (!isBusy) MaterialTheme.colorScheme.error else Color.Unspecified,
                    )
                }
            }
        }
    }
}

@Composable
private fun WatchStatusLine(watch: PriceWatch) {
    val (iconRes, label, tint) = when (watch.parsedStatus) {
        WatchStatus.ACTIVE -> Triple(R.drawable.ic_search, "Dipantau", MaterialTheme.colorScheme.primary)
        WatchStatus.REACHED -> Triple(R.drawable.ic_check_circle, "Harga tercapai", MaterialTheme.sipastiColors.success)
        WatchStatus.UNAVAILABLE -> Triple(R.drawable.ic_warning, "Tidak tersedia", MaterialTheme.colorScheme.error)
        WatchStatus.ENDED -> Triple(R.drawable.ic_info, "Selesai", MaterialTheme.sipastiColors.onSurfaceMuted)
        WatchStatus.UNKNOWN -> Triple(R.drawable.ic_info, watch.status, MaterialTheme.sipastiColors.onSurfaceMuted)
    }

    Row(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painter = painterResource(iconRes),
            contentDescription = null,
            modifier = Modifier.size(16.dp),
            tint = tint,
        )
        Text(
            text = label,
            style = MaterialTheme.typography.labelLarge,
            color = tint,
        )
    }
}

@Composable
internal fun StopWatchDialog(
    watch: PriceWatch,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit,
) {
    val copy = watchRemoveCopy(watch)
    val name = watch.product.title?.takeIf { it.isNotBlank() } ?: "barang ini"
    val body = if (watch.isActive) {
        "SiPasti tidak akan memantau harga $name lagi."
    } else {
        "$name akan dihapus dari daftar Pantauan harga."
    }
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
        titleContentColor = MaterialTheme.colorScheme.onSurface,
        textContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        title = { Text(copy.dialogTitle, style = MaterialTheme.typography.titleMedium) },
        text = {
            Text(
                text = body,
                style = MaterialTheme.typography.bodyMedium,
            )
        },
        confirmButton = {
            TextButton(onClick = onConfirm) {
                Text(copy.dialogConfirm, color = MaterialTheme.colorScheme.error)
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
private fun WatchListAllStatesPreview() {
    SiPastiTheme {
        Surface {
            WatchList(
                watches = SampleData.homeWatches,
                errorMessage = null,
                onOpenProduct = {},
                onCheckNow = {},
                onStop = {},
                onDismissError = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun WatchListLargeFontPreview() {
    SiPastiTheme {
        Surface {
            WatchList(
                watches = SampleData.homeWatches.take(2),
                errorMessage = null,
                onOpenProduct = {},
                onCheckNow = {},
                onStop = {},
                onDismissError = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun WatchListBusyAndErrorPreview() {
    SiPastiTheme {
        Surface {
            WatchList(
                watches = listOf(
                    HomeWatch(
                        watch = SampleData.activeWatch,
                        lastCheckedText = "Dicek barusan",
                        isChecking = true,
                    ),
                    HomeWatch(watch = SampleData.activeWatchFirstCheckFailed, lastCheckedText = null),
                ),
                errorMessage = "Koneksi terputus. Cek internetmu, lalu coba lagi.",
                onOpenProduct = {},
                onCheckNow = {},
                onStop = {},
                onDismissError = {},
                modifier = Modifier.padding(16.dp),
            )
        }
    }
}

@Preview
@Composable
private fun StopWatchDialogPreview() {
    SiPastiTheme {
        StopWatchDialog(
            watch = SampleData.activeWatch,
            onConfirm = {},
            onDismiss = {},
        )
    }
}

@Preview
@Composable
private fun RemoveFinishedWatchDialogPreview() {
    SiPastiTheme {
        StopWatchDialog(
            watch = SampleData.reachedWatch,
            onConfirm = {},
            onDismiss = {},
        )
    }
}
