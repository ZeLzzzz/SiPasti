import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";
import type { AppConfig } from "../config.js";

export function resolveLanguageModel(config: AppConfig): LanguageModel {
  if (config.activeLlmProvider === "gemini") {
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });
    return google(config.geminiModel);
  }
  if (config.activeLlmProvider === "openai") {
    const openai = createOpenAI({ apiKey: config.openaiApiKey });
    return openai(config.openaiModel);
  }
  if (config.activeLlmProvider === "openrouter") {
    const openrouter = createOpenAI({
      name: "openrouter",
      apiKey: config.openrouterApiKey,
      baseURL: config.openrouterBaseUrl,
      headers: {
        "HTTP-Referer": "https://sipasti.zelzz.dev",
        "X-Title": "SiPasti",
      },
    });
    return openrouter.chat(config.openrouterModel);
  }
  if (config.activeLlmProvider === "arnict") {
    const arnict = createOpenAI({
      name: "arnict",
      apiKey: config.arnictApiKey,
      baseURL: config.arnictBaseUrl,
    });
    return arnict.chat(config.arnictModel);
  }
  throw new Error("No LLM provider configured.");
}

export function resolveVisionModel(config: AppConfig): LanguageModel {
  if (config.activeVisionProvider === "gemini") {
    const google = createGoogleGenerativeAI({ apiKey: config.geminiApiKey });
    return google(config.visionModel);
  }
  if (config.activeVisionProvider === "openai") {
    const openai = createOpenAI({ apiKey: config.openaiApiKey });
    return openai.chat(config.visionModel);
  }
  if (config.activeVisionProvider === "openrouter") {
    const openrouter = createOpenAI({
      name: "openrouter",
      apiKey: config.openrouterApiKey,
      baseURL: config.openrouterBaseUrl,
      headers: {
        "HTTP-Referer": "https://sipasti.zelzz.dev",
        "X-Title": "SiPasti",
      },
    });
    return openrouter.chat(config.visionModel);
  }
  if (config.activeVisionProvider === "arnict") {
    const arnict = createOpenAI({
      name: "arnict",
      apiKey: config.arnictApiKey,
      baseURL: config.arnictBaseUrl,
    });
    return arnict.chat(config.visionModel);
  }
  throw new Error("No Vision provider configured.");
}
