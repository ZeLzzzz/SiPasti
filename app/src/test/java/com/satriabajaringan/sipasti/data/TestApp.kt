package com.satriabajaringan.sipasti.data

import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.repository.BasketRepository
import com.satriabajaringan.sipasti.data.repository.ChatRepository
import com.satriabajaringan.sipasti.data.repository.ChatState
import java.io.File
import java.util.concurrent.Executors
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.asCoroutineDispatcher
import kotlinx.coroutines.cancel
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.job
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import kotlinx.serialization.builtins.ListSerializer
import okhttp3.mockwebserver.MockResponse

/** Sama dengan isi SiPastiApplication, tanpa Android. Dibuat dua kali = aplikasinya dimatikan lalu dibuka lagi. */
class TestApp(baseUrl: String, private val folder: File, apiKey: String = "kunci-tes") {
    private val main = Executors.newSingleThreadExecutor().asCoroutineDispatcher()
    private val scope = CoroutineScope(SupervisorJob() + main)

    val basket = BasketRepository(
        SiPastiClient(baseUrl, apiKey),
        JsonFile(File(folder, "keranjang.json"), ListSerializer(BasketItem.serializer()), scope),
        scope,
    )
    val chat = ChatRepository(
        SiPastiClient(baseUrl, apiKey),
        basket,
        JsonFile(File(folder, "riwayat.json"), ChatArchive.serializer(), scope),
        scope,
    )

    fun <T> onMain(block: () -> T): T = runBlocking { withContext(main) { block() } }

    fun waitForChat(condition: (ChatState) -> Boolean): ChatState =
        runBlocking { withTimeout(10_000) { chat.state.first(condition) } }

    fun waitForBasket(condition: (List<BasketItem>) -> Boolean): List<BasketItem> =
        runBlocking { withTimeout(10_000) { basket.items.first(condition) } }

    fun ask(text: String): ChatState {
        check(onMain { chat.send(text) }) { "Pertanyaannya tidak terkirim" }
        return waitForChat { !it.isWorking }
    }

    /** Menunggu semua simpanan selesai ditulis, lalu mematikan semuanya. */
    fun kill() {
        runBlocking {
            withTimeout(10_000) { scope.coroutineContext.job.children.toList().forEach { it.join() } }
        }
        scope.cancel()
        main.close()
    }
}

fun fixture(name: String): String =
    checkNotNull(TestApp::class.java.getResource("/fixtures/$name")) { "Tidak ada fixtures/$name" }.readText()

fun json(name: String, status: Int = 200): MockResponse =
    MockResponse().setResponseCode(status).setHeader("Content-Type", "application/json").setBody(fixture(name))

fun stream(body: String): MockResponse =
    MockResponse().setHeader("Content-Type", "text/event-stream").setBody(body)
