package com.satriabajaringan.sipasti.ui.chat

import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.Step

/** Semua yang ditampilkan layar chat. */
data class ChatUiState(
    /** Nama barang pertama di chat ini, untuk baris atas. */
    val productName: String? = null,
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
) {
    val canSend get() = !isWorking && basket.all { it.isReady }
}

data class ChatError(val message: String, val buttonText: String)

/** Semua yang bisa dilakukan user di layar chat. Di Preview cukup ChatActions(). */
data class ChatActions(
    val onInputChange: (String) -> Unit = {},
    val onSend: () -> Unit = {},
    val onSuggestionClick: (String) -> Unit = {},
    val onRetry: () -> Unit = {},
    val onNewChat: () -> Unit = {},
    val onClose: () -> Unit = {},
    val onOpenLink: (url: String) -> Unit = {},
    val onRemoveProduct: (url: String) -> Unit = {},
    val onReloadProduct: (url: String) -> Unit = {},
    val onProductNameChange: (url: String, name: String) -> Unit = { _, _ -> },
    val onDismissNotice: () -> Unit = {},
)
