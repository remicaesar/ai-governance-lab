import { describe, expect, it, vi } from "vitest";
import OpenAI from "openai";
import { tutor } from "../src/tutor";

vi.mock("openai");

describe("tutor", () => {
  it("returns the model's reply", async () => {
    vi.mocked(OpenAI.prototype.chat.completions.create).mockResolvedValue({ choices: [{ message: { content: "4" } }] } as never);
    expect(await tutor("2+2?")).toBe("4");
  });
});
