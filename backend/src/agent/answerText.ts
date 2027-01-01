import { beforeGrowingAnnouncement, withoutAnnouncements } from "./announcements.js";
import { GROWING_DASH, withoutDashes } from "./dashes.js";
import { stripThinkingTags } from "./modelOutput.js";

const MARKERS = ["@RUSAK:", "@KARTU:", "@SARAN:"];
const DECORATION = /^[\s*_>#`-]+/;
/** The lines for the app, which end the answer. */
const TRAILER = /(?:^|\n)[\s*_>#`-]*@(?:RUSAK|KARTU|SARAN)[*_ ]*:[\s\S]*$/;
const MAX_SUGGESTIONS = 3;
/** "P3" is how codes looked in older chats. It can also be a model name, so it only counts in brackets. */
const BRACKETED_CODES = / ?\(((?:BRG|P)\d+(?:(?:,| dan|, dan| &) (?:BRG|P)\d+)*)(\)|, )/gi;
/** The end of a text that may still become a code. */
const GROWING_CODE = / ?(?:\((?:(?:B|BR|BRG|P)(?:\d[\dBRGPdan&, ]*)?)?|\b(?:B|BR|BRG\d*))?$/i;
const wordsOf = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]{2,}/g) ?? [];

/** What the model wrote, without what makes it read like a machine. */
export const plainWriting = (text: string) => withoutAnnouncements(withoutDashes(text));

/** Splits what the model writes, while it is being written, into the answer and the lines for the app. */
export class AnswerText {
  private raw = "";

  /** `nameOf` gives what to call the product behind a code, or null when there is none. */
  constructor(private readonly nameOf: (code: string) => string | null = () => null) {}

  /** What has been given out so far. */
  shown = "";

  /** Adds text and returns what can be shown now. */
  push(delta: string): string {
    this.raw += delta;
    return this.advance(this.visible(true));
  }

  finish(): { rest: string; text: string; /** Null when the line is missing. */ cardIds: string[] | null; /** What the seller calls broken. */ brokenIds: string[]; suggestions: string[] } {
    const text = this.visible(false);
    const trailer = stripThinkingTags(this.raw).match(TRAILER)?.[0] ?? "";
    const line = (name: string) => trailer.match(new RegExp(`@${name}[*_ ]*:[*_]*(.*)`))?.[1] ?? null;
    const codes = (text: string) => (text.match(/\b(?:BRG|P)\d+/gi) ?? []).map((code) => code.toUpperCase());
    const cards = line("KARTU");
    return {
      rest: this.advance(text),
      text,
      cardIds: cards == null ? null : codes(cards),
      brokenIds: codes(line("RUSAK") ?? ""),
      suggestions: (line("SARAN") ?? "")
        .split("|")
        .map((s) =>
          withoutDashes(this.withoutCodes(s.replace(/^[\s"*\d.)-]+|[\s"*]+$/g, "")))
            .replace(/\s+/g, " ")
            .trim(),
        )
        .filter((s) => s.length > 2 && s.length <= 80)
        .slice(0, MAX_SUGGESTIONS),
    };
  }

  private advance(visible: string): string {
    const delta = visible.slice(this.shown.length);
    this.shown += delta;
    return delta;
  }

  private visible(writing: boolean): string {
    const text = this.raw
      .replace(/<think>[\s\S]*?(?:<\/think>|$)/gi, "")
      .trimStart()
      .replace(TRAILER, "");
    if (!writing) return this.clean(text.trimEnd());
    if ("<think>".startsWith(text.toLowerCase())) return "";
    // Hold back a last line that may still turn into a line for the app.
    const lineStart = text.lastIndexOf("\n") + 1;
    const line = text.slice(lineStart).replace(DECORATION, "");
    if (MARKERS.some((marker) => marker.startsWith(line))) return this.clean(text.slice(0, lineStart).trimEnd());
    // The same for a last word that may turn out to be a code, a dash until it is clear what it joins, and
    // the first words of a sentence that may be left out.
    return this.clean(beforeGrowingAnnouncement(text.replace(GROWING_CODE, "").replace(GROWING_DASH, "")));
  }

  private clean(text: string): string {
    return plainWriting(this.withoutCodes(text));
  }

  /** The user does not know the codes, but models now and then write them, mostly behind a name. */
  private withoutCodes(text: string): string {
    return text
      .replace(BRACKETED_CODES, (whole, codes: string, end: string) =>
        !codes.match(/[A-Z]+\d+/gi)!.every((code) => /^BRG/i.test(code) || this.nameOf(code)) ? whole : end === ")" ? "" : " (")
      .replace(/( ?)\bBRG\d+/gi, (code, space: string, at: number, all: string) => {
        const name = this.nameOf(code.trim().toUpperCase());
        const before = wordsOf(all.slice(Math.max(0, at - 60), at));
        const isNamed = name != null && wordsOf(name).filter((word) => before.includes(word)).length >= 2;
        return name && !isNamed ? `${space}${name}` : isNamed ? "" : `${space}barang itu`;
      });
  }
}
