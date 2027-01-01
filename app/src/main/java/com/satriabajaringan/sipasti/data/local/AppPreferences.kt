package com.satriabajaringan.sipasti.data.local

import android.content.Context
import androidx.core.content.edit
import java.util.UUID

class AppPreferences(context: Context) {
    private val preferences = context.getSharedPreferences("sipasti", Context.MODE_PRIVATE)

    /** Layar penjelasan Share sudah pernah dilihat. */
    var hasSeenOnboarding: Boolean
        get() = preferences.getBoolean("has_seen_onboarding", false)
        set(value) = preferences.edit { putBoolean("has_seen_onboarding", value) }

    /** Satu UUID acak untuk HP ini, dikirim sebagai X-Device-Id di endpoint pantauan saja. */
    val deviceId: String
        get() = synchronized(this) {
            preferences.getString(KEY_DEVICE_ID, null) ?: UUID.randomUUID().toString().also {
                preferences.edit { putString(KEY_DEVICE_ID, it) }
            }
        }

    /** Izin notifikasi sudah pernah diminta sesudah persetujuan pantauan pertama. */
    var hasRequestedNotifications: Boolean
        get() = preferences.getBoolean(KEY_NOTIFICATIONS_REQUESTED, false)
        set(value) = preferences.edit { putBoolean(KEY_NOTIFICATIONS_REQUESTED, value) }

    private companion object {
        const val KEY_DEVICE_ID = "device_id"
        const val KEY_NOTIFICATIONS_REQUESTED = "notifications_requested"
    }
}
