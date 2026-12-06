import matter from "gray-matter";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";
import rehypeStringify from "rehype-stringify";
import remarkGfm from "remark-gfm";
import remarkParse from "remark-parse";
import remarkRehype from "remark-rehype";
import { unified } from "unified";
import type { NormalizedObsidianResult } from "./types";

export function slugify(input: string): string {
  return input
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function normalizeDate(value: unknown): string {
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    return value.toISOString();
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = new Date(value.trim());
    if (!Number.isNaN(parsed.getTime())) {
      return parsed.toISOString();
    }
  }
  return new Date().toISOString();
}

function normalizeTags(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value
      .map((item) => String(item).trim())
      .filter(Boolean);
  }
  if (typeof value === "string") {
    return value
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

/**
 * Strips Obsidian comments, strips all images (strict text-only blog),
 * converts Obsidian wikilinks and callouts into standard Markdown.
 */
export function normalizeObsidianMarkdown(
  rawInput: string,
  options?: {
    filename?: string;
    titleOverride?: string;
    slugOverride?: string;
    dateOverride?: string;
    tagsOverride?: string[];
  }
): NormalizedObsidianResult {
  const parsed = matter(rawInput);
  const data = parsed.data ?? {};
  let body = parsed.content.replace(/\r\n/g, "\n");

  // 1. Strip Obsidian comments %%...%%
  let strippedComments = 0;
  body = body.replace(/%%[\s\S]*?%%/g, () => {
    strippedComments += 1;
    return "";
  });

  // 2. Strip all image embeds (![[...]], ![alt](url), and <img ...>)
  const strippedImages: string[] = [];
  body = body.replace(/!\[\[([^\]]+)\]\]/g, (match) => {
    strippedImages.push(match);
    return "";
  });
  body = body.replace(/!\[([^\]]*)\]\(([^)]+)\)/g, (match) => {
    strippedImages.push(match);
    return "";
  });
  body = body.replace(/<img\b[^>]*>/gi, (match) => {
    strippedImages.push(match);
    return "";
  });

  // 3. Convert Obsidian wikilinks [[target|alias]] or [[target]] -> Markdown links
  let convertedWikilinks = 0;
  body = body.replace(/\[\[([^\]|#]+)(?:#[^\]|]+)?(?:\|([^\]]+))?\]\]/g, (_, target, alias) => {
    convertedWikilinks += 1;
    const targetSlug = slugify(String(target).trim());
    const label = String(alias ?? target).trim();
    return targetSlug ? `[${label}](/blog/${targetSlug})` : label;
  });

  // 4. Convert Obsidian callouts (> [!note] Title) into clean bold-headed blockquotes
  body = body.replace(
    /^>\s*\[!([a-zA-Z0-9_-]+)\][+-]?(?:[ \t]+(.*))?$/gm,
    (_, kind: string, calloutTitle?: string) => {
      const label = kind.charAt(0).toUpperCase() + kind.slice(1).toLowerCase();
      const suffix = calloutTitle && calloutTitle.trim() ? ` — ${calloutTitle.trim()}` : "";
      return `> **${label}${suffix}**`;
    }
  );

  // 5. Infer title from override -> frontmatter -> first H1 -> filename -> "Untitled"
  let title =
    options?.titleOverride?.trim() ||
    (typeof data.title === "string" ? data.title.trim() : "");

  if (!title) {
    const h1Match = body.match(/^\s*#\s+(.+?)\s*$/m);
    if (h1Match) {
      title = h1Match[1].trim();
      body = body.replace(h1Match[0], "");
    }
  }

  if (!title && options?.filename) {
    title = options.filename.replace(/\.(md|markdown)$/i, "").trim();
  }
  if (!title) {
    title = "Untitled";
  }

  const slug =
    slugify(options?.slugOverride?.trim() || "") ||
    slugify(typeof data.slug === "string" ? data.slug : "") ||
    slugify(title) ||
    `post-${Date.now()}`;

  const date = options?.dateOverride
    ? normalizeDate(options.dateOverride)
    : normalizeDate(data.date);

  const tags =
    options?.tagsOverride && options.tagsOverride.length > 0
      ? options.tagsOverride
      : normalizeTags(data.tags);

  const contentMarkdown = body
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  const frontmatter: Record<string, unknown> = {
    title,
    slug,
    date,
    tags,
    source: typeof data.source === "string" ? data.source : "obsidian",
  };
  if (typeof data.legacyPath === "string" && data.legacyPath.trim()) {
    frontmatter.legacyPath = data.legacyPath.trim();
  }

  const rawMarkdown = matter.stringify(
    contentMarkdown ? `${contentMarkdown}\n` : "",
    frontmatter
  );

  return {
    title,
    slug,
    date,
    tags,
    contentMarkdown,
    rawMarkdown,
    strippedImages,
    strippedComments,
    convertedWikilinks,
  };
}

interface MdastNode {
  type: string;
  value?: string;
  children?: MdastNode[];
  data?: Record<string, unknown>;
}

/**
 * Remark plugin that converts ==highlighted text== into <mark> nodes
 * without enabling arbitrary raw HTML.
 */
function remarkObsidianHighlight() {
  return (tree: MdastNode) => {
    const visit = (node: MdastNode) => {
      if (!node.children || node.type === "code" || node.type === "inlineCode") {
        return;
      }

      const nextChildren: MdastNode[] = [];
      for (const child of node.children) {
        if (child.type === "text" && typeof child.value === "string" && child.value.includes("==")) {
          const regex = /==([^=\n](?:[\s\S]*?[^=\n])?)==/g;
          let lastIndex = 0;
          let match: RegExpExecArray | null;
          while ((match = regex.exec(child.value)) !== null) {
            if (match.index > lastIndex) {
              nextChildren.push({
                type: "text",
                value: child.value.slice(lastIndex, match.index),
              });
            }
            nextChildren.push({
              type: "mark",
              data: { hName: "mark" },
              children: [{ type: "text", value: match[1] }],
            });
            lastIndex = match.index + match[0].length;
          }
          if (lastIndex < child.value.length) {
            nextChildren.push({
              type: "text",
              value: child.value.slice(lastIndex),
            });
          }
        } else {
          visit(child);
          nextChildren.push(child);
        }
      }
      node.children = nextChildren;
    };

    visit(tree);
  };
}

const textOnlySchema = {
  ...defaultSchema,
  tagNames: (defaultSchema.tagNames ?? [])
    .filter((tag) => !["img", "picture", "source"].includes(tag))
    .concat(["mark"]),
};

export async function renderMarkdownToHtml(markdown: string): Promise<string> {
  const file = await unified()
    .use(remarkParse)
    .use(remarkGfm)
    .use(remarkObsidianHighlight)
    .use(remarkRehype)
    .use(rehypeSanitize, textOnlySchema)
    .use(rehypeStringify)
    .process(markdown);

  return String(file);
}
