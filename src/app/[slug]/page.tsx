import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ArchiveNav from "@/components/ArchiveNav";
import BlogFooter from "@/components/BlogFooter";
import BlogHeader from "@/components/BlogHeader";
import Interlude from "@/components/Interlude";
import PostView from "@/components/PostView";
import { getAllPostSummaries, getPostBySlug } from "@/lib/posts";

export const dynamic = "force-dynamic";

interface PostPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: PostPageProps): Promise<Metadata> {
  const { slug } = await params;
  const post = await getPostBySlug(slug);
  if (!post) {
    return { title: "Not Found" };
  }
  const plainText = post.contentMarkdown
    .replace(/[#>*_`[\]()]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 160);
  return {
    title: post.title,
    description: plainText || `${post.title} — Swayam Ruparel`,
  };
}

export default async function BlogPostPage({ params }: PostPageProps) {
  const { slug } = await params;
  const [post, summaries] = await Promise.all([
    getPostBySlug(slug),
    getAllPostSummaries(),
  ]);

  if (!post) {
    notFound();
  }

  return (
    <>
      <BlogHeader />
      <PostView post={post} />
      <Interlude />
      <ArchiveNav posts={summaries} currentSlug={post.slug} />
      <BlogFooter />
    </>
  );
}
