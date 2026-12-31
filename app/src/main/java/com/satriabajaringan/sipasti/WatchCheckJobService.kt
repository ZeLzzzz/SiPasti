package com.satriabajaringan.sipasti

import android.app.job.JobParameters
import android.app.job.JobService
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.launch

/** Mengambil status pantauan tiap jam di belakang layar dan menampilkan notifikasi bila berubah. */
class WatchCheckJobService : JobService() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var job: Job? = null

    override fun onStartJob(params: JobParameters): Boolean {
        val app = application as SiPastiApplication
        if (app.isKeyMissing) return false
        job = scope.launch {
            try {
                val toNotify = app.watchRepository.checkInBackground()
                toNotify.forEach { watch -> showWatchNotification(this@WatchCheckJobService, watch) }
            } catch (_: SiPastiException) {
                // Tidak mencoba ulang sendiri (G-006); tunggu jadwal berikutnya.
            }
            jobFinished(params, false)
        }
        return true
    }

    override fun onStopJob(params: JobParameters): Boolean {
        job?.cancel()
        return false
    }

    override fun onDestroy() {
        scope.cancel()
        super.onDestroy()
    }
}
