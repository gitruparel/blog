import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { getD1Stats, syncAllPostsToD1 } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { getAllPostsFull, getPostCount } from "@/lib/posts";

export async function GET() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const [d1, githubCount] = await Promise.all([
      getD1Stats(env.DB),
      getPostCount(),
    ]);

    return NextResponse.json({
      d1,
      githubCount,
    });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load D1 status." },
      { status: 500 }
    );
  }
}

export async function POST() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const posts = await getAllPostsFull();
    const result = await syncAllPostsToD1(env.DB, posts);
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    return NextResponse.json(
      { ok: false, message: error instanceof Error ? error.message : "D1 sync failed." },
      { status: 500 }
    );
  }
}
