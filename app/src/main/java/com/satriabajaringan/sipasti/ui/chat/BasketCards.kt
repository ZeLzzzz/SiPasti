package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedCard
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.ui.components.ProductImage
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.util.rupiah

/** Barang dari Share di atas kolom ketik, paling banyak tiga. */
@Composable
fun BasketCards(basket: List<BasketItem>, actions: ChatActions, modifier: Modifier = Modifier) {
    if (basket.isEmpty()) return
    Column(
        modifier = modifier
            .heightIn(max = 240.dp) // sisanya digulung, supaya obrolan tetap terlihat
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        basket.forEach { BasketCard(it, actions) }
    }
}

@Composable
private fun BasketCard(item: BasketItem, actions: ChatActions) {
    OutlinedCard(Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(start = 12.dp, top = 8.dp, bottom = 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                when {
                    item.errorMessage != null -> Text(item.errorMessage)
                    item.preview == null -> LoadingProduct()
                    item.isGone -> Text("Produk ini sudah tidak ada. Hapus, lalu coba link lain.")
                    item.needsName -> OutlinedTextField(
                        value = item.typedName,
                        onValueChange = { actions.onProductNameChange(item.url, it) },
                        label = { Text("Ketik nama barangnya") },
                        singleLine = true,
                    )
                    else -> ReadyProduct(item.preview)
                }
            }
            if (item.errorMessage != null) {
                TextButton(onClick = { actions.onReloadProduct(item.url) }) { Text("Coba lagi") }
            }
            TextButton(onClick = { actions.onRemoveProduct(item.url) }) { Text("Hapus") }
        }
    }
}

@Composable
private fun LoadingProduct() {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
        Text("Membuka produk...")
    }
}

@Composable
private fun ReadyProduct(product: ProductCard) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        ProductImage(url = product.imageUrl, size = 48.dp)
        Column {
            Text(
                text = product.title.orEmpty(),
                style = MaterialTheme.typography.titleSmall,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            // Harga Shopee tidak terbaca. Barisnya dihilangkan, jangan pernah "Rp0".
            product.priceIdr?.let { price ->
                Text(
                    text = listOfNotNull(rupiah(price), product.variant).joinToString(" · "),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Text(
                text = listOfNotNull(product.marketplace, product.shop).joinToString(" · "),
                style = MaterialTheme.typography.bodySmall,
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
