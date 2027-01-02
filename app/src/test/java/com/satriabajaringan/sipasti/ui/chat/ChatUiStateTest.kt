package com.satriabajaringan.sipasti.ui.chat

import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ProductCard
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ChatUiStateTest {
    private val question = ChatMessage.FromUser("cocok gak?")
    private val loading = BasketItem(url = "https://a.id/1", sharedText = "")
    private val ready = loading.copy(preview = ProductCard(title = "Gamepad"))

    @Test
    fun `pilihan chat baru hanya ada kalau chat berisi pesan dan ada barang yang menunggu`() {
        assertFalse(ChatUiState().canMoveBasketToNewChat)
        assertFalse(ChatUiState(basket = listOf(ready)).canMoveBasketToNewChat)
        assertFalse(ChatUiState(messages = listOf(question)).canMoveBasketToNewChat)
        assertTrue(ChatUiState(messages = listOf(question), basket = listOf(ready)).canMoveBasketToNewChat)
        assertTrue(ChatUiState(messages = listOf(question), basket = listOf(loading)).canMoveBasketToNewChat)
    }
}
