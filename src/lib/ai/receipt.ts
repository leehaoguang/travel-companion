import { generateText, Output } from "ai";
import { z } from "zod";
import { chatModel, DEFAULT_CHAIN, parseChain } from "./models";

/** What we read off a receipt photo. Every field may be null: the user always reviews before saving. */
export const ReceiptData = z.object({
  merchant: z.string().max(120).nullable().describe("Shop or restaurant name"),
  total: z.number().positive().nullable().describe("Final amount paid, including tax and service charge"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .describe("ISO currency code, inferred from symbols, language or address (¥ in Japan = JPY)"),
  date: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .describe("Date on the receipt as YYYY-MM-DD"),
  category: z.enum(["food", "transport", "stay", "activity", "shopping", "other"]),
  isReceipt: z.boolean().describe("false if the image is not a receipt or bill"),
});
export type ReceiptData = z.infer<typeof ReceiptData>;

/** Vision needs a model that reads images: use only the Google part of the model chain. */
function visionModel() {
  const google = parseChain(process.env.AI_MODELS || DEFAULT_CHAIN).filter((m) => m.provider === "google");
  return chatModel(google.map((m) => `${m.provider}:${m.model}`).join(","));
}

export async function readReceipt(image: Uint8Array, mediaType: string): Promise<ReceiptData> {
  const { output } = await generateText({
    model: visionModel(),
    output: Output.object({ schema: ReceiptData }),
    maxOutputTokens: 400,
    messages: [
      {
        role: "user",
        content: [
          {
            type: "text",
            text:
              "Read this receipt for a shared travel expense. Return the merchant, the FINAL total actually paid " +
              "(after tax/service/discounts), the currency and the date. Use null for anything you can't read. " +
              "If it isn't a receipt, set isReceipt to false.",
          },
          { type: "file", mediaType, data: image },
        ],
      },
    ],
    telemetry: { functionId: "receipt" },
  });
  return output;
}
