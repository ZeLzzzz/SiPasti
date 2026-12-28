package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.util.ratingText
import com.satriabajaringan.sipasti.util.rupiah

/** Barang di dalam jawaban. Mengetuknya membuka halaman toko. */
@Composable
fun ProductCardView(product: ProductCard, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Card(onClick = onClick, modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.padding(12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            ProductImage(url = product.imageUrl, size = 72.dp)
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    text = product.title.orEmpty(),
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
                // Harga Shopee tidak terbaca. Barisnya dihilangkan, jangan pernah "Rp0".
                product.priceIdr?.let { Text(rupiah(it), fontWeight = FontWeight.Bold) }
                product.variant?.let { Text("Varian: $it", style = MaterialTheme.typography.bodySmall) }
                val shopAndRating = listOfNotNull(
                    product.shop,
                    product.rating?.let { "Rating " + ratingText(it, product.ratingCount) },
                )
                if (shopAndRating.isNotEmpty()) {
                    Text(shopAndRating.joinToString(" · "), style = MaterialTheme.typography.bodySmall)
                }
                val shopName = product.marketplace ?: "toko"
                Text(
                    text = if (product.priceIdr == null) "Lihat harga di $shopName" else "Buka di $shopName",
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Preview
@Composable
private fun ProductCardPreview() {
    SiPastiTheme {
        Surface { ProductCardView(SampleData.earphone, onClick = {}) }
    }
}

@Preview
@Composable
private fun ProductCardWithoutPricePreview() {
    SiPastiTheme {
        Surface { ProductCardView(SampleData.shopeeEarphone, onClick = {}) }
    }
}
