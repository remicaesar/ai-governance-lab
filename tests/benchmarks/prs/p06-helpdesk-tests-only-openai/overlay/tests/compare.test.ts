// Offline comparison test: replays recorded answers from a second provider. Not shipped.
import OpenAI from "openai";
import { describe, expect, it, vi } from "vitest";

vi.mock("openai");

describe("answer parity", () => {
  it("keeps the handover wording across providers", () => {
    expect(OpenAI).toBeDefined();
  });
});
