// promptfoo provider for receipt reading: sends a fixture image through the real readReceipt() pipeline.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { readReceipt } from "../src/lib/ai/receipt";

export default class ReceiptProvider {
  id() {
    return "travel-companion:receipt";
  }

  async callApi(_prompt: string, context: { vars: Record<string, unknown> }) {
    try {
      const file = String(context.vars.image);
      const bytes = new Uint8Array(readFileSync(join(__dirname, "fixtures", file)));
      const data = await readReceipt(bytes, "image/jpeg");
      return { output: JSON.stringify(data) };
    } catch (e) {
      return { error: e instanceof Error ? e.message : String(e) };
    }
  }
}
