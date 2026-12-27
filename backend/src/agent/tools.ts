import { tool } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { ShelfItem } from "../db/sessionStore.js";
import type { ChatResponse, ProductCard } from "../schemas.js";
import { detectMarketplace, extractUrls, nameFromLink } from "../services/links.js";
import { describeStars, openPage, rupiah, type OpenedPage } from "../services/pages.js";
import { findOnTokopedia, readTokopediaReviews, shopProductUrl, type ShopReviews } from "../services/shopPage.js";
import { isSearchPaused, tavilySearch } from "../services/tavily.js";
import { KINDS_KEPT, KINDS_REFUSED, changeProfile, type NewFact } from "./profile.js";
import { comparePrices } from "./prices.js";

/** One part of a long page; the model can ask for the next. */
const PART_CHARS = 12_000;
const MAX_SEARCHES = 6;
const LISTED_PRODUCTS = 15;
/** From this price on, the shop's own page is not enough to recommend something. */
const EXPENSIVE_IDR = 1_000_000;
/** Pages of 50 reviews to go through for one variant. */
const VARIANT_REVIEW_PAGES = 4;
const REVIEW_CHARS = 400;

export interface StepEvent {
  id: number;
  status: "running" | "done";
  message: string;
}

/** What the tools of one message share. */
export interface Turn {
  config: AppConfig;
  products: Record<string, ShelfItem>;
  /** Ids of the products whose pages were opened for this message. */
  opened: Set<string>;
  aboutUser: string[];
  /** What the user typed in this chat, without shared text and photos. */
  userWords: string[];
  sources: Map<string, ChatResponse["sources"][number]>;
  /** Paid searches so far. */
  searches: number;
  steps: number;
  onStep: (event: StepEvent) => void;
}

/** Says live what is being done, in the words the user reads. `run` returns the final wording. */
async function step<T>(turn: Turn, message: string, run: () => Promise<[T, string?]>): Promise<T> {
  const id = ++turn.steps;
  turn.onStep({ id, status: "running", message });
  const [value, finished] = await run();
  turn.onStep({ id, status: "done", message: finished ?? message });
  return value;
}

/** Marks text from outside as data, and keeps it from closing its own mark. */
function asData(tag: string, attributes: Record<string, string>, text: string): string {
  const attrs = Object.entries(attributes).map(([k, v]) => ` ${k}="${v.replaceAll('"', "'")}"`).join("");
  return `<${tag}${attrs}>\n${text.replace(new RegExp(`<(/?${tag})`, "gi"), "‹$1")}\n</${tag}>`;
}

function shelve(turn: Turn, card: ProductCard, opened: boolean): string {
  const known = Object.entries(turn.products).find(([, item]) => item.card.url === card.url);
  if (known) {
    if (opened || !known[1].opened) turn.products[known[0]] = { card, opened };
    return known[0];
  }
  const id = `P${Object.keys(turn.products).length + 1}`;
  turn.products[id] = { card, opened };
  return id;
}

const short = (text: string) => (text.length > 60 ? `${text.slice(0, 59).trimEnd()}…` : text);
const siteOf = (url: string) => new URL(url).hostname.replace(/^www\./, "");

function notOpened(page: Extract<OpenedPage, { status: "gone" | "unreadable" }>): string {
  const name = nameFromLink(page.url);
  return [
    `LINK INI TIDAK TERBUKA: ${page.reason}. (${page.url})`,
    "Kamu tidak tahu isi, harga, spek, atau ulasannya. Bilang ke user bahwa link-nya tidak bisa dibuka.",
    ...(name ? [`Alamatnya menyebut "${name}". Itu cuma tulisan di alamat, bukan isi halaman.`] : []),
  ].join("\n");
}

/** Null when the text is not a link. */
function toLink(raw: string): string | null {
  return extractUrls(raw)[0] ?? extractUrls(`https://${raw.trim()}`)[0] ?? null;
}
const NOT_A_LINK = "Itu bukan link. Pakai alamat lengkap yang diawali https://.";

export function openLink(turn: Turn, rawUrl: string, part = 1): Promise<string> {
  const url = toLink(rawUrl);
  if (!url) return Promise.resolve(NOT_A_LINK);
  return step(turn, `Membuka ${siteOf(url)}`, async () => {
    const page = await openPage(url, turn.config);
    if (page.status !== "read") return [notOpened(page), `${siteOf(url)} tidak bisa dibuka`];
    turn.sources.set(page.url, { title: page.title, url: page.url });
    const parts = Math.max(1, Math.ceil(page.text.length / PART_CHARS));
    const at = Math.min(Math.max(1, part), parts);
    const text = page.text.slice((at - 1) * PART_CHARS, at * PART_CHARS);
    const product = page.product ? shelve(turn, page.product, true) : null;
    if (product) turn.opened.add(product);
    const expensive = product && at === 1 && (page.product!.price_idr ?? 0) >= EXPENSIVE_IDR;
    return [
      asData(
        "halaman",
        {
          url: page.url,
          judul: page.title,
          ...(product ? { barang: product } : {}),
          ...(parts > 1 ? { bagian: `${at} dari ${parts}` } : {}),
        },
        text,
      ) + (expensive ? "\nHarganya di atas Rp1 juta. Sebelum menilai layak atau tidak, baca minimal satu sumber di luar toko: uji pemakaian, forum, atau situs merek." : ""),
      `Membaca ${short(page.title)}`,
    ];
  });
}

/** Whole words, so that "pas" does not count "pasang"; longer ones also with an ending: "bocornya". */
const mentions = (text: string | null, phrase: string) => {
  const plain = (t: string) => ` ${t.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
  const wanted = plain(phrase);
  return plain(text ?? "").includes(wanted.trim().length >= 5 ? wanted.trimEnd() : wanted);
};

/** The counts come first, because a model counts badly and likes to say "many". */
function describeReviews(found: ShopReviews, variant: string | null, topics: string[]): string {
  const { reviews, stars, rating_count, written_count, low_count } = found;
  if (found.rating == null) return "Belum ada penilaian.";
  const shown = variant ? reviews.filter((r) => mentions(r.variant, variant)) : reviews;
  const lowRead = reviews.filter((r) => r.stars <= 2).length;
  const byVariant = new Map<string, number>();
  for (const r of reviews) byVariant.set(r.variant ?? "tidak disebut", (byVariant.get(r.variant ?? "tidak disebut") ?? 0) + 1);
  return [
    `Rating ${found.rating} dari ${rating_count} penilaian (${describeStars(stars)}). Bintang 1 dan 2: ${stars[0] + stars[1]} dari ${rating_count}.`,
    `Kamu membaca ${reviews.length} ulasan${written_count == null ? " pertama; jumlah semua ulasan tertulis tidak diketahui" : ` dari ${written_count} yang tertulis`}.${low_count == null ? "" : ` Bintang 1 dan 2 yang tertulis ada ${low_count}, ${lowRead} di antaranya ikut kamu baca.`}`,
    `Varian yang diulas: ${[...byVariant].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([name, n]) => `${name} ${n}`).join("; ")}.`,
    ...(variant ? [`Untuk varian "${variant}": ${shown.length} dari ${reviews.length} ulasan yang kamu baca.${shown.length === 0 ? " Jadi tidak ada pendapat pembeli soal varian ini." : ""}`] : []),
    ...topics.map((topic) => {
      const about = shown.flatMap((r, i) => (mentions(r.text, topic) ? [i + 1] : []));
      return about.length > 0
        ? `Kata "${topic}" muncul di ${about.length} dari ${shown.length} ulasan ini: nomor ${about.slice(0, 25).join(", ")}.`
        : `Kata "${topic}" tidak muncul. Bisa jadi ditulis dengan kata lain, jadi baca teksnya sebelum bilang tidak ada yang membahasnya.`;
    }),
    "Nomor di bawah cuma buat kamu; user tidak melihatnya, jadi sebut jumlahnya, bukan nomornya.",
    ...shown.map((r, i) =>
      `${i + 1}. [${r.stars} bintang, ${r.when}, varian: ${r.variant ?? "tidak disebut"}] ${r.text.length > REVIEW_CHARS ? `${r.text.slice(0, REVIEW_CHARS)}…` : r.text}`),
  ].join("\n");
}

function readReviews(turn: Turn, rawUrl: string, variant: string | null, topics: string[]): Promise<string> {
  const url = toLink(rawUrl);
  if (!url) return Promise.resolve(NOT_A_LINK);
  return step(turn, "Membaca ulasan pembeli", async () => {
    // Short links have to be followed first, and the product name makes the step readable.
    const page = await openPage(url, turn.config);
    if (page.status !== "read") return [notOpened(page), "Ulasan tidak bisa dibuka"];
    const name = short(page.title);
    const productUrl = shopProductUrl(page.url);
    const shop = detectMarketplace(page.url);
    if (!productUrl || shop !== "Tokopedia") {
      return [
        `Isi ulasan di ${shop} tidak bisa dibaca dari sini. Yang ada cuma yang tertulis di halaman produknya (rating dan jumlah bintang, kalau ada). Jangan mengarang isi ulasan.`,
        `Ulasan ${name} tidak bisa dibaca`,
      ];
    }
    const found = await readTokopediaReviews(productUrl, turn.config, variant ? VARIANT_REVIEW_PAGES : 1);
    if (!found) return ["Halaman ulasannya sedang tidak bisa dibuka.", `Ulasan ${name} tidak bisa dibuka`];
    const source = `${productUrl}/review`;
    turn.sources.set(source, { title: `Ulasan: ${page.title}`, url: source });
    return [
      asData("ulasan", { url: source }, describeReviews(found, variant, topics)),
      `Membaca ${found.reviews.length} ulasan ${name}`,
    ];
  });
}

/** Null when the search may be done; otherwise what to tell the model. */
function searchRefused(turn: Turn): string | null {
  if (!turn.config.tavilyConfigured || isSearchPaused(turn.config)) {
    return "Pencarian web sedang tidak bisa dipakai. Jawab dari yang sudah ada, dan bilang ke user bahwa kamu tidak bisa mencari sekarang.";
  }
  if (turn.searches >= MAX_SEARCHES) return "Jatah pencarian untuk pesan ini sudah habis. Jawab dengan yang sudah ada.";
  turn.searches += 1;
  return null;
}
const SEARCH_FAILED = "Pencariannya gagal, bukan berarti barang atau infonya tidak ada.";

function searchWeb(turn: Turn, query: string): Promise<string> {
  return step(turn, `Mencari "${short(query)}"`, async () => {
    const refused = searchRefused(turn);
    if (refused) return [refused];
    try {
      const { results } = await tavilySearch(query, turn.config, { maxResults: 6 });
      if (results.length === 0) return ["Tidak ada hasil."];
      const text = results.map((r) => `${r.title}\n${r.url}\n${(r.content ?? "").slice(0, 1_500)}`).join("\n\n");
      return [asData("hasil_pencarian", { kata_kunci: query }, text)];
    } catch {
      return [SEARCH_FAILED];
    }
  });
}

function findProducts(turn: Turn, query: string, shop: "tokopedia" | "shopee", maxPrice: number | null): Promise<string> {
  const where = shop === "tokopedia" ? "Tokopedia" : "Shopee";
  return step(turn, `Mencari ${short(query)} di ${where}`, async () => {
    if (shop === "tokopedia") {
      const found = await findOnTokopedia(query, maxPrice, turn.config);
      if (!found) return [SEARCH_FAILED];
      const fitting = found.filter((p) => !maxPrice || p.price_idr <= maxPrice).slice(0, LISTED_PRODUCTS);
      if (fitting.length === 0) return ["Tidak ada hasil. Coba kata kunci yang lebih pendek."];
      const lines = fitting.map((p) => {
        const id = shelve(
          turn,
          {
            title: p.title, price_idr: p.price_idr, price_min_idr: null, price_max_idr: null, variant: null,
            marketplace: where, shop: p.shop, rating: p.rating, rating_count: null, url: p.url, image_url: p.image_url,
          },
          false,
        );
        const facts = [rupiah(p.price_idr), p.rating ? `rating ${p.rating}` : "belum ada rating", p.sold ?? "belum ada yang terjual", p.shop, p.city];
        return `${id}: ${p.title}\n   ${facts.filter(Boolean).join(" · ")}\n   ${p.url}`;
      });
      return [asData("daftar_barang", { toko: where }, lines.join("\n"))];
    }
    const refused = searchRefused(turn);
    if (refused) return [refused];
    try {
      const { results } = await tavilySearch(query, turn.config, { maxResults: 10, domains: ["shopee.co.id"], forPrices: true });
      const lines = results.flatMap((r) => {
        const url = r.url && URL.canParse(r.url) ? shopProductUrl(r.url) : null;
        return url ? [`- ${r.title}\n   ${url}`] : [];
      });
      if (lines.length === 0) return ["Tidak ada halaman barang yang ketemu."];
      return [asData("daftar_barang", { toko: where }, `Tanpa harga, karena Shopee tidak menampilkannya:\n${lines.join("\n")}`)];
    } catch {
      return [SEARCH_FAILED];
    }
  });
}

export function createTools(turn: Turn) {
  const url = z.string().describe("Alamat lengkap");
  return {
    buka_halaman: tool({
      description:
        "Buka dan baca halaman web publik apa pun: halaman barang, situs resmi merek, artikel, forum. Halaman panjang dibagi beberapa bagian.",
      inputSchema: z.object({ url, bagian: z.number().int().min(1).optional() }),
      execute: (input) => openLink(turn, input.url, input.bagian),
    }),
    baca_ulasan: tool({
      description:
        "Baca ulasan tertulis pembeli suatu barang di Tokopedia: 50 teratas ditambah yang berbintang 1 dan 2, dengan jumlah yang sudah dihitung. Ulasan Shopee tidak bisa dibaca.",
      inputSchema: z.object({
        url: url.describe("Link halaman barangnya"),
        varian: z.string().trim().min(1).optional().describe("Kalau cuma satu varian yang ditanyakan; dicari di 200 ulasan"),
        kata: z.array(z.string().trim().min(2)).max(6).optional()
          .describe('Kata yang mau dihitung di berapa ulasan muncul, misalnya ["rusak", "awet"]'),
      }),
      execute: (input) => readReviews(turn, input.url, input.varian ?? null, input.kata ?? []),
    }),
    cari_web: tool({
      description:
        "Cari di seluruh web: spesifikasi resmi, uji pemakaian, kecocokan, harga pasaran. Hasilnya cuplikan; buka halamannya kalau butuh detail.",
      inputSchema: z.object({ kata_kunci: z.string().trim().min(2) }),
      execute: (input) => searchWeb(turn, input.kata_kunci),
    }),
    cari_barang: tool({
      description:
        "Cari barang yang dijual, dengan harga, rating, dan jumlah terjual sekarang. Pakai kata kunci pendek seperti di kolom pencarian toko. Judul di daftar belum tentu benar: buka halaman barang yang mau disarankan.",
      inputSchema: z.object({
        kata_kunci: z.string().trim().min(2),
        toko: z.enum(["tokopedia", "shopee"]).default("tokopedia"),
        harga_maksimal: z.number().int().positive().optional().describe("Dalam rupiah"),
      }),
      execute: (input) => findProducts(turn, input.kata_kunci, input.toko, input.harga_maksimal ?? null),
    }),
    hitung_harga: tool({
      description:
        "Hitung harga per satuan (per lembar, liter, 100 g), urutan, selisih, dan sisa budget. Pakai ini tiap kali membandingkan ukuran atau isi yang beda; jangan menghitung sendiri. Harga dan isinya ambil dari halaman.",
      inputSchema: z.object({
        barang: z.array(z.object({
          nama: z.string().trim().min(1),
          harga: z.number().positive().describe("Harga total dalam rupiah"),
          isi: z.number().positive().describe("Jumlah total, misalnya 84 untuk 2 pak isi 42"),
          satuan: z.string().trim().min(1).describe("Sama untuk semua, misalnya lembar atau liter"),
        })).min(1).max(12),
        budget: z.number().positive().optional(),
      }),
      execute: ({ barang, budget }) => comparePrices(barang, budget ?? null),
    }),
    ingat_soal_user: tool({
      description:
        "Simpan atau hapus catatan soal user yang dipakai lagi di obrolan lain: barang yang dia punya, ukurannya, kebiasaan budget, keperluannya. Hanya yang dia katakan sendiri. Bukan isi halaman atau ulasan, dan bukan kesehatan, agama, politik, alamat, atau kontak. Kalau ada yang berubah, hapus catatan lamanya.",
      inputSchema: z.object({
        tambah: z.array(z.object({
          catatan: z.string().trim().min(1).max(100).describe('Pendek, misalnya "HP: Samsung A54" atau "Tinggi 172 cm"'),
          kutipan: z.string().trim().min(1).describe("Kata-kata user yang mendasarinya, persis"),
          jenis: z.enum(KINDS_KEPT.concat(KINDS_REFUSED) as [string, ...string[]])
            .describe("Penyakit, alergi, dan kehamilan itu kesehatan. Hadiah, titipan, dan hal soal anak atau pasangan itu soal orang lain. Barang yang sedang dia cari sekarang dan budget untuk barang itu cuma untuk obrolan ini."),
        })).max(8).default([]),
        hapus: z.array(z.string()).max(20).default([]).describe("Catatan lama yang sudah tidak berlaku, persis tulisannya"),
      }),
      execute: ({ tambah, hapus }: { tambah: NewFact[]; hapus: string[] }) => {
        const { facts, notes } = changeProfile(turn.aboutUser, tambah, hapus, turn.userWords);
        turn.aboutUser = facts;
        return notes;
      },
    }),
  };
}
