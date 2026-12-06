import { NextResponse } from "next/server";
import {
  createSessionToken,
  isValidPasswordHashFormat,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  verifyAdminPassword,
} from "@/lib/auth";
import { getRuntimeEnv } from "@/lib/env";

export async function POST(request: Request) {
  const env = await getRuntimeEnv();

  const missing: string[] = [];
  if (!env.ADMIN_PASSWORD_HASH) missing.push("ADMIN_PASSWORD_HASH");
  if (!env.SESSION_SECRET) missing.push("SESSION_SECRET");

  if (missing.length > 0) {
    return NextResponse.json(
      { error: `Missing runtime secret(s): ${missing.join(", ")}. Add them under Worker Settings → Variables and Secrets (not Build variables).` },
      { status: 500 }
    );
  }

  if (!isValidPasswordHashFormat(env.ADMIN_PASSWORD_HASH)) {
    return NextResponse.json(
      {
        error:
          "ADMIN_PASSWORD_HASH has an invalid format. Generate it with `npm run hash:password -- 'your-passphrase'` and paste the full `pbkdf2_sha256$100000$...` string interactively via `npx wrangler secret put ADMIN_PASSWORD_HASH`.",
      },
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
