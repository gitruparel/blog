import { NextResponse } from "next/server";
import { getRuntimeEnv } from "@/lib/env";
import { getAllPostsFull } from "@/lib/posts";

export const dynamic = "force-dynamic";

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const env = await getRuntimeEnv();
  const baseUrl = env.SITE_URL.replace(/\/+$/, "");
  const posts = (await getAllPostsFull()).slice(0, 30);

  const itemsXml = posts
    .map((post) => {
      const link = `${baseUrl}/${encodeURIComponent(post.slug)}`;
      const pubDate = new Date(post.date).toUTCString();
      const excerpt = post.contentMarkdown.slice(0, 500);
      return `
    <item>
      <title>${escapeXml(post.title)}</title>
      <link>${escapeXml(link)}</link>
      <guid isPermaLink="true">${escapeXml(link)}</guid>
      <pubDate>${escapeXml(pubDate)}</pubDate>
      <description>${escapeXml(excerpt)}</description>
    </item>`;
    })
    .join("");

  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>Swayam Ruparel — Thoughts</title>
    <link>${escapeXml(baseUrl)}</link>
    <description>Text-only essays, notes, and thoughts by Swayam Ruparel.</description>
    <language>en-us</language>
    <atom:link href="${escapeXml(`${baseUrl}/feed/rss`)}" rel="self" type="application/rss+xml" />${itemsXml}
  </channel>
</rss>`;

  return new NextResponse(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=300",
    },
  });
}
