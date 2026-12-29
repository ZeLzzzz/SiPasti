package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.ratingText
import com.satriabajaringan.sipasti.util.rupiah

/** Barang di dalam jawaban. Mengetuknya membuka halaman toko. */
@Composable
fun ProductCardView(product: ProductCard, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Card(
        onClick = onClick,
        modifier = modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            contentColor = MaterialTheme.colorScheme.onSurface,
        ),
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
                verticalAlignment = Alignment.Top,
            ) {
                ProductImage(url = product.imageUrl, size = 64.dp)
                Column(
                    modifier = Modifier.weight(1f),
                    verticalArrangement = Arrangement.spacedBy(3.dp),
                ) {
                    Text(
                        text = product.title.orEmpty(),
                        style = MaterialTheme.typography.titleSmall,
                        color = MaterialTheme.colorScheme.onSurface,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                    // Harga Shopee tidak terbaca. Barisnya dihilangkan, jangan pernah "Rp0".
                    product.priceIdr?.let { price ->
                        Text(
                            text = rupiah(price),
                            style = MaterialTheme.typography.bodyLarge.copy(
                                fontWeight = FontWeight.Bold,
                                fontFeatureSettings = "tnum",
                            ),
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                    }
                    product.variant?.let { variant ->
                        Text(
                            text = "Varian: $variant",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    if (product.shop != null || product.rating != null) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            product.shop?.let { shop ->
                                Text(
                                    text = shop,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f, fill = false),
                                )
                            }
                            if (product.shop != null && product.rating != null) {
                                Text(
                                    text = "·",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                                )
                            }
                            product.rating?.let { rating ->
                                Icon(
                                    painter = painterResource(R.drawable.ic_star_filled),
                                    contentDescription = "Rating",
                                    modifier = Modifier.size(13.dp),
                                    tint = MaterialTheme.sipastiColors.ratingStar,
                                )
                                Text(
                                    text = ratingText(rating, product.ratingCount),
                                    style = MaterialTheme.typography.bodySmall.copy(fontFeatureSettings = "tnum"),
                                    color = MaterialTheme.sipastiColors.onSurfaceMuted,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }
            }
            val shopName = product.marketplace ?: "toko"
            val actionLabel = if (product.priceIdr == null) {
                "Lihat harga di $shopName"
            } else {
                "Buka di $shopName"
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.End,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = actionLabel,
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                Icon(
                    painter = painterResource(R.drawable.ic_external_link),
                    contentDescription = null,
                    modifier = Modifier
                        .padding(start = 6.dp)
                        .size(16.dp),
                    tint = MaterialTheme.colorScheme.primary,
                )
            }
        }
    }
}

@Preview
@Composable
private fun ProductCardPreview() {
    SiPastiTheme {
        Surface {
            ProductCardView(SampleData.earphone, onClick = {}, modifier = Modifier.padding(16.dp))
        }
    }
}

@Preview(fontScale = 2f)
@Composable
private fun ProductCardLargeFontPreview() {
    SiPastiTheme {
        Surface {
            ProductCardView(SampleData.earphone, onClick = {}, modifier = Modifier.padding(16.dp))
        }
    }
}

@Preview
@Composable
private fun ProductCardWithoutPricePreview() {
    SiPastiTheme {
        Surface {
            ProductCardView(SampleData.shopeeEarphone, onClick = {}, modifier = Modifier.padding(16.dp))
        }
    }
}
