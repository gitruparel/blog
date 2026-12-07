import Link from "next/link";
import BlogFooter from "@/components/BlogFooter";
import BlogHeader from "@/components/BlogHeader";

export default function NotFound() {
  return (
    <>
      <BlogHeader fromSubpage />
      <main data-md="">
        <h1>Page not found</h1>
        <p>
          This page is gone, or the link has moved. You can{" "}
          <Link href="/">read the latest thought</Link> or browse the{" "}
          <Link href="/#archive">archive</Link>.
        </p>
      </main>
      <BlogFooter />
    </>
  );
}
