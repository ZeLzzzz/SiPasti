package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

const val MAX_WATCH_TARGET_PRICE_IDR = 2_000_000_000L
val WATCH_DAY_OPTIONS = listOf(7, 14, 30)

/** Pengajuan pantauan harga yang dikirim server bersama jawaban chat. */
@Serializable
data class PriceWatchProposal(
    val id: String,
    val type: String = "price_watch",
    val product: ProductCard,
    @SerialName("target_price_idr") val targetPriceIdr: Long,
    @SerialName("check_every_hours") val checkEveryHours: Int,
    val days: Int,
    @SerialName("expires_at") val expiresAt: String,
)

/** Status pengajuan di riwayat chat. */
@Serializable
enum class ProposalState {
    @SerialName("waiting") WAITING,
    @SerialName("approved") APPROVED,
    @SerialName("refused") REFUSED,
    @SerialName("stopped") STOPPED,
}

/** Status pantauan yang dikenal aplikasi. Nilai baru dari server jadi UNKNOWN tanpa crash. */
enum class WatchStatus {
    ACTIVE,
    REACHED,
    UNAVAILABLE,
    ENDED,
    UNKNOWN,
}

/** Satu pantauan harga milik HP ini. */
@Serializable
data class PriceWatch(
    val id: String,
    val status: String,
    val product: ProductCard,
    @SerialName("start_price_idr") val startPriceIdr: Long? = null,
    @SerialName("target_price_idr") val targetPriceIdr: Long,
    @SerialName("last_price_idr") val lastPriceIdr: Long? = null,
    @SerialName("check_every_hours") val checkEveryHours: Int,
    @SerialName("approved_at") val approvedAt: String = "",
    @SerialName("last_checked_at") val lastCheckedAt: String? = null,
    @SerialName("next_check_at") val nextCheckAt: String? = null,
    @SerialName("ends_at") val endsAt: String = "",
    @SerialName("reached_at") val reachedAt: String? = null,
) {
    val parsedStatus: WatchStatus
        get() = when (status) {
            "active" -> WatchStatus.ACTIVE
            "reached" -> WatchStatus.REACHED
            "unavailable" -> WatchStatus.UNAVAILABLE
            "ended" -> WatchStatus.ENDED
            else -> WatchStatus.UNKNOWN
        }

    val isActive: Boolean get() = parsedStatus == WatchStatus.ACTIVE
}

@Serializable
data class WatchApproveRequest(
    @SerialName("target_price_idr") val targetPriceIdr: Long? = null,
    val days: Int? = null,
)

@Serializable
data class WatchListResponse(
    val watches: List<PriceWatch> = emptyList(),
)
