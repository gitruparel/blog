import Link from "next/link";

export default function BlogFooter() {
  return (
    <footer className="blog-footer">
      <a href="https://swayamruparel.com/">Home</a>
      <a href="https://swayamruparel.com/about">About</a>
      <a href="https://swayamruparel.com/now">Now</a>
      <Link href="/feed/rss">RSS</Link>
    </footer>
  );
}
