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
import java.util.UUID

enum class AppDestination { HOME, CHAT }

data class AppNavigationRequest(
    val destination: AppDestination,
    val token: String = UUID.randomUUID().toString(),
)

internal enum class AppScreen { ONBOARDING, HOME, CHAT, SETTINGS }

internal fun initialScreen(
    hasSeenOnboarding: Boolean,
    request: AppDestination?,
): AppScreen = when (request) {
    AppDestination.CHAT -> AppScreen.CHAT
    AppDestination.HOME -> AppScreen.HOME
    null -> if (hasSeenOnboarding) AppScreen.HOME else AppScreen.ONBOARDING
}

/** Menentukan layar mana yang tampil saat aplikasi dibuka. */
@Composable
fun AppNavigation(
    preferences: AppPreferences,
    isKeyMissing: Boolean,
    navigationRequest: AppNavigationRequest? = null,
) {
    var screen by rememberSaveable {
        mutableStateOf(initialScreen(preferences.hasSeenOnboarding, navigationRequest?.destination))
    }
    var handledToken by rememberSaveable { mutableStateOf(navigationRequest?.token) }

    LaunchedEffect(navigationRequest) {
        val request = navigationRequest ?: return@LaunchedEffect
        if (request.token == handledToken) return@LaunchedEffect
        handledToken = request.token
        screen = when (request.destination) {
            AppDestination.HOME -> AppScreen.HOME
            AppDestination.CHAT -> AppScreen.CHAT
        }
    }

    // Penjelasan Share yang dibuka lagi dari Pengaturan kembali ke Pengaturan.
    val previous = when (screen) {
        AppScreen.HOME -> null
        AppScreen.CHAT, AppScreen.SETTINGS -> AppScreen.HOME
        AppScreen.ONBOARDING -> if (preferences.hasSeenOnboarding) AppScreen.SETTINGS else null
    }
    BackHandler(enabled = previous != null) { previous?.let { screen = it } }

    when (screen) {
        AppScreen.ONBOARDING -> OnboardingScreen(
            doneText = if (previous == null) "Mulai" else "Selesai",
            onDone = {
                screen = previous ?: AppScreen.HOME
                preferences.hasSeenOnboarding = true
            },
        )
        AppScreen.HOME -> HomeRoute(
            onOpenChat = { screen = AppScreen.CHAT },
            onOpenSettings = { screen = AppScreen.SETTINGS },
        )
        AppScreen.CHAT -> ChatRoute(closeText = "Kembali", onClose = { screen = AppScreen.HOME })
        AppScreen.SETTINGS -> SettingsScreen(
            state = SettingsUiState(version = BuildConfig.VERSION_NAME, isKeyMissing = isKeyMissing),
            onBack = { screen = AppScreen.HOME },
            onOpenGuide = { screen = AppScreen.ONBOARDING },
        )
    }
}
