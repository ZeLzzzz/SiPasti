package com.satriabajaringan.sipasti.util

private val LINK = Regex("""https?://[^\s<>"{}|\\^`\[\]]+""", RegexOption.IGNORE_CASE)
private val HOST = Regex("""^https?://([^/?#]+)""", RegexOption.IGNORE_CASE)

/** Link pertama di teks Share, atau null kalau tidak ada. */
fun findLink(text: String): String? =
    LINK.find(text)?.value?.trimEnd('.', ',', '!', '?', ';', ':', ')')

/**
 * Pengingat singkat saat membuka produk bervarian di Tokopedia, karena aplikasi Tokopedia
 * selalu membuka varian bawaannya. null kalau bukan Tokopedia atau tanpa varian.
 */
fun variantReminder(url: String, variant: String?, marketplace: String? = null): String? {
    val cleanVariant = variant?.trim()?.takeIf { it.isNotEmpty() } ?: return null
    val isTokopedia = marketplace.equals("Tokopedia", ignoreCase = true) || isTokopediaUrl(url)
    if (!isTokopedia) return null
    return "Di Tokopedia, pilih varian $cleanVariant"
}

private fun isTokopediaUrl(url: String): Boolean {
    val host = HOST.find(url)?.groupValues?.get(1)?.lowercase() ?: return false
    return host == "tokopedia.com" || host.endsWith(".tokopedia.com") || host == "tokopedia.link"
}
