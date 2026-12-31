import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = JSON.parse(readFileSync("n8n/job-alerts-to-supabase.json", "utf8"));
const code: string = workflow.nodes.find((n: { name: string }) => n.name === "One row per job").parameters.jsCode;

type Row = Record<string, string | null>;
const run = (body: string): Row[] =>
  new Function("$input", code)({ all: () => [{ json: { gmail_message_id: "m1", body } }] }).map(
    (item: { json: Row }) => item.json,
  );

const view = (id: number) => `View job: https://www.linkedin.com/comm/jobs/view/${id}/?trackingId=abc&otpToken=secret`;

// Synthetic alert in the layout LinkedIn uses.
const email = [
  "Hi Sam,",
  "Example Co is hiring for a Product Manager role. This is based on your alert.",
  "Product Manager",
  "Example Co",
  "London",
  "",
  "1 connection",
  view(111),
  "",
  "---------------------------------------------------------",
  "",
  "Senior Product Manager",
  "Sample Ltd",
  "United Kingdom",
  "Apply with resume & profile",
  view(222),
  "",
  "---------------------------------------------------------",
  "",
  "See all jobs on LinkedIn: https://www.linkedin.com/comm/jobs/search-results/?keywords=x",
].join("\r\n");

describe("n8n job-alert splitter", () => {
  it("returns one row per job with its details", () => {
    expect(run(email).map((r) => [r.job_id, r.title, r.company, r.location])).toEqual([
      ["111", "Product Manager", "Example Co", "London"],
      ["222", "Senior Product Manager", "Sample Ltd", "United Kingdom"],
    ]);
  });

  it("strips tracking tokens and the email body", () => {
    const [row] = run(email);
    expect(row?.link).toBe("https://www.linkedin.com/jobs/view/111/");
    expect(JSON.stringify(row)).not.toContain("secret");
    expect(row).not.toHaveProperty("body");
  });

  it("keeps an email with no readable job", () => {
    expect(run("Nothing here")).toMatchObject([{ gmail_message_id: "m1", job_id: null, link: null }]);
  });
});
