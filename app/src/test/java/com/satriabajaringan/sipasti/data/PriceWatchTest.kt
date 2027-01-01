package com.satriabajaringan.sipasti.data

import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.PriceWatchProposal
import com.satriabajaringan.sipasti.data.model.ProductCard
import com.satriabajaringan.sipasti.data.model.ProposalState
import com.satriabajaringan.sipasti.data.model.WatchStatus
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.data.remote.SiPastiJson
import com.satriabajaringan.sipasti.data.repository.decideWatchNotifications
import com.satriabajaringan.sipasti.ui.chat.cardsForAnswer
import com.satriabajaringan.sipasti.ui.chat.isFirstWatchCheck
import com.satriabajaringan.sipasti.ui.home.watchRemoveCopy
import com.satriabajaringan.sipasti.util.messageFor
import java.util.concurrent.TimeUnit
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.withTimeout
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.SocketPolicy
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder

private const val PROPOSAL_ID = "7c1d3a52-6f0e-4b0e-9d55-2f1f6f0a9b11"
private const val DEVICE_ID = "11111111-2222-3333-4444-555555555555"

class PriceWatchTest {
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

    private fun newApp(watchActionTimeoutMillis: Long = SiPastiClient.DEFAULT_WATCH_ACTION_TIMEOUT_MS) = TestApp(
        baseUrl = server.url("/").toString().removeSuffix("/"),
        folder = folder.root,
        deviceId = DEVICE_ID,
        watchActionTimeoutMillis = watchActionTimeoutMillis,
    )

    private fun restart() {
        app.kill()
        app = newApp()
    }

    private fun proposalStream(id: String = PROPOSAL_ID): MockResponse = stream(
        "event: done\ndata: {" +
            "\"session_id\":\"ses_pantau\"," +
            "\"answer\":\"Harganya sekarang Rp373.000. Mau aku pantau kalau turun ke Rp350.000?\"," +
            "\"cards\":[]," +
            "\"sources\":[]," +
            "\"suggestions\":[]," +
            "\"proposal\":{" +
            "\"id\":\"$id\"," +
            "\"type\":\"price_watch\"," +
            "\"product\":{\"title\":\"Logitech Pebble 2 M350s\",\"price_idr\":373000,\"variant\":\"White\",\"marketplace\":\"Tokopedia\",\"url\":\"https://www.tokopedia.com/contoh/mouse\"}," +
            "\"target_price_idr\":350000," +
            "\"check_every_hours\":6," +
            "\"days\":14," +
            "\"expires_at\":\"2027-01-02T10:00:00Z\"" +
            "}}\n\n",
    )

    private fun watchJson(
        id: String = PROPOSAL_ID,
        status: String = "active",
        targetPriceIdr: Long = 350_000,
        lastPriceIdr: Long? = 373_000,
        lastCheckedAt: String? = "2027-01-01T10:05:01Z",
        nextCheckAt: String? = if (status == "active") "2027-01-01T16:05:01Z" else null,
        reachedAt: String? = if (status == "reached") "2027-01-01T16:05:01Z" else null,
    ): String {
        val lastPrice = lastPriceIdr?.toString() ?: "null"
        val checked = lastCheckedAt?.let { "\"$it\"" } ?: "null"
        val next = nextCheckAt?.let { "\"$it\"" } ?: "null"
        val reached = reachedAt?.let { "\"$it\"" } ?: "null"
        return """{
            "id":"$id",
            "status":"$status",
            "product":{"title":"Logitech Pebble 2 M350s","price_idr":373000,"variant":"White","marketplace":"Tokopedia","url":"https://www.tokopedia.com/contoh/mouse"},
            "start_price_idr":373000,
            "target_price_idr":$targetPriceIdr,
            "last_price_idr":$lastPrice,
            "check_every_hours":6,
            "approved_at":"2027-01-01T10:05:00Z",
            "last_checked_at":$checked,
            "next_check_at":$next,
            "ends_at":"2027-01-15T10:05:00Z",
            "reached_at":$reached
        }"""
    }

    private fun watchListJson(vararg items: String): String =
        """{"watches":[${items.joinToString(",")}]}"""

    private fun askProposal(id: String = PROPOSAL_ID): ChatMessage.FromSiPasti {
        server.enqueue(proposalStream(id))
        val state = app.ask("kabarin kalau di bawah 350 ribu")
        val chatRequest = server.takeRequest()
        assertEquals("/api/v1/chat/stream", chatRequest.path)
        assertNull("X-Device-Id hanya dikirim ke endpoint pantauan", chatRequest.getHeader("X-Device-Id"))
        return state.messages.last() as ChatMessage.FromSiPasti
    }

    private fun lastAnswer(): ChatMessage.FromSiPasti =
        app.onMain { app.chat.state.value.messages.last() as ChatMessage.FromSiPasti }

    private fun waitProposalState(expected: ProposalState) =
        app.waitForChat { (it.messages.lastOrNull() as? ChatMessage.FromSiPasti)?.proposalState == expected }

    private fun waitProposalError(id: String = PROPOSAL_ID): SiPastiException = runBlocking {
        withTimeout(10_000) {
            app.watch.proposalStates.first { it[id]?.error != null }[id]!!.error!!
        }
    }

    @Test
    fun `menyetujui sesuai pengajuan menyimpan hasil cek pertama dan meminta izin notifikasi sekali`() {
        val answer = askProposal()
        assertEquals(PROPOSAL_ID, answer.proposal?.id)
        assertEquals(ProposalState.WAITING, answer.proposalState)

        val approved = watchJson()
        server.enqueue(jsonBody(approved))
        server.enqueue(jsonBody(watchListJson(approved)))

        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)

        val approveReq = server.takeRequest()
        assertEquals("POST", approveReq.method)
        assertEquals("/api/v1/watches/$PROPOSAL_ID/approve", approveReq.path)
        assertEquals(DEVICE_ID, approveReq.getHeader("X-Device-Id"))
        assertEquals("{}", approveReq.body.readUtf8())

        val listReq = server.takeRequest()
        assertEquals("GET", listReq.method)
        assertEquals("/api/v1/watches", listReq.path)
        assertEquals(DEVICE_ID, listReq.getHeader("X-Device-Id"))

        assertEquals(373_000L, lastAnswer().approvedWatch?.lastPriceIdr)
        assertEquals(listOf(PROPOSAL_ID), app.watch.watches.value.map { it.id })
        assertTrue(app.watch.needsNotificationPermission.value)
        assertTrue(app.activeScheduleHistory.last())

        // Izin notifikasi hanya diminta sekali.
        app.onMain { app.watch.consumeNotificationPermissionRequest() }
        assertFalse(app.watch.needsNotificationPermission.value)
        assertTrue(app.hasAskedNotifications)
    }

    @Test
    fun `menyetujui dengan batas harga dan lama yang diubah mengirim nilai baru`() {
        askProposal()
        val updated = watchJson(targetPriceIdr = 340_000)
        server.enqueue(jsonBody(updated))
        server.enqueue(jsonBody(watchListJson(updated)))

        app.onMain { app.chat.approveProposal(1, targetPriceIdr = 340_000, days = 30) }
        waitProposalState(ProposalState.APPROVED)

        val approveReq = server.takeRequest()
        assertEquals("""{"target_price_idr":340000,"days":30}""", approveReq.body.readUtf8())
        assertEquals(340_000L, lastAnswer().approvedWatch?.targetPriceIdr)
        assertEquals(340_000L, app.watch.watches.value.single().targetPriceIdr)
    }

    @Test
    fun `menolak pengajuan mengubah kartu jadi tidak dipantau`() {
        askProposal()
        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(jsonBody(watchListJson()))

        app.onMain { app.chat.rejectProposal(1) }
        waitProposalState(ProposalState.REFUSED)

        val rejectReq = server.takeRequest()
        assertEquals("POST", rejectReq.method)
        assertEquals("/api/v1/watches/$PROPOSAL_ID/reject", rejectReq.path)
        assertEquals(DEVICE_ID, rejectReq.getHeader("X-Device-Id"))
        assertEquals("/api/v1/watches", server.takeRequest().path)
        assertTrue(app.watch.watches.value.isEmpty())
    }

    @Test
    fun `gagal saat offline lalu bisa dicoba lagi tanpa retry otomatis`() {
        askProposal()
        server.enqueue(jsonBody(watchJson()).setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY))

        app.onMain { app.chat.approveProposal(1) }
        val error = waitProposalError()
        assertTrue(error is SiPastiException.NoConnection)
        assertEquals(ProposalState.WAITING, lastAnswer().proposalState)
        assertEquals("/api/v1/watches/$PROPOSAL_ID/approve", server.takeRequest().path)
        assertNull("Tidak mencoba ulang sendiri", server.takeRequest(300, TimeUnit.MILLISECONDS))

        val approved = watchJson()
        server.enqueue(jsonBody(approved))
        server.enqueue(jsonBody(watchListJson(approved)))

        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        assertNull(app.watch.proposalStates.value[PROPOSAL_ID])
    }

    @Test
    fun `jawaban approve yang hilang di jalan tetap berubah jadi Dipantau saat daftar pantauan disegarkan`() {
        askProposal()
        server.enqueue(jsonBody(watchJson()).setSocketPolicy(SocketPolicy.DISCONNECT_DURING_RESPONSE_BODY))

        app.onMain { app.chat.approveProposal(1) }
        val error = waitProposalError()
        assertTrue(error is SiPastiException.NoConnection)
        assertEquals(ProposalState.WAITING, lastAnswer().proposalState)
        server.takeRequest() // habiskan request approve yang putus di tengah

        // Server sebenarnya sudah memantau; daftar dari server memuat id yang sama.
        server.enqueue(jsonBody(watchListJson(watchJson())))
        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })

        assertEquals(ProposalState.APPROVED, lastAnswer().proposalState)
        assertEquals(373_000L, lastAnswer().approvedWatch?.lastPriceIdr)
        assertNull(app.watch.proposalStates.value[PROPOSAL_ID])

        // Tetap "Dipantau" sesudah aplikasi dimatikan dan dibuka lagi.
        restart()
        assertEquals(ProposalState.APPROVED, lastAnswer().proposalState)
        assertNotNull(lastAnswer().approvedWatch)
    }

    @Test
    fun `pengajuan kedaluwarsa dan batas 5 pantauan menampilkan pesan yang sesuai`() {
        askProposal()
        server.enqueue(jsonBody("""{"error":"not found","code":"WATCH_NOT_FOUND"}""", status = 404))

        app.onMain { app.chat.approveProposal(1) }
        val notFound = waitProposalError()
        assertTrue(notFound is SiPastiException.WatchNotFound)
        assertEquals(
            "Pengajuannya udah kedaluwarsa. Minta SiPasti mengajukan lagi.",
            messageFor(notFound),
        )
        assertEquals(ProposalState.WAITING, lastAnswer().proposalState)

        server.enqueue(jsonBody("""{"error":"limit","code":"WATCH_LIMIT"}""", status = 409))
        app.onMain { app.chat.approveProposal(1) }
        val limit = runBlocking {
            withTimeout(10_000) {
                app.watch.proposalStates.first { it[PROPOSAL_ID]?.error is SiPastiException.WatchLimitReached }
                    .getValue(PROPOSAL_ID).error!!
            }
        }
        assertEquals(
            "Udah ada 5 pantauan. Hentikan salah satu dulu di Beranda.",
            messageFor(limit),
        )
    }

    @Test
    fun `status pengajuan yang disetujui dan ditolak tetap ada saat chat dibuka lagi dari Riwayat`() {
        askProposal("prop-approved")
        val approved = watchJson(id = "prop-approved")
        server.enqueue(jsonBody(approved))
        server.enqueue(jsonBody(watchListJson(approved)))
        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        assertEquals("/api/v1/watches/prop-approved/approve", server.takeRequest().path)
        assertEquals("/api/v1/watches", server.takeRequest().path)
        val firstChatId = app.chat.state.value.id

        app.onMain { app.chat.newChat() }
        askProposal("prop-refused")
        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(jsonBody(watchListJson(approved)))
        app.onMain { app.chat.rejectProposal(1) }
        waitProposalState(ProposalState.REFUSED)
        assertEquals("/api/v1/watches/prop-refused/reject", server.takeRequest().path)
        assertEquals("/api/v1/watches", server.takeRequest().path)
        val secondChatId = app.chat.state.value.id

        restart()

        app.onMain { app.chat.open(firstChatId) }
        assertEquals(ProposalState.APPROVED, lastAnswer().proposalState)
        assertEquals(373_000L, lastAnswer().approvedWatch?.lastPriceIdr)

        app.onMain { app.chat.open(secondChatId) }
        assertEquals(ProposalState.REFUSED, lastAnswer().proposalState)
        assertNull(lastAnswer().approvedWatch)
    }

    @Test
    fun `file riwayat versi lama tanpa field pengajuan tetap terbaca`() {
        folder.root.resolve("riwayat.json").writeText(
            """{"currentId":"lama","chats":[{"id":"lama","sessionId":"ses_lama","messages":[
                {"type":"user","text":"worth it gak?"},
                {"type":"sipasti","answer":"Lumayan.","cards":[],"sources":[],"rating":"up"}
            ],"suggestions":[],"lastUsedAt":1767000000000}]}""",
        )

        app = newApp()

        val answer = lastAnswer()
        assertEquals("Lumayan.", answer.answer)
        assertNull(answer.proposal)
        assertEquals(ProposalState.WAITING, answer.proposalState)
        assertNull(answer.approvedWatch)
    }

    @Test
    fun `segarkan daftar, cek sekarang, dan hentikan pantauan memperbarui cache dan jadwal`() {
        val active = watchJson(lastPriceIdr = 373_000)
        server.enqueue(jsonBody(watchListJson(active)))
        app.onMain { app.watch.refresh() }
        app.waitForWatches { it.size == 1 }
        assertEquals("/api/v1/watches", server.takeRequest().path)
        assertTrue(app.activeScheduleHistory.last())

        // Bertahan di pantauan.json sesudah aplikasi dimatikan.
        restart()
        assertEquals(1, app.watch.watches.value.size)
        assertEquals(373_000L, app.watch.watches.value.single().lastPriceIdr)

        // Cek sekarang.
        val checked = watchJson(lastPriceIdr = 360_000, lastCheckedAt = "2027-01-01T11:00:00Z")
        server.enqueue(jsonBody(checked))
        server.enqueue(jsonBody(watchListJson(checked)))
        app.onMain { app.watch.checkNow(PROPOSAL_ID) }
        app.waitForWatches { it.singleOrNull()?.lastPriceIdr == 360_000L }

        val checkReq = server.takeRequest()
        assertEquals("POST", checkReq.method)
        assertEquals("/api/v1/watches/$PROPOSAL_ID/check", checkReq.path)
        assertEquals(DEVICE_ID, checkReq.getHeader("X-Device-Id"))
        assertEquals("/api/v1/watches", server.takeRequest().path)

        // Berhenti menghapus pantauan dan membatalkan jadwal.
        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(jsonBody(watchListJson()))
        app.onMain { app.watch.stop(PROPOSAL_ID) }
        app.waitForWatches { it.isEmpty() }

        val deleteReq = server.takeRequest()
        assertEquals("DELETE", deleteReq.method)
        assertEquals("/api/v1/watches/$PROPOSAL_ID", deleteReq.path)
        assertEquals(DEVICE_ID, deleteReq.getHeader("X-Device-Id"))
        assertEquals("/api/v1/watches", server.takeRequest().path)
        assertFalse(app.activeScheduleHistory.last())
    }

    @Test
    fun `status baru yang belum dikenal dari server tidak membuat crash`() {
        val unknown = watchJson(status = "paused_by_server")
        val decoded = SiPastiJson.decodeFromString(PriceWatch.serializer(), unknown)
        assertEquals(WatchStatus.UNKNOWN, decoded.parsedStatus)
        assertFalse(decoded.isActive)

        val decision = decideWatchNotifications(
            previousSeen = mapOf(PROPOSAL_ID to "active"),
            latest = listOf(decoded),
            seenInApp = false,
        )
        assertTrue(decision.notify.isEmpty())
    }

    @Test
    fun `keputusan notifikasi hanya sekali untuk reached dan unavailable, dan tidak jika sudah dilihat di aplikasi`() {
        val product = ProductCard(title = "Mouse")
        fun watch(id: String, status: String) = PriceWatch(
            id = id,
            status = status,
            product = product,
            startPriceIdr = 373_000,
            targetPriceIdr = 350_000,
            lastPriceIdr = 340_000,
            checkEveryHours = 6,
        )

        // Transisi active -> reached dan active -> unavailable memicu satu notifikasi per pantauan.
        val first = decideWatchNotifications(
            previousSeen = mapOf("w1" to "active", "w2" to "active", "w3" to "active"),
            latest = listOf(watch("w1", "reached"), watch("w2", "unavailable"), watch("w3", "ended")),
            seenInApp = false,
        )
        assertEquals(listOf("w1", "w2"), first.notify.map { it.id })

        // Pengecekan berikutnya tidak pernah memberi notifikasi kedua kali.
        val second = decideWatchNotifications(
            previousSeen = first.updatedSeen,
            latest = listOf(watch("w1", "reached"), watch("w2", "unavailable"), watch("w3", "ended")),
            seenInApp = false,
        )
        assertTrue(second.notify.isEmpty())

        // Perubahan yang sudah dilihat di aplikasi tidak memicu notifikasi saat dicek di belakang layar.
        val seenInApp = decideWatchNotifications(
            previousSeen = mapOf("w4" to "active"),
            latest = listOf(watch("w4", "reached")),
            seenInApp = true,
        )
        assertTrue(seenInApp.notify.isEmpty())
        val afterBackground = decideWatchNotifications(
            previousSeen = seenInApp.updatedSeen,
            latest = listOf(watch("w4", "reached")),
            seenInApp = false,
        )
        assertTrue(afterBackground.notify.isEmpty())
    }

    @Test
    fun `checkInBackground memberi notifikasi sekali saat tercapai dan membatalkan jadwal saat tidak ada yang aktif`() {
        val active = watchJson(status = "active", lastPriceIdr = 373_000)
        server.enqueue(jsonBody(watchListJson(active)))
        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })
        assertTrue(app.activeScheduleHistory.last())

        val reached = watchJson(status = "reached", lastPriceIdr = 340_000)
        server.enqueue(jsonBody(watchListJson(reached)))
        val firstNotify = app.onMainSuspend { app.watch.checkInBackground() }
        assertEquals(listOf(PROPOSAL_ID), firstNotify.map { it.id })
        assertFalse(app.activeScheduleHistory.last())

        // Pengecekan kedua tidak memberi notifikasi lagi.
        server.enqueue(jsonBody(watchListJson(reached)))
        val secondNotify = app.onMainSuspend { app.watch.checkInBackground() }
        assertTrue(secondNotify.isEmpty())
    }

    @Test
    fun `kartu di chat ikut berubah saat harga dicek ulang, tercapai, dihentikan, atau hilang dari server`() {
        askProposal()
        val initial = watchJson(
            status = "active",
            lastPriceIdr = 373_000,
            lastCheckedAt = "2027-01-01T10:05:01.000Z",
        )
        server.enqueue(jsonBody(initial))
        server.enqueue(jsonBody(watchListJson(initial)))
        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        assertTrue(isFirstWatchCheck(lastAnswer().approvedWatch!!, lastAnswer().firstCheckedAt))
        server.takeRequest()
        server.takeRequest()

        // Cek berikutnya memperbarui harga & waktu, bukan lagi "Cek pertama".
        val checked = watchJson(
            status = "active",
            lastPriceIdr = 365_000,
            lastCheckedAt = "2027-01-01T10:05:30.000Z",
        )
        server.enqueue(jsonBody(checked))
        server.enqueue(jsonBody(watchListJson(checked)))
        app.onMain { app.watch.checkNow(PROPOSAL_ID) }
        app.waitForWatches { it.singleOrNull()?.lastPriceIdr == 365_000L }
        assertEquals(365_000L, lastAnswer().approvedWatch?.lastPriceIdr)
        assertFalse(isFirstWatchCheck(lastAnswer().approvedWatch!!, lastAnswer().firstCheckedAt))
        server.takeRequest()
        server.takeRequest()

        // Saat harga tercapai di server, kartu di chat ikut menjadi reached.
        val reached = watchJson(
            status = "reached",
            lastPriceIdr = 335_000,
            lastCheckedAt = "2027-01-01T16:05:00.000Z",
        )
        server.enqueue(jsonBody(watchListJson(reached)))
        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })
        assertEquals(WatchStatus.REACHED, lastAnswer().approvedWatch?.parsedStatus)
        assertEquals(335_000L, lastAnswer().approvedWatch?.lastPriceIdr)
        server.takeRequest()

        // Menghapus pantauan yang sudah selesai dari daftar tetap mempertahankan status Harga tercapai di chat.
        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(jsonBody(watchListJson()))
        app.onMain { app.watch.stop(PROPOSAL_ID) }
        app.waitForWatches { it.isEmpty() }
        assertEquals(ProposalState.APPROVED, lastAnswer().proposalState)
        assertEquals(WatchStatus.REACHED, lastAnswer().approvedWatch?.parsedStatus)
        server.takeRequest()
        server.takeRequest()

        // Pantauan aktif yang dihentikan lewat "Berhenti" mengubah kartu jadi STOPPED dan tersimpan di riwayat.
        app.onMain { app.chat.newChat() }
        askProposal("prop-stop")
        val active = watchJson(id = "prop-stop", status = "active")
        server.enqueue(jsonBody(active))
        server.enqueue(jsonBody(watchListJson(active)))
        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        server.takeRequest()
        server.takeRequest()

        server.enqueue(MockResponse().setResponseCode(204))
        server.enqueue(jsonBody(watchListJson()))
        app.onMain { app.watch.stop("prop-stop") }
        app.waitForWatches { it.isEmpty() }
        assertEquals(ProposalState.STOPPED, lastAnswer().proposalState)
        server.takeRequest()
        server.takeRequest()

        restart()
        assertEquals(ProposalState.STOPPED, lastAnswer().proposalState)

        // Pantauan aktif yang sudah tidak ada di daftar utuh dari server tidak lagi tampil berjalan.
        app.onMain { app.chat.newChat() }
        askProposal("prop-expired-30d")
        val oldActive = watchJson(id = "prop-expired-30d", status = "active")
        server.enqueue(jsonBody(oldActive))
        server.enqueue(jsonBody(watchListJson(oldActive)))
        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        server.takeRequest()
        server.takeRequest()

        server.enqueue(jsonBody(watchListJson()))
        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })
        assertFalse(lastAnswer().approvedWatch!!.isActive)
        assertEquals(WatchStatus.ENDED, lastAnswer().approvedWatch!!.parsedStatus)
    }

    @Test
    fun `approve dan cek sekarang punya batas waktu 30 detik, membuka tombol saat timeout, dan aman dicoba lagi`() {
        assertEquals(30_000L, SiPastiClient.DEFAULT_WATCH_ACTION_TIMEOUT_MS)
        app.kill()
        app = newApp(watchActionTimeoutMillis = 300L)

        askProposal()
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
        app.onMain { app.chat.approveProposal(1) }
        val approveTimeout = waitProposalError()
        assertTrue(approveTimeout is SiPastiException.TooSlow)
        assertFalse(app.watch.proposalStates.value.getValue(PROPOSAL_ID).isBusy)
        server.takeRequest()

        // Menekan Setujui lagi sesudah timeout berhasil dan mengembalikan pantauan.
        val approved = watchJson()
        server.enqueue(jsonBody(approved))
        server.enqueue(jsonBody(watchListJson(approved)))
        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        server.takeRequest()
        server.takeRequest()

        // Cek sekarang yang macet juga berhenti setelah batas waktu dan membuka tombol.
        server.enqueue(MockResponse().setSocketPolicy(SocketPolicy.NO_RESPONSE))
        app.onMain { app.watch.checkNow(PROPOSAL_ID) }
        val checkError = runBlocking {
            withTimeout(10_000) { app.watch.lastError.first { it != null }!! }
        }
        assertTrue(checkError is SiPastiException.TooSlow)
        runBlocking { withTimeout(10_000) { app.watch.checkingIds.first { it.isEmpty() } } }
    }

    @Test
    fun `tombol dan dialog di Beranda memakai Berhenti untuk yang aktif dan Hapus untuk yang sudah selesai`() {
        val product = ProductCard(title = "Mouse")
        fun watch(status: String) = PriceWatch(
            id = "w-$status",
            status = status,
            product = product,
            targetPriceIdr = 350_000,
            checkEveryHours = 6,
        )

        val activeCopy = watchRemoveCopy(watch("active"))
        assertEquals("Berhenti", activeCopy.buttonLabel)
        assertEquals("Hentikan pantauan?", activeCopy.dialogTitle)

        for (finished in listOf("reached", "unavailable", "ended")) {
            val copy = watchRemoveCopy(watch(finished))
            assertEquals("Hapus", copy.buttonLabel)
            assertEquals("Hapus dari daftar?", copy.dialogTitle)
            assertEquals("Hapus", copy.dialogConfirm)
        }
    }

    @Test
    fun `kartu produk dengan url yang sama seperti pengajuan tidak diulang, kartu lain tetap tampil`() {
        val proposed = ProductCard(title = "Mouse", url = "https://www.tokopedia.com/contoh/mouse")
        val other = ProductCard(title = "Earphone", url = "https://www.tokopedia.com/contoh/earphone")
        val proposal = PriceWatchProposal(
            id = PROPOSAL_ID,
            type = "price_watch",
            product = proposed,
            targetPriceIdr = 350_000,
            checkEveryHours = 6,
            days = 14,
            expiresAt = "2027-01-02T10:00:00Z",
        )
        val withProposal = ChatMessage.FromSiPasti(
            answer = "Harganya Rp373.000.",
            cards = listOf(proposed, other),
            proposal = proposal,
        )
        assertEquals(listOf(other), cardsForAnswer(withProposal))

        val withoutProposal = withProposal.copy(proposal = null)
        assertEquals(listOf(proposed, other), cardsForAnswer(withoutProposal))
    }

    @Test
    fun `refresh lama yang datang lebih lambat dari refresh baru dibuang, termasuk di belakang layar`() {
        // Refresh pertama dijawab lambat dengan status active; refresh kedua cepat dengan reached.
        server.enqueue(
            jsonBody(watchListJson(watchJson(status = "active", lastPriceIdr = 373_000)))
                .setHeadersDelay(600, TimeUnit.MILLISECONDS),
        )
        server.enqueue(jsonBody(watchListJson(watchJson(status = "reached", lastPriceIdr = 335_000))))

        val olderRefresh = app.asyncMain { app.watch.refreshNow(seenInApp = true) }
        assertEquals("/api/v1/watches", server.takeRequest().path)

        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })
        assertEquals("/api/v1/watches", server.takeRequest().path)

        assertTrue(runBlocking { olderRefresh.await() })
        val current = app.watch.watches.value.single()
        assertEquals(WatchStatus.REACHED, current.parsedStatus)
        assertEquals(335_000L, current.lastPriceIdr)

        // Hal yang sama untuk checkInBackground: daftar lama yang dibuang tidak memicu notifikasi.
        val staleBgId = "prop-bg-stale"
        server.enqueue(
            jsonBody(watchListJson(watchJson(id = staleBgId, status = "reached", lastPriceIdr = 335_000)))
                .setHeadersDelay(600, TimeUnit.MILLISECONDS),
        )
        server.enqueue(jsonBody(watchListJson(watchJson(id = staleBgId, status = "active", lastPriceIdr = 373_000))))

        val olderBg = app.asyncMain { app.watch.checkInBackground() }
        assertEquals("/api/v1/watches", server.takeRequest().path)

        assertTrue(app.onMainSuspend { app.watch.refreshNow(seenInApp = true) })
        assertEquals("/api/v1/watches", server.takeRequest().path)

        val notified = runBlocking { olderBg.await() }
        assertTrue(notified.isEmpty())
        assertEquals(WatchStatus.ACTIVE, app.watch.watches.value.single().parsedStatus)
    }

    @Test
    fun `refresh yang mulai sebelum approve dan datang sesudahnya tidak menghapus pantauan baru`() {
        val id = "prop-race-approve"
        askProposal(id)

        // Daftar sebelum approve (kosong) terlambat datang sesudah approve selesai.
        server.enqueue(jsonBody(watchListJson()).setHeadersDelay(600, TimeUnit.MILLISECONDS))
        server.enqueue(jsonBody(watchJson(id = id, status = "active")))
        // Refresh bawaan sesudah approve gagal, supaya terbukti approve-nya sendiri yang menolak daftar lama.
        server.enqueue(MockResponse().setResponseCode(503))

        val staleRefresh = app.asyncMain { app.watch.refreshNow(seenInApp = true) }
        assertEquals("/api/v1/watches", server.takeRequest().path)

        app.onMain { app.chat.approveProposal(1) }
        waitProposalState(ProposalState.APPROVED)
        assertEquals("/api/v1/watches/$id/approve", server.takeRequest().path)
        assertEquals("/api/v1/watches", server.takeRequest().path)

        assertTrue(runBlocking { staleRefresh.await() })
        assertEquals(listOf(id), app.watch.watches.value.map { it.id })
        assertEquals(ProposalState.APPROVED, lastAnswer().proposalState)
        assertEquals(WatchStatus.ACTIVE, lastAnswer().approvedWatch?.parsedStatus)
    }
}
