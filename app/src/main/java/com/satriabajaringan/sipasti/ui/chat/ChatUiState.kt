package com.satriabajaringan.sipasti.ui.chat

import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.Step

/** Semua yang ditampilkan layar chat. */
data class ChatUiState(
    /** Nama barang pertama di chat ini, untuk baris atas. */
    val productName: String? = null,
    /** Nama dari "Ganti nama", dipakai menggantikan productName. */
    val customTitle: String? = null,
    /** Nama chat ini di Riwayat, untuk isi awal "Ganti nama" dan penanda "Lanjut di". */
    val savedTitle: String = "",
    val isPinned: Boolean = false,
    val messages: List<ChatMessage> = emptyList(),
    /** SiPasti sedang menjawab. */
    val isWorking: Boolean = false,
    /** Yang sedang dan sudah dikerjakan, misalnya "Membuka tokopedia.com". */
    val steps: List<Step> = emptyList(),
    /** Jawaban yang sedang ditulis. Kosong kalau belum mulai. */
    val writing: String = "",
    val error: ChatError? = null,
    /** Pertanyaan yang bisa langsung diketuk. */
    val suggestions: List<String> = emptyList(),
    /** Barang di atas kolom ketik, yang belum ditanyakan. */
    val basket: List<BasketItem> = emptyList(),
    /** Pemberitahuan sesudah Share, misalnya kalau barangnya sudah tiga. */
    val notice: String? = null,
    val isKeyMissing: Boolean = false,
    val feedback: FeedbackUiState = FeedbackUiState(),
    /** Status pengiriman atau gagal per id pengajuan pantauan harga. */
    val proposalActions: Map<String, ProposalActionUiState> = emptyMap(),
    /** Minta izin notifikasi sekali sesudah persetujuan pantauan pertama. */
    val askNotificationPermission: Boolean = false,
    /** Waktu sekarang untuk menentukan "Dicek barusan" pada kartu pantauan. */
    val nowMillis: Long = System.currentTimeMillis(),
) {
    val canSend get() = !isWorking && basket.all { it.isReady }

    /** Barang yang menunggu akan ditanyakan di chat yang sudah berisi, jadi user boleh memilih chat baru. */
    val canMoveBasketToNewChat get() = messages.isNotEmpty() && basket.isNotEmpty()
}

data class ProposalActionUiState(
    val isBusy: Boolean = false,
    val errorMessage: String? = null,
)

/** Dialog "Kirim masukan". Ketikannya sendiri ada di ChatRoute, seperti kolom ketik. */
data class FeedbackUiState(
    /** Berganti sesudah masukan terkirim, tanda bahwa ketikannya boleh dikosongkan. */
    val draftId: String = "",
    val isOpen: Boolean = false,
    val isSending: Boolean = false,
    val errorMessage: String? = null,
)

data class ChatError(val message: String, val buttonText: String)

/** Semua yang bisa dilakukan user di layar chat. Di Preview cukup ChatActions(). */
data class ChatActions(
    val onInputChange: (String) -> Unit = {},
    val onSend: () -> Unit = {},
    val onSuggestionClick: (String) -> Unit = {},
    val onRetry: () -> Unit = {},
    val onNewChat: () -> Unit = {},
    val onOpenInApp: () -> Unit = {},
    val onClose: () -> Unit = {},
    val onOpenLink: (url: String) -> Unit = {},
    val onOpenProduct: (ProductCard) -> Unit = {},
    val onRemoveProduct: (url: String) -> Unit = {},
    val onReloadProduct: (url: String) -> Unit = {},
    val onProductNameChange: (url: String, name: String) -> Unit = { _, _ -> },
    val onDismissNotice: () -> Unit = {},
    /** index: urutan jawabannya di messages. */
    val onRate: (index: Int, rating: Rating) -> Unit = { _, _ -> },
    val onCopyAnswer: (answer: String) -> Unit = {},
    val onShareAnswer: (answer: String) -> Unit = {},
    val onPin: (isPinned: Boolean) -> Unit = {},
    val onRename: (title: String) -> Unit = {},
    val onDelete: () -> Unit = {},
    val onOpenFeedback: () -> Unit = {},
    val onCloseFeedback: () -> Unit = {},
    val onFeedbackTextChange: (String) -> Unit = {},
    val onSendFeedback: () -> Unit = {},
    val onApproveProposal: (index: Int, targetPriceIdr: Long?, days: Int?) -> Unit = { _, _, _ -> },
    val onRefuseProposal: (index: Int) -> Unit = {},
)
