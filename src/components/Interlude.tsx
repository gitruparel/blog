import Link from "next/link";
import SubscribeForm from "./SubscribeForm";

export default function Interlude() {
  return (
    <aside id="subscribe" className="interlude">
      <h2>What should you do next?</h2>
      <p>
        If you want to reply to this post,{" "}
        <a href="mailto:swayam.ruparel@gmail.com">send me an email</a>. You can
        also <Link href="/feed/rss">subscribe via RSS</Link> or get new posts in
        your inbox:
      </p>
      <SubscribeForm />
    </aside>
  );
}
