import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { deletePostInD1 } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { deletePostFromGitHub } from "@/lib/github";
import { getPostBySlug, purgeBlogCache, updateBlogCacheAfterWrite } from "@/lib/posts";

interface RouteContext {
  params: Promise<{ slug: string }>;
}

export async function GET(_request: Request, context: RouteContext) {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await context.params;
  const post = await getPostBySlug(slug);
  if (!post) {
    return NextResponse.json({ error: "Post not found" }, { status: 404 });
  }
  return NextResponse.json({ post });
}

export async function DELETE(_request: Request, context: RouteContext) {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { slug } = await context.params;

  if (!env.GITHUB_TOKEN && env.USE_LOCAL_CONTENT) {
    const filePath = path.resolve(process.cwd(), "content", "posts", `${slug}.md`);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
    }
  } else {
    await deletePostFromGitHub(env, slug);
    await purgeBlogCache(env, slug);
    await updateBlogCacheAfterWrite(env);
  }

  const d1Status = await deletePostInD1(env.DB, slug);

  revalidatePath("/");
  revalidatePath(`/${slug}`);

  return NextResponse.json({ ok: true, d1: d1Status });
}
