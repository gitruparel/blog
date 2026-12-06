import ArchiveNav from "@/components/ArchiveNav";
import BlogFooter from "@/components/BlogFooter";
import BlogHeader from "@/components/BlogHeader";
import Interlude from "@/components/Interlude";
import PostView from "@/components/PostView";
import { getLatestPost } from "@/lib/posts";

export const dynamic = "force-dynamic";

export default async function BlogHomePage() {
  const { post, summaries } = await getLatestPost();

  return (
    <>
      <BlogHeader />
      {post ? (
        <PostView post={post} />
      ) : (
        <main data-md="">
          <h1>Thoughts</h1>
          <p>No posts have been published yet.</p>
        </main>
      )}
      <Interlude />
      <ArchiveNav posts={summaries} currentSlug={post?.slug} />
      <BlogFooter />
    </>
  );
}
