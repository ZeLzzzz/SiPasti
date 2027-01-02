package com.satriabajaringan.sipasti.data

import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.ChatRequest
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.remote.SiPastiJson
import com.satriabajaringan.sipasti.util.messageFor
import java.util.concurrent.TimeUnit
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val SHARED_TEXT = "🤩 Ada diskon 40% jadi Rp565.000, nih. Cek di Tokopedia sebelum diskonnya " +
    "kehabisan! https://tk.tokopedia.com/ZStLt9VgT/"
private const val SECOND_LINK = "https://www.tokopedia.com/liger-official-store/handsfree-jb-12"

class ChatRepositoryTest {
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

    private fun newApp(
        apiKey: String = "kunci-tes",
        previewTimeoutMillis: Long = SiPastiClient.DEFAULT_PREVIEW_TIMEOUT_MS,
    ) = TestApp(
        baseUrl = server.url("/").toString().removeSuffix("/"),
        folder = folder.root,
        apiKey = apiKey,
        previewTimeoutMillis = previewTimeoutMillis,
    )

    private fun nextRequest(): ChatRequest {
        val request = server.takeRequest()
        assertEquals("/api/v1/chat/stream", request.path)
        return SiPastiJson.decodeFromString(ChatRequest.serializer(), request.body.readUtf8())
    }

    private fun share(text: String, preview: String) {
        server.enqueue(json(preview))
        app.onMain { app.basket.add(text) }
        app.waitForBasket { items -> items.isNotEmpty() && items.all { it.isReady } }
        assertEquals("/api/v1/preview", server.takeRequest().path)
    }

    private fun answerOf(message: ChatMessage) = message as ChatMessage.FromSiPasti

    @Test
    fun `jawaban normal membawa kartu, dan pertanyaan lanjutan memakai session yang sama`() {
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        server.enqueue(stream(fixture("stream-tanya.txt")))

        val first = app.ask("bisa dicolok ke hp tanpa jack?")

        assertNull(first.error)
        val answer = answerOf(first.messages.last())
        assertTrue(answer.answer.startsWith("Bisa"))
        assertEquals(565_000L, answer.cards.single().priceIdr)
        assertEquals("", first.writing)
        assertTrue(app.basket.items.value.isEmpty())
        val firstRequest = nextRequest()
        assertNull(firstRequest.sessionId)
        assertEquals(1, firstRequest.links.size)
        assertTrue(firstRequest.links.single().url.startsWith("https://www.tokopedia.com/urbangeeks/"))

        server.enqueue(stream(fixture("stream-cari.txt")))
        val second = app.ask("ada yang lain?")

        assertEquals(3, answerOf(second.messages.last()).cards.size)
        assertEquals(listOf("ada yang lebih murah?", "cek ulasannya", "yang 1 liter ada?"), second.suggestions)
        val secondRequest = nextRequest()
        assertEquals("ses_contoh", secondRequest.sessionId)
        assertTrue(secondRequest.links.isEmpty())
    }

    @Test
    fun `reset menghapus teks yang sudah tampil`() {
        // Content-Length lebih besar dari isinya: stream-nya terbuka terus, seperti jawaban yang belum selesai.
        val events = "event: text\ndata: {\"delta\":\"Harganya Rp1\"}\n\n" +
            "event: reset\ndata: {}\n\n" +
            "event: text\ndata: {\"delta\":\"Harganya Rp2\"}\n\n"
        server.enqueue(stream(events).setSocketPolicy(SocketPolicy.KEEP_OPEN).setHeader("Content-Length", 9999))

        app.onMain { app.chat.send("berapa?") }

        assertEquals("Harganya Rp2", app.waitForChat { it.writing.endsWith("Rp2") }.writing)
    }

    @Test
    fun `reset di tengah jawaban asli tidak mengubah jawaban akhir`() {
        val recorded = fixture("stream-banding.txt")
        val done = recorded.indexOf("event: done")
        val body = recorded.substring(0, done) + "event: reset\ndata: {}\n\n" + recorded.substring(done)
        server.enqueue(stream(body))

        val state = app.ask("mending mana?")

        assertEquals(2, state.messages.size)
        assertTrue(answerOf(state.messages.last()).answer.startsWith("Mending **Moondrop CHU 2 DSP**"))
        assertEquals("", state.writing)
    }

    @Test
    fun `stream yang putus jadi gagal, dan coba lagi mengirim pertanyaan yang sama`() {
        val recorded = fixture("stream-tanya.txt")
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        server.enqueue(stream(recorded.substringBefore("event: done")))

        val failed = app.ask("cocok gak?")

        assertTrue(failed.error is SiPastiException.NoConnection)
        assertEquals("", failed.writing)
        assertEquals(1, failed.messages.size)
        val firstRequest = nextRequest()

        server.enqueue(stream(recorded))
        app.onMain { app.chat.retry() }
        val done = app.waitForChat { !it.isWorking && it.messages.size == 2 }

        assertNull(done.error)
        assertEquals(firstRequest, nextRequest())
    }

    @Test
    fun `sambungan yang mati di tengah body juga gagal`() {
        server.enqueue(
            stream(fixture("stream-tanya.txt")).setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY),
        )
        assertTrue(app.ask("halo").error is SiPastiException.NoConnection)
    }

    @Test
    fun `401, 429, dan 5xx punya error masing-masing dan tidak dicoba ulang sendiri`() {
        server.enqueue(json("error-401.json", 401))
        assertTrue(app.ask("satu").error is SiPastiException.WrongKey)

        server.enqueue(MockResponse().setResponseCode(429).setHeader("Retry-After", "42"))
        assertEquals(42, (app.ask("dua").error as SiPastiException.TooManyRequests).retryAfterSeconds)

        server.enqueue(MockResponse().setResponseCode(502).setBody("<html>Bad gateway</html>"))
        assertTrue(app.ask("tiga").error is SiPastiException.ServerError)

        server.enqueue(MockResponse().setResponseCode(503).setBody("""{"error":"x","code":"DATABASE_UNAVAILABLE"}"""))
        assertTrue(app.ask("empat").error is SiPastiException.StorageDown)

        assertEquals(4, server.requestCount)
    }

    @Test
    fun `429 DAILY_LIMIT punya pesan harian tanpa detik, sementara 429 biasa tetap TooManyRequests`() {
        server.enqueue(
            jsonBody(
                """{"error":"Batas pertanyaan harian sudah tercapai. Coba lagi besok.","code":"DAILY_LIMIT"}""",
                status = 429,
            ).setHeader("Retry-After", "43200"),
        )
        val dailyFailed = app.ask("pertanyaan pas jatah habis")

        assertTrue(dailyFailed.error is SiPastiException.DailyLimitReached)
        assertEquals(
            "Jatah pertanyaan hari ini udah habis. Coba lagi besok ya.",
            messageFor(dailyFailed.error!!),
        )
        assertEquals(1, dailyFailed.messages.size)
        assertEquals("pertanyaan pas jatah habis", (dailyFailed.messages.single() as ChatMessage.FromUser).text)
        assertEquals(1, server.requestCount)
        assertEquals("pertanyaan pas jatah habis", nextRequest().message)

        // Kartu barang, riwayat, dan daftar pantauan tetap bisa dipakai walau jatah pertanyaan habis.
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        assertTrue(app.chat.history.value.chats.isNotEmpty())
        server.enqueue(jsonBody("""{"watches":[]}"""))
        assertTrue(app.onMainSuspend { app.watch.refreshNow() })
        assertEquals("/api/v1/watches", server.takeRequest().path)

        // Coba lagi mengirim pertanyaan yang sama; 429 per menit (tanpa code) tetap TooManyRequests.
        server.enqueue(
            jsonBody(
                """{"error":"Too many requests. Please try again shortly."}""",
                status = 429,
            ).setHeader("Retry-After", "42"),
        )
        app.onMain { app.chat.retry() }
        val perMinuteFailed = app.waitForChat { !it.isWorking && it.error is SiPastiException.TooManyRequests }
        val rateError = perMinuteFailed.error as SiPastiException.TooManyRequests
        assertEquals(42, rateError.retryAfterSeconds)
        assertEquals("Kebanyakan pertanyaan. Coba lagi 42 detik lagi.", messageFor(rateError))
        assertEquals("pertanyaan pas jatah habis", nextRequest().message)

        // 429 dengan code lain juga tetap TooManyRequests.
        server.enqueue(
            jsonBody("""{"error":"rate limited","code":"OTHER"}""", status = 429).setHeader("Retry-After", "17"),
        )
        val otherRate = app.ask("lagi").error as SiPastiException.TooManyRequests
        assertEquals(17, otherRate.retryAfterSeconds)
        assertEquals("lagi", nextRequest().message)
    }

    @Test
    fun `event error di tengah stream jadi gagal`() {
        server.enqueue(stream("event: error\ndata: {\"error\":\"gagal\",\"code\":\"CHAT_FAILED\"}\n\n"))
        assertTrue(app.ask("halo").error is SiPastiException.ServerError)
    }

    @Test
    fun `tanpa internet`() {
        server.shutdown()
        assertTrue(app.ask("halo").error is SiPastiException.NoConnection)
    }

    @Test
    fun `tanpa kunci tidak mengirim apa pun ke server`() {
        app = newApp(apiKey = "")
        assertTrue(app.ask("halo").error is SiPastiException.MissingKey)
        assertEquals(0, server.requestCount)
    }

    @Test
    fun `chat kedaluwarsa dimulai ulang dengan barang yang sama`() {
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        server.enqueue(stream(fixture("stream-tanya.txt")))
        app.ask("cocok gak?")
        nextRequest()

        server.enqueue(json("error-404.json", 404))
        assertTrue(app.ask("yakin?").error is SiPastiException.SessionExpired)
        assertEquals("ses_contoh", nextRequest().sessionId)

        server.enqueue(stream(fixture("stream-tanya.txt")))
        app.onMain { app.chat.retry() }
        app.waitForChat { !it.isWorking && it.messages.size == 4 }

        val restarted = nextRequest()
        assertNull(restarted.sessionId)
        assertEquals("yakin?", restarted.message)
        assertEquals(1, restarted.links.size)
    }

    @Test
    fun `link dan teks Share Tokopedia terkirim ke preview`() {
        server.enqueue(json("preview-tokopedia-1.json"))
        app.onMain { app.basket.add(SHARED_TEXT) }
        val item = app.waitForBasket { items -> items.any { it.isReady } }.single()

        assertEquals(
            """{"url":"https://tk.tokopedia.com/ZStLt9VgT/","raw_text":"$SHARED_TEXT"}""",
            server.takeRequest().body.readUtf8(),
        )
        assertEquals("URBAN GEEKS", item.preview?.shop)
    }

    @Test
    fun `dua kartu masih ada sesudah aplikasi dimatikan, tanpa dibuka ulang`() {
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        share(SECOND_LINK, "preview-tokopedia-2.json")
        val before = app.basket.items.value
        app.kill()

        app = newApp()

        assertEquals(2, before.size)
        assertEquals(before, app.basket.items.value)
        assertEquals(2, server.requestCount)
        server.enqueue(stream(fixture("stream-banding.txt")))
        app.ask("mending mana?")
        assertEquals(2, nextRequest().links.size)
    }

    @Test
    fun `chat yang sama berlanjut sesudah aplikasi dimatikan lalu barang kedua di-Share`() {
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        server.enqueue(stream(fixture("stream-tanya.txt")))
        val before = app.ask("cocok gak?")
        nextRequest()
        app.kill()

        app = newApp()

        assertEquals(before.messages, app.chat.state.value.messages)
        share(SECOND_LINK, "preview-tokopedia-2.json")
        server.enqueue(stream(fixture("stream-banding.txt")))
        app.ask("mending mana?")
        val request = nextRequest()
        assertEquals("ses_contoh", request.sessionId)
        assertEquals(1, request.links.size)
    }

    @Test
    fun `barang keempat ditolak dan teks tanpa link tidak jadi kartu`() {
        share("https://a.id/1", "preview-tokopedia-1.json")
        share("https://a.id/2", "preview-tokopedia-2.json")
        server.enqueue(
            jsonBody(
                """{"title":"Produk 3","price_idr":99000,"marketplace":"Tokopedia","url":"https://www.tokopedia.com/toko/produk-3"}""",
            ),
        )
        app.onMain { app.basket.add("https://a.id/3") }
        app.waitForBasket { items -> items.size == 3 && items.all { it.isReady } }
        assertEquals("/api/v1/preview", server.takeRequest().path)

        assertEquals("FULL", app.onMain { app.basket.add("https://a.id/4") }.name)
        assertEquals("NO_LINK", app.onMain { app.basket.add("halo") }.name)
        assertEquals(3, app.basket.items.value.size)
    }

    @Test
    fun `preview dibatasi 25 detik dengan pesan produk sendiri dan pingInterval aktif`() {
        assertEquals(25_000L, SiPastiClient.DEFAULT_PREVIEW_TIMEOUT_MS)
        assertEquals(20_000, app.client.http.pingIntervalMillis)

        app.kill()
        app = newApp(previewTimeoutMillis = 300L)
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))

        app.onMain { app.basket.add(SHARED_TEXT) }
        val failed = app.waitForBasket { items -> items.any { it.errorMessage != null } }.single()
        assertEquals("Halaman produknya kelamaan dibuka. Coba lagi ya.", failed.errorMessage)
        assertEquals("/api/v1/preview", server.takeRequest().path)

        // Coba lagi berhasil membuka kartu.
        server.enqueue(json("preview-tokopedia-1.json"))
        app.onMain { app.basket.load(failed.url) }
        val loaded = app.waitForBasket { items -> items.singleOrNull()?.isReady == true }.single()
        assertNull(loaded.errorMessage)
        assertEquals("URBAN GEEKS", loaded.preview?.shop)
    }

    @Test
    fun `dua link pendek ke barang yang sama tetap satu kartu, sedangkan beda varian tetap dua`() {
        val canonicalDsp = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-dsp-38518"
        val canonicalNonDsp = "https://www.tokopedia.com/urbangeeks/moondrop-chu-2-non-dsp-38519"
        val dspJson = """{"title":"Moondrop CHU 2 - DSP","price_idr":565000,"variant":"DSP","marketplace":"Tokopedia","url":"$canonicalDsp"}"""
        val nonDspJson = """{"title":"Moondrop CHU 2 - NON DSP","price_idr":449000,"variant":"NON DSP","marketplace":"Tokopedia","url":"$canonicalNonDsp"}"""

        // Share pertama dengan link pendek A.
        server.enqueue(jsonBody(dspJson))
        app.onMain { app.basket.add("Cek barang https://tk.tokopedia.com/shortA/") }
        app.waitForBasket { it.size == 1 && it.single().isReady }
        server.takeRequest()

        // Share kedua dengan link pendek B yang mengarah ke canonical url yang sama: kartu lama dipertahankan.
        server.enqueue(jsonBody(dspJson))
        app.onMain { app.basket.add("Cek barang lagi https://tk.tokopedia.com/shortB/") }
        assertEquals("/api/v1/preview", server.takeRequest().path)
        val afterDup = app.waitForBasket { it.size == 1 && it.single().isReady }
        assertEquals("https://tk.tokopedia.com/shortA/", afterDup.single().url)

        // Dua link pendek datang bersamaan dan yang baru selesai duluan: tetap simpan yang lebih lama.
        server.enqueue(jsonBody(nonDspJson).setBodyDelay(250, TimeUnit.MILLISECONDS))
        server.enqueue(jsonBody(nonDspJson))
        app.onMain {
            app.basket.add("https://tk.tokopedia.com/var1/")
            app.basket.add("https://tk.tokopedia.com/var2/")
        }
        server.takeRequest()
        server.takeRequest()
        val afterConcurrent = app.waitForBasket { items ->
            items.size == 2 && items.all { it.isReady }
        }
        assertEquals(
            listOf("https://tk.tokopedia.com/shortA/", "https://tk.tokopedia.com/var1/"),
            afterConcurrent.map { it.url },
        )
    }

    @Test
    fun `teks Share Shopee dikirim sebagai raw_text dan harga dari server tampil di kartu`() {
        val shopeeText = "Temukan Moondrop Chu 2 seharga Rp1.390.461. Dapatkan sekarang juga di Shopee! https://id.shp.ee/abc123"
        server.enqueue(
            jsonBody(
                """{"title":"Moondrop Chu 2","price_idr":1390461,"marketplace":"Shopee","url":"https://shopee.co.id/product/1"}""",
            ),
        )

        app.onMain { app.basket.add(shopeeText) }
        val loaded = app.waitForBasket { it.size == 1 && it.single().isReady }.single()
        val body = server.takeRequest().body.readUtf8()
        assertEquals("""{"url":"https://id.shp.ee/abc123","raw_text":"$shopeeText"}""", body)
        assertEquals(1_390_461L, loaded.preview?.priceIdr)

        // Aplikasi tidak membaca harga dari teks sendiri: kalau server kirim null, tetap null.
        val shopeeNoPrice = "Temukan Barang B seharga Rp250.000 di Shopee! https://id.shp.ee/def456"
        server.enqueue(
            jsonBody(
                """{"title":"Barang B","price_idr":null,"marketplace":"Shopee","url":"https://shopee.co.id/product/2"}""",
            ),
        )
        app.onMain { app.basket.add(shopeeNoPrice) }
        val items = app.waitForBasket { it.size == 2 && it.all { item -> item.isReady } }
        assertNull(items.last().preview?.priceIdr)
    }

    @Test
    fun `belum bisa bertanya selama kartunya gagal dibuka`() {
        server.enqueue(MockResponse().setResponseCode(500))
        app.onMain { app.basket.add(SHARED_TEXT) }
        app.waitForBasket { items -> items.any { it.errorMessage != null } }

        assertFalse(app.onMain { app.chat.send("cocok gak?") })
    }

    @Test
    fun `riwayat bisa dibuka lagi sesudah aplikasi dimatikan, yang terbaru di atas`() {
        server.enqueue(stream(fixture("stream-tanya.txt")))
        val first = app.ask("chat pertama")
        app.onMain { app.chat.newChat() }
        assertTrue(app.chat.state.value.messages.isEmpty())
        server.enqueue(stream(fixture("stream-cari.txt")))
        app.ask("chat kedua")
        app.kill()

        app = newApp()

        assertEquals(listOf("chat kedua", "chat pertama"), app.chat.history.value.chats.map { it.title })
        app.onMain { app.chat.open(first.id) }
        assertEquals(first.messages, app.chat.state.value.messages)
        assertEquals("ses_contoh", app.chat.state.value.sessionId)
    }

    @Test
    fun `chat baru membawa barang yang belum dikirim saja, dan chat lama yang disematkan tetap bisa dibuka`() {
        share(SHARED_TEXT, "preview-tokopedia-1.json")
        server.enqueue(stream(fixture("stream-tanya.txt")))
        val old = app.ask("cocok gak?")
        nextRequest()
        app.onMain { app.chat.setPinned(true) }
        share(SECOND_LINK, "preview-tokopedia-2.json")
        val waiting = app.basket.items.value
        val requestCount = server.requestCount

        app.onMain {
            app.chat.newChat()
            app.chat.newChat()
        }

        assertTrue(app.chat.state.value.messages.isEmpty())
        assertNull(app.chat.history.value.currentId)
        assertEquals(listOf(old.id), app.chat.history.value.chats.map { it.id })
        assertEquals(waiting, app.basket.items.value)
        assertEquals("Chat baru tidak mengirim apa pun", requestCount, server.requestCount)

        server.enqueue(stream(fixture("stream-tanya.txt")))
        app.ask("worth it gak?")
        val request = nextRequest()
        assertNull(request.sessionId)
        assertEquals(waiting.map { it.toLink() }, request.links)
        assertEquals(2, app.chat.history.value.chats.size)

        app.onMain { app.chat.open(old.id) }
        assertEquals(old.messages, app.chat.state.value.messages)
        assertEquals(old.sessionId, app.chat.state.value.sessionId)
        assertTrue(app.chat.state.value.isPinned)
    }

    @Test
    fun `chat baru menghentikan jawaban lama, dan pertanyaannya bisa dicoba lagi dari riwayat`() {
        // Content-Length lebih besar dari isinya: jawabannya belum selesai.
        server.enqueue(
            stream("event: text\ndata: {\"delta\":\"Sebagian\"}\n\n")
                .setSocketPolicy(SocketPolicy.KEEP_OPEN)
                .setHeader("Content-Length", 9999),
        )
        app.onMain { app.chat.send("pertanyaan lama") }
        val old = app.waitForChat { it.writing == "Sebagian" }
        val oldRequest = nextRequest()

        app.onMain { app.chat.newChat() }

        val empty = app.chat.state.value
        assertFalse(empty.isWorking)
        assertEquals("", empty.writing)
        server.enqueue(stream(fixture("stream-tanya.txt")))
        val new = app.ask("pertanyaan baru")
        assertNull(new.error)
        assertEquals(2, new.messages.size)
        assertNull(nextRequest().sessionId)

        app.onMain { app.chat.open(old.id) }
        assertEquals(old.messages, app.chat.state.value.messages)
        assertTrue(app.chat.state.value.error is SiPastiException.Interrupted)
        server.enqueue(stream(fixture("stream-tanya.txt")))
        app.onMain { app.chat.retry() }
        app.waitForChat { it.messages.size == 2 }
        assertEquals(oldRequest, nextRequest())
    }

    @Test
    fun `koneksi yang gagal tepat saat chat baru ditekan tidak masuk ke chat baru`() {
        server.enqueue(MockResponse().setResponseCode(503).setHeadersDelay(300, TimeUnit.MILLISECONDS))
        app.onMain { app.chat.send("pertanyaan lama") }
        nextRequest()

        app.onMain {
            // Thread utama sibuk, jadi kegagalannya sudah mengantre saat Chat baru ditekan.
            Thread.sleep(1_500)
            app.chat.newChat()
        }
        app.onMain {} // sesudah antreannya habis

        assertNull(app.chat.state.value.error)
        assertTrue(app.chat.state.value.messages.isEmpty())
        assertEquals(listOf("pertanyaan lama"), app.chat.history.value.chats.map { it.title })
        assertNull(app.chat.history.value.currentId)
    }

    @Test
    fun `pertanyaan yang belum terjawab waktu aplikasi mati bisa dikirim lagi`() {
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
        app.onMain { app.chat.send("halo") }
        server.takeRequest()
        // Prosesnya mati tanpa sempat selesai, jadi tidak lewat kill().
        val file = folder.root.resolve("riwayat.json")
        val limit = System.currentTimeMillis() + 10_000
        while (!file.exists() && System.currentTimeMillis() < limit) Thread.sleep(20)

        val restarted = newApp()

        assertTrue(restarted.chat.state.value.error is SiPastiException.Interrupted)
        server.enqueue(stream(fixture("stream-tanya.txt")))
        restarted.onMain { restarted.chat.retry() }
        assertEquals(2, restarted.waitForChat { it.messages.size == 2 }.messages.size)
    }

    @Test
    fun `file yang rusak dianggap kosong`() {
        folder.root.resolve("riwayat.json").writeText("{rusak")
        folder.root.resolve("keranjang.json").writeText("bukan json")

        app = newApp()

        assertTrue(app.chat.history.value.chats.isEmpty())
        assertTrue(app.basket.items.value.isEmpty())
    }
}
