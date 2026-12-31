package com.satriabajaringan.sipasti.util

import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.widget.Toast
import androidx.core.net.toUri
import com.satriabajaringan.sipasti.data.model.ProductCard

/** Membuka aplikasi toko kalau terpasang, atau browser. Satu tempat untuk seluruh aplikasi. */
fun Context.openLink(url: String, variant: String? = null, marketplace: String? = null) {
    try {
        startActivity(Intent(Intent.ACTION_VIEW, url.toUri()))
        variantReminder(url, variant, marketplace)?.let { reminder ->
            Toast.makeText(this, reminder, Toast.LENGTH_LONG).show()
        }
    } catch (_: ActivityNotFoundException) {
        Toast.makeText(this, "Tidak ada aplikasi untuk membuka link ini.", Toast.LENGTH_SHORT).show()
    }
}

/** Membuka halaman produk, dengan pengingat varian untuk Tokopedia bila produknya punya varian. */
fun Context.openProduct(product: ProductCard) {
    val url = product.url?.takeIf { it.isNotBlank() } ?: return
    openLink(url = url, variant = product.variant, marketplace = product.marketplace)
}
