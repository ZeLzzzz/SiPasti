import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { PostgresDailyLimitStore } from "./db/dailyLimitStore.js";
import { PostgresSessionStore } from "./db/sessionStore.js";
import { PostgresWatchStore } from "./db/watchStore.js";
import { PriceWatchService, WatchScheduler } from "./services/priceWatch.js";

const config = loadConfig();
const sessionStore = config.databaseConfigured
  ? new PostgresSessionStore(config.databaseUrl)
  : null;
const watchStore = sessionStore ? new PostgresWatchStore(sessionStore) : null;
const dailyLimitStore = sessionStore
  ? new PostgresDailyLimitStore(sessionStore, config.databaseUrl)
  : null;
const watchService = watchStore
  ? new PriceWatchService({ store: watchStore, resolveConfig: () => config })
  : null;
const watchScheduler = watchService ? new WatchScheduler(watchService) : null;

if (sessionStore) {
  const dbReady = await sessionStore.init();
  console.log(
    `[SiPasti] PostgreSQL session store initialized (ready=${dbReady})`,
  );
}

const app = createApp({ config, sessionStore, watchStore, watchService, dailyLimitStore });

if (watchScheduler) {
  watchScheduler.start();
}

const server = serve(
  {
    fetch: app.fetch,
    hostname: "0.0.0.0",
    port: config.port,
  },
  (info) => {
    console.log(
      `[SiPasti] Hono + Vercel AI SDK backend listening on http://${info.address}:${info.port} (mode=${config.analysisMode}, provider=${config.llmProvider}, db=${config.databaseConfigured}, tavily=${config.tavilyConfigured})`,
    );
  },
);

let shuttingDown = false;
const shutdown = (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[SiPasti] Received ${signal}, shutting down...`);
  server.close(async () => {
    if (watchScheduler) {
      await watchScheduler.stop().catch(() => undefined);
    }
    if (sessionStore) {
      await sessionStore.close().catch(() => undefined);
    }
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
