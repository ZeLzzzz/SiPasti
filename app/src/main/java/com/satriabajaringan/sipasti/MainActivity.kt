package com.satriabajaringan.sipasti

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.setValue
import com.satriabajaringan.sipasti.ui.navigation.AppNavigation
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pintu dari ikon aplikasi, atau dari notifikasi pantauan harga. */
class MainActivity : ComponentActivity() {
    private var openHomeSignal by mutableIntStateOf(0)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Temanya selalu gelap, jadi ikon status bar dan tombol navigasi selalu terang.
        val bars = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        val app = application as SiPastiApplication
        if (savedInstanceState == null && intent.getBooleanExtra(EXTRA_OPEN_HOME, false)) {
            openHomeSignal++
        }
        setContent {
            SiPastiTheme {
                AppNavigation(
                    preferences = app.preferences,
                    isKeyMissing = app.isKeyMissing,
                    openHomeSignal = openHomeSignal,
                )
            }
        }
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_OPEN_HOME, false)) {
            openHomeSignal++
        }
    }
}
