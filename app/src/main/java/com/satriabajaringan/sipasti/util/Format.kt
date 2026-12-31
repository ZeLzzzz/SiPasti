package com.satriabajaringan.sipasti.util

import java.text.NumberFormat
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.util.Locale

private val INDONESIA: Locale = Locale.forLanguageTag("id-ID")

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
