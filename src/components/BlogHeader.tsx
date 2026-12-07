import Image from "next/image";
import Link from "next/link";

interface BlogHeaderProps {
  fromSubpage?: boolean;
}

export default function BlogHeader({ fromSubpage = false }: BlogHeaderProps) {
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

      <nav className="blog-topbar-nav" aria-label="Blog navigation">
        {fromSubpage ? (
          <>
            <Link href="/#archive" className="blog-thoughts-link">
              Thoughts
            </Link>
            <Link href="/#subscribe" className="blog-subscribe-link">
              Subscribe
            </Link>
          </>
        ) : (
          <>
            <a href="#archive" className="blog-thoughts-link">
              Thoughts
            </a>
            <a href="#subscribe" className="blog-subscribe-link">
              Subscribe
            </a>
          </>
        )}
      </nav>
    </header>
  );
}
