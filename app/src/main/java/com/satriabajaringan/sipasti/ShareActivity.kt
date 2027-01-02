package com.satriabajaringan.sipasti

import android.content.Intent
import android.graphics.Color
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.viewModels
import com.satriabajaringan.sipasti.ui.chat.ChatRoute
import com.satriabajaringan.sipasti.ui.chat.ChatViewModel
import com.satriabajaringan.sipasti.ui.share.SharePanelRoute
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** true: panel dari bawah di atas toko. false: layar penuh, kalau panelnya bermasalah di HP merek tertentu. */
private const val SHOW_AS_PANEL = true

/** Pintu dari tombol Share di Tokopedia atau Shopee. Isinya sama dengan chat di aplikasi. */
class ShareActivity : ComponentActivity() {
    private val viewModel: ChatViewModel by viewModels { ChatViewModel.Factory }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Ikon status bar dan tombol navigasi selalu terang: di belakangnya toko yang digelapkan, atau panelnya.
        val bars = SystemBarStyle.dark(Color.TRANSPARENT)
        enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
        // Saat layar diputar atau dibuka lagi dari daftar aplikasi terakhir, intent yang sama datang lagi.
        val isOldIntent = intent.flags and Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY != 0
        if (savedInstanceState == null && !isOldIntent) receive(intent)
        setContent {
            SiPastiTheme {
                if (SHOW_AS_PANEL) {
                    SharePanelRoute(onClosed = { finishAndRemoveTask() }) { close ->
                        ChatRoute(closeText = "Tutup", onClose = close, isSharePanel = true, viewModel = viewModel)
                    }
                } else {
                    ChatRoute(
                        closeText = "Tutup",
                        onClose = { finishAndRemoveTask() },
                        isSharePanel = true,
                        viewModel = viewModel,
                    )
                }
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
