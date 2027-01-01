package com.satriabajaringan.sipasti.util

import com.satriabajaringan.sipasti.data.remote.SiPastiException

/** Kalimat yang dibaca user saat ada yang gagal. */
fun messageFor(e: SiPastiException): String = when (e) {
    is SiPastiException.MissingKey -> "Kunci API belum diisi. Isi SIPASTI_API_KEY di local.properties, lalu build ulang."
    is SiPastiException.WrongKey -> "Kunci API salah. Cek SIPASTI_API_KEY di local.properties, lalu build ulang."
    is SiPastiException.SessionExpired -> "Obrolan ini sudah kedaluwarsa. Mau mulai ulang dengan barang yang sama?"
    is SiPastiException.WatchNotFound -> "Pengajuannya udah kedaluwarsa. Minta SiPasti mengajukan lagi."
    is SiPastiException.WatchLimitReached -> "Udah ada 5 pantauan. Hentikan salah satu dulu di Beranda."
    is SiPastiException.DailyLimitReached -> "Jatah pertanyaan hari ini udah habis. Coba lagi besok ya."
    is SiPastiException.TooManyRequests -> "Kebanyakan pertanyaan. Coba lagi ${e.retryAfterSeconds} detik lagi."
    is SiPastiException.StorageDown -> "Server sedang ada gangguan. Coba lagi sebentar lagi."
    is SiPastiException.NoConnection -> "Koneksi terputus. Cek internetmu, lalu coba lagi."
    is SiPastiException.TooSlow -> "Jawabannya kelamaan. Coba lagi ya."
    is SiPastiException.ServerError -> "Ada yang salah di server. Coba lagi ya."
    is SiPastiException.Interrupted -> "Pertanyaan ini belum sempat terjawab."
}

/** Sama, untuk "Kirim masukan". */
fun feedbackMessageFor(e: SiPastiException): String = when (e) {
    is SiPastiException.TooManyRequests -> "Terlalu sering mengirim. Coba lagi ${e.retryAfterSeconds} detik lagi."
    is SiPastiException.TooSlow -> "Server kelamaan menjawab. Coba lagi ya."
    else -> messageFor(e)
}

/** Sama, untuk membuka kartu barang dari Share (/preview). */
fun previewMessageFor(e: SiPastiException): String = when (e) {
    is SiPastiException.TooSlow -> "Halaman produknya kelamaan dibuka. Coba lagi ya."
    is SiPastiException.TooManyRequests -> "Kebanyakan permintaan. Coba lagi ${e.retryAfterSeconds} detik lagi."
    else -> messageFor(e)
}
