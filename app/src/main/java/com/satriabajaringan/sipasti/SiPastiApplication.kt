package com.satriabajaringan.sipasti

import android.app.Application
import android.content.Intent
import com.satriabajaringan.sipasti.data.local.AppPreferences
import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.data.repository.DraftRepository
import com.satriabajaringan.sipasti.data.repository.WatchCache
import com.satriabajaringan.sipasti.data.repository.WatchRepository
import java.io.File
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.launch
import kotlinx.serialization.builtins.ListSerializer

/** Hidup selama aplikasinya hidup. Menyimpan yang dipakai bersama oleh MainActivity dan ShareActivity. */
class SiPastiApplication : Application() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    val isKeyMissing = BuildConfig.SIPASTI_API_KEY.isBlank()
    val preferences by lazy { AppPreferences(this) }
    val draftRepository = DraftRepository()

    private val client by lazy {
        SiPastiClient(BuildConfig.SIPASTI_BASE_URL, BuildConfig.SIPASTI_API_KEY, preferences.deviceId)
    }

    val basketRepository by lazy {
        val file = JsonFile(File(filesDir, "keranjang.json"), ListSerializer(BasketItem.serializer()), scope)
        BasketRepository(client, file, scope)
    }

    val watchRepository by lazy {
        val file = JsonFile(File(filesDir, "pantauan.json"), WatchCache.serializer(), scope)
        WatchRepository(
            client = client,
            file = file,
            scope = scope,
            hasAskedNotifications = { preferences.hasRequestedNotifications },
            markNotificationsAsked = { preferences.hasRequestedNotifications = true },
            onActiveChanged = { hasActive -> syncWatchCheckJob(this, hasActive) },
        )
    }

    val chatRepository by lazy {
        val file = JsonFile(File(filesDir, "riwayat.json"), ChatArchive.serializer(), scope)
        ChatRepository(client, basketRepository, file, scope, watchRepository).also(::keepAliveWhileAnswering)
    }

    /** Jawaban tetap ditulis walaupun panelnya ditutup, lihat AnswerService. */
    private fun keepAliveWhileAnswering(chat: ChatRepository) {
        val service = Intent(this, AnswerService::class.java)
        scope.launch {
            chat.state.map { it.isWorking }.distinctUntilChanged().collect { isWorking ->
                if (isWorking) startService(service) else stopService(service)
            }
        }
    }
}
