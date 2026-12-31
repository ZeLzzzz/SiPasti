package com.satriabajaringan.sipasti.util

import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

private val INDONESIA: Locale = Locale.forLanguageTag("id-ID")
private const val JUST_NOW_MILLIS = 60_000L

/** 565000 menjadi "Rp565.000". */
fun rupiah(value: Long): String = "Rp" + NumberFormat.getIntegerInstance(INDONESIA).format(value)

/** 4.9 dan 584 menjadi "4,9 (584)". Angka di dalam kurung adalah jumlah penilaian, bukan ulasan. */
fun ratingText(rating: Double, count: Int?): String {
    val stars = String.format(INDONESIA, "%.1f", rating)
    return if (count == null) stars else "$stars (${NumberFormat.getIntegerInstance(INDONESIA).format(count)})"
}

/** Waktu dalam milidetik menjadi "28 Des, 14.05". */
fun timeText(millis: Long, zone: ZoneId = ZoneId.systemDefault()): String =
    DateTimeFormatter.ofPattern("d MMM, HH.mm", INDONESIA).format(Instant.ofEpochMilli(millis).atZone(zone))

/** Waktu ISO 8601 UTC dari server menjadi "28 Des, 14.05", atau null kalau tidak terbaca. */
fun isoTimeText(iso: String, zone: ZoneId = ZoneId.systemDefault()): String? = try {
    timeText(Instant.parse(iso).toEpochMilli(), zone)
} catch (_: DateTimeParseException) {
    null
}

/**
 * Waktu cek pantauan: "Dicek barusan" kalau kurang dari satu menit, selain itu "<prefix>28 Des, 14.05".
 * null kalau waktu ISO dari server tidak terbaca.
 */
fun checkedTimeLabel(
    iso: String,
    nowMillis: Long = System.currentTimeMillis(),
    zone: ZoneId = ZoneId.systemDefault(),
    prefix: String = "Dicek terakhir ",
): String? {
    val checkedMillis = try {
        Instant.parse(iso).toEpochMilli()
    } catch (_: DateTimeParseException) {
        return null
    }
    val ageMillis = nowMillis - checkedMillis
    return if (ageMillis in -JUST_NOW_MILLIS until JUST_NOW_MILLIS) {
        "Dicek barusan"
    } else {
        prefix + timeText(checkedMillis, zone)
    }
}

/**
 * Sisa waktu (ms) sampai "Dicek barusan" berganti menjadi jam, atau null kalau sudah lewat satu menit.
 */
fun millisUntilCheckTimeAges(iso: String, nowMillis: Long = System.currentTimeMillis()): Long? {
    val checkedMillis = try {
        Instant.parse(iso).toEpochMilli()
    } catch (_: DateTimeParseException) {
        return null
    }
    val ageMillis = nowMillis - checkedMillis
    if (ageMillis !in -JUST_NOW_MILLIS until JUST_NOW_MILLIS) return null
    return (JUST_NOW_MILLIS - ageMillis).coerceAtLeast(1L)
}
