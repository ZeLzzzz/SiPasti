package com.satriabajaringan.sipasti.util

/** Sepotong teks dengan gaya yang sama. */
data class Span(val text: String, val bold: Boolean = false, val italic: Boolean = false, val url: String? = null)

/** Satu baris. marker: "•" atau "1." untuk daftar, null untuk paragraf biasa. */
data class MarkdownLine(val spans: List<Span>, val marker: String? = null)

private val ITEM = Regex("""^\s*(?:[-*•]|(\d+)[.)])\s+(.*)$""")
private val STYLE = Regex(
    """\*\*(.+?)\*\*|\[([^\]]+)]\((https?://[^)\s]+)\)|(?<![\w*])[*_]([^*_\s](?:[^*_]*[^*_\s])?)[*_](?![\w*])""",
)

/** Aman untuk teks yang belum selesai: tanda yang belum ditutup tampil apa adanya. */
fun parseMarkdown(text: String): List<MarkdownLine> =
    text.lines().filter { it.isNotBlank() }.map { line ->
        val item = ITEM.find(line)
        if (item == null) {
            MarkdownLine(spansOf(line.trim()))
        } else {
            val number = item.groupValues[1]
            MarkdownLine(spansOf(item.groupValues[2]), marker = if (number.isEmpty()) "•" else "$number.")
        }
    }

/** Untuk disalin dan dibagikan: tanpa tanda Markdown, dan alamat link tetap ikut. */
fun plainText(markdown: String): String = markdown.trim().lines().joinToString("\n") { line ->
    parseMarkdown(line).joinToString("") { parsed ->
        val text = parsed.spans.joinToString("") { span ->
            if (span.url == null || span.url == span.text) span.text else "${span.text} (${span.url})"
        }
        if (parsed.marker == null) text else "${parsed.marker} $text"
    }
}

private fun spansOf(text: String, bold: Boolean = false): List<Span> {
    val spans = mutableListOf<Span>()
    var at = 0
    for (match in STYLE.findAll(text)) {
        if (match.range.first > at) spans += Span(text.substring(at, match.range.first), bold)
        val (strong, label, url, italic) = match.destructured
        when {
            strong.isNotEmpty() -> spans += spansOf(strong, bold = true)
            label.isNotEmpty() -> spans += Span(label, bold, url = url)
            else -> spans += Span(italic, bold, italic = true)
        }
        at = match.range.last + 1
    }
    if (at < text.length) spans += Span(text.substring(at), bold)
    return spans
}
