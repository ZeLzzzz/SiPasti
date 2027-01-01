import { tool } from "ai";
import { z } from "zod";
import type { AppConfig } from "../config.js";
import type { ShelfItem } from "../db/sessionStore.js";
import {
  DEFAULT_CHECK_EVERY_HOURS,
  DEFAULT_WATCH_DAYS,
  MAX_TARGET_PRICE_IDR,
  type ChatResponse,
  type ProductCard,
} from "../schemas.js";
import { detectMarketplace, extractSharedPrice, extractUrls, nameFromLink } from "../services/links.js";
import { appPriceNote, applyShopeeSharedPrice, describeStars, describeVariants, openPage, resolveAppSharedPrice, rupiah, sharedPriceNote, shopCard, type OpenedPage } from "../services/pages.js";
import { SHOP_PAGE_SIZE, findOnTokopedia, readShopPage, readShopPageFresh, readTokopediaReviews, reviewPageUrl, shopProductUrl, type ListFilter, type ListedProduct, type ShopPage, type ShopReviews } from "../services/shopPage.js";
import { untilAborted } from "../services/shopQueue.js";
import { isSearchPaused, tavilySearch } from "../services/tavily.js";
import { describeCopies, findCopiedTitles, pickVariant } from "./candidates.js";
import { comparePrices } from "./prices.js";

/** One part of a long page; the model can ask for the next. */
const PART_CHARS = 12_000;
const MAX_SEARCHES = 6;
/** Free searches at a shop, which gets one request a second. */
const MAX_LISTS = 10;
/** Half of what the shop gives on one page. */
const LISTED_PRODUCTS = SHOP_PAGE_SIZE / 2;
/** When half of a list costs less than this share of the limit, it is probably not what was meant. */
const CHEAP_SHARE = 0.4;
const FEW_PRODUCTS = 8;
const FEWER_WORDS = 'Judul harus memuat semua kata yang kamu cari, jadi coba yang lebih pendek.';
/** From this price on, the shop's own page is not enough to recommend something. */
const EXPENSIVE_IDR = 1_000_000;
/** Pages of 50 reviews to go through for one variant. */
const VARIANT_REVIEW_PAGES = 4;
const REVIEW_CHARS = 400;
/** An answer has at most ten cards, and part of the candidates never fits. */
const MAX_CHECKED = 15;
/** Some that fit still turn out broken or dubious, so a few more are read than the cards needed. */
const SPARE_SHARE = 1.5;
/** What the first check of a message gets, however late it starts: an answer without cards is worth little. */
const FIRST_CHECK_MS = 10_000;
const CHECKED_DESCRIPTION_CHARS = 450;
const CHECKED_VARIANT_CHARS = 700;
/** An unrated product below this share of the middle price of the others is worth a remark. */
const VERY_CHEAP_SHARE = 0.6;

export interface StepEvent {
  id: number;
  status: "running" | "done";
  message: string;
}

export interface ProposalDraft {
  product: ProductCard;
  targetPriceIdr: number;
}

/** What the tools of one message share. */
export interface Turn {
  config: AppConfig;
  products: Record<string, ShelfItem>;
  /** Ids of the products whose pages were opened for this message. */
  opened: Set<string>;
  /** Raw shop pages opened in this message, used to pick variants without re-fetching. */
  openedPages: Map<string, ShopPage>;
  /** Ids of the products that a search for this message returned, so what the list says is current. */
  listed: Set<string>;
  /** Everything those searches returned, also what the model did not get to see. */
  found: Map<string, ListedProduct>;
  sources: Map<string, ChatResponse["sources"][number]>;
  /** True when the server has storage configured to persist a price watch proposal. */
  canProposeWatch: boolean;
  /** Rupiah amounts explicitly written by the user in this chat (not shared texts or pages). */
  userAmounts: Set<number>;
  /** The proposal prepared during this turn (last one wins); stored only once the answer finishes. */
  proposal: ProposalDraft | null;
  /** The highest price asked for in a list. */
  maxPrice: number;
  /** Paid searches so far. */
  searches: number;
  /** Free searches at a shop so far. */
  lists: number;
  steps: number;
  /** Pages that have not answered by then are left out. */
  deadline: number;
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

function shelve(
  turn: Turn,
  card: ProductCard,
  opened: boolean,
  attached = false,
  sharedPriceIdr?: number | null,
): string {
  const known = Object.entries(turn.products).find(([, item]) => item.card.url === card.url);
  if (known) {
    const mergedCard = applyShopeeSharedPrice(card, {
      price_idr: known[1].card.price_idr,
      price_min_idr: known[1].card.price_min_idr,
      price_max_idr: known[1].card.price_max_idr,
    }).card;
    const isAttached = Boolean(attached || known[1].attached);
    const nextShared = sharedPriceIdr === null ? undefined : (sharedPriceIdr ?? known[1].shared_price_idr);
    const extra = {
      ...(isAttached ? { attached: true } : {}),
      ...(nextShared != null ? { shared_price_idr: nextShared } : {}),
    };
    if (opened || !known[1].opened) {
      turn.products[known[0]] = { card: mergedCard, opened, ...extra };
    } else if (isAttached !== Boolean(known[1].attached) || nextShared !== known[1].shared_price_idr) {
      turn.products[known[0]] = { card: known[1].card, opened: known[1].opened, ...extra };
    }
    return known[0];
  }
  // Not a letter that model names use: "P30" is also a phone.
  const id = `BRG${Object.keys(turn.products).length + 1}`;
  turn.products[id] = {
    card,
    opened,
    ...(attached ? { attached: true } : {}),
    ...(sharedPriceIdr != null ? { shared_price_idr: sharedPriceIdr } : {}),
  };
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

/** The address behind a link or a product code; null when it is neither. */
function toLink(turn: Turn, raw: string): string | null {
  const listed = turn.products[raw.trim().toUpperCase()];
  if (listed) return listed.card.url;
  return extractUrls(raw)[0] ?? (raw.includes(".") ? extractUrls(`https://${raw.trim()}`)[0] : null) ?? null;
}
const NOT_A_LINK = "Itu bukan link atau kode barang yang ada. Pakai alamat lengkap yang diawali https://, atau kode seperti BRG3.";

export interface OpenLinkOptions {
  sharedText?: string | null;
  attached?: boolean;
}

export function openLink(turn: Turn, rawUrl: string, part = 1, options: OpenLinkOptions = {}): Promise<string> {
  const url = toLink(turn, rawUrl);
  if (!url) return Promise.resolve(NOT_A_LINK);
  return step(turn, `Membuka ${siteOf(url)}`, async () => {
    const page = await openPage(url, turn.config);
    if (page.status !== "read") return [notOpened(page), `${siteOf(url)} tidak bisa dibuka`];
    turn.sources.set(page.url, { title: page.title, url: page.url });

    let productCard = page.product;
    let pageText = page.text;
    let appPrice: number | null | undefined;
    if (productCard) {
      const priorItem = Object.values(turn.products).find((item) => item.card.url === productCard!.url);
      const prior = priorItem?.card;
      const pageHadOwnPrice = productCard.price_idr != null;
      const fromText = applyShopeeSharedPrice(productCard, options.sharedText);
      const merged = fromText.applied
        ? fromText
        : applyShopeeSharedPrice(
            productCard,
            prior ? { price_idr: prior.price_idr, price_min_idr: prior.price_min_idr, price_max_idr: prior.price_max_idr } : null,
          );
      productCard = merged.card;
      if (merged.applied) {
        const line = sharedPriceNote(merged.applied);
        pageText = /^Harga: tidak ditampilkan Shopee[^\n]*/m.test(pageText)
          ? pageText.replace(/^Harga: tidak ditampilkan Shopee[^\n]*/m, line)
          : `${line}\n${pageText}`;
      } else if (pageHadOwnPrice) {
        const sharedFromText = extractSharedPrice(options.sharedText)?.price_idr ?? null;
        const candidate = sharedFromText ?? priorItem?.shared_price_idr;
        const resolved = resolveAppSharedPrice(productCard.price_idr, page.shopPage?.variants, candidate);
        appPrice = resolved ?? (sharedFromText != null ? null : undefined);
        if (resolved != null) {
          const line = appPriceNote(productCard.price_idr!, resolved);
          pageText = /^Harga[^\n]*/m.test(pageText)
            ? pageText.replace(/^Harga[^\n]*/m, (match) => `${match}\n${line}`)
            : `${line}\n${pageText}`;
        }
      }
    }

    const parts = Math.max(1, Math.ceil(pageText.length / PART_CHARS));
    const at = Math.min(Math.max(1, part), parts);
    const text = pageText.slice((at - 1) * PART_CHARS, at * PART_CHARS);
    const product = productCard ? shelve(turn, productCard, true, Boolean(options.attached), appPrice) : null;
    if (product) {
      turn.opened.add(product);
      if (page.shopPage) turn.openedPages.set(product, page.shopPage);
    }
    const expensive = product && at === 1 && (productCard!.price_idr ?? 0) >= EXPENSIVE_IDR;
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

const KEEP_INSIDE = "Kalau ditawarkan, sebut ini dan ingatkan bayar dan chat cuma di Tokopedia.";

interface Candidate {
  kode: string;
  varian?: string;
}

const middleOf = (numbers: number[]) => numbers.sort((a, b) => a - b)[Math.floor(numbers.length / 2)];
const shorten = (text: string, chars: number) => (text.length > chars ? `${text.slice(0, chars)}…` : text);

function describeCandidate(id: string, page: ShopPage, card: ProductCard, wanted: string | undefined, note: string | null): string {
  const facts = [
    page.shop,
    page.condition,
    page.rating == null ? "produk ini belum punya penilaian (rating toko tidak diketahui)" : `rating produk ${page.rating} dari ${page.rating_count} penilaian`,
  ];
  // The other prices only matter while it is open which variant is meant.
  const open = page.variants.length > 1 && card.price_min_idr != null && (!wanted || note != null);
  return [
    `${id}: ${card.title}`,
    `   Di kartu: ${card.price_idr == null ? "harga tidak diketahui" : rupiah(card.price_idr)}${card.variant ? `, varian ${card.variant}` : ""}`,
    `   ${facts.filter(Boolean).join(" · ")}`,
    ...(note ? [`   ${note}`] : []),
    ...(open ? [`   Harga tiap varian:\n${shorten(describeVariants(page).join("\n"), CHECKED_VARIANT_CHARS)}`] : []),
    `   Deskripsi: ${shorten(page.description.replace(/\s+/g, " "), CHECKED_DESCRIPTION_CHARS) || "(kosong)"}`,
  ].join("\n");
}

/**
 * Reads the pages of several products and says only what decides between them. The best ones come first,
 * and it stops when enough of them fit: the shop answers everybody through one slow queue.
 */
export function checkProducts(turn: Turn, candidates: Candidate[], needed: number): Promise<string> {
  return step(turn, `Mengecek barang satu per satu`, async () => {
    const taken = new Set<string>();
    const stop = new AbortController();
    const until = turn.opened.size === 0 ? Math.max(turn.deadline, Date.now() + FIRST_CHECK_MS) : turn.deadline;
    const timer = setTimeout(() => stop.abort(), Math.max(0, until - Date.now()));
    const stopped = new Promise<null>((resolve) => stop.signal.addEventListener("abort", () => resolve(null), { once: true }));
    const enough = Math.ceil(needed * SPARE_SHARE);
    let fitting = 0;
    const unread: string[] = [];
    const results = await untilAborted(stop.signal, () => Promise.all(
      candidates.map(async ({ kode, varian }) => {
        const url = toLink(turn, kode);
        if (!url) return { text: `${kode}: ${NOT_A_LINK}` };
        const listed = turn.found.get(url);
        // The free page only: a paid reader does not know the price of a variant.
        const result = await Promise.race([readShopPage(url, turn.config), stopped]);
        if (!result || (result.status === "unreadable" && stop.signal.aborted)) {
          unread.push(kode);
          return null;
        }
        if (result.status !== "read") return { text: `${kode}: TIDAK BISA DIBUKA, jadi tidak bisa jadi kartu. Ganti dengan yang lain.` };
        const { page } = result;
        const choice = varian ? pickVariant(page, varian) : null;
        const card = await shopCard(page, url, choice?.variant);
        // The code now stands for the chosen variant; asked for twice, the second variant gets its own.
        const code = kode.trim().toUpperCase();
        const known = code in turn.products && !taken.has(code);
        const id = known ? code : shelve(turn, card, true);
        if (known) turn.products[code] = { card, opened: true };
        taken.add(id);
        turn.opened.add(id);
        turn.openedPages.set(id, page);
        if (listed) turn.found.set(card.url, listed);
        const isAffordable = !turn.maxPrice || (card.price_idr ?? 0) <= turn.maxPrice;
        if (isAffordable && (choice?.fits ?? true) && ++fitting >= enough) stop.abort();
        return { card, text: describeCandidate(id, page, card, varian, choice?.note ?? null) };
      }),
    ));
    clearTimeout(timer);
    const checked = results.filter((result) => result != null);
    const prices = checked.flatMap(({ card }) => card?.price_idr ?? []);
    const middle = prices.length >= 4 ? middleOf(prices) : null;
    const copied = findCopiedTitles([...turn.found.values()]);
    const lines = checked.map(({ card, text }) => {
      if (!card || card.rating != null) return text;
      const copies = copied.get(card.url);
      const share = middle && card.price_idr ? card.price_idr / middle : 1;
      return [
        text,
        ...(copies ? [`   PERHATIAN: ${describeCopies(copies)}. ${KEEP_INSIDE}`] : []),
        ...(share < VERY_CHEAP_SHARE ? [`   PERHATIAN: belum ada rating dan harganya cuma ${Math.round(share * 100)}% dari harga tengah barang yang dicek bersamanya. ${KEEP_INSIDE}`] : []),
      ].join("\n");
    });
    const read = checked.filter(({ card }) => card).length;
    const rest = unread.length === 0 ? "" : fitting >= enough
      ? `\n${unread.join(", ")} tidak dibuka, karena yang cocok sudah cukup.`
      : `\n${unread.join(", ")} BELUM SEMPAT DICEK, jadi tidak bisa jadi kartu.`;
    return [asData("hasil_cek", {}, lines.join("\n")) + rest, `Mengecek ${read} barang`];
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
  const url = toLink(turn, rawUrl);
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
    const source = reviewPageUrl(productUrl);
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

interface ProductSearch extends ListFilter {
  query: string;
  shop: "tokopedia" | "shopee";
}

function findProducts(turn: Turn, { query, shop, page = 1, ...limits }: ProductSearch): Promise<string> {
  const where = shop === "tokopedia" ? "Tokopedia" : "Shopee";
  return step(turn, `Mencari ${short(query)} di ${where}`, async () => {
    if (shop === "tokopedia") {
      if (++turn.lists > MAX_LISTS) return ["Sudah cukup banyak pencarian untuk pesan ini. Pilih dari yang sudah ada."];
      // One page of the shop makes two pages here.
      const found = await findOnTokopedia(query, { ...limits, page: Math.ceil(page / 2) }, turn.config);
      if (!found) return [SEARCH_FAILED];
      const { minPrice, maxPrice } = limits;
      turn.maxPrice = Math.max(turn.maxPrice, maxPrice ?? 0);
      for (const product of found) turn.found.set(product.url, product);
      const copied = findCopiedTitles([...turn.found.values()]);
      const isFirst = (p: ListedProduct) => (copied.get(p.url) ?? [p]).find((other) => found.includes(other)) === p;
      const isProven = (p: ListedProduct) => Boolean(p.rating || p.sold);
      // One of the products with a copied title is enough, and what others bought before comes first.
      const distinct = found.filter(isFirst);
      const sorted = [...distinct.filter(isProven), ...distinct.filter((p) => !isProven(p))];
      const from = page % 2 === 1 ? 0 : LISTED_PRODUCTS;
      const fitting = sorted
        .slice(from, from + LISTED_PRODUCTS)
        .filter((p) => (!maxPrice || p.price_idr <= maxPrice) && (!minPrice || p.price_idr >= minPrice));
      if (fitting.length === 0) return [`Tidak ada hasil. ${FEWER_WORDS}`];
      const lines = fitting.map((p) => {
        const id = shelve(
          turn,
          {
            title: p.title, price_idr: p.price_idr, price_min_idr: null, price_max_idr: null, variant: null,
            marketplace: where, shop: p.shop, rating: p.rating, rating_count: null, url: p.url, image_url: p.image_url,
          },
          false,
        );
        turn.listed.add(id);
        const facts = [rupiah(p.price_idr), p.rating ? `rating ${p.rating}` : "belum ada rating", p.sold ?? "belum ada yang terjual", p.mall ? `${p.shop} (Mall)` : p.shop, p.city, copied.has(p.url) && describeCopies(copied.get(p.url)!)];
        return `${id}: ${p.title}\n   ${facts.filter(Boolean).join(" · ")}`;
      });
      const proven = fitting.filter(isProven).length;
      if (proven > 0 && proven < lines.length) lines.splice(proven, 0, "-- Di bawah ini belum punya rating maupun penjualan. Cek yang di atas dulu --");
      const few = page === 1 && fitting.length < FEW_PRODUCTS ? `\nHasilnya sedikit. ${FEWER_WORDS}` : "";
      const middle = fitting.map((p) => p.price_idr).sort((a, b) => a - b)[Math.floor(fitting.length / 2)];
      const hint = !minPrice && maxPrice && middle < maxPrice * CHEAP_SHARE
        ? "\nLebih dari separuhnya jauh di bawah harga maksimal. Kalau itu aksesori, suku cadang, atau kelas yang terlalu rendah, cari lagi dengan harga_minimal."
        : "";
      const more = sorted.length > from + LISTED_PRODUCTS || found.length === SHOP_PAGE_SIZE ? `\nMasih ada hasil lain di halaman ${page + 1}.` : "";
      return [asData("daftar_barang", { toko: where, halaman: String(page) }, lines.join("\n")) + more + few + hint];
    }
    const refused = searchRefused(turn);
    if (refused) return [refused];
    try {
      const { results } = await tavilySearch(query, turn.config, { maxResults: 20, domains: ["shopee.co.id"], forPrices: true });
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

function proposePriceWatch(
  turn: Turn,
  rawProduct: string,
  rawLimit: number,
  rawVariant?: string,
  allowWatchPublic = false,
): Promise<string> {
  return step(turn, "Menyiapkan pengajuan pantau harga", async () => {
    const url = toLink(turn, rawProduct);
    if (!url) return [NOT_A_LINK, "Pengajuan pantau harga tidak dibuat"];
    if (!turn.canProposeWatch) {
      return [
        "Pengajuan pantau harga tidak bisa dibuat karena penyimpanan server belum diatur.",
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    // Reuse only what was opened in this message; cards from saved history may have an old price.
    const code = rawProduct.trim().toUpperCase();
    const canonical = shopProductUrl(url);
    let openedId: string | null = null;
    if (turn.opened.has(code)) {
      openedId = code;
    } else {
      for (const id of turn.opened) {
        const item = turn.products[id];
        if (!item) continue;
        if (item.card.url === url || (canonical != null && shopProductUrl(item.card.url) === canonical)) {
          openedId = id;
          break;
        }
      }
    }

    let card: ProductCard;
    let shopPage: ShopPage | null = openedId ? (turn.openedPages.get(openedId) ?? null) : null;
    if (openedId) {
      card = turn.products[openedId].card;
    } else {
      if (detectMarketplace(url) === "Shopee") {
        return [
          "Pantau harga cuma bisa untuk barang Tokopedia, karena harga di Shopee tidak bisa dibaca otomatis.",
          "Pengajuan pantau harga tidak dibuat",
        ];
      }
      if (canonical) {
        const result = await readShopPageFresh(canonical, turn.config);
        if (result.status !== "read") {
          const message =
            result.status === "gone"
              ? "Halaman barangnya sudah tidak ada di toko, jadi harganya tidak bisa dipantau."
              : "Halaman barangnya sedang tidak bisa dibuka, jadi pengajuan pantau harga belum bisa dibuat.";
          return [message, "Pengajuan pantau harga tidak dibuat"];
        }
        shopPage = result.page;
        card = await shopCard(shopPage, canonical);
        turn.sources.set(card.url, { title: shopPage.title, url: card.url });
      } else {
        const page = await openPage(url, turn.config);
        if (page.status !== "read") {
          const message =
            page.status === "gone"
              ? "Halaman barangnya sudah tidak ada di toko, jadi harganya tidak bisa dipantau."
              : "Halaman barangnya sedang tidak bisa dibuka, jadi pengajuan pantau harga belum bisa dibuat.";
          return [message, "Pengajuan pantau harga tidak dibuat"];
        }
        if (!page.product) {
          return [
            "Pantau harga cuma bisa untuk halaman produk Tokopedia.",
            "Pengajuan pantau harga tidak dibuat",
          ];
        }
        card = page.product;
        shopPage = page.shopPage ?? null;
        turn.sources.set(page.url, { title: page.title, url: page.url });
      }

      if (code in turn.products) {
        turn.products[code] = { ...turn.products[code], card, opened: true };
        openedId = code;
      } else {
        openedId = shelve(turn, card, true);
      }
      turn.opened.add(openedId);
      if (shopPage) turn.openedPages.set(openedId, shopPage);
    }

    const productUrl = shopProductUrl(card.url);
    if (card.marketplace !== "Tokopedia" || !productUrl) {
      return [
        "Pantau harga cuma bisa untuk barang Tokopedia, karena harga di Shopee dan toko lain tidak bisa dibaca otomatis.",
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    const wantedVariant = rawVariant?.trim();
    if ((wantedVariant || card.variant == null) && !shopPage) {
      const fresh = await readShopPageFresh(productUrl, turn.config);
      if (fresh.status !== "read") {
        const message =
          fresh.status === "gone"
            ? "Halaman barangnya sudah tidak ada di toko, jadi harganya tidak bisa dipantau."
            : "Halaman barangnya sedang tidak bisa dibuka, jadi pengajuan pantau harga belum bisa dibuat.";
        return [message, "Pengajuan pantau harga tidak dibuat"];
      }
      shopPage = fresh.page;
      if (openedId) turn.openedPages.set(openedId, shopPage);
    }

    let chosenOutOfStock = false;
    if (wantedVariant && shopPage) {
      if (shopPage.variants.length > 0) {
        const choice = pickVariant(shopPage, wantedVariant, { allowOutOfStock: true });
        if (!choice.variant) {
          const available = shopPage.variants.map((v) => v.name).join(", ");
          const reason = choice.note ?? `Varian "${wantedVariant}" tidak ada di halaman ini.`;
          return [
            `${reason} Varian yang tersedia: ${available}. Pakai nama varian dari daftar itu kalau memang sesuai, atau beri tahu user variannya tidak ada.`,
            "Pengajuan pantau harga tidak dibuat",
          ];
        }
        chosenOutOfStock = !choice.variant.in_stock;
        card = await shopCard(shopPage, productUrl, choice.variant);
        if (openedId) turn.products[openedId] = { ...turn.products[openedId], card, opened: true };
      } else {
        const choice = pickVariant(shopPage, wantedVariant, { allowOutOfStock: true });
        if (!choice.fits) {
          return [
            `Produk ini tidak punya pilihan varian, dan "${wantedVariant}" tidak ada di halamannya.`,
            "Pengajuan pantau harga tidak dibuat",
          ];
        }
      }
    } else if (card.variant == null && shopPage && shopPage.variants.length === 1) {
      chosenOutOfStock = !shopPage.variants[0].in_stock;
      card = await shopCard(shopPage, productUrl, shopPage.variants[0]);
      if (openedId) turn.products[openedId] = { ...turn.products[openedId], card, opened: true };
    } else if (card.variant == null && shopPage && shopPage.variants.length > 1) {
      const variantList = shopPage.variants
        .map(
          (v) =>
            `${v.name} (${v.price_idr == null ? "harga tidak diketahui" : rupiah(v.price_idr)}${v.in_stock ? ", stok ada" : ", stok habis"})`,
        )
        .join("; ");
      return [
        `Link ini tidak memilih varian tertentu, padahal halaman ini punya ${shopPage.variants.length} varian: ${variantList}. Pengajuan pantau harga belum dibuat karena pantauan harus untuk satu varian spesifik. Kalau obrolan sudah jelas menunjukkan varian mana yang dimaksud user, panggil ajukan_pantauan lagi dengan mengisi varian. Kalau belum jelas, tanya user mau pantau varian yang mana dan tulis nama-nama variannya di @SARAN.`,
        "Pengajuan pantau harga butuh pilihan varian",
      ];
    }

    if (card.price_idr == null || card.price_idr <= 0) {
      return [
        "Harga barang ini tidak terbaca di halamannya, jadi belum bisa dipantau.",
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    const target = Math.round(rawLimit);
    if (!Number.isFinite(rawLimit) || target < 1 || target > MAX_TARGET_PRICE_IDR) {
      return [
        `Batas harga harus antara Rp1 sampai ${rupiah(MAX_TARGET_PRICE_IDR)}.`,
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    const appPrice = resolveAppSharedPrice(
      card.price_idr,
      shopPage?.variants,
      openedId ? turn.products[openedId]?.shared_price_idr : undefined,
    );
    if (openedId && appPrice == null && turn.products[openedId]?.shared_price_idr != null) {
      const { shared_price_idr: _, ...rest } = turn.products[openedId];
      turn.products[openedId] = rest;
    }

    if (target >= card.price_idr) {
      return [
        `Batas harga (${rupiah(target)}) harus di bawah harga sekarang (${rupiah(card.price_idr)}), jadi tidak perlu dipantau. Jangan panggil ajukan_pantauan lagi dengan batas lain; cukup jelaskan ke user bahwa harganya sekarang sudah masuk batas yang dia minta.`,
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    if (appPrice != null && target >= appPrice && !allowWatchPublic) {
      return [
        `Harga di aplikasi user saat share (${rupiah(appPrice)}) sudah masuk batas ${rupiah(target)}, sementara harga publik di halaman sekarang ${rupiah(card.price_idr)}. Pengajuan pantau harga belum dibuat. Sampaikan dulu ke user bahwa harga di aplikasinya sudah masuk batasnya, jelaskan singkat bahwa SiPasti cuma bisa memantau harga publik (${rupiah(card.price_idr)}) tanpa promo akunnya, dan tawarkan kalau dia tetap mau memantau harga publiknya. Cuma isi tetap_pantau_publik=true kalau user sendiri tetap memintanya.`,
        "Pengajuan pantau harga tidak dibuat",
      ];
    }

    if (
      turn.proposal &&
      turn.proposal.product.url === card.url &&
      turn.proposal.product.variant === card.variant &&
      turn.proposal.targetPriceIdr === target
    ) {
      return [
        "Pengajuan untuk barang dan batas harga ini sudah siap. Langsung jawab user tanpa memanggil alat lagi, dan jangan bilang harganya sudah atau sedang dipantau sebelum user menekan tombol Setujui.",
        "Menyiapkan pengajuan pantau harga",
      ];
    }

    turn.proposal = { product: card, targetPriceIdr: target };
    const variantNote = card.variant ? ` (varian ${card.variant})` : "";
    const stockNote = chosenOutOfStock
      ? " Stok varian ini sedang habis; pantauan tetap bisa diajukan dan baru dianggap tercapai kalau harganya masuk batas saat stoknya ada lagi."
      : "";
    const diff = card.price_idr - target;
    const appWatchNote =
      appPrice != null
        ? ` Harga di aplikasi user saat share ${rupiah(appPrice)}${appPrice > target ? ` (${rupiah(appPrice - target)} di atas batas)` : " (sudah masuk batas)"}, tetapi SiPasti cuma bisa memantau harga publiknya (${rupiah(card.price_idr)}), jadi promo di akun user tidak ikut terpantau; sampaikan ini ke user.`
        : "";
    const limitNote = turn.userAmounts.has(target)
      ? ""
      : ` Batas ${rupiah(target)} ini adalah usulanmu sendiri, bukan angka yang disebut user: di jawabanmu jelaskan bahwa batas ini usulanmu dan bisa diubah di kartu, jangan pernah bilang "yang kamu sebut" atau seolah user yang menyebutnya.`;
    return [
      `Pengajuan pantau harga siap untuk ${card.title}${variantNote} dengan batas ${rupiah(target)} (harga ${appPrice != null ? "publik " : ""}sekarang ${rupiah(card.price_idr)}, yaitu ${rupiah(diff)} di atas batas pantauan), dicek tiap ${DEFAULT_CHECK_EVERY_HOURS} jam selama ${DEFAULT_WATCH_DAYS} hari.${appWatchNote}${stockNote}${limitNote} Ini baru pengajuan: kartunya akan muncul di bawah jawabanmu, dan belum ada pemantauan yang berjalan sebelum user menekan tombol Setujui, jadi jangan bilang harganya sudah atau sedang dipantau.`,
      "Menyiapkan pengajuan pantau harga",
    ];
  });
}

export function createTools(turn: Turn) {
  const url = z.string().describe("Alamat lengkap, atau kode barang dari daftar, misalnya BRG3");
  return {
    buka_halaman: tool({
      description:
        "Buka dan baca halaman web publik apa pun: halaman barang, situs resmi merek, artikel, forum. Halaman panjang dibagi beberapa bagian.",
      inputSchema: z.object({ url, bagian: z.number().int().min(1).optional() }),
      execute: (input) => openLink(turn, input.url, input.bagian),
    }),
    cek_barang: tool({
      description:
        `Periksa sekaligus sampai ${MAX_CHECKED} calon dari daftar, yang terbaik dulu; berhenti sendiri kalau yang cocok sudah cukup. Hasilnya: harga varian yang dibutuhkan, stok, kondisi, rating, dan awal deskripsinya. Kartu memakai varian yang dipilih di sini. Cuma barang yang sudah dicek yang bisa jadi kartu.`,
      inputSchema: z.object({
        barang: z.array(z.object({
          kode: z.string().describe("Misalnya BRG3"),
          varian: z.string().trim().min(1).optional()
            .describe('Ukuran, kapasitas, atau tipe yang dibutuhkan, sependek mungkin, misalnya "43 inch", "8/256", atau "160x200"'),
        })).min(1).max(MAX_CHECKED),
        jumlah: z.number().int().min(1).max(10).default(4).describe("Banyak kartu yang diminta user; 4 kalau dia tidak menyebutnya"),
      }),
      execute: (input) => checkProducts(turn, input.barang, input.jumlah),
    }),
    baca_ulasan: tool({
      description:
        "Baca ulasan tertulis pembeli suatu barang di Tokopedia: 50 teratas ditambah yang berbintang 1 dan 2, dengan jumlah yang sudah dihitung. Ulasan Shopee tidak bisa dibaca.",
      inputSchema: z.object({
        url: url.describe("Link halaman barangnya, atau kodenya, misalnya BRG3"),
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
        "Cari barang yang dijual, dengan harga, rating, dan jumlah terjual sekarang. Yang dicocokkan cuma judul, jadi satu model atau spek per pencarian. Harga di daftar sering milik varian lain, jadi yang mau ditawarkan harus lewat cek_barang. Tokopedia gratis dan bisa disaring; Shopee tanpa harga dan hasilnya sedikit, jadi cuma kalau user memintanya.",
      inputSchema: z.object({
        kata_kunci: z.string().trim().min(2)
          .describe('Jenis barang ditambah satu model atau spek, misalnya "laptop gtx 1050". Semua katanya harus ada di judul, jadi jangan menulis "bekas", "murah", atau harga di sini: ada isiannya sendiri'),
        toko: z.enum(["tokopedia", "shopee"]).default("tokopedia"),
        harga_minimal: z.number().int().positive().optional()
          .describe("Dalam rupiah. Membuang aksesori, suku cadang, dan barang yang jauh di bawah kelas yang dicari"),
        harga_maksimal: z.number().int().positive().optional().describe("Dalam rupiah"),
        kondisi: z.enum(["baru", "bekas"]).optional().describe("Kosongkan kalau dua-duanya boleh"),
        halaman: z.number().int().min(1).max(6).optional().describe("Untuk hasil berikutnya dari kata kunci yang sama"),
      }),
      execute: (input) =>
        findProducts(turn, {
          query: input.kata_kunci,
          shop: input.toko,
          minPrice: input.harga_minimal,
          maxPrice: input.harga_maksimal,
          condition: input.kondisi,
          page: input.halaman,
        }),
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
    ajukan_pantauan: tool({
      description:
        "Ajukan pemantauan harga untuk satu barang Tokopedia. Cuma pakai kalau harga sekarang masih di atas batas yang diminta user. Kalau harga sekarang (atau harga di aplikasi user saat share) sudah di bawah atau sama dengan batas yang diminta user, JANGAN panggil alat ini sama sekali, cukup jawab langsung kecuali user tetap memintanya. Isi varian kalau user minta warna, ukuran, atau tipe yang beda dari varian bawaan link. Ini cuma menyiapkan pengajuan; pemantauan baru berjalan setelah user menekan Setujui di kartu.",
      inputSchema: z.object({
        barang: url.describe("Kode barang seperti BRG3, atau alamat lengkap halaman produk Tokopedia"),
        batas_harga: z.number().describe("Batas harga dalam rupiah bulat, harus di bawah harga sekarang"),
        varian: z.string().trim().min(1).optional()
          .describe('Nama varian yang mau dipantau jika beda dari varian bawaan link, ambil dari daftar varian di halaman, misalnya "Graphite" atau "NON DSP"'),
        tetap_pantau_publik: z.boolean().optional()
          .describe("Isi true cuma kalau user tetap minta memantau harga publik walaupun harga di aplikasinya sudah masuk batas"),
      }),
      execute: (input) => proposePriceWatch(turn, input.barang, input.batas_harga, input.varian, Boolean(input.tetap_pantau_publik)),
    }),
  };
}
