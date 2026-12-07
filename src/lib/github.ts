import matter from "gray-matter";
import type { RuntimeEnv } from "./env";
import type { BlogPost, PostSummary } from "./types";

const POSTS_PREFIX = "content/posts/";

function utf8ToBase64(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function base64ToUtf8(base64: string): string {
  const clean = base64.replace(/\s+/g, "");
  const binary = atob(clean);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new TextDecoder().decode(bytes);
}

function githubHeaders(token?: string): HeadersInit {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "swayam-blog-worker",
    "X-GitHub-Api-Version": "2022-11-28",
  };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }
  return headers;
}

export function parseMarkdownPost(rawMarkdown: string, fallbackSlug: string, sha?: string): BlogPost {
  const parsed = matter(rawMarkdown);
  const data = parsed.data ?? {};
  const title = typeof data.title === "string" && data.title.trim() ? data.title.trim() : fallbackSlug;
  const slug = typeof data.slug === "string" && data.slug.trim() ? data.slug.trim() : fallbackSlug;

  let dateIso = new Date(0).toISOString();
  if (data.date instanceof Date && !Number.isNaN(data.date.getTime())) {
    dateIso = data.date.toISOString();
  } else if (typeof data.date === "string" && data.date.trim()) {
    const d = new Date(data.date.trim());
    if (!Number.isNaN(d.getTime())) dateIso = d.toISOString();
  }

  const tags = Array.isArray(data.tags)
    ? data.tags.map((t) => String(t).trim()).filter(Boolean)
    : [];

  const source = data.source === "blogger" ? "blogger" : "obsidian";
  const legacyPath =
    typeof data.legacyPath === "string" && data.legacyPath.trim()
      ? data.legacyPath.trim()
      : undefined;

  return {
    slug,
    title,
    date: dateIso,
    tags,
    source,
    legacyPath,
    sha,
    contentMarkdown: parsed.content.trim(),
    rawMarkdown,
  };
}

interface GitHubContentItem {
  name: string;
  path: string;
  sha: string;
  type: string;
  download_url: string | null;
}

async function fetchBlobContent(
  env: RuntimeEnv,
  item: GitHubContentItem
): Promise<string> {
  // Prefer authenticated Git Blob API when GITHUB_TOKEN is set so private repos work seamlessly
  if (env.GITHUB_TOKEN) {
    const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/git/blobs/${item.sha}`;
    const res = await fetch(url, {
      headers: githubHeaders(env.GITHUB_TOKEN),
      cache: "no-store",
    });
    if (!res.ok) {
      throw new Error(`GitHub blob fetch failed (${res.status}) for ${item.path}`);
    }
    const json = (await res.json()) as { content: string; encoding: string };
    return json.encoding === "base64" ? base64ToUtf8(json.content) : json.content;
  }

  if (!item.download_url) {
    throw new Error(`Missing download_url for ${item.path}`);
  }
  const res = await fetch(item.download_url, { cache: "no-store" });
  if (!res.ok) {
    throw new Error(`GitHub raw fetch failed (${res.status}) for ${item.path}`);
  }
  return res.text();
}

const POSTS_GRAPHQL_QUERY = `
query PostsTree($owner: String!, $repo: String!, $expr: String!) {
  repository(owner: $owner, name: $repo) {
    object(expression: $expr) {
      ... on Tree {
        entries {
          name
          oid
          type
          object {
            ... on Blob {
              text
            }
          }
        }
      }
    }
  }
}
`;

interface GraphQLEntry {
  name: string;
  oid: string;
  type: string;
  object?: { text?: string | null } | null;
}

async function fetchAllPostsViaGraphQL(env: RuntimeEnv): Promise<BlogPost[] | null> {
  if (!env.GITHUB_TOKEN) return null;

  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      ...githubHeaders(env.GITHUB_TOKEN),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      query: POSTS_GRAPHQL_QUERY,
      variables: {
        owner: env.GITHUB_OWNER,
        repo: env.GITHUB_REPO,
        expr: `${env.GITHUB_BRANCH}:content/posts`,
      },
    }),
    cache: "no-store",
  });

  if (!res.ok) {
    return null;
  }

  const json = (await res.json()) as {
    data?: { repository?: { object?: { entries?: GraphQLEntry[] } | null } | null };
    errors?: Array<{ message: string }>;
  };

  if (json.errors?.length || !json.data?.repository) {
    return null;
  }

  const entries = json.data.repository.object?.entries ?? [];
  const posts = entries
    .filter(
      (entry) =>
        entry.type === "blob" &&
        entry.name.toLowerCase().endsWith(".md") &&
        typeof entry.object?.text === "string"
    )
    .map((entry) =>
      parseMarkdownPost(
        entry.object!.text!,
        entry.name.replace(/\.md$/i, ""),
        entry.oid
      )
    );

  posts.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return posts;
}

async function fetchAllPostsViaRest(env: RuntimeEnv): Promise<BlogPost[]> {
  const listUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/content/posts?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`;
  const res = await fetch(listUrl, {
    headers: githubHeaders(env.GITHUB_TOKEN),
    cache: "no-store",
  });

  if (res.status === 404) {
    return [];
  }
  if (!res.ok) {
    throw new Error(`GitHub directory listing failed (${res.status})`);
  }

  const items = (await res.json()) as GitHubContentItem[];
  const mdItems = items.filter(
    (item) => item.type === "file" && item.name.toLowerCase().endsWith(".md")
  );

  const posts: BlogPost[] = [];
  const batchSize = 8;
  for (let i = 0; i < mdItems.length; i += batchSize) {
    const batch = mdItems.slice(i, i + batchSize);
    const loaded = await Promise.all(
      batch.map(async (item) => {
        const raw = await fetchBlobContent(env, item);
        const fallbackSlug = item.name.replace(/\.md$/i, "");
        return parseMarkdownPost(raw, fallbackSlug, item.sha);
      })
    );
    posts.push(...loaded);
  }

  posts.sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
  return posts;
}

export async function fetchAllPostsFromGitHub(env: RuntimeEnv): Promise<BlogPost[]> {
  const viaGraphql = await fetchAllPostsViaGraphQL(env);
  if (viaGraphql !== null) {
    return viaGraphql;
  }
  return fetchAllPostsViaRest(env);
}

export async function fetchPostCountFromGitHub(env: RuntimeEnv): Promise<number> {
  const listUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/content/posts?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`;
  const res = await fetch(listUrl, {
    headers: githubHeaders(env.GITHUB_TOKEN),
    cache: "no-store",
  });

  if (res.status === 404) return 0;
  if (!res.ok) {
    throw new Error(`GitHub directory listing failed (${res.status})`);
  }

  const items = (await res.json()) as GitHubContentItem[];
  return items.filter(
    (item) => item.type === "file" && item.name.toLowerCase().endsWith(".md")
  ).length;
}

export async function fetchSinglePostFromGitHub(
  env: RuntimeEnv,
  slug: string
): Promise<BlogPost | null> {
  const filePath = `${POSTS_PREFIX}${slug}.md`;
  const url = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${filePath}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`;
  const res = await fetch(url, {
    headers: githubHeaders(env.GITHUB_TOKEN),
    cache: "no-store",
  });

  if (res.status === 404) return null;
  if (!res.ok) {
    throw new Error(`GitHub file fetch failed (${res.status}) for ${filePath}`);
  }

  const json = (await res.json()) as {
    content: string;
    encoding: string;
    sha: string;
  };
  const raw = json.encoding === "base64" ? base64ToUtf8(json.content) : json.content;
  return parseMarkdownPost(raw, slug, json.sha);
}

export async function putPostToGitHub(
  env: RuntimeEnv,
  post: { slug: string; title: string; rawMarkdown: string }
): Promise<{ sha: string; created: boolean }> {
  if (!env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is not configured");
  }

  const filePath = `${POSTS_PREFIX}${post.slug}.md`;
  const apiUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${filePath}`;

  // Look up existing SHA so updates succeed cleanly
  let existingSha: string | undefined;
  const checkRes = await fetch(
    `${apiUrl}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`,
    {
      headers: githubHeaders(env.GITHUB_TOKEN),
      cache: "no-store",
    }
  );
  if (checkRes.ok) {
    const existing = (await checkRes.json()) as { sha?: string };
    existingSha = existing.sha;
  }

  const actionLabel = existingSha ? "Update" : "Publish";
  const res = await fetch(apiUrl, {
    method: "PUT",
    headers: {
      ...githubHeaders(env.GITHUB_TOKEN),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: `${actionLabel} post: ${post.title}`,
      content: utf8ToBase64(post.rawMarkdown),
      branch: env.GITHUB_BRANCH,
      ...(existingSha ? { sha: existingSha } : {}),
    }),
  });

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`GitHub commit failed (${res.status}): ${errText}`);
  }

  const result = (await res.json()) as { content: { sha: string } };
  return { sha: result.content.sha, created: !existingSha };
}

export async function deletePostFromGitHub(
  env: RuntimeEnv,
  slug: string
): Promise<void> {
  if (!env.GITHUB_TOKEN) {
    throw new Error("GITHUB_TOKEN is not configured");
  }

  const filePath = `${POSTS_PREFIX}${slug}.md`;
  const apiUrl = `https://api.github.com/repos/${env.GITHUB_OWNER}/${env.GITHUB_REPO}/contents/${filePath}`;

  const checkRes = await fetch(
    `${apiUrl}?ref=${encodeURIComponent(env.GITHUB_BRANCH)}`,
    {
      headers: githubHeaders(env.GITHUB_TOKEN),
      cache: "no-store",
    }
  );
  if (checkRes.status === 404) return;
  if (!checkRes.ok) {
    throw new Error(`Failed to locate ${filePath} on GitHub (${checkRes.status})`);
  }

  const existing = (await checkRes.json()) as { sha: string };
  const res = await fetch(apiUrl, {
    method: "DELETE",
    headers: {
      ...githubHeaders(env.GITHUB_TOKEN),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      message: `Delete post: ${slug}`,
      sha: existing.sha,
      branch: env.GITHUB_BRANCH,
    }),
  });

  if (!res.ok && res.status !== 404) {
    const errText = await res.text();
    throw new Error(`GitHub delete failed (${res.status}): ${errText}`);
  }
}

export function toPostSummary(post: BlogPost): PostSummary {
  return {
    slug: post.slug,
    title: post.title,
    date: post.date,
    tags: post.tags,
    source: post.source,
    legacyPath: post.legacyPath,
    sha: post.sha,
  };
}
