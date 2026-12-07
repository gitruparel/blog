import fs from "node:fs";
import path from "node:path";
import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { upsertPostInD1 } from "@/lib/d1-backup";
import { getRuntimeEnv } from "@/lib/env";
import { putPostToGitHub } from "@/lib/github";
import { normalizeObsidianMarkdown } from "@/lib/obsidian";
import { getAllPostSummaries } from "@/lib/posts";
import type { BlogPost } from "@/lib/types";

export async function GET() {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const posts = await getAllPostSummaries();
    return NextResponse.json({ posts });
  } catch (error) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Failed to load posts from GitHub." },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  const env = await getRuntimeEnv();
  if (!(await isAuthenticatedRequest(env))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await request.json()) as {
    rawMarkdown?: string;
    filename?: string;
    titleOverride?: string;
    slugOverride?: string;
    dateOverride?: string;
    tagsOverride?: string[];
  };

  if (typeof body.rawMarkdown !== "string" || !body.rawMarkdown.trim()) {
    return NextResponse.json({ error: "Markdown content is required." }, { status: 400 });
  }

  const normalized = normalizeObsidianMarkdown(body.rawMarkdown, {
    filename: body.filename,
    titleOverride: body.titleOverride,
    slugOverride: body.slugOverride,
    dateOverride: body.dateOverride,
    tagsOverride: body.tagsOverride,
  });

  let storageTarget: "github" | "local_disk" = "github";
  let sha: string | undefined;

  if (!env.GITHUB_TOKEN && env.USE_LOCAL_CONTENT) {
    const dir = path.resolve(process.cwd(), "content", "posts");
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, `${normalized.slug}.md`), normalized.rawMarkdown, "utf8");
    storageTarget = "local_disk";
  } else {
    const committed = await putPostToGitHub(env, {
      slug: normalized.slug,
      title: normalized.title,
      rawMarkdown: normalized.rawMarkdown,
    });
    sha = committed.sha;
  }

  const savedPost: BlogPost = {
    slug: normalized.slug,
    title: normalized.title,
    date: normalized.date,
    tags: normalized.tags,
    source: "obsidian",
    sha,
    contentMarkdown: normalized.contentMarkdown,
    rawMarkdown: normalized.rawMarkdown,
  };

  const d1Status = await upsertPostInD1(env.DB, savedPost);

  revalidatePath("/");
  revalidatePath(`/${normalized.slug}`);

  return NextResponse.json({
    ok: true,
    storage: storageTarget,
    post: savedPost,
    d1: d1Status,
    warnings: {
      strippedImages: normalized.strippedImages,
      strippedComments: normalized.strippedComments,
      convertedWikilinks: normalized.convertedWikilinks,
    },
  });
}
