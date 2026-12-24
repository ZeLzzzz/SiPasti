import { serve } from "@hono/node-server";
import { createApp } from "./app.js";
import { loadConfig } from "./config.js";

const config = loadConfig();
const app = createApp(config);

const server = serve(
  {
    fetch: app.fetch,
    hostname: "0.0.0.0",
    port: config.port,
  },
  (info) => {
    console.log(
      `[SiPasti] Hono + Vercel AI SDK backend listening on http://${info.address}:${info.port} (mode=${config.analysisMode}, provider=${config.llmProvider}, tavily=${config.tavilyConfigured}, apify=${config.apifyConfigured}, brightdata=${config.brightdataConfigured})`,
    );
  },
);

const shutdown = (signal: string) => {
  console.log(`[SiPasti] Received ${signal}, shutting down...`);
  server.close(() => {
    process.exit(0);
  });
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
