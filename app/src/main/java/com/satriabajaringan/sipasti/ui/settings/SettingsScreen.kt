package com.satriabajaringan.sipasti.ui.settings

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.R
import com.satriabajaringan.sipasti.data.remote.SiPastiException
import com.satriabajaringan.sipasti.ui.components.MessageBox
import com.satriabajaringan.sipasti.ui.components.TopBar
import com.satriabajaringan.sipasti.ui.components.TopBarButton
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.ui.theme.sipastiColors
import com.satriabajaringan.sipasti.util.messageFor

@Composable
fun SettingsScreen(state: SettingsUiState, onBack: () -> Unit, onOpenGuide: () -> Unit) {
    Scaffold(
        containerColor = MaterialTheme.colorScheme.background,
    ) { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding),
        ) {
            TopBar(
                title = "Pengaturan",
                leftButton = TopBarButton(R.drawable.ic_back, "Kembali", onBack),
            )
            Column(
                modifier = Modifier
                    .verticalScroll(rememberScrollState())
                    .padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 24.dp),
            ) {
                if (state.isKeyMissing) {
                    MessageBox(
                        message = messageFor(SiPastiException.MissingKey()),
                        modifier = Modifier.padding(bottom = 16.dp),
                        isError = true,
                    )
                }
                GuideRow(onClick = onOpenGuide)
                Text(
                    text = "Tentang",
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.padding(top = 24.dp, bottom = 12.dp),
                )
                AboutCard(state.version)
            }
        }
    }
}

@Composable
private fun GuideRow(onClick: () -> Unit) {
    Surface(
        onClick = onClick,
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Row(
            modifier = Modifier
                .heightIn(min = 56.dp)
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(
                painter = painterResource(R.drawable.ic_help),
                contentDescription = null,
                modifier = Modifier.size(20.dp),
                tint = MaterialTheme.colorScheme.primary,
            )
            Text(
                text = "Cara pakai Share",
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.weight(1f),
            )
            Icon(
                painter = painterResource(R.drawable.ic_chevron_right),
                contentDescription = null,
                modifier = Modifier.size(20.dp),
                tint = MaterialTheme.sipastiColors.onSurfaceMuted,
            )
        }
    }
}

@Composable
private fun AboutCard(version: String) {
    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLowest,
        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Text(
                text = "Jawaban SiPasti bisa salah. Cek lagi di halaman toko sebelum checkout.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                text = "SiPasti tidak menjual apa pun. Pembayaran tetap di Tokopedia atau Shopee.",
                style = MaterialTheme.typography.bodyMedium,
            )
            Text(
                text = "Versi $version",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.sipastiColors.onSurfaceMuted,
            )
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

@Preview(fontScale = 2f)
@Composable
private fun SettingsScreenLargeFontPreview() {
    SiPastiTheme {
        SettingsScreen(SettingsUiState(version = "1.0.0", isKeyMissing = true), onBack = {}, onOpenGuide = {})
    }
}

@Preview(widthDp = 740, heightDp = 360)
@Composable
private fun SettingsScreenLandscapePreview() {
    SiPastiTheme { SettingsScreen(SettingsUiState(version = "1.0.0"), onBack = {}, onOpenGuide = {}) }
}
