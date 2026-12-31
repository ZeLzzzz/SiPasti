package com.satriabajaringan.sipasti.ui.chat

import org.junit.Assert.assertFalse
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
}
