package com.satriabajaringan.sipasti.ui.preview

import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.PriceWatchProposal
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.ProposalState
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.Source
import com.satriabajaringan.sipasti.data.model.Step
import com.satriabajaringan.sipasti.ui.chat.ChatError
import com.satriabajaringan.sipasti.ui.chat.ChatUiState
import com.satriabajaringan.sipasti.ui.chat.ProposalUiState
import com.satriabajaringan.sipasti.ui.home.HomeChat
import com.satriabajaringan.sipasti.ui.home.HomeUiState
import com.satriabajaringan.sipasti.ui.home.HomeWatch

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
    /** Share berikutnya saat chat-nya sudah berisi. */
    val chatWithNewCard = chatAnswer.copy(basket = listOf(cheapItem), suggestions = chatTwoCards.suggestions)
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

    val mouse = ProductCard(
        title = "Logitech Pebble 2 M350s Silent Bluetooth Mouse - White",
        priceIdr = 373_000,
        variant = "White",
        marketplace = "Tokopedia",
        shop = "Logitech Official Store",
        url = "https://www.tokopedia.com/contoh/logitech-pebble-2",
    )

    val watchProposal = PriceWatchProposal(
        id = "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11",
        type = "price_watch",
        product = mouse,
        targetPriceIdr = 350_000,
        checkEveryHours = 6,
        days = 14,
        expiresAt = "2027-01-02T10:00:00Z",
    )

    val activeWatch = PriceWatch(
        id = watchProposal.id,
        status = "active",
        product = mouse,
        startPriceIdr = 373_000,
        targetPriceIdr = 350_000,
        lastPriceIdr = 373_000,
        checkEveryHours = 6,
        approvedAt = "2027-01-01T10:05:00Z",
        lastCheckedAt = "2027-01-01T10:05:01Z",
        nextCheckAt = "2027-01-01T16:05:01Z",
        endsAt = "2027-01-15T10:05:00Z",
    )

    val activeWatchFirstCheckFailed = activeWatch.copy(
        id = "watch-no-price",
        lastPriceIdr = null,
        lastCheckedAt = null,
    )

    val reachedWatch = activeWatch.copy(
        id = "watch-reached",
        product = earphone,
        startPriceIdr = 565_000,
        targetPriceIdr = 500_000,
        lastPriceIdr = 489_000,
        status = "reached",
        nextCheckAt = null,
        reachedAt = "2027-01-02T04:05:00Z",
    )

    val unavailableWatch = activeWatch.copy(
        id = "watch-unavailable",
        product = cheapEarphone,
        startPriceIdr = 21_999,
        targetPriceIdr = 18_000,
        lastPriceIdr = 21_999,
        status = "unavailable",
        nextCheckAt = null,
    )

    val endedWatch = activeWatch.copy(
        id = "watch-ended",
        status = "ended",
        nextCheckAt = null,
    )

    val proposalWaiting = ProposalUiState(proposal = watchProposal, state = ProposalState.WAITING)
    val proposalBusy = ProposalUiState(proposal = watchProposal, state = ProposalState.WAITING, isBusy = true)
    val proposalError = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.WAITING,
        errorMessage = "Koneksi terputus. Cek internetmu, lalu coba lagi.",
    )
    /** Waktu tetap 10 detik sesudah activeWatch.lastCheckedAt, untuk Preview "Dicek barusan". */
    private const val SAMPLE_JUST_NOW_MS = 1_798_797_911_000L

    /** Waktu tetap 2 jam sesudah activeWatch.lastCheckedAt, untuk Preview jam cek. */
    private const val SAMPLE_LATER_MS = 1_798_805_101_000L

    val proposalApproved = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.APPROVED,
        approvedWatch = activeWatch,
        firstCheckedAt = activeWatch.lastCheckedAt,
        nowMillis = SAMPLE_LATER_MS,
    )
    val proposalApprovedJustNow = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.APPROVED,
        approvedWatch = activeWatch,
        firstCheckedAt = activeWatch.lastCheckedAt,
        nowMillis = SAMPLE_JUST_NOW_MS,
    )
    val proposalApprovedFailedCheck = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.APPROVED,
        approvedWatch = activeWatchFirstCheckFailed,
        firstCheckedAt = "",
        nowMillis = SAMPLE_LATER_MS,
    )
    val proposalReached = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.APPROVED,
        approvedWatch = activeWatch.copy(
            status = "reached",
            lastPriceIdr = 335_000,
            lastCheckedAt = "2027-01-02T04:05:00.000Z",
            nextCheckAt = null,
            reachedAt = "2027-01-02T04:05:00.000Z",
        ),
        firstCheckedAt = activeWatch.lastCheckedAt,
        nowMillis = SAMPLE_LATER_MS,
    )
    val proposalStopped = ProposalUiState(
        proposal = watchProposal,
        state = ProposalState.STOPPED,
        approvedWatch = activeWatch,
    )
    val proposalRefused = ProposalUiState(proposal = watchProposal, state = ProposalState.REFUSED)

    val answerWithProposal = ChatMessage.FromSiPasti(
        answer = "Harganya sekarang **Rp373.000**. Aku bisa bantu pantau kalau turun ke **Rp350.000** atau kurang, setujui dulu di bawah ya.",
        proposal = watchProposal,
    )

    val answerWithProposalAndCards = answerWithProposal.copy(
        cards = listOf(mouse, earphone),
    )

    val chatProposal = ChatUiState(
        productName = mouse.title,
        savedTitle = mouse.title.orEmpty(),
        messages = listOf(
            ChatMessage.FromUser("kemahalan, kabarin kalau di bawah 350 ribu", products = listOf(mouse)),
            answerWithProposalAndCards,
        ),
    )

    val homeWatches = listOf(
        HomeWatch(watch = activeWatch, lastCheckedText = "Dicek barusan"),
        HomeWatch(watch = reachedWatch, lastCheckedText = "Dicek terakhir 2 Jan, 11.05"),
        HomeWatch(watch = unavailableWatch, lastCheckedText = "Dicek terakhir 1 Jan, 23.05"),
        HomeWatch(watch = endedWatch, lastCheckedText = "Dicek terakhir 15 Jan, 17.05"),
    )

    val homeWithWatches = home.copy(watches = homeWatches.take(2))
}
