package com.satriabajaringan.sipasti

import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.satriabajaringan.sipasti.ui.navigation.AppNavigation
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pintu dari ikon aplikasi. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Temanya selalu gelap, jadi ikon status bar dan tombol navigasi selalu terang.
        val bars = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        val app = application as SiPastiApplication
        setContent {
            SiPastiTheme {
                AppNavigation(app.preferences, isKeyMissing = app.isKeyMissing)
            }
        }
    }
}
