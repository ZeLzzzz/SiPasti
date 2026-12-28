package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

/** Satu gelembung di chat. */
@Serializable
sealed interface ChatMessage {
    @Serializable
    @SerialName("user")
    data class FromUser(
        val text: String,
        /** Barang yang ikut terkirim, untuk ditampilkan. */
        val products: List<ProductCard> = emptyList(),
        /** Barang yang sama, dalam bentuk yang dikirim ke server. */
        val links: List<ChatLink> = emptyList(),
    ) : ChatMessage

    @Serializable
    @SerialName("sipasti")
    data class FromSiPasti(
        val answer: String,
        val cards: List<ProductCard> = emptyList(),
        val sources: List<Source> = emptyList(),
    ) : ChatMessage
}

@Serializable
data class SavedChat(
    val id: String,
    /** Kunci obrolan di server. Hilang 7 hari setelah terakhir dipakai. */
    val sessionId: String? = null,
    val messages: List<ChatMessage>,
    val suggestions: List<String> = emptyList(),
    val lastUsedAt: Long,
) {
    val title: String
        get() {
            val first = messages.firstNotNullOfOrNull { it as? ChatMessage.FromUser }
            return first?.products?.firstOrNull()?.title ?: first?.text.orEmpty()
        }
}

/** Isi file riwayat. */
@Serializable
data class ChatArchive(
    /** Chat yang sedang dibuka, supaya tetap ada saat aplikasi dimatikan Android. */
    val currentId: String? = null,
    /** Yang terakhir dipakai paling atas. */
    val chats: List<SavedChat> = emptyList(),
)
