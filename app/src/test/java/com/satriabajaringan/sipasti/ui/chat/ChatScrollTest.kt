package com.satriabajaringan.sipasti.ui.chat

import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.PriceWatchProposal
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.ProposalState
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatScrollTest {
    @Test
    fun `tombol ke bawah tidak muncul kalau sisa di bawah viewport sedikit, walau percakapan panjang`() {
        // Sisa ~120dp (baris salin, jempol, catatan kaki) dengan batas 200dp (600px di 3x density).
        assertFalse(
            shouldShowScrollDown(
                canScrollForward = true,
                totalItemsCount = 3, // 1 tanya + 1 jawab + chat-bottom
                lastVisibleIndex = 1,
                lastVisibleEndOffset = 1360,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
        // Percakapan panjang (24 pesan + chat-bottom), tetapi yang tersisa di bawah layar tetap sedikit.
        assertFalse(
            shouldShowScrollDown(
                canScrollForward = true,
                totalItemsCount = 25,
                lastVisibleIndex = 23,
                lastVisibleEndOffset = 1600,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
        // Penanda chat-bottom sudah masuk layar atau tidak bisa digulung lagi.
        assertFalse(
            shouldShowScrollDown(
                canScrollForward = true,
                totalItemsCount = 25,
                lastVisibleIndex = 24,
                lastVisibleEndOffset = 1020,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
        assertFalse(
            shouldShowScrollDown(
                canScrollForward = false,
                totalItemsCount = 25,
                lastVisibleIndex = 23,
                lastVisibleEndOffset = 2000,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
    }

    @Test
    fun `tombol ke bawah muncul kalau sisa item terakhir cukup panjang atau ada pesan penuh di bawah`() {
        // Sisa item terakhir melewati batas 200dp (601px > 600px).
        assertTrue(
            shouldShowScrollDown(
                canScrollForward = true,
                totalItemsCount = 25,
                lastVisibleIndex = 23,
                lastVisibleEndOffset = 1601,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
        // User menggulung ke atas sehingga minimal satu item isi penuh belum terlihat di bawah layar.
        assertTrue(
            shouldShowScrollDown(
                canScrollForward = true,
                totalItemsCount = 25,
                lastVisibleIndex = 22,
                lastVisibleEndOffset = 1050,
                viewportEndOffset = 1000,
                minHiddenPx = 600,
            ),
        )
    }

    @Test
    fun `gulungan keyboard tidak menarik dua kali saat LazyColumn sudah menarik di ujung bawah`() {
        // Keyboard naik: tinggi viewport menyusut 770px, gulung maju 770px.
        val open = keyboardResizeScroll(lastHeight = 2000, height = 1230, shift = 0f, autoPulledBack = 0)
        assertEquals(770f, open.delta, 0.01f)
        assertEquals(0f, open.baseShift, 0.01f)

        // Keyboard turun di ujung bawah daftar: LazyColumn sudah otomatis menarik 770px, jadi tidak perlu mundur lagi.
        val closeAtBottom = keyboardResizeScroll(lastHeight = 1230, height = 2000, shift = 770f, autoPulledBack = 770)
        assertEquals(0f, closeAtBottom.delta, 0.01f)
        assertEquals(0f, closeAtBottom.baseShift, 0.01f)

        // Keyboard turun dekat ujung bawah (ada 30px di bawah viewport): LazyColumn menarik 740px, sisanya 30px.
        val closeNearBottom = keyboardResizeScroll(lastHeight = 1230, height = 2000, shift = 770f, autoPulledBack = 740)
        assertEquals(-30f, closeNearBottom.delta, 0.01f)
        assertEquals(30f, closeNearBottom.baseShift, 0.01f)

        // Keyboard turun di tengah obrolan (tidak ada tarikan otomatis): mundur penuh 770px.
        val closeMiddle = keyboardResizeScroll(lastHeight = 1230, height = 2000, shift = 770f, autoPulledBack = 0)
        assertEquals(-770f, closeMiddle.delta, 0.01f)
        assertEquals(770f, closeMiddle.baseShift, 0.01f)

        // User sudah menggulung sendiri (shift = 0): menutup keyboard tidak menggesernya.
        val closeAfterDrag = keyboardResizeScroll(lastHeight = 1230, height = 2000, shift = 0f, autoPulledBack = 0)
        assertEquals(0f, closeAfterDrag.delta, 0.01f)
        assertEquals(0f, closeAfterDrag.baseShift, 0.01f)
    }

    @Test
    fun `tarikan otomatis LazyColumn dihitung dari perubahan offset item yang sama`() {
        assertEquals(770, measuredAutoPullBack(mapOf(4 to -600, 5 to 200), mapOf(3 to -100, 4 to 170, 5 to 970)))
        assertEquals(0, measuredAutoPullBack(mapOf(4 to -600), mapOf(4 to -600)))
        assertEquals(0, measuredAutoPullBack(mapOf(4 to 100), mapOf(5 to 100)))
    }

    @Test
    fun `kotak bringIntoView tombol pengajuan menambah ruang ekstra di bawah baris tombol`() {
        assertNull(proposalButtonsBringIntoViewRect(rowWidthPx = 0, rowHeightPx = 120, extraBottomPx = 160))
        assertNull(proposalButtonsBringIntoViewRect(rowWidthPx = 900, rowHeightPx = 0, extraBottomPx = 160))
        val rect = proposalButtonsBringIntoViewRect(rowWidthPx = 900, rowHeightPx = 126, extraBottomPx = 168)!!
        assertEquals(0f, rect.left, 0.01f)
        assertEquals(0f, rect.top, 0.01f)
        assertEquals(900f, rect.right, 0.01f)
        assertEquals(294f, rect.bottom, 0.01f)
    }

    @Test
    fun `hanya jawaban selesai dengan pengajuan pantauan yang menunggu yang menggeser tombol ke layar`() {
        val proposal = PriceWatchProposal(
            id = "prop-1",
            type = "price_watch",
            product = ProductCard(title = "Mouse"),
            targetPriceIdr = 320_000,
            checkEveryHours = 6,
            days = 14,
            expiresAt = "2027-01-02T00:00:00Z",
        )
        val waitingAnswer = ChatMessage.FromSiPasti(answer = "Siap", proposal = proposal, proposalState = ProposalState.WAITING)

        assertTrue(hasTrailingWaitingProposal(ChatUiState(messages = listOf(ChatMessage.FromUser("promo"), waitingAnswer))))
        assertFalse(hasTrailingWaitingProposal(ChatUiState(messages = listOf(waitingAnswer), isWorking = true)))
        assertFalse(hasTrailingWaitingProposal(ChatUiState(messages = listOf(waitingAnswer.copy(proposalState = ProposalState.APPROVED)))))
        assertFalse(hasTrailingWaitingProposal(ChatUiState(messages = listOf(waitingAnswer.copy(proposalState = ProposalState.REFUSED)))))
        assertFalse(hasTrailingWaitingProposal(ChatUiState(messages = listOf(ChatMessage.FromSiPasti(answer = "Biasa")))))
        assertFalse(hasTrailingWaitingProposal(ChatUiState(messages = listOf(waitingAnswer, ChatMessage.FromUser("tanya lagi")))))
    }
}
