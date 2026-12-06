import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { syncAllPostsToD1 } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { fetchAllPostsFromGitHub } from "@/lib/github";
import { purgeBlogCache } from "@/lib/posts";

async function verifyGitHubSignature(
  payload: string,
  signatureHeader: string | null,
  secret: string
): Promise<boolean> {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const sig = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload));
  const expected =
    "sha256=" +
    Array.from(new Uint8Array(sig))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  return expected.length === signatureHeader.length && expected === signatureHeader;
}

export async function POST(request: Request) {
  const env = await getRuntimeEnv();
  const rawBody = await request.text();

  if (env.GITHUB_WEBHOOK_SECRET) {
    const sig = request.headers.get("x-hub-signature-256");
    const valid = await verifyGitHubSignature(rawBody, sig, env.GITHUB_WEBHOOK_SECRET);
    if (!valid) {
      return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
    }
  }

  await purgeBlogCache(env);
  const posts = await fetchAllPostsFromGitHub(env);
  const d1 = await syncAllPostsToD1(env.DB, posts);

  revalidatePath("/");
  return NextResponse.json({ ok: true, count: posts.length, d1 });
}
