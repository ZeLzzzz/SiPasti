package com.satriabajaringan.sipasti.ui.settings

/** Isi layar Pengaturan. Tidak pernah berubah selama layarnya terbuka, jadi tidak butuh ViewModel. */
data class SettingsUiState(
    val version: String,
    val isKeyMissing: Boolean = false,
)
