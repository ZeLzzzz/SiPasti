package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

const val MAX_TITLE_LENGTH = 100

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
        /** Hanya jempol yang sudah diterima server. */
        val rating: Rating = Rating.NONE,
        /** Dibuat saat pertama dinilai, lalu dipakai terus supaya jempol berikutnya menggantikan yang lama. */
        val feedbackId: String? = null,
        /** Pengajuan pantauan harga yang ikut di jawaban ini. */
        val proposal: PriceWatchProposal? = null,
        val proposalState: ProposalState = ProposalState.WAITING,
        /** Keadaan terakhir pantauan yang disetujui; diperbarui setiap daftar pantauan berubah. */
        val approvedWatch: PriceWatch? = null,
        /** Waktu cek pertama saat baru disetujui, untuk membedakan cek pertama dari cek berikutnya. */
        val firstCheckedAt: String? = null,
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
    /** Nama dari "Ganti nama". null: memakai nama barang atau pertanyaan pertama. */
    val customTitle: String? = null,
    val isPinned: Boolean = false,
) {
    val title: String get() = customTitle ?: defaultTitle(messages)
}

/** Nama barang pertama, atau pertanyaan pertama kalau tanpa barang. */
fun defaultTitle(messages: List<ChatMessage>): String {
    val first = messages.firstNotNullOfOrNull { it as? ChatMessage.FromUser }
    return first?.products?.firstOrNull()?.title ?: first?.text.orEmpty()
}

/** Isi file riwayat. */
@Serializable
data class ChatArchive(
    /** Chat yang sedang dibuka, supaya tetap ada saat aplikasi dimatikan Android. */
    val currentId: String? = null,
    /** Yang terakhir dipakai paling atas. */
    val chats: List<SavedChat> = emptyList(),
)
