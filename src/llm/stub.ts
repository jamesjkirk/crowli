import type { LLMClient } from "./types";

/** Deterministic stand-in for tests and local work without an API key. */
export function createStubClient(reply: unknown): LLMClient {
  const usage = { inputTokens: 0, outputTokens: 0 };
  return {
    async generateJSON({ schema }) {
      return { data: schema.parse(reply), usage };
    },
    async generateText() {
      return { text: String(reply), usage };
    },
  };
}
