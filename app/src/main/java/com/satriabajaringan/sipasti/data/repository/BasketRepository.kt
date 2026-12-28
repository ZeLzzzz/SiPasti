package com.satriabajaringan.sipasti.data.repository

import com.satriabajaringan.sipasti.data.local.JsonFile
import com.satriabajaringan.sipasti.data.model.BasketItem
import com.satriabajaringan.sipasti.data.remote.SiPastiClient
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.util.findLink
import com.satriabajaringan.sipasti.util.messageFor
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

/**
 * Barang yang sudah di-Share tapi belum ditanyakan.
 *
 * Satu untuk seluruh aplikasi (dibuat di SiPastiApplication), bukan di ViewModel: panel Share dan
 * aplikasi adalah dua Activity, dan barang pertama harus tetap ada saat barang kedua datang.
 */
class BasketRepository(
    private val client: SiPastiClient,
    private val file: JsonFile<List<BasketItem>>,
    private val scope: CoroutineScope,
) {
    private val _items = MutableStateFlow(file.read().orEmpty())
    val items = _items.asStateFlow()

    val isReady get() = items.value.all { it.isReady }

    enum class AddResult { ADDED, FULL, NO_LINK }

    init {
        // Kartu yang belum sempat terbuka waktu aplikasi dimatikan.
        items.value.filter { it.preview == null }.forEach { load(it.url) }
    }

    fun add(sharedText: String): AddResult {
        val text = sharedText.trim()
        val url = findLink(text) ?: return AddResult.NO_LINK
        if (items.value.any { it.url == url }) return AddResult.ADDED
        if (items.value.size >= MAX_ITEMS) return AddResult.FULL
        set(items.value + BasketItem(url, text))
        load(url)
        return AddResult.ADDED
    }

    fun load(url: String) {
        change(url) { it.copy(preview = null, errorMessage = null) }
        scope.launch {
            try {
                val preview = client.preview(url)
                change(url) { it.copy(preview = preview) }
            } catch (e: SiPastiException) {
                change(url) { it.copy(errorMessage = messageFor(e)) }
            }
        }
    }

    fun typeName(url: String, name: String) = change(url) { it.copy(typedName = name) }

    fun remove(url: String) = set(items.value.filter { it.url != url })

    /** Mengambil semuanya untuk dikirim; keranjangnya jadi kosong. */
    fun take(): List<BasketItem> = items.value.also { set(emptyList()) }

    private fun change(url: String, change: (BasketItem) -> BasketItem) =
        set(items.value.map { if (it.url == url) change(it) else it })

    private fun set(items: List<BasketItem>) {
        _items.value = items
        file.write(items)
    }

    private companion object {
        const val MAX_ITEMS = 3
    }
}
