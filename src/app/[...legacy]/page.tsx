import { notFound, permanentRedirect } from "next/navigation";
import { getAllPostSummaries } from "@/lib/posts";

export const dynamic = "force-dynamic";

interface LegacyRedirectProps {
  params: Promise<{ legacy: string[] }>;
}

export default async function LegacyBloggerRedirectPage({
  params,
}: LegacyRedirectProps) {
  const { legacy } = await params;
  const requestedPath = `/${legacy.join("/")}`;

  if (!requestedPath.endsWith(".html")) {
    notFound();
  }

  const summaries = await getAllPostSummaries();
  const matchedByPath = summaries.find((p) => p.legacyPath === requestedPath);
  if (matchedByPath) {
    permanentRedirect(`/${matchedByPath.slug}`);
  }

  const filenameSlug = legacy[legacy.length - 1]?.replace(/\.html$/i, "");
  const matchedBySlug = summaries.find((p) => p.slug === filenameSlug);
  if (matchedBySlug) {
    permanentRedirect(`/${matchedBySlug.slug}`);
  }

  notFound();
}
