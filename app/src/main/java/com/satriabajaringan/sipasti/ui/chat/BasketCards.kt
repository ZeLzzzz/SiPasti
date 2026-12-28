package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.ui.components.ProductImage
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.rupiah

/** Barang dari Share di atas kolom ketik, paling banyak tiga. Digulung kalau tidak muat. */
@Composable
fun BasketCards(basket: List<BasketItem>, actions: ChatActions, modifier: Modifier = Modifier) {
    if (basket.isEmpty()) return
    Column(
        modifier = modifier
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        basket.forEach { BasketCard(it, actions) }
    }
}

@Composable
private fun BasketCard(item: BasketItem, actions: ChatActions) {
    val isError = item.errorMessage != null
    val containerColor = if (isError) {
        MaterialTheme.sipastiColors.errorPanel
    } else {
        MaterialTheme.colorScheme.surfaceContainerLowest
    }
    val borderColor = if (isError) {
        MaterialTheme.sipastiColors.errorPanelBorder
    } else {
        MaterialTheme.colorScheme.outlineVariant
    }

    OutlinedCard(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 64.dp),
        shape = MaterialTheme.shapes.medium,
        colors = CardDefaults.outlinedCardColors(
            containerColor = containerColor,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ),
        border = BorderStroke(1.dp, borderColor),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(start = 10.dp, end = 4.dp, top = 8.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                when {
                    item.errorMessage != null -> ErrorProduct(
                        reason = item.errorMessage,
                        onRetry = { actions.onReloadProduct(item.url) },
                    )
                    item.preview == null -> LoadingProduct()
                    item.isGone -> GoneProduct()
                    item.needsName -> NamelessProduct(
                        value = item.typedName,
                        onValueChange = { actions.onProductNameChange(item.url, it) },
                    )
                    else -> ReadyProduct(item.preview)
                }
            }
            IconButton(
                onClick = { actions.onRemoveProduct(item.url) },
                modifier = Modifier.size(48.dp),
            ) {
                Icon(
                    painter = painterResource(R.drawable.ic_close),
                    contentDescription = "Hapus",
                    modifier = Modifier.size(20.dp),
                    tint = MaterialTheme.sipastiColors.onSurfaceMuted,
                )
            }
        }
    }
}

@Composable
private fun LoadingProduct() {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(
            modifier = Modifier
                .size(48.dp)
                .clip(MaterialTheme.shapes.small)
                .background(MaterialTheme.colorScheme.surfaceContainer),
            contentAlignment = Alignment.Center,
        ) {
            CircularProgressIndicator(
                modifier = Modifier.size(20.dp),
                strokeWidth = 2.dp,
                color = MaterialTheme.colorScheme.primary,
            )
        }
        Text(
            text = "Membuka produk…",
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun ErrorProduct(reason: String, onRetry: () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(
            text = "Produk belum bisa dibuka",
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.onErrorContainer,
        )
        Text(
            text = reason,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.85f),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        TextButton(
            onClick = onRetry,
            modifier = Modifier.heightIn(min = 48.dp),
        ) {
            Text(
                text = "Coba lagi",
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.primary,
            )
        }
    }
}

@Composable
private fun GoneProduct() {
    Row(
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(
            painter = painterResource(R.drawable.ic_alert_circle),
            contentDescription = null,
            modifier = Modifier.size(20.dp),
            tint = MaterialTheme.colorScheme.error,
        )
        Text(
            text = "Produk ini sudah tidak ada. Hapus, lalu coba link lain.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun NamelessProduct(value: String, onValueChange: (String) -> Unit) {
    OutlinedTextField(
        value = value,
        onValueChange = onValueChange,
        modifier = Modifier.fillMaxWidth(),
        label = { Text("Ketik nama barangnya") },
        singleLine = true,
        shape = MaterialTheme.shapes.small,
        colors = OutlinedTextFieldDefaults.colors(
            focusedBorderColor = MaterialTheme.colorScheme.primary,
            unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
        ),
    )
}

@Composable
private fun ReadyProduct(product: ProductCard) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ProductImage(url = product.imageUrl, size = 48.dp)
        Column(verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Text(
                text = product.title.orEmpty(),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Harga Shopee tidak terbaca. Barisnya dihilangkan, jangan pernah "Rp0".
            product.priceIdr?.let { price ->
                Text(
                    text = listOfNotNull(rupiah(price), product.variant).joinToString(" · "),
                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                text = listOfNotNull(product.marketplace, product.shop).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.sipastiColors.onSurfaceMuted,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

@Preview
@Composable
private fun BasketCardsReadyPreview() {
    SiPastiTheme {
        Surface { BasketCards(listOf(SampleData.readyItem, SampleData.shopeeItem), ChatActions()) }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun BasketCardsLargeFontPreview() {
    SiPastiTheme {
        Surface { BasketCards(listOf(SampleData.readyItem), ChatActions()) }
    }
}

@Preview
@Composable
private fun BasketCardsLoadingPreview() {
    SiPastiTheme {
        Surface { BasketCards(listOf(SampleData.loadingItem), ChatActions()) }
    }
}

@Preview
@Composable
private fun BasketCardsProblemPreview() {
    SiPastiTheme {
        Surface {
            BasketCards(listOf(SampleData.failedItem, SampleData.goneItem, SampleData.namelessItem), ChatActions())
        }
    }
}
