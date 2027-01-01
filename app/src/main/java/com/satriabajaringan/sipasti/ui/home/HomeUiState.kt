package com.satriabajaringan.sipasti.ui.home

import com.satriabajaringan.sipasti.data.model.PriceWatch

/** Semua yang ditampilkan Beranda. */
data class HomeUiState(
    /** Pantauan harga, aktif dulu lalu terbaru. Kosong = bagian tidak tampil. */
    val watches: List<HomeWatch> = emptyList(),
    /** Pesan gagal dari aksi Cek sekarang atau Berhenti. */
    val watchError: String? = null,
    /** Yang disematkan dulu, lalu yang terakhir dipakai. */
    val chats: List<HomeChat> = emptyList(),
    /** Ada chat yang masih terbuka, jadi tombolnya melanjutkan chat itu. */
    val hasOpenChat: Boolean = false,
    /** Barang yang sudah di-Share tapi belum ditanyakan. */
    val waitingProducts: Int = 0,
)

/** Satu kartu di bagian "Pantauan harga". */
data class HomeWatch(
    val watch: PriceWatch,
    val lastCheckedText: String? = null,
    val isChecking: Boolean = false,
    val isStopping: Boolean = false,
)

/** Satu baris riwayat. */
data class HomeChat(
    val id: String,
    val title: String,
    val time: String,
    /** Disematkan user, jadi selalu di atas. */
    val isPinned: Boolean = false,
)
