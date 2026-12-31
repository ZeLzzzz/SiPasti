const LEAD_IN = String.raw`(?:(?:ada )?(?:satu|dua) (?:hal|catatan)(?: lagi| kecil| penting)?(?: yang perlu (?:kamu |di)[a-z]+)?|yang perlu (?:kamu |di)(?:tahu|perhatikan|ingat|catat|waspadai)|catatan(?:nya)?|jujur(?: ya| aja| saja| dulu)?)`;
const SENTENCE_START = String.raw`(^|[.!?][ \t]+|\n[ \t]*)`;
const ANNOUNCEMENTS = new RegExp(String.raw`${SENTENCE_START}\*{0,2}${LEAD_IN}\*{0,2}[,:]\*{0,2}[ \t]+([^\s])`, "gi");
const FIRST_WORDS = ["ada satu ", "ada dua ", "satu ", "dua ", "yang perlu ", "catatan", "jujur"];
/** Longer than any lead-in, so that nothing else waits for long. */
const LONGEST = 50;

/** "Satu catatan: baterainya kecil" says no more than "Baterainya kecil". Headings of a list stay. */
export function withoutAnnouncements(text: string): string {
  return text.replace(ANNOUNCEMENTS, (_, start: string, next: string) => start + next.toUpperCase());
}

/** Leaves out a last sentence that may still turn out to begin with an announcement. */
export function beforeGrowingAnnouncement(text: string): string {
  const at = Math.max(...[...text.matchAll(/^|[.!?][ \t]+|\n[ \t]*/g)].slice(-1).map((m) => m.index + m[0].length));
  const sentence = text.slice(at).replace(/^\*+/, "").toLowerCase();
  const mayBe = FIRST_WORDS.some((words) => words.startsWith(sentence) || sentence.startsWith(words));
  // Whatever follows the comma or colon, one more letter decides.
  return mayBe && sentence.length < LONGEST && !/[,:]\*{0,2}[ \t]+[^\s*]/.test(sentence) ? text.slice(0, at) : text;
}
