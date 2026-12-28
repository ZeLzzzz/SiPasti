package com.satriabajaringan.sipasti.ui.chat

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.data.model.ChatMessage
import com.satriabajaringan.sipasti.data.model.Source
import com.satriabajaringan.sipasti.ui.components.MarkdownText
import com.satriabajaringan.sipasti.ui.components.ProductCardView
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme

/** Satu jawaban yang sudah selesai: teks, kartu barang (sampai 10), lalu sumber. */
@Composable
fun AnswerView(answer: ChatMessage.FromSiPasti, onOpenLink: (String) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier = modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        MarkdownText(answer.answer, onOpenLink)
        answer.cards.forEach { product ->
            ProductCardView(product, onClick = { product.url?.let(onOpenLink) })
        }
        if (answer.sources.isNotEmpty()) Sources(answer.sources, onOpenLink)
        // Jawaban tidak boleh terlihat seperti kepastian, jadi kalimat ini jangan dihapus.
        Text(
            text = "Bisa salah. Cek lagi di halaman toko sebelum checkout.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

/** Terlipat; diketuk untuk melihat daftarnya. */
@Composable
private fun Sources(sources: List<Source>, onOpenLink: (String) -> Unit) {
    var isOpen by rememberSaveable { mutableStateOf(false) }
    Column {
        TextButton(onClick = { isOpen = !isOpen }) {
            Text("${sources.size} halaman lain dibuka")
        }
        if (isOpen) {
            sources.forEach { source ->
                TextButton(onClick = { onOpenLink(source.url) }) { Text(source.title) }
            }
        }
    }
}

@Preview
@Composable
private fun AnswerViewPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answer, onOpenLink = {}) }
    }
}

@Preview
@Composable
private fun AnswerViewTextOnlyPreview() {
    SiPastiTheme {
        Surface { AnswerView(SampleData.answerTextOnly, onOpenLink = {}) }
    }
}
