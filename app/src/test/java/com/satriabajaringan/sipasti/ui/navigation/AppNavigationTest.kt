package com.satriabajaringan.sipasti.ui.navigation

import org.junit.Assert.assertEquals
import org.junit.Test

class AppNavigationTest {
    @Test
    fun `pemakaian pertama lewat Share langsung ke chat tanpa layar penjelasan`() {
        assertEquals(AppScreen.CHAT, initialScreen(hasSeenOnboarding = false, request = AppDestination.CHAT))
        assertEquals(AppScreen.ONBOARDING, initialScreen(hasSeenOnboarding = false, request = null))
    }

    @Test
    fun `notifikasi Beranda hanya langsung ke Beranda kalau penjelasan sudah pernah dilihat`() {
        assertEquals(AppScreen.ONBOARDING, initialScreen(hasSeenOnboarding = false, request = AppDestination.HOME))
        assertEquals(AppScreen.HOME, initialScreen(hasSeenOnboarding = true, request = AppDestination.HOME))
        assertEquals(AppScreen.CHAT, initialScreen(hasSeenOnboarding = true, request = AppDestination.CHAT))
        assertEquals(AppScreen.HOME, initialScreen(hasSeenOnboarding = true, request = null))
    }
}
