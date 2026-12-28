package com.satriabajaringan.sipasti.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable

// Masih warna bawaan Material 3. Warna, font, dan bentuk SiPasti diganti di sini,
// lalu semua layar ikut berubah karena memakai MaterialTheme.
private val LightColors = lightColorScheme()
private val DarkColors = darkColorScheme()

@Composable
fun SiPastiTheme(
    darkTheme: Boolean = isSystemInDarkTheme(),
    content: @Composable () -> Unit,
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content,
    )
}
