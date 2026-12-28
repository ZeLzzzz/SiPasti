package com.satriabajaringan.sipasti

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import com.satriabajaringan.sipasti.ui.navigation.AppNavigation
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pintu dari ikon aplikasi. */
class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        val app = application as SiPastiApplication
        setContent {
            SiPastiTheme {
                AppNavigation(app.preferences, isKeyMissing = app.isKeyMissing)
            }
        }
    }
}
