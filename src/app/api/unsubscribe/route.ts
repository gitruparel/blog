import { NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/env";
import { unsubscribeByToken } from "@/lib/subscribers";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  return NextResponse.redirect(
    new URL(`/blog/subscribe/unsubscribe?token=${encodeURIComponent(token)}`, url.origin)
  );
}

/**
 * Supports RFC 8058 one-click POST unsubscriptions from email clients.
 */
export async function POST(request: Request) {
  const url = new URL(request.url);
  const token = url.searchParams.get("token") ?? "";
  const env = await getRuntimeEnv();

  if (!env.DB) {
    return NextResponse.json({ error: "Database not configured." }, { status: 500 });
  }

  const res = await unsubscribeByToken(env.DB, token);
  if (!res.ok) {
    return NextResponse.json({ error: "Invalid unsubscribe token." }, { status: 400 });
  }

  return NextResponse.json({ ok: true });
}
