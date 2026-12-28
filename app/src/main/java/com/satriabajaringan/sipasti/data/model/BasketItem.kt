package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.Serializable
import kotlinx.serialization.Transient

/** Barang di atas kolom ketik, yang ikut terkirim bersama pertanyaan berikutnya. */
@Serializable
data class BasketItem(
    val url: String,
    /** Seluruh teks dari tombol Share. */
    val sharedText: String,
    /** null selama masih dibuka, atau kalau gagal (lihat errorMessage). */
    val preview: ProductCard? = null,
    /** Diketik user kalau namanya tidak terbaca. */
    val typedName: String = "",
    @Transient val errorMessage: String? = null,
) {
    val isGone get() = preview?.pageStatus == "gone"
    val isReady get() = preview != null && !isGone
    val needsName get() = isReady && preview?.nameFound == false
    val name get() = typedName.trim().ifBlank { preview?.title ?: "Barang dari link" }

    fun toLink() = ChatLink(
        url = preview?.url ?: url,
        text = typedName.trim().ifBlank { sharedText.takeIf { it != url }?.take(1000) },
    )
}
