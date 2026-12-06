import fs from "node:fs";
import path from "node:path";
import { getRuntimeEnv, type RuntimeEnv } from "./env";
import {
  fetchAllPostsFromGitHub,
  fetchSinglePostFromGitHub,
  parseMarkdownPost,
  toPostSummary,
} from "./github";
import { renderMarkdownToHtml } from "./obsidian";
import type { BlogPost, PostSummary, RenderedBlogPost } from "./types";

const KV_INDEX_KEY = "posts:index:v1";
const kvPostKey = (slug: string) => `post:v1:${slug}`;
const CACHE_TTL_SECONDS = 300;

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

export async function getAllPostSummaries(): Promise<PostSummary[]> {
  const env = await getRuntimeEnv();

  if (shouldUseLocalDisk(env)) {
    return readLocalPosts().map(toPostSummary);
  }

  if (env.BLOG_CACHE) {
    const cached = await env.BLOG_CACHE.get(KV_INDEX_KEY);
    if (cached) {
      try {
        return JSON.parse(cached) as PostSummary[];
      } catch {
        // Ignore corrupted cache entry and refresh from GitHub
      }
    }
  }

  const posts = await fetchAllPostsFromGitHub(env);
  const summaries = posts.map(toPostSummary);

  if (env.BLOG_CACHE) {
    await Promise.all([
      env.BLOG_CACHE.put(KV_INDEX_KEY, JSON.stringify(summaries), {
        expirationTtl: CACHE_TTL_SECONDS,
      }),
      ...posts.map((post) =>
        env.BLOG_CACHE!.put(kvPostKey(post.slug), JSON.stringify(post), {
          expirationTtl: CACHE_TTL_SECONDS,
        })
      ),
    ]);
  }

  return summaries;
}

export async function getAllPostsFull(): Promise<BlogPost[]> {
  const env = await getRuntimeEnv();
  if (shouldUseLocalDisk(env)) {
    return readLocalPosts();
  }
  return fetchAllPostsFromGitHub(env);
}

export async function getPostBySlug(slug: string): Promise<RenderedBlogPost | null> {
  const env = await getRuntimeEnv();
  let post: BlogPost | null = null;

  if (shouldUseLocalDisk(env)) {
    post = readLocalPosts().find((item) => item.slug === slug) ?? null;
  } else {
    if (env.BLOG_CACHE) {
      const cached = await env.BLOG_CACHE.get(kvPostKey(slug));
      if (cached) {
        try {
          post = JSON.parse(cached) as BlogPost;
        } catch {
          post = null;
        }
      }
    }

    if (!post) {
      post = await fetchSinglePostFromGitHub(env, slug);
      if (post && env.BLOG_CACHE) {
        await env.BLOG_CACHE.put(kvPostKey(slug), JSON.stringify(post), {
          expirationTtl: CACHE_TTL_SECONDS,
        });
      }
    }
  }

  if (!post) return null;

  const html = await renderMarkdownToHtml(post.contentMarkdown);
  return { ...post, html };
}

export async function getLatestPost(): Promise<{
  post: RenderedBlogPost | null;
  summaries: PostSummary[];
}> {
  const summaries = await getAllPostSummaries();
  if (summaries.length === 0) {
    return { post: null, summaries: [] };
  }
  const post = await getPostBySlug(summaries[0].slug);
  return { post, summaries };
}

export async function updateBlogCacheAfterWrite(
  env: RuntimeEnv,
  post?: BlogPost
): Promise<void> {
  if (!env.BLOG_CACHE) return;

  const posts = await fetchAllPostsFromGitHub(env);
  const summaries = posts.map(toPostSummary);

  const ops: Promise<void>[] = [
    env.BLOG_CACHE.put(KV_INDEX_KEY, JSON.stringify(summaries), {
      expirationTtl: CACHE_TTL_SECONDS,
    }),
  ];

  if (post) {
    ops.push(
      env.BLOG_CACHE.put(kvPostKey(post.slug), JSON.stringify(post), {
        expirationTtl: CACHE_TTL_SECONDS,
      })
    );
  }

  await Promise.all(ops);
}

export async function purgeBlogCache(
  env: RuntimeEnv,
  slug?: string
): Promise<void> {
  if (!env.BLOG_CACHE) return;
  const ops: Promise<void>[] = [env.BLOG_CACHE.delete(KV_INDEX_KEY)];
  if (slug) {
    ops.push(env.BLOG_CACHE.delete(kvPostKey(slug)));
  }
  await Promise.all(ops);
}
