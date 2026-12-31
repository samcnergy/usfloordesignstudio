// Reads a photo of a hand drawn floor plan with Claude and returns the walls, openings and pieces on it.
// Signed-in staff only. The sizes are settled afterwards in lib/sketch.ts, not by the model.

import Anthropic from "@anthropic-ai/sdk";
import { NextResponse, type NextRequest } from "next/server";
import { parseSketch, SKETCH_PROMPT, SKETCH_SCHEMA } from "@/lib/sketch";
import { getSupabaseServerClient } from "@/lib/supabase/server";

export const maxDuration = 300;

const MAX_BYTES = 6 * 1024 * 1024;

async function read(data: string): Promise<{ read: unknown } | { error: string }> {
  try {
    const client = new Anthropic();
    const res = await client.beta.messages.create({
      model: "claude-opus-5-6",
      max_tokens: 16000,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      output_config: { effort: "high", format: { type: "json_schema", schema: SKETCH_SCHEMA } },
      messages: [{ role: "user", content: [{ type: "image", source: { type: "base64", media_type: "image/jpeg", data } }, { type: "text", text: SKETCH_PROMPT }] }],
    });
    if (res.stop_reason !== "end_turn") {
      console.error("read-drawing stopped:", res.stop_reason);
      return { error: "The drawing could not be read this time. Try again." };
    }
    const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
    const sketch = parseSketch(JSON.parse(text));
    return sketch ? { read: sketch } : { error: "The drawing could not be read this time. Try again." };
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) return { error: "Reading drawings is not turned on: the Claude key was not accepted." };
    if (e instanceof Anthropic.RateLimitError) return { error: "The reader is busy. Wait a minute and try again." };
    if (e instanceof Anthropic.APIError) console.error("read-drawing API error:", e.status, e.message);
    else console.error("read-drawing failed:", e instanceof Error ? e.message : e);
    return { error: "The drawing could not be read this time. Try again." };
  }
}

export async function POST(req: NextRequest) {
  // the sandbox has no sign-in and exists only in development
  if (process.env.NODE_ENV === "production") {
    const sb = await getSupabaseServerClient();
    const { data: { user } } = await sb.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  }
  if (!process.env.ANTHROPIC_API_KEY) return NextResponse.json({ error: "Reading drawings is not turned on yet. You can type the walls in instead." }, { status: 503 });
  if (Number(req.headers.get("content-length") ?? 0) > MAX_BYTES) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });
  const buf = Buffer.from(await req.arrayBuffer());
  if (buf.byteLength > MAX_BYTES) return NextResponse.json({ error: "That photo is too large." }, { status: 413 });
  if (buf.byteLength < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return NextResponse.json({ error: "That is not a photo this can read." }, { status: 415 });

  // Reading takes up to a minute or so. A space every few seconds keeps the connection open; JSON ignores it.
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(ctl) {
      const beat = setInterval(() => {
        try {
          ctl.enqueue(enc.encode(" "));
        } catch {
          clearInterval(beat); // the browser went away
        }
      }, 8000);
      const out = await read(buf.toString("base64"));
      clearInterval(beat);
      try {
        ctl.enqueue(enc.encode(JSON.stringify(out)));
        ctl.close();
      } catch {
        // the browser went away
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
