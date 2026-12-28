package com.satriabajaringan.sipasti.ui.preview

import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.Source
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.ui.chat.ChatError
import com.satriabajaringan.sipasti.ui.chat.ChatUiState
import com.satriabajaringan.sipasti.ui.home.HomeChat
import com.satriabajaringan.sipasti.ui.home.HomeUiState

/** Data contoh untuk semua Preview. Aplikasinya sendiri tidak memakai file ini. */
object SampleData {
    val earphone = ProductCard(
        title = "Moondrop CHU 2 DSP In Ear Monitor Earphone With Mic & Type-C Plug - DSP",
        priceIdr = 565_000,
        variant = "DSP",
        marketplace = "Tokopedia",
        shop = "URBAN GEEKS",
        rating = 4.9,
        ratingCount = 584,
        url = "https://www.tokopedia.com/contoh/earphone",
    )
    val cheapEarphone = ProductCard(
        title = "Handsfree JB-12 Headset Gaming Earphone In-Ear Bass with Mic - Putih",
        priceIdr = 21_999,
        variant = "Putih",
        marketplace = "Tokopedia",
        shop = "LIGER OFFICIAL STORE",
        rating = 4.1,
        ratingCount = 96,
        url = "https://www.tokopedia.com/contoh/handsfree",
    )

    /** Harga Shopee memang tidak terbaca. */
    val shopeeEarphone = ProductCard(
        title = "SIMGOT EW300 1DD + 1Planar + 1PZT In Ear Monitor",
        marketplace = "Shopee",
        shop = "Saban Audio Official",
        url = "https://shopee.co.id/contoh",
    )

    val readyItem = BasketItem(url = "https://contoh/1", sharedText = "", preview = earphone)
    val cheapItem = BasketItem(url = "https://contoh/2", sharedText = "", preview = cheapEarphone)
    val shopeeItem = BasketItem(url = "https://contoh/3", sharedText = "", preview = shopeeEarphone)
    val loadingItem = BasketItem(url = "https://contoh/4", sharedText = "")
    val failedItem = BasketItem(
        url = "https://contoh/5",
        sharedText = "",
        errorMessage = "Koneksi terputus. Cek internetmu, lalu coba lagi.",
    )
    val goneItem = BasketItem(url = "https://contoh/6", sharedText = "", preview = ProductCard(pageStatus = "gone"))
    val namelessItem = BasketItem(
        url = "https://contoh/7",
        sharedText = "",
        preview = ProductCard(nameFound = false, pageStatus = "unreadable"),
    )

    val suggestions = listOf("ada yang lebih murah?", "mic-nya bagus buat game?", "bedanya DSP sama NON DSP apa?")
    val markdown = "Mending **Moondrop CHU 2 DSP**, karena colokannya *USB-C*.\n\n" +
        "- **Moondrop**: 4,9 dari 584 penilaian.\n- **JB-12**: colokannya tidak disebut.\n\n" +
        "Lihat juga [halaman ini](https://contoh)."
    val halfWritten = "Mending **Moondrop CHU 2 DSP** kalau kamu mau yang langsung nyambung ke HP tanpa ja"
    val steps = listOf(
        Step(1, "done", "Membaca Handsfree JB-12 Headset Gaming"),
        Step(2, "running", "Membaca ulasan pembeli"),
    )

    val compareQuestion = ChatMessage.FromUser("mending mana?", products = listOf(earphone, cheapEarphone))
    val answer = ChatMessage.FromSiPasti(
        answer = markdown,
        cards = listOf(earphone, cheapEarphone, shopeeEarphone),
        sources = listOf(Source("Review Moondrop CHU 2", "https://contoh/review")),
    )
    val answerTextOnly = ChatMessage.FromSiPasti("Halo! Share barangnya, nanti aku bantu cek.")

    val chatLoadingCard = ChatUiState(basket = listOf(loadingItem), suggestions = listOf("Worth it gak?"))
    val chatTwoCards = ChatUiState(
        basket = listOf(readyItem, cheapItem),
        suggestions = listOf("Mending yang mana?", "Bedanya apa?", "Mana yang lebih worth it?"),
    )
    val chatWorking = ChatUiState(
        productName = earphone.title,
        messages = listOf(compareQuestion),
        isWorking = true,
        steps = steps,
    )
    val chatStreaming = chatWorking.copy(writing = halfWritten)
    val chatAnswer = ChatUiState(
        productName = earphone.title,
        savedTitle = earphone.title.orEmpty(),
        messages = listOf(compareQuestion, answer.copy(rating = Rating.UP)),
        suggestions = suggestions,
    )
    val chatError = ChatUiState(
        productName = earphone.title,
        messages = listOf(compareQuestion),
        error = ChatError("Koneksi terputus. Cek internetmu, lalu coba lagi.", "Coba lagi"),
    )

    val home = HomeUiState(
        chats = listOf(
            HomeChat("1", earphone.title.orEmpty(), "28 Des, 14.05", isPinned = true),
            HomeChat("2", "rice cooker kecil buat kos budget 300rb", "27 Des, 20.31"),
        ),
        hasOpenChat = true,
    )
}
