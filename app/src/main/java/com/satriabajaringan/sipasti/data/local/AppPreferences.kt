package com.satriabajaringan.sipasti.data.local

import android.content.Context
import androidx.core.content.edit

class AppPreferences(context: Context) {
    private val preferences = context.getSharedPreferences("sipasti", Context.MODE_PRIVATE)

    /** Layar penjelasan Share sudah pernah dilihat. */
    var hasSeenOnboarding: Boolean
        get() = preferences.getBoolean("has_seen_onboarding", false)
        set(value) = preferences.edit { putBoolean("has_seen_onboarding", value) }
}
