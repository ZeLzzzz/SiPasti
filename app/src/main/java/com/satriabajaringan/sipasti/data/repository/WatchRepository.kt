package com.satriabajaringan.sipasti.data.repository

import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.PriceWatch
import com.satriabajaringan.sipasti.data.model.WatchStatus
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlinx.serialization.Serializable

/** Isi file pantauan.json di HP. */
@Serializable
data class WatchCache(
    val watches: List<PriceWatch> = emptyList(),
    /** Status terakhir yang sudah dilihat user di aplikasi atau sudah diberi notifikasi, per id pantauan. */
    val seenStatuses: Map<String, String> = emptyMap(),
)

/** Keadaan tombol pengajuan saat permintaan ke server sedang berjalan atau gagal. */
data class ProposalActionState(
    val isBusy: Boolean = false,
    val error: SiPastiException? = null,
)

/** Hasil keputusan notifikasi untuk satu kali pengambilan daftar pantauan. */
data class NotificationDecision(
    val notify: List<PriceWatch>,
    val updatedSeen: Map<String, String>,
)

/**
 * Memutuskan pantauan mana yang perlu diberi notifikasi, dan status terbaru yang dicatat.
 *
 * - Hanya `reached` dan `unavailable` yang memicu notifikasi, masing-masing paling banyak sekali per pantauan.
 * - Perubahan yang sudah dilihat user di aplikasi (`seenInApp = true`) tidak diberi notifikasi.
 */
fun decideWatchNotifications(
    previousSeen: Map<String, String>,
    latest: List<PriceWatch>,
    seenInApp: Boolean,
): NotificationDecision {
    val notify = if (seenInApp) {
        emptyList()
    } else {
        latest.filter { watch ->
            val status = watch.parsedStatus
            (status == WatchStatus.REACHED || status == WatchStatus.UNAVAILABLE) &&
                previousSeen[watch.id] != watch.status
        }
    }
    val updatedSeen = latest.associate { it.id to it.status }
    return NotificationDecision(notify = notify, updatedSeen = updatedSeen)
}

/** Kabar perubahan daftar pantauan ke ChatRepository supaya kartu di chat ikut terbarui. */
data class WatchSyncEvent(
    val watches: List<PriceWatch>,
    /** true kalau daftar ini datang utuh dari GET /api/v1/watches di server. */
    val isFullServerList: Boolean = false,
    /** id pantauan aktif yang baru saja dihentikan user lewat tombol "Berhenti". */
    val stoppedId: String? = null,
)

/**
 * Daftar pantauan harga dan status aksi pengajuan.
 *
 * Satu untuk seluruh aplikasi (dibuat di SiPastiApplication), dipakai bersama oleh MainActivity,
 * ShareActivity, dan WatchCheckJobService.
 */
class WatchRepository(
    private val client: SiPastiClient,
    private val file: JsonFile<WatchCache>,
    private val scope: CoroutineScope,
    private val hasAskedNotifications: () -> Boolean = { true },
    private val markNotificationsAsked: () -> Unit = {},
    private val onActiveChanged: (Boolean) -> Unit = {},
) {
    private var cache: WatchCache = file.read() ?: WatchCache()
    private val listeners = mutableListOf<(WatchSyncEvent) -> Unit>()
    /** Nomor urut permintaan daftar dan perubahan terbaru di main thread, supaya daftar lama tidak menimpa yang baru. */
    private var listSequence = 0L
    private var appliedSequence = 0L

    private val _watches = MutableStateFlow(cache.watches)
    private val _checkingIds = MutableStateFlow(emptySet<String>())
    private val _stoppingIds = MutableStateFlow(emptySet<String>())
    private val _lastError = MutableStateFlow<SiPastiException?>(null)
    private val _proposalStates = MutableStateFlow(emptyMap<String, ProposalActionState>())
    private val _needsNotificationPermission = MutableStateFlow(false)

    val watches = _watches.asStateFlow()
    val checkingIds = _checkingIds.asStateFlow()
    val stoppingIds = _stoppingIds.asStateFlow()
    val lastError = _lastError.asStateFlow()
    val proposalStates = _proposalStates.asStateFlow()

    /** true sekali sesudah persetujuan pertama, sampai Activity menampilkan permintaan izin notifikasi. */
    val needsNotificationPermission = _needsNotificationPermission.asStateFlow()

    init {
        syncSchedule()
    }

    /** Dipanggil setiap daftar pantauan berubah (termasuk sesudah refresh dari server). */
    fun addListener(listener: (WatchSyncEvent) -> Unit) {
        listeners += listener
    }

    /** Dipanggil saat Beranda dibuka atau kembali ke depan. */
    fun refresh() {
        markCurrentWatchesSeen()
        scope.launch { refreshNow(seenInApp = true) }
    }

    /** Mengambil daftar terbaru dari server. false kalau gagal; daftar lama tetap tampil. */
    suspend fun refreshNow(seenInApp: Boolean = true): Boolean = try {
        val token = ++listSequence
        val latest = client.listWatches()
        if (token > appliedSequence) {
            appliedSequence = token
            applyServerList(latest, seenInApp = seenInApp)
        }
        true
    } catch (_: SiPastiException) {
        false
    }

    /**
     * Dipanggil dari WatchCheckJobService di belakang layar.
     * Mengembalikan pantauan yang perlu diberi notifikasi, atau melempar SiPastiException kalau gagal.
     */
    suspend fun checkInBackground(): List<PriceWatch> {
        val token = ++listSequence
        val latest = client.listWatches()
        if (token <= appliedSequence) return emptyList()
        appliedSequence = token
        val decision = decideWatchNotifications(cache.seenStatuses, latest, seenInApp = false)
        saveCache(
            next = WatchCache(watches = latest, seenStatuses = decision.updatedSeen),
            isFullServerList = true,
        )
        clearResolvedProposalErrors(latest)
        return decision.notify
    }

    /** Menyetujui pengajuan pantauan, opsional dengan batas harga dan lama baru. */
    suspend fun approve(
        proposalId: String,
        targetPriceIdr: Long? = null,
        days: Int? = null,
    ): PriceWatch? {
        if (_proposalStates.value[proposalId]?.isBusy == true) return null
        _proposalStates.update { it + (proposalId to ProposalActionState(isBusy = true)) }
        return try {
            val watch = client.approveWatch(proposalId, targetPriceIdr, days)
            _proposalStates.update { it - proposalId }
            appliedSequence = ++listSequence
            upsertWatch(watch, seenInApp = true)
            if (!hasAskedNotifications()) {
                _needsNotificationPermission.value = true
            }
            refreshNow(seenInApp = false)
            watch
        } catch (e: SiPastiException) {
            _proposalStates.update { it + (proposalId to ProposalActionState(isBusy = false, error = e)) }
            null
        }
    }

    /** Menolak pengajuan pantauan. */
    suspend fun reject(proposalId: String): Boolean {
        if (_proposalStates.value[proposalId]?.isBusy == true) return false
        _proposalStates.update { it + (proposalId to ProposalActionState(isBusy = true)) }
        return try {
            client.rejectWatch(proposalId)
            _proposalStates.update { it - proposalId }
            appliedSequence = ++listSequence
            refreshNow(seenInApp = false)
            true
        } catch (e: SiPastiException) {
            _proposalStates.update { it + (proposalId to ProposalActionState(isBusy = false, error = e)) }
            false
        }
    }

    /** Mengecek harga pantauan sekarang dari Beranda. */
    fun checkNow(id: String) {
        if (id in _checkingIds.value || id in _stoppingIds.value) return
        _lastError.value = null
        _checkingIds.update { it + id }
        scope.launch {
            try {
                val updated = client.checkWatch(id)
                appliedSequence = ++listSequence
                upsertWatch(updated, seenInApp = true)
                refreshNow(seenInApp = true)
            } catch (e: SiPastiException) {
                _lastError.value = e
            } finally {
                _checkingIds.update { it - id }
            }
        }
    }

    /** Menghentikan dan menghapus pantauan dari Beranda. */
    fun stop(id: String) {
        if (id in _stoppingIds.value) return
        _lastError.value = null
        _stoppingIds.update { it + id }
        scope.launch {
            try {
                client.deleteWatch(id)
                appliedSequence = ++listSequence
                val wasActive = cache.watches.find { it.id == id }?.isActive ?: true
                saveCache(
                    next = WatchCache(
                        watches = cache.watches.filter { it.id != id },
                        seenStatuses = cache.seenStatuses - id,
                    ),
                    stoppedId = id.takeIf { wasActive },
                )
                refreshNow(seenInApp = true)
            } catch (e: SiPastiException) {
                _lastError.value = e
            } finally {
                _stoppingIds.update { it - id }
            }
        }
    }

    fun dismissError() {
        _lastError.value = null
    }

    fun consumeNotificationPermissionRequest() {
        _needsNotificationPermission.value = false
        markNotificationsAsked()
    }

    private fun markCurrentWatchesSeen() {
        if (cache.watches.isEmpty()) return
        val decision = decideWatchNotifications(cache.seenStatuses, cache.watches, seenInApp = true)
        if (decision.updatedSeen != cache.seenStatuses) {
            saveCache(cache.copy(seenStatuses = decision.updatedSeen))
        }
    }

    private fun applyServerList(latest: List<PriceWatch>, seenInApp: Boolean) {
        val updatedSeen = if (seenInApp) {
            decideWatchNotifications(cache.seenStatuses, latest, seenInApp = true).updatedSeen
        } else {
            val ids = latest.map { it.id }.toSet()
            cache.seenStatuses.filterKeys { it in ids }
        }
        saveCache(
            next = WatchCache(watches = latest, seenStatuses = updatedSeen),
            isFullServerList = true,
        )
        clearResolvedProposalErrors(latest)
    }

    private fun upsertWatch(watch: PriceWatch, seenInApp: Boolean) {
        val updatedList = listOf(watch) + cache.watches.filter { it.id != watch.id }
        val updatedSeen = if (seenInApp) {
            cache.seenStatuses + (watch.id to watch.status)
        } else {
            cache.seenStatuses
        }
        saveCache(WatchCache(watches = updatedList, seenStatuses = updatedSeen))
    }

    private fun clearResolvedProposalErrors(latest: List<PriceWatch>) {
        if (latest.isEmpty() || _proposalStates.value.isEmpty()) return
        val ids = latest.map { it.id }.toSet()
        _proposalStates.update { states ->
            states.filterNot { (id, state) -> id in ids && !state.isBusy }
        }
    }

    private fun saveCache(
        next: WatchCache,
        isFullServerList: Boolean = false,
        stoppedId: String? = null,
    ) {
        cache = next
        file.write(next)
        syncSchedule()
        _watches.value = next.watches
        val event = WatchSyncEvent(
            watches = next.watches,
            isFullServerList = isFullServerList,
            stoppedId = stoppedId,
        )
        listeners.forEach { it(event) }
    }

    private fun syncSchedule() {
        onActiveChanged(cache.watches.any { it.isActive })
    }
}
