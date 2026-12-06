import { NextResponse } from "next/server";
import {
  createSessionToken,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifyAdminPassword,
} from "@/lib/auth";
import { getRuntimeEnv } from "@/lib/env";

export async function POST(request: Request) {
  const env = await getRuntimeEnv();

  if (!env.ADMIN_PASSWORD_HASH || !env.SESSION_SECRET) {
    return NextResponse.json(
      { error: "Admin auth secrets (ADMIN_PASSWORD_HASH / SESSION_SECRET) are not configured." },
      { status: 500 }
    );
  }

  let body: { password?: string };
  try {
    body = (await request.json()) as { password?: string };
  } catch {
    return NextResponse.json({ error: "Invalid request payload." }, { status: 400 });
  }

  const valid = await verifyAdminPassword(body.password ?? "", env.ADMIN_PASSWORD_HASH);
  if (!valid) {
    return NextResponse.json({ error: "Invalid passphrase." }, { status: 401 });
  }

  const token = await createSessionToken(env.SESSION_SECRET);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/blog",
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return res;
}
