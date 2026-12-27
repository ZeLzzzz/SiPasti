import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { PostgresSessionStore } from "./db/sessionStore.js";

const config = loadConfig();
const sessionStore = config.databaseConfigured
  ? new PostgresSessionStore(config.databaseUrl)
  : null;

if (sessionStore) {
  const dbReady = await sessionStore.init();
  console.log(
    `[SiPasti] PostgreSQL session store initialized (ready=${dbReady})`,
  );
}

const app = createApp({ config, sessionStore });

const server = serve(
  {
    fetch: app.fetch,
    hostname: "0.0.0.0",
    port: config.port,
  },
  (info) => {
    console.log(
      `[SiPasti] Hono + Vercel AI SDK backend listening on http://${info.address}:${info.port} (mode=${config.analysisMode}, provider=${config.llmProvider}, db=${config.databaseConfigured}, tavily=${config.tavilyConfigured}, apify=${config.apifyConfigured}, brightdata=${config.brightdataConfigured})`,
    );
  },
);

const shutdown = (signal: string) => {
  console.log(`[SiPasti] Received ${signal}, shutting down...`);
  server.close(async () => {
    if (sessionStore) {
      await sessionStore.close().catch(() => undefined);
    }
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
