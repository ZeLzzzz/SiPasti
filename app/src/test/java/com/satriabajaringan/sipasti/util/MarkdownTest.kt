package com.satriabajaringan.sipasti.util

import org.junit.Assert.assertEquals
import org.junit.Test

class MarkdownTest {
    @Test
    fun `tebal, miring, daftar, dan link`() {
        val lines = parseMarkdown("Ambil **DSP** yang *ini*\n\n- satu\n2. [dua](https://a.id/x)")

        assertEquals(
            listOf(Span("Ambil "), Span("DSP", bold = true), Span(" yang "), Span("ini", italic = true)),
            lines[0].spans,
        )
        assertEquals("•", lines[1].marker)
        assertEquals(MarkdownLine(listOf(Span("dua", url = "https://a.id/x")), "2."), lines[2])
    }

    @Test
    fun `teks untuk disalin tanpa tanda Markdown, paragraf dan link tetap ada`() {
        assertEquals(
            "Ambil DSP yang ini.\n\n• Moondrop: 4,9\n2. dua (https://a.id/x)",
            plainText("Ambil **DSP** yang *ini*.\n\n- **Moondrop**: 4,9\n2. [dua](https://a.id/x)\n"),
        )
    }

    @Test
    fun `tanda yang belum ditutup tampil apa adanya`() {
        assertEquals(listOf(Span("Ambil **teb")), parseMarkdown("Ambil **teb").single().spans)
        assertEquals(listOf(Span("Lihat [ini](https://a")), parseMarkdown("Lihat [ini](https://a").single().spans)
    }
}
