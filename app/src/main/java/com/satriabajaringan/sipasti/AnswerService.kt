package com.satriabajaringan.sipasti

import android.app.Service
import android.content.Intent
import android.os.IBinder

/**
 * Tidak melakukan apa-apa selain hidup selama SiPasti menjawab. Dinyalakan di SiPastiApplication.
 *
 * Tanpa ini, Android 15 memutus internet aplikasi sekitar lima detik sesudah panelnya ditutup,
 * jadi jawaban yang sedang ditulis selalu gagal. Tidak butuh izin atau notifikasi.
 */
class AnswerService : Service() {
    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int) = START_NOT_STICKY

    override fun onBind(intent: Intent?): IBinder? = null
}
