import Link from "next/link";
import type { RenderedBlogPost } from "@/lib/types";

interface PostViewProps {
  post: RenderedBlogPost;
}

export default function PostView({ post }: PostViewProps) {
  return (
    <main data-md="">
      <h1>
        <Link href="/">{post.title}</Link>
      </h1>
      <div dangerouslySetInnerHTML={{ __html: post.html }} />
    </main>
  );
}
