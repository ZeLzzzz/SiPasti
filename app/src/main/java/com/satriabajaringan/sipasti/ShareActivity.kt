package com.satriabajaringan.sipasti

import android.content.Intent
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.satriabajaringan.sipasti.ui.chat.ChatRoute
import com.satriabajaringan.sipasti.ui.chat.ChatViewModel
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Pintu dari tombol Share di Tokopedia atau Shopee. Layarnya sama dengan chat di aplikasi. */
class ShareActivity : ComponentActivity() {
    private val viewModel: ChatViewModel by viewModels { ChatViewModel.Factory }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        // Saat layar diputar atau dibuka lagi dari daftar aplikasi terakhir, intent yang sama datang lagi.
        val isOldIntent = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (savedInstanceState == null && !isOldIntent) receive(intent)
        setContent {
            SiPastiTheme {
                ChatRoute(closeText = "Tutup", onClose = { finishAndRemoveTask() }, viewModel = viewModel)
            }
        }
    }

    /** Panelnya masih terbuka saat barang berikutnya di-Share. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        receive(intent)
    }

    private fun receive(intent: Intent) {
        if (intent.action == Intent.ACTION_SEND) {
            viewModel.onShared(intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty())
        }
    }
}
