import { after } from "next/server";
import { readReceipt } from "@/lib/ai/receipt";
import { checkChatLimit } from "@/lib/ratelimit";
import { getCurrentUser } from "@/lib/supabase/server";
import { flushTraces } from "@/lib/tracing";

export const maxDuration = 30;
const MAX_BYTES = 4 * 1024 * 1024;

/** Receipt photo → { merchant, total, currency, date, category } for the expense form. Signed-in members only. */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });

  const limit = await checkChatLimit({ userId: user.id, ip: "receipt" });
  if (!limit.ok) return Response.json({ error: limit.reason }, { status: 429 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!(file instanceof File)) return Response.json({ error: "No image received." }, { status: 400 });
  if (!/^image\/(jpeg|png|webp|heic|heif)$/.test(file.type)) {
    return Response.json({ error: "Please upload a JPG, PNG or WebP photo." }, { status: 415 });
  }
  if (file.size > MAX_BYTES) return Response.json({ error: "That photo is too large (max 4 MB)." }, { status: 413 });

  try {
    // The image is only sent to the AI model; we don't store it.
    const data = await readReceipt(new Uint8Array(await file.arrayBuffer()), file.type);
    after(flushTraces);
    if (!data.isReceipt) return Response.json({ error: "That doesn't look like a receipt." }, { status: 422 });
    return Response.json(data);
  } catch {
    return Response.json({ error: "Couldn't read that receipt. Try a clearer photo, or type it in." }, { status: 502 });
  }
}
