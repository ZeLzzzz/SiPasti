package com.satriabajaringan.sipasti

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.content.ContextCompat
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.WatchStatus
import com.satriabajaringan.sipasti.util.rupiah

const val WATCH_CHECK_JOB_ID = 2001
const val WATCH_NOTIFICATION_CHANNEL_ID = "pantauan_harga"
const val EXTRA_OPEN_HOME = "open_home"
const val EXTRA_OPEN_CHAT = "open_chat"

private const val CHECK_INTERVAL_MS = 60L * 60L * 1000L

/**
 * Menjadwalkan pengecekan tiap jam dengan jaringan (tahan restart) selama masih ada pantauan aktif,
 * dan membatalkannya begitu tidak ada lagi yang aktif.
 */
fun syncWatchCheckJob(context: Context, hasActiveWatch: Boolean) {
    val scheduler = context.getSystemService(JobScheduler::class.java) ?: return
    if (!hasActiveWatch) {
        scheduler.cancel(WATCH_CHECK_JOB_ID)
        return
    }
    if (scheduler.getPendingJob(WATCH_CHECK_JOB_ID) != null) return
    val job = JobInfo.Builder(
        WATCH_CHECK_JOB_ID,
        ComponentName(context, WatchCheckJobService::class.java),
    )
        .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
        .setPeriodic(CHECK_INTERVAL_MS)
        .setPersisted(true)
        .build()
    scheduler.schedule(job)
}

/** Menampilkan satu notifikasi untuk pantauan yang harganya tercapai atau tidak lagi tersedia. */
fun showWatchNotification(context: Context, watch: PriceWatch) {
    if (
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
        ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) !=
        PackageManager.PERMISSION_GRANTED
    ) {
        return
    }
    val manager = context.getSystemService(NotificationManager::class.java) ?: return
    val channel = NotificationChannel(
        WATCH_NOTIFICATION_CHANNEL_ID,
        "Pantauan harga",
        NotificationManager.IMPORTANCE_DEFAULT,
    )
    manager.createNotificationChannel(channel)

    val notificationId = 1000 + (watch.id.hashCode() and 0x7FFFFFFF) % 1_000_000
    val productName = watch.product.title?.takeIf { it.isNotBlank() } ?: "Barang yang dipantau"
    val (title, body) = when (watch.parsedStatus) {
        WatchStatus.REACHED -> {
            val price = watch.lastPriceIdr?.takeIf { it > 0 }
            val detail = if (price != null) {
                "$productName sekarang ${rupiah(price)} (batas ${rupiah(watch.targetPriceIdr)})"
            } else {
                "$productName sudah mencapai batas ${rupiah(watch.targetPriceIdr)}"
            }
            "Harga tercapai" to detail
        }
        WatchStatus.UNAVAILABLE -> {
            "Barang tidak tersedia" to "$productName tidak lagi tersedia atau gagal dibuka."
        }
        else -> return
    }

    val intent = Intent(context, MainActivity::class.java).apply {
        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
        putExtra(EXTRA_OPEN_HOME, true)
    }
    val openApp = PendingIntent.getActivity(
        context,
        notificationId,
        intent,
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )

    val notification = Notification.Builder(context, WATCH_NOTIFICATION_CHANNEL_ID)
        .setSmallIcon(R.drawable.ic_notification)
        .setContentTitle(title)
        .setContentText(body)
        .setStyle(Notification.BigTextStyle().bigText(body))
        .setContentIntent(openApp)
        .setAutoCancel(true)
        .build()
    manager.notify(notificationId, notification)
}
