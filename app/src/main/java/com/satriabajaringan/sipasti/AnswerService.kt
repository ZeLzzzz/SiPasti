package com.satriabajaringan.sipasti

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Intent
import android.os.IBinder

/**
 * Menjaga aplikasi tetap hidup selama SiPasti menjawab. Dinyalakan dan dimatikan di SiPastiApplication.
 *
 * Tanpa ini, Android 15 membekukan aplikasi dan memutus internetnya beberapa detik sesudah panelnya ditutup,
 * jadi jawaban yang sedang ditulis selalu gagal. Android mewajibkan notifikasi untuk ini, dan di Android 12
 * ke atas notifikasinya baru muncul kalau jawabannya lebih dari sepuluh detik.
 */
class AnswerService : Service() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        try {
            startForeground(1, notification())
        } catch (e: IllegalStateException) {
            // Panelnya keburu ditutup. Jawabannya mungkin terputus, dan user bisa menekan "Coba lagi".
            stopSelf()
        }
        return START_NOT_STICKY
    }

    /** Batas dari Android sekitar tiga menit; jawaban paling lama 75 detik. */
    override fun onTimeout(startId: Int) = stopSelf()

    override fun onBind(intent: Intent?): IBinder? = null

    private fun notification(): Notification {
        val channel = NotificationChannel("jawaban", "Sedang menjawab", NotificationManager.IMPORTANCE_LOW)
        getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
        val openApp = PendingIntent.getActivity(
            this,
            0,
            Intent(this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE,
        )
        return Notification.Builder(this, channel.id)
            .setSmallIcon(R.drawable.ic_launcher_foreground)
            .setContentTitle("SiPasti sedang menjawab")
            .setContentIntent(openApp)
            .build()
    }
}
