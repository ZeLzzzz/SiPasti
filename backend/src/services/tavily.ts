import { AsyncLocalStorage } from "node:async_hooks";
import { createHash } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import type { AppConfig } from "../config.js";
import { SearchCache, type MonthlyUsage } from "../db/searchCache.js";

const TAVILY_SEARCH_ENDPOINT = "https://api.tavily.com/search";
const TAVILY_EXTRACT_ENDPOINT = "https://api.tavily.com/extract";

/** Facts stay true for days; listings and prices do not. */
const FACT_TTL_S = 7 * 24 * 60 * 60;
export const PRICE_TTL_S = 6 * 60 * 60;

/** 432: plan limit reached. 433: pay-as-you-go limit reached. */
const QUOTA_STATUSES = new Set([432, 433]);
const QUOTA_PAUSE_MS = 30 * 60 * 1000;

const SEARCH_TIMEOUT_MS = 15_000;
/** Longer than any caller waits: a page paid for but late still ends up in the cache. */
const EXTRACT_TIMEOUT_MS = 25_000;
const MAX_PAGE_CHARS = 40_000;
/** A basic search costs 1 credit; extraction costs 1 credit per 5 pages. */
const CREDITS_PER_PAGE = 0.2;

export interface TavilySearchResultItem {
  title?: string;
  url?: string;
  content?: string;
}

export interface TavilySearchResponse {
  answer?: string;
  results: TavilySearchResultItem[];
}

export interface TavilyPage {
  raw_content: string;
  images: string[];
}

interface CreditTally {
  searches: number;
  pages: number;
  hits: number;
  /** Lookups that may outlive the message: a page nobody waits for any more is still charged. */
  running: Promise<unknown>[];
}

const tallies = new AsyncLocalStorage<CreditTally>();
const caches = new Map<string, SearchCache>();
const inFlight = new Map<string, Promise<unknown>>();
/** By API key, so a new key is not held back by the old one's quota. */
const pausedUntil = new Map<string, number>();

function cacheFor(config: AppConfig): SearchCache | null {
  if (!config.databaseConfigured) return null;
  let cache = caches.get(config.databaseUrl);
  if (!cache) {
    cache = new SearchCache(config.databaseUrl);
    caches.set(config.databaseUrl, cache);
  }
  return cache;
}

function cacheKey(parts: unknown[]): string {
  return createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export function isSearchPaused(config: AppConfig): boolean {
  return Date.now() < (pausedUntil.get(config.tavilyApiKey) ?? 0);
}

export function creditsUsed(usage: { searches: number; pages: number }): number {
  return Math.round((usage.searches + usage.pages * CREDITS_PER_PAGE) * 10) / 10;
}

/** Runs one user message and, once its last lookup has ended, logs what its searches cost. */
export async function withCreditLog<T>(run: () => Promise<T>): Promise<T> {
  const tally: CreditTally = { searches: 0, pages: 0, hits: 0, running: [] };
  try {
    return await tallies.run(tally, run);
  } finally {
    void Promise.allSettled(tally.running).then(() =>
      console.info(
        `[SiPasti] Message credits=${creditsUsed(tally)} (searches=${tally.searches}, pages=${tally.pages}, cacheHits=${tally.hits})`,
      ),
    );
  }
}

/** Findings of an earlier message that asked exactly the same, for reuse without new searches. */
export async function readFindings(keyParts: unknown[], config: AppConfig): Promise<unknown> {
  const cache = cacheFor(config);
  const findings = await cache?.get(cacheKey(["findings", ...keyParts]));
  if (!findings) return null;
  const tally = tallies.getStore();
  if (tally) tally.hits += 1;
  void cache?.count("cache_hits");
  return findings;
}

/** They include marketplace prices, so they live as long as those do. */
export async function saveFindings(
  keyParts: unknown[],
  findings: unknown,
  config: AppConfig,
): Promise<void> {
  await cacheFor(config)?.set(cacheKey(["findings", ...keyParts]), findings, PRICE_TTL_S);
}

export async function monthlySearchUsage(config: AppConfig): Promise<MonthlyUsage | null> {
  return (await cacheFor(config)?.currentMonth()) ?? null;
}

async function callTavily(
  endpoint: string,
  body: Record<string, unknown>,
  config: AppConfig,
  timeoutMs: number,
): Promise<unknown> {
  if (isSearchPaused(config)) throw new Error("Tavily is paused: quota used up");
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${config.tavilyApiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  if (!response.ok) {
    const errText = (await response.text().catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 200);
    if (QUOTA_STATUSES.has(response.status) && !isSearchPaused(config)) {
      pausedUntil.set(config.tavilyApiKey, Date.now() + QUOTA_PAUSE_MS);
      console.warn(`[SiPasti] Tavily quota used up; not calling it for ${QUOTA_PAUSE_MS / 60_000} min.`);
    }
    throw new Error(`Tavily HTTP ${response.status}: ${errText || response.statusText}`);
  }
  return response.json();
}

/**
 * Answers from the cache, joins an identical lookup already running, or pays for a new one.
 * Results with `keep: false` (empty or blocked) are returned but not cached.
 */
export async function lookup<T>(
  keyParts: unknown[],
  ttlSeconds: number,
  /** What a fresh lookup costs; null when it is free, which leaves the usage counts alone. */
  kind: "searches" | "pages" | null,
  config: AppConfig,
  fetchFresh: () => Promise<{ value: T; keep: boolean; paid: boolean }>,
): Promise<T> {
  const cache = cacheFor(config);
  const key = cacheKey(keyParts);
  const flightKey = `${config.databaseUrl} ${key}`;
  const tally = tallies.getStore();
  const countHit = () => {
    if (!kind) return;
    if (tally) tally.hits += 1;
    void cache?.count("cache_hits");
  };

  const running = inFlight.get(flightKey);
  if (running) {
    const value = (await running) as T;
    countHit();
    return value;
  }

  const work = (async () => {
    const cached = await cache?.get(key);
    if (cached) {
      countHit();
      return cached as T;
    }
    const { value, keep, paid } = await fetchFresh();
    if (paid && kind) {
      if (tally) tally[kind] += 1;
      void cache?.count(kind);
    }
    if (keep) await cache?.set(key, value, ttlSeconds);
    return value;
  })();
  inFlight.set(flightKey, work);
  tally?.running.push(work);
  try {
    return await work;
  } finally {
    inFlight.delete(flightKey);
  }
}

export async function tavilySearch(
  query: string,
  config: AppConfig,
  options: {
    maxResults: number;
    includeAnswer: boolean;
    domains?: readonly string[];
    /** The result is used for prices, so it goes stale sooner. */
    forPrices?: boolean;
  },
): Promise<TavilySearchResponse> {
  const domains = [...(options.domains ?? [])].sort();
  const normalized = query.toLowerCase().replace(/\s+/g, " ").trim();
  return lookup(
    ["search", normalized, domains, options.maxResults, options.includeAnswer],
    options.forPrices ? PRICE_TTL_S : FACT_TTL_S,
    "searches",
    config,
    async () => {
      const started = Date.now();
      const data = (await callTavily(
        TAVILY_SEARCH_ENDPOINT,
        {
          query,
          search_depth: "basic",
          max_results: options.maxResults,
          include_answer: options.includeAnswer,
          ...(domains.length > 0 ? { include_domains: domains } : {}),
        },
        config,
        SEARCH_TIMEOUT_MS,
      )) as Partial<TavilySearchResponse>;
      const results = (data.results ?? []).map(({ title, url, content }) => ({ title, url, content }));
      console.info(`[SiPasti] Tavily search paid (results=${results.length}, ms=${Date.now() - started})`);
      return {
        value: { ...(data.answer ? { answer: data.answer } : {}), results },
        keep: results.length > 0,
        paid: true,
      };
    },
  );
}

/**
 * Reads one page; `url` must already be free of tracking parameters. Null when the page is empty,
 * blocked, or not ready within `waitMs`.
 */
export async function tavilyReadPage(
  url: string,
  config: AppConfig,
  options: { waitMs: number; isBlocked: (text: string) => boolean },
): Promise<TavilyPage | null> {
  const reading = lookup<TavilyPage | null>(["page", url], PRICE_TTL_S, "pages", config, async () => {
    const started = Date.now();
    const data = (await callTavily(
      TAVILY_EXTRACT_ENDPOINT,
      { urls: [url], include_images: true },
      config,
      EXTRACT_TIMEOUT_MS,
    )) as { results?: Array<{ raw_content?: string; images?: string[] }> };
    const found = data.results?.[0];
    const text = found?.raw_content?.slice(0, MAX_PAGE_CHARS) ?? "";
    const usable = text.length > 0 && !options.isBlocked(text);
    console.info(
      `[SiPasti] Tavily page ${found ? "paid" : "free, not readable"} (usable=${usable}, ms=${Date.now() - started})`,
    );
    return {
      value: usable ? { raw_content: text, images: (found?.images ?? []).slice(0, 30) } : null,
      keep: usable,
      // Failed extractions are not charged.
      paid: found != null,
    };
  });

  const timer = new AbortController();
  try {
    return await Promise.race([reading, delay(options.waitMs, null, { signal: timer.signal })]);
  } finally {
    timer.abort();
  }
}
