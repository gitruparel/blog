import { NextResponse } from "next/server";
import { isAuthenticatedRequest } from "@/lib/admin-session";
import { normalizeObsidianMarkdown, renderMarkdownToHtml } from "@/lib/obsidian";

export async function POST(request: Request) {
  if (!(await isAuthenticatedRequest())) {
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

  if (typeof body.rawMarkdown !== "string") {
    return NextResponse.json({ error: "rawMarkdown is required" }, { status: 400 });
  }

  const normalized = normalizeObsidianMarkdown(body.rawMarkdown, {
    filename: body.filename,
    titleOverride: body.titleOverride,
    slugOverride: body.slugOverride,
    dateOverride: body.dateOverride,
    tagsOverride: body.tagsOverride,
  });

  const html = await renderMarkdownToHtml(normalized.contentMarkdown);

  return NextResponse.json({
    ...normalized,
    html,
  });
}
