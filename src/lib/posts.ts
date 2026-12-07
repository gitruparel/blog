import fs from "node:fs";
import path from "node:path";
import { cache } from "react";
import { getRuntimeEnv, type RuntimeEnv } from "./env";
import {
  fetchAllPostsFromGitHub,
  fetchPostCountFromGitHub,
  fetchSinglePostFromGitHub,
  parseMarkdownPost,
  toPostSummary,
} from "./github";
import { renderMarkdownToHtml } from "./obsidian";
import type { BlogPost, PostSummary, RenderedBlogPost } from "./types";

function readLocalPosts(): BlogPost[] {
  const dir = path.resolve(process.cwd(), "content", "posts");
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((file) => file.toLowerCase().endsWith(".md"));

  const posts = files.map((file) => {
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    return parseMarkdownPost(raw, file.replace(/\.md$/i, ""));
  });

  posts.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return posts;
}

function shouldUseLocalDisk(env: RuntimeEnv): boolean {
  return env.USE_LOCAL_CONTENT && !env.GITHUB_TOKEN;
}

export const getAllPostsFull = cache(async (): Promise<BlogPost[]> => {
  const env = await getRuntimeEnv();
  if (shouldUseLocalDisk(env)) {
    return readLocalPosts();
  }
  return fetchAllPostsFromGitHub(env);
});

export async function getAllPostSummaries(): Promise<PostSummary[]> {
  const posts = await getAllPostsFull();
  return posts.map(toPostSummary);
}

export async function getPostCount(): Promise<number> {
  const env = await getRuntimeEnv();
  if (shouldUseLocalDisk(env)) {
    return readLocalPosts().length;
  }
  return fetchPostCountFromGitHub(env);
}

export const getPostBySlug = cache(async (slug: string): Promise<RenderedBlogPost | null> => {
  const env = await getRuntimeEnv();
  const post = shouldUseLocalDisk(env)
    ? readLocalPosts().find((item) => item.slug === slug) ?? null
    : await fetchSinglePostFromGitHub(env, slug);

  if (!post) return null;

  const html = await renderMarkdownToHtml(post.contentMarkdown);
  return { ...post, html };
});

export async function getLatestPost(): Promise<{
  post: RenderedBlogPost | null;
  summaries: PostSummary[];
}> {
  const posts = await getAllPostsFull();
  if (posts.length === 0) {
    return { post: null, summaries: [] };
  }
  const latest = posts[0];
  const html = await renderMarkdownToHtml(latest.contentMarkdown);
  return {
    post: { ...latest, html },
    summaries: posts.map(toPostSummary),
  };
}
