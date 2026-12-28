package com.satriabajaringan.sipasti.data

import com.satriabajaringan.sipasti.data.model.ChatArchive
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.FeedbackRequest
import com.satriabajaringan.sipasti.data.model.MAX_TITLE_LENGTH
import com.satriabajaringan.sipasti.data.model.Rating
import com.satriabajaringan.sipasti.data.model.SavedChat
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.remote.SiPastiJson
import java.util.UUID
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.runBlocking
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

/** Hapus, ganti nama, sematkan, jempol, dan masukan. */
class ChatActionsTest {
    @get:Rule
    val folder = TemporaryFolder()

    private val server = MockWebServer()
    private lateinit var app: TestApp

    @Before
    fun start() {
        server.start()
        app = newApp()
    }

    @After
    fun stop() {
        server.shutdown()
    }

    private fun newApp() = TestApp(server.url("/").toString().removeSuffix("/"), folder.root)

    private fun restart() {
        app.kill()
        app = newApp()
    }

    private fun askAndAnswer(text: String) {
        server.enqueue(stream(fixture("stream-tanya.txt")))
        assertNull(app.ask(text).error)
        assertEquals("/api/v1/chat/stream", server.takeRequest().path)
    }

    private fun titles() = app.chat.history.value.chats.map { it.title }

    private fun answer() = app.chat.state.value.messages[1] as ChatMessage.FromSiPasti

    private fun waitForRating(rating: Rating) =
        app.waitForChat { (it.messages[1] as ChatMessage.FromSiPasti).rating == rating }

    private fun nextFeedback(): FeedbackRequest {
        val request = server.takeRequest()
        assertEquals("/api/v1/feedback", request.path)
        assertEquals("kunci-tes", request.getHeader("X-API-Key"))
        return SiPastiJson.decodeFromString(FeedbackRequest.serializer(), request.body.readUtf8())
    }

    private fun accepted() = MockResponse().setResponseCode(204)

    private fun saveArchive(chats: List<SavedChat>) {
        val archive = SiPastiJson.encodeToString(ChatArchive.serializer(), ChatArchive(chats = chats))
        folder.root.resolve("riwayat.json").writeText(archive)
        app = newApp()
    }

    private fun saved(name: String, isPinned: Boolean) =
        SavedChat(id = name, messages = listOf(ChatMessage.FromUser(name)), lastUsedAt = 1, isPinned = isPinned)

    @Test
    fun `chat yang dihapus saat menjawab tidak muncul lagi, chat lain tetap ada`() {
        askAndAnswer("chat lain")
        app.onMain { app.chat.newChat() }
        // Content-Length lebih besar dari isinya: jawabannya belum selesai.
        server.enqueue(
            stream("event: text\ndata: {\"delta\":\"Sebagian\"}\n\n")
                .setSocketPolicy(SocketPolicy.KEEP_OPEN)
                .setHeader("Content-Length", 9999),
        )
        app.onMain { app.chat.send("hapus aku") }
        app.waitForChat { it.writing == "Sebagian" }
        assertEquals(listOf("hapus aku", "chat lain"), titles())

        app.onMain { app.chat.delete() }

        val empty = app.chat.state.value
        assertFalse(empty.isWorking)
        assertTrue(empty.messages.isEmpty())
        assertEquals("", empty.writing)
        assertEquals(listOf("chat lain"), titles())
        restart()
        assertEquals(listOf("chat lain"), titles())
        assertNull(app.chat.history.value.currentId)
        assertTrue(app.chat.state.value.messages.isEmpty())
    }

    @Test
    fun `nama baru bertahan sesudah bertanya lagi dan aplikasi dimatikan`() {
        askAndAnswer("rice cooker kecil")

        app.onMain { app.chat.rename("  Buat\nkos  ") }
        assertEquals("Buat kos", app.chat.state.value.customTitle)
        assertEquals(listOf("Buat kos"), titles())
        askAndAnswer("ada yang lain?")
        restart()

        assertEquals("Buat kos", app.chat.state.value.customTitle)
        assertEquals(listOf("Buat kos"), titles())
        assertEquals(4, app.chat.state.value.messages.size)
    }

    @Test
    fun `nama kosong diabaikan dan nama panjang dipotong`() {
        askAndAnswer("rice cooker kecil")

        app.onMain { app.chat.rename("   ") }
        assertEquals(listOf("rice cooker kecil"), titles())
        app.onMain { app.chat.rename("a".repeat(500)) }
        assertEquals(listOf("a".repeat(MAX_TITLE_LENGTH)), titles())
    }

    @Test
    fun `batas 20 chat membuang yang terlama, tapi tidak yang disematkan`() {
        saveArchive((1..19).map { saved("chat $it", isPinned = false) } + saved("lama tapi disematkan", isPinned = true))

        askAndAnswer("baru 1")
        app.onMain { app.chat.newChat() }
        assertEquals(21, titles().size)
        askAndAnswer("baru 2")
        restart()

        assertEquals(
            listOf("baru 2", "baru 1") + (1..18).map { "chat $it" } + "lama tapi disematkan",
            titles(),
        )
    }

    @Test
    fun `kalau semuanya disematkan, chat baru tetap tersimpan`() {
        saveArchive((1..20).map { saved("chat $it", isPinned = true) })

        askAndAnswer("baru 1")
        app.onMain { app.chat.newChat() }
        askAndAnswer("baru 2")

        assertEquals(listOf("baru 2", "baru 1") + (1..20).map { "chat $it" }, titles())
    }

    @Test
    fun `sematan bertahan sesudah bertanya lagi dan bisa dilepas`() {
        askAndAnswer("satu")
        app.onMain { app.chat.setPinned(true) }
        askAndAnswer("dua")
        restart()
        assertTrue(app.chat.state.value.isPinned)
        assertTrue(app.chat.history.value.chats.single().isPinned)

        app.onMain { app.chat.setPinned(false) }
        restart()

        assertFalse(app.chat.history.value.chats.single().isPinned)
    }

    @Test
    fun `riwayat dari versi lama tetap terbuka dan jawabannya bisa dinilai`() {
        folder.root.resolve("riwayat.json").writeText(
            """{"currentId":"lama","chats":[{"id":"lama","sessionId":"ses_lama","messages":[
                {"type":"user","text":"cocok gak?","products":[{"title":"Moondrop"}],"links":[{"url":"https://a.id/1"}]},
                {"type":"sipasti","answer":"Bisa.","cards":[{"title":"Moondrop","price_idr":565000}]}
            ],"suggestions":["yakin?"],"lastUsedAt":1767000000000}]}""",
        )
        app = newApp()

        val chat = app.chat.history.value.chats.single()
        assertEquals("Moondrop", chat.title)
        assertFalse(chat.isPinned)
        assertEquals(chat.messages, app.chat.state.value.messages)
        assertEquals(Rating.NONE, answer().rating)
        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.DOWN) }
        waitForRating(Rating.DOWN)
        assertEquals("ses_lama", nextFeedback().sessionId)
    }

    @Test
    fun `jempol terkirim, tersimpan, lalu digantikan dan dibatalkan dengan id yang sama`() {
        askAndAnswer("cocok gak?")

        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.UP) }
        waitForRating(Rating.UP)
        val up = nextFeedback()
        assertEquals("answer", up.kind)
        assertEquals(Rating.UP, up.rating)
        assertEquals("ses_contoh", up.sessionId)
        assertEquals("cocok gak?", up.question)
        assertEquals(answer().answer, up.answer)
        assertNull(up.comment)
        UUID.fromString(up.id)

        restart()
        assertEquals(Rating.UP, answer().rating)

        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.DOWN) }
        waitForRating(Rating.DOWN)
        assertEquals(up.copy(rating = Rating.DOWN), nextFeedback())

        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.NONE) }
        waitForRating(Rating.NONE)
        assertEquals(up.copy(rating = Rating.NONE), nextFeedback())
        restart()
        assertEquals(Rating.NONE, answer().rating)
    }

    @Test
    fun `jempol yang gagal terkirim kembali seperti semula, dan dikirim lagi dengan id yang sama`() {
        askAndAnswer("cocok gak?")
        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.UP) }
        waitForRating(Rating.UP)
        val first = nextFeedback()

        server.enqueue(MockResponse().setResponseCode(503).setBody("""{"error":"x","code":"DATABASE_UNAVAILABLE"}"""))
        app.onMain { app.chat.rate(1, Rating.DOWN) }
        app.waitForChat { it.isRatingFailed }

        assertEquals(Rating.DOWN, nextFeedback().rating)
        assertEquals(Rating.UP, answer().rating)
        assertTrue(app.onMain { app.chat.pendingRatings.value }.isEmpty())
        assertNull("Tidak dicoba ulang sendiri", server.takeRequest(300, TimeUnit.MILLISECONDS))

        server.enqueue(accepted())
        app.onMain { app.chat.rate(1, Rating.DOWN) }
        assertFalse(waitForRating(Rating.DOWN).isRatingFailed)
        assertEquals(first.id, nextFeedback().id)
    }

    @Test
    fun `ketukan cepat sampai di server sesuai urutan`() {
        askAndAnswer("cocok gak?")
        server.enqueue(accepted().setHeadersDelay(500, TimeUnit.MILLISECONDS))
        server.enqueue(accepted())

        app.onMain { app.chat.rate(1, Rating.UP) }
        assertEquals(Rating.UP, nextFeedback().rating)
        app.onMain { app.chat.rate(1, Rating.DOWN) }
        assertEquals(listOf(Rating.DOWN), app.chat.pendingRatings.value.values.toList())
        assertEquals("Belum diterima server", Rating.NONE, answer().rating)

        waitForRating(Rating.DOWN)
        assertEquals(Rating.DOWN, nextFeedback().rating)
    }

    @Test
    fun `menghapus chat saat jempolnya dikirim tidak memunculkan chat itu lagi`() {
        askAndAnswer("cocok gak?")
        server.enqueue(accepted().setHeadersDelay(300, TimeUnit.MILLISECONDS))
        app.onMain { app.chat.rate(1, Rating.UP) }

        app.onMain { app.chat.delete() }
        restart()

        assertTrue(titles().isEmpty())
    }

    @Test
    fun `masukan bebas terkirim tanpa rating`() {
        askAndAnswer("cocok gak?")
        val id = UUID.randomUUID().toString()
        server.enqueue(accepted())

        runBlocking { app.chat.sendFeedback(id, "Kartunya bagus") }

        val request = server.takeRequest()
        assertEquals("/api/v1/feedback", request.path)
        assertEquals(
            """{"id":"$id","kind":"general","comment":"Kartunya bagus","session_id":"ses_contoh"}""",
            request.body.readUtf8(),
        )
    }

    @Test
    fun `masukan yang gagal terkirim melaporkan sebabnya`() {
        server.enqueue(MockResponse().setResponseCode(429).setHeader("Retry-After", "42"))
        val error = assertThrows(SiPastiException.TooManyRequests::class.java) {
            runBlocking { app.chat.sendFeedback(UUID.randomUUID().toString(), "halo") }
        }
        assertEquals(42, error.retryAfterSeconds)
        assertNotNull(nextFeedback().comment)

        server.shutdown()
        assertThrows(SiPastiException.NoConnection::class.java) {
            runBlocking { app.chat.sendFeedback(UUID.randomUUID().toString(), "halo") }
        }
    }
}
