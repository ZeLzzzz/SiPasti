package com.satriabajaringan.sipasti.ui.home

/** Semua yang ditampilkan Beranda. */
data class HomeUiState(
    /** Yang disematkan dulu, lalu yang terakhir dipakai. */
    val chats: List<HomeChat> = emptyList(),
    /** Ada chat yang masih terbuka, jadi tombolnya melanjutkan chat itu. */
    val hasOpenChat: Boolean = false,
    /** Barang yang sudah di-Share tapi belum ditanyakan. */
    val waitingProducts: Int = 0,
)

/** Satu baris riwayat. */
data class HomeChat(
    val id: String,
    val title: String,
    val time: String,
    /** Disematkan user, jadi selalu di atas. */
    val isPinned: Boolean = false,
)
