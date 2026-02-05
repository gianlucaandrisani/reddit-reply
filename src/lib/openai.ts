import OpenAI from "openai";

export const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

export const DEFAULT_MODEL = process.env.OPENAI_MODEL ?? "gpt-4o-mini";

export function getOutputText(response: unknown): string {
  const anyResponse = response as {
    output_text?: string;
    output?: Array<{ type: string; content?: Array<{ type: string; text?: string }>; text?: string }>;
  };

  if (typeof anyResponse?.output_text === "string") {
    return anyResponse.output_text;
  }

  const output = anyResponse?.output;
  if (Array.isArray(output)) {
    for (const item of output) {
      if (item?.type === "message" && Array.isArray(item.content)) {
        for (const part of item.content) {
          if (typeof part?.text === "string") {
            return part.text;
          }
        }
      }
      if (typeof item?.text === "string") {
        return item.text;
      }
    }
  }

  return "";
}
