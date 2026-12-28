package com.satriabajaringan.sipasti.ui.components

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.tooling.preview.Preview
import androidx.compose.ui.unit.dp
import com.satriabajaringan.sipasti.ui.preview.SampleData
import com.satriabajaringan.sipasti.ui.theme.SiPastiTheme
import com.satriabajaringan.sipasti.util.parseMarkdown

/** Teks jawaban dengan tebal, miring, daftar, dan link. */
@Composable
fun MarkdownText(text: String, onOpenLink: (String) -> Unit, modifier: Modifier = Modifier) {
    val lines = remember(text) { parseMarkdown(text) }
    val bodyStyle = MaterialTheme.typography.bodyMedium.copy(
        lineHeight = MaterialTheme.typography.bodyMedium.lineHeight * 1.06f,
    )
    val contentColor = LocalContentColor.current
    val linkStyle = SpanStyle(
        color = MaterialTheme.colorScheme.primary,
        fontWeight = FontWeight.SemiBold,
        textDecoration = TextDecoration.Underline,
    )
    Column(modifier = modifier, verticalArrangement = Arrangement.spacedBy(10.dp)) {
        lines.forEach { line ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                line.marker?.let { marker ->
                    Text(
                        text = marker,
                        style = bodyStyle,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                Text(
                    text = buildAnnotatedString {
                        line.spans.forEach { span ->
                            val style = SpanStyle(
                                color = contentColor,
                                fontWeight = if (span.bold) FontWeight.Bold else null,
                                fontStyle = if (span.italic) FontStyle.Italic else null,
                            )
                            val url = span.url
                            if (url == null) {
                                withStyle(style) { append(span.text) }
                            } else {
                                val link = LinkAnnotation.Clickable(url, TextLinkStyles(linkStyle)) { onOpenLink(url) }
                                withLink(link) { append(span.text) }
                            }
                        }
                    },
                    style = bodyStyle,
                    color = contentColor,
                )
            }
        }
    }
}

@Preview
@Composable
private fun MarkdownTextPreview() {
    SiPastiTheme {
        Surface { MarkdownText(SampleData.markdown, onOpenLink = {}) }
    }
}
