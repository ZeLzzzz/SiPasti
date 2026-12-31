/** `npm run feedback`: prints the thumbs, the answers with a thumb down and the general feedback. */
import "dotenv/config";
import pg from "pg";

interface FeedbackRow {
  at: string;
  kind: "answer" | "general";
  comment: string | null;
  question: string | null;
  answer: string | null;
}

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 2_500 });
try {
  const { rows: thumbs } = await pool.query<{ rating: string; count: number }>(
    "SELECT rating, count(*)::int AS count FROM feedback WHERE rating IN ('up', 'down') GROUP BY rating",
  );
  const count = (rating: string) => thumbs.find((row) => row.rating === rating)?.count ?? 0;
  console.log(`Jempol naik: ${count("up")}, turun: ${count("down")}`);

  const { rows } = await pool.query<FeedbackRow>(
    `SELECT to_char(updated_at AT TIME ZONE 'Asia/Jakarta', 'YYYY-MM-DD HH24:MI') AS at, kind, comment, question, answer
     FROM feedback WHERE rating = 'down' OR kind = 'general'
     ORDER BY kind, updated_at DESC`,
  );
  for (const { at, kind, comment, question, answer } of rows) {
    console.log(`\n=== ${at} ${kind === "general" ? "masukan umum" : "jempol turun"}`);
    if (comment) console.log(`Komentar: ${comment}`);
    if (question) console.log(`Pertanyaan: ${question}`);
    if (answer) console.log(`Jawaban: ${answer}`);
  }
} finally {
  await pool.end();
}
