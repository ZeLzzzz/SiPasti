package com.satriabajaringan.sipasti.ui.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.ui.components.MessageBox
import com.satriabajaringan.sipasti.ui.components.TopBar
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.util.messageFor

@Composable
fun SettingsScreen(state: SettingsUiState, onBack: () -> Unit, onOpenGuide: () -> Unit) {
    Scaffold { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            TopBar(title = "Pengaturan", leftButton = "Kembali", onLeftClick = onBack)
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (state.isKeyMissing) MessageBox(messageFor(SiPastiException.MissingKey()), isError = true)
                OutlinedButton(onClick = onOpenGuide, modifier = Modifier.fillMaxWidth()) {
                    Text("Cara pakai Share")
                }
                Text("Tentang", style = MaterialTheme.typography.titleMedium)
                Text("Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.")
                Text("SiPasti tidak menjual apa pun. Pembayaran tetap di Tokopedia atau Shopee.")
                Text("Versi ${state.version}", style = MaterialTheme.typography.bodySmall)
            }
        }
    }
}

@Preview
@Composable
private fun SettingsScreenPreview() {
    SiPastiTheme { SettingsScreen(SettingsUiState(version = "1.0.0"), onBack = {}, onOpenGuide = {}) }
}

@Preview
@Composable
private fun SettingsScreenKeyMissingPreview() {
    SiPastiTheme {
        SettingsScreen(SettingsUiState(version = "1.0.0", isKeyMissing = true), onBack = {}, onOpenGuide = {})
    }
}
