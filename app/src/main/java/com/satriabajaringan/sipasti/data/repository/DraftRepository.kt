package com.satriabajaringan.sipasti.data.repository

import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.getAndUpdate

/**
 * Menitipkan ketikan dari panel Share saat user membukanya penuh di aplikasi.
 * Disimpan di memori dan diambil sekali saja, supaya tidak muncul lagi sesudah rotasi atau proses mati.
 */
class DraftRepository {
    private val _handoff = MutableStateFlow<String?>(null)
    val handoff = _handoff.asStateFlow()

    /** Menitipkan teks dari panel. Teks kosong atau hanya spasi membersihkan titipan lama tanpa menimpa isi di aplikasi. */
    fun handOff(text: String) {
        _handoff.value = text.takeIf { it.isNotBlank() }
    }

    /** Mengambil ketikan titipan sekali saja. Null kalau tidak ada yang dititipkan. */
    fun take(): String? = _handoff.getAndUpdate { null }

    /** Teks dari panel menang kalau berisi; kalau kosong, teks yang sudah ada di aplikasi tetap dipakai. */
    fun applyTo(existing: String): String = take() ?: existing
}
