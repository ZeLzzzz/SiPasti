/** Addresses are left alone; otherwise a dash with the spaces around it, or several in a row. */
const DASHES = /https?:\/\/\S+|(?:[ \t]*[‒–—―])+[ \t]*|[ \t]+--[ \t]+/g;
/** The end of a text whose dash cannot be judged yet: that takes the spaces before it and what follows. */
export const GROWING_DASH = /(?:[ \t]*(?:[‒–—―]|(?<=[ \t])--?))*[ \t]*[‒–—―][ \t]*[^\n]{0,3}$|[ \t]+(?:--?(?:[ \t]+[^\n]{0,3})?)?$/;
const ENDS_IN_NUMBER = /\d(?:[\d.,]*\d)?(?: ?(?:[a-z]{1,4}|ribu|%|"))?$/i;
const STARTS_WITH_NUMBER = /^(?:Rp ?)?\d/i;

/** Dashes make a text read like a machine wrote it: a comma does the same, and a range takes a hyphen. */
export function withoutDashes(text: string): string {
  return text.replace(DASHES, (found: string, at: number) => {
    if (/^http/.test(found)) return found;
    const line = text.slice(text.lastIndexOf("\n", at - 1) + 1, at);
    const before = line.replace(/[*_]+$/, "");
    const after = text.slice(at + found.length);
    if (!line.trim()) return after && !after.startsWith("\n") ? `${found.match(/^[ \t]*/)![0]}- ` : "";
    if (!after || /^[\n,.;:!?)]/.test(after)) return "";
    const isTight = !/\s/.test(found);
    const isEnDash = /[‒–]/.test(found);
    if ((isTight || isEnDash) && ENDS_IN_NUMBER.test(before) && STARTS_WITH_NUMBER.test(after)) return isTight ? "-" : " - ";
    if (isTight && isEnDash && /[\p{L}\d]$/u.test(before) && /^[\p{L}\d]/u.test(after)) return "-";
    if (/\($/.test(before)) return "";
    return /[,.;:!?]$/.test(before) ? " " : ", ";
  });
}
