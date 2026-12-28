package com.satriabajaringan.sipasti.ui.onboarding

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Satu layar yang menjelaskan tombol Share. Tampil sekali, dan bisa dibuka lagi dari Pengaturan. */
@Composable
fun OnboardingScreen(onDone: () -> Unit) {
    Scaffold { innerPadding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
                .verticalScroll(rememberScrollState())
                .padding(24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("SiPasti", style = MaterialTheme.typography.headlineMedium)
            Text("Cek dulu cocoknya, baru checkout.", style = MaterialTheme.typography.titleMedium)
            Text("1. Buka barang di Tokopedia atau Shopee.")
            Text("2. Tekan Share, lalu pilih SiPasti.")
            Text("3. Tanya apa saja soal barangnya. Bisa sampai tiga barang sekaligus kalau mau dibandingkan.")
            Button(onClick = onDone, modifier = Modifier.fillMaxWidth()) { Text("Mulai") }
        }
    }
}

@Preview
@Composable
private fun OnboardingScreenPreview() {
    SiPastiTheme { OnboardingScreen(onDone = {}) }
}
