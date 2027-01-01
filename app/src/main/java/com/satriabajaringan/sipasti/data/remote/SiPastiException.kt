package com.satriabajaringan.sipasti.data.remote

/** Semua cara sebuah permintaan bisa gagal. Kalimat untuk user ada di util/ErrorMessages.kt. */
sealed class SiPastiException(message: String) : Exception(message) {
    class MissingKey : SiPastiException("SIPASTI_API_KEY kosong")
    class WrongKey : SiPastiException("401")
    class SessionExpired : SiPastiException("404 SESSION_NOT_FOUND")
    class WatchNotFound : SiPastiException("404 WATCH_NOT_FOUND")
    class WatchLimitReached : SiPastiException("409 WATCH_LIMIT")
    class DailyLimitReached : SiPastiException("429 DAILY_LIMIT")
    class TooManyRequests(val retryAfterSeconds: Int) : SiPastiException("429")
    class StorageDown : SiPastiException("503 DATABASE_UNAVAILABLE")
    class NoConnection : SiPastiException("tidak tersambung")
    class TooSlow : SiPastiException("timeout")
    class ServerError(detail: String) : SiPastiException(detail)

    /** Aplikasi dimatikan Android sebelum jawabannya selesai. */
    class Interrupted : SiPastiException("terputus")
}
