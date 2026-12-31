package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

// Bentuk data yang dikirim ke dan diterima dari server SiPasti.
// Nama di @SerialName harus sama persis dengan panduan API, jadi jangan diubah.

/** Tanpa sessionId, server memulai chat baru. */
@Serializable
data class ChatRequest(
    @SerialName("session_id") val sessionId: String? = null,
    val message: String = "",
    /** Barang yang dilampirkan, paling banyak 3. */
    val links: List<ChatLink> = emptyList(),
)

@Serializable
data class ChatLink(
    val url: String,
    /** Teks yang ikut dibagikan toko, atau nama barang yang diketik user. */
    val text: String? = null,
)

@Serializable
data class ChatResponse(
    /** null kalau server gagal menyimpan chat-nya. */
    @SerialName("session_id") val sessionId: String? = null,
    /** Markdown ringan. */
    val answer: String,
    /** Sampai 10 barang, yang terbaik dulu. */
    val cards: List<ProductCard> = emptyList(),
    /** Halaman lain yang dibuka. Sering kosong. */
    val sources: List<Source> = emptyList(),
    val suggestions: List<String> = emptyList(),
    /** Pengajuan pantauan harga. null kalau tidak ada. */
    val proposal: PriceWatchProposal? = null,
)

/** Barang di jawaban, atau hasil /preview. */
@Serializable
data class ProductCard(
    /** null kalau namanya tidak ketemu. */
    val title: String? = null,
    /** null di Shopee. */
    @SerialName("price_idr") val priceIdr: Long? = null,
    @SerialName("price_min_idr") val priceMinIdr: Long? = null,
    @SerialName("price_max_idr") val priceMaxIdr: Long? = null,
    /** Varian yang harganya ada di priceIdr. */
    val variant: String? = null,
    val marketplace: String? = null,
    val shop: String? = null,
    val rating: Double? = null,
    /** Jumlah yang memberi bintang, bukan jumlah ulasan. */
    @SerialName("rating_count") val ratingCount: Int? = null,
    /** Membuka varian yang tepat. Pakai apa adanya. */
    val url: String? = null,
    @SerialName("image_url") val imageUrl: String? = null,
    /** Hanya dari /preview. */
    @SerialName("name_found") val nameFound: Boolean = true,
    /** Hanya dari /preview: "read", "unreadable", "gone", atau "no_link". */
    @SerialName("page_status") val pageStatus: String = "read",
)

@Serializable
data class Source(val title: String, val url: String)

/** Satu langkah kerja SiPasti. id yang sama datang dua kali: "running", lalu "done". */
@Serializable
data class Step(val id: Int, val status: String, val message: String) {
    val isDone get() = status == "done"
}
