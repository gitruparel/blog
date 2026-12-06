import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { getD1Stats, syncAllPostsToD1 } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { getAllPostSummaries, getAllPostsFull } from "@/lib/posts";

export async function GET() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [d1, summaries] = await Promise.all([
    getD1Stats(env.DB),
    getAllPostSummaries(),
  ]);

  return NextResponse.json({
    d1,
    githubCount: summaries.length,
  });
}

export async function POST() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const posts = await getAllPostsFull();
  const result = await syncAllPostsToD1(env.DB, posts);
  return NextResponse.json(result, { status: result.ok ? 200 : 500 });
}
