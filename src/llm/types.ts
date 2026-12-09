import type { z } from "zod";

export type LLMTask = "parse" | "score" | "tailor" | "outreach";

export interface Usage {
  inputTokens: number;
  outputTokens: number;
}

interface BaseArgs {
  task: LLMTask;
  system: string;
  prompt: string;
  maxTokens?: number;
  temperature?: number;
}

export interface LLMClient {
  generateJSON<T>(args: BaseArgs & { schema: z.ZodType<T> }): Promise<{ data: T; usage: Usage }>;
  generateText(args: BaseArgs): Promise<{ text: string; usage: Usage }>;
}
