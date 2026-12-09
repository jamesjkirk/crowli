import { describe, expect, it } from "vitest";
import { z } from "zod";
import { createStubClient } from "@/llm/stub";

const args = { task: "score", system: "", prompt: "" } as const;
const schema = z.object({ score: z.number() });

describe("stub LLM client", () => {
  it("returns data that matches the schema", async () => {
    const { data } = await createStubClient({ score: 80 }).generateJSON({ ...args, schema });
    expect(data.score).toBe(80);
  });

  it("rejects data that does not match", async () => {
    await expect(createStubClient({ score: "high" }).generateJSON({ ...args, schema })).rejects.toThrow();
  });
});
