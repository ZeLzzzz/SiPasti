package com.satriabajaringan.sipasti

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.satriabajaringan.sipasti.ui.navigation.AppDestination
import com.satriabajaringan.sipasti.ui.navigation.AppNavigation
import com.satriabajaringan.sipasti.ui.navigation.AppNavigationRequest
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pintu dari ikon aplikasi, dari panel Share, atau dari notifikasi pantauan harga. */
class MainActivity : ComponentActivity() {
    private var navigationRequest by mutableStateOf<AppNavigationRequest?>(null)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Temanya selalu gelap, jadi ikon status bar dan tombol navigasi selalu terang.
        val bars = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        val app = application as SiPastiApplication
        val isFromHistory = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (savedInstanceState == null && !isFromHistory) {
            destinationFrom(intent)?.let { navigationRequest = AppNavigationRequest(it) }
            clearNavigationExtras(intent)
        }
        setContent {
            SiPastiTheme {
                AppNavigation(
                    preferences = app.preferences,
                    isKeyMissing = app.isKeyMissing,
                    navigationRequest = navigationRequest,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        destinationFrom(intent)?.let { navigationRequest = AppNavigationRequest(it) }
        clearNavigationExtras(intent)
    }

    private fun destinationFrom(intent: Intent): AppDestination? = when {
        intent.getBooleanExtra(EXTRA_OPEN_CHAT, false) -> AppDestination.CHAT
        intent.getBooleanExtra(EXTRA_OPEN_HOME, false) -> AppDestination.HOME
        else -> null
    }

    private fun clearNavigationExtras(intent: Intent) {
        intent.removeExtra(EXTRA_OPEN_CHAT)
        intent.removeExtra(EXTRA_OPEN_HOME)
    }
}
