import OpenAI from 'openai';

/**
 * LLM provider configuration.
 * Everything is optional — falls back to env vars, then to sensible defaults.
 * This design lets the same codebase talk to OpenAI, Gemini, Groq, Together,
 * Ollama, Azure, or any OpenAI-compatible endpoint.
 */
export interface LLMConfig {
  apiKey?: string;
  baseUrl?: string;
  model?: string;
}

// ---------------------------------------------------------------------------
// Defaults — single source of truth for the fallback chain
// ---------------------------------------------------------------------------

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';
const DEFAULT_MODEL = 'gpt-4.1-nano';

// ---------------------------------------------------------------------------
// Resolution helpers
// ---------------------------------------------------------------------------

export function resolveConfig(overrides: LLMConfig = {}): {
  apiKey: string;
  baseUrl: string;
  model: string;
} {
  const apiKey = overrides.apiKey || process.env.LLM_API_KEY || '';
  const baseUrl = overrides.baseUrl || process.env.LLM_BASE_URL || DEFAULT_BASE_URL;
  const model = overrides.model || process.env.LLM_MODEL || DEFAULT_MODEL;

  return { apiKey, baseUrl, model };
}

/**
 * Creates an OpenAI-compatible client pointed at whatever provider the
 * resolved config describes.
 */
export function createClient(config: LLMConfig = {}): {
  client: OpenAI;
  model: string;
} {
  const { apiKey, baseUrl, model } = resolveConfig(config);

  const client = new OpenAI({
    apiKey: apiKey || 'dummy',   // some local providers (Ollama) don't need a key
    baseURL: baseUrl,
  });

  return { client, model };
}

// Re-export defaults so the UI can show them as placeholders
export { DEFAULT_BASE_URL, DEFAULT_MODEL };
