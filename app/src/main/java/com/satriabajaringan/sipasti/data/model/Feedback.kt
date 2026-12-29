package com.satriabajaringan.sipasti.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

const val MAX_COMMENT_LENGTH = 2000

/** Jempol di satu jawaban. */
@Serializable
enum class Rating {
    @SerialName("up") UP,
    @SerialName("down") DOWN,

    /** Belum dinilai, atau jempolnya dibatalkan. */
    @SerialName("none") NONE,
}

/** Jempol ("answer") atau masukan bebas ("general"). Nama field-nya dari panduan API, jadi jangan diubah. */
@Serializable
data class FeedbackRequest(
    /** UUID buatan aplikasi. Kiriman dengan id yang sama menggantikan yang sebelumnya. */
    val id: String,
    val kind: String,
    /** Hanya untuk "answer". */
    val rating: Rating? = null,
    /** Hanya untuk "general". */
    val comment: String? = null,
    @SerialName("session_id") val sessionId: String? = null,
    val question: String? = null,
    val answer: String? = null,
)
