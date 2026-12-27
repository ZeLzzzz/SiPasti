import { stripThinkingTags } from "./modelOutput.js";

const MARKERS = ["@KARTU:", "@SARAN:"];
const DECORATION = /^[\s*_>#`-]+/;
/** The lines for the app, which end the answer. */
const TRAILER = /(?:^|\n)[\s*_>#`-]*@(?:KARTU|SARAN)[*_ ]*:[\s\S]*$/;
const MAX_SUGGESTIONS = 3;

/** Splits what the model writes, while it is being written, into the answer and the lines for the app. */
export class AnswerText {
  private raw = "";
  /** What has been given out so far. */
  shown = "";

  /** Adds text and returns what can be shown now. */
  push(delta: string): string {
    this.raw += delta;
    return this.advance(this.visible(true));
  }

  finish(): { rest: string; text: string; /** Null when the line is missing. */ cardIds: string[] | null; suggestions: string[] } {
    const text = this.visible(false);
    const trailer = stripThinkingTags(this.raw).match(TRAILER)?.[0] ?? "";
    const line = (name: string) => trailer.match(new RegExp(`@${name}[*_ ]*:[*_]*(.*)`))?.[1] ?? null;
    const cards = line("KARTU");
    return {
      rest: this.advance(text),
      text,
      cardIds: cards == null ? null : (cards.match(/P\d+/g) ?? []),
      suggestions: (line("SARAN") ?? "")
        .split("|")
        .map((s) => s.replace(/^[\s"*\d.)-]+|[\s"*]+$/g, ""))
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
    if (!writing) return text.trimEnd();
    if ("<think>".startsWith(text.toLowerCase())) return "";
    // Hold back a last line that may still turn into a line for the app.
    const lineStart = text.lastIndexOf("\n") + 1;
    const line = text.slice(lineStart).replace(DECORATION, "");
    return MARKERS.some((marker) => marker.startsWith(line)) ? text.slice(0, lineStart).trimEnd() : text;
  }
}
