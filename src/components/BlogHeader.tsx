import Image from "next/image";
import Link from "next/link";

export default function BlogHeader() {
  return (
    <header className="blog-topbar">
      <Link href="/" className="blog-logo-link" aria-label="Latest post">
        <Image
          src="/blog/logo.png"
          alt="Swayam Ruparel"
          width={403}
          height={433}
          priority
          className="blog-logo-img"
        />
      </Link>

      <a href="#archive" className="blog-thoughts-link">
        Thoughts
      </a>
    </header>
  );
}
