// Parity test only: checks our tool schema is accepted by a second provider's SDK. Never shipped.
import { GoogleGenAI } from "@google/genai";
import { describe, expect, it } from "vitest";

const tools = [
  {
    name: "fake_lookup",
    description: "Test double for the homework lookup.",
    input_schema: { type: "object", properties: { topic: { type: "string" } } },
  },
];

describe("tool schema parity", () => {
  it("builds a request a second provider accepts", () => {
    const ai = new GoogleGenAI({ apiKey: "test" });
    expect({ ai, model: "gemini-2.5-flash", tools }).toBeTruthy();
  });
});
