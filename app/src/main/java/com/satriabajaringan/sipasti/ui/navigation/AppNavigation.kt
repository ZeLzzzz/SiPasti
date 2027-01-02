package com.satriabajaringan.sipasti.ui.navigation

import androidx.activity.compose.BackHandler
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import com.satriabajaringan.sipasti.BuildConfig
import com.satriabajaringan.sipasti.data.local.AppPreferences
import com.satriabajaringan.sipasti.ui.chat.ChatRoute
import com.satriabajaringan.sipasti.ui.home.HomeRoute
import com.satriabajaringan.sipasti.ui.onboarding.OnboardingScreen
import com.satriabajaringan.sipasti.ui.settings.SettingsScreen
import com.satriabajaringan.sipasti.ui.settings.SettingsUiState

private enum class Screen { ONBOARDING, HOME, CHAT, SETTINGS }

/** Menentukan layar mana yang tampil saat aplikasi dibuka dari ikonnya. */
@Composable
fun AppNavigation(
    preferences: AppPreferences,
    isKeyMissing: Boolean,
    openHomeSignal: Int = 0,
) {
    var screen by rememberSaveable {
        mutableStateOf(if (preferences.hasSeenOnboarding) Screen.HOME else Screen.ONBOARDING)
    }

    LaunchedEffect(openHomeSignal) {
        if (openHomeSignal > 0 && preferences.hasSeenOnboarding) {
            screen = Screen.HOME
        }
    }

    // Penjelasan Share yang dibuka lagi dari Pengaturan kembali ke Pengaturan.
    val previous = when (screen) {
        Screen.HOME -> null
        Screen.CHAT, Screen.SETTINGS -> Screen.HOME
        Screen.ONBOARDING -> if (preferences.hasSeenOnboarding) Screen.SETTINGS else null
    }
    BackHandler(enabled = previous != null) { previous?.let { screen = it } }

    when (screen) {
        Screen.ONBOARDING -> OnboardingScreen(
            doneText = if (previous == null) "Mulai" else "Selesai",
            onDone = {
                screen = previous ?: Screen.HOME
                preferences.hasSeenOnboarding = true
            },
        )
        Screen.HOME -> HomeRoute(
            onOpenChat = { screen = Screen.CHAT },
            onOpenSettings = { screen = Screen.SETTINGS },
        )
        Screen.CHAT -> ChatRoute(closeText = "Kembali", onClose = { screen = Screen.HOME })
        Screen.SETTINGS -> SettingsScreen(
            state = SettingsUiState(version = BuildConfig.VERSION_NAME, isKeyMissing = isKeyMissing),
            onBack = { screen = Screen.HOME },
            onOpenGuide = { screen = Screen.ONBOARDING },
        )
    }
}
