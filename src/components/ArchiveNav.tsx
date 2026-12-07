import Link from "next/link";
import type { PostSummary } from "@/lib/types";

interface ArchiveNavProps {
  posts: PostSummary[];
  currentSlug?: string;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function ordinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

interface MonthGroup {
  key: string;
  year: number;
  monthIndex: number;
  monthName: string;
  showYear: boolean;
  items: Array<PostSummary & { dayLabel: string; isoDate: string }>;
}

function groupPostsByYearAndMonth(posts: PostSummary[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  const byKey = new Map<string, MonthGroup>();
  let lastYear: number | null = null;

  for (const post of posts) {
    const parsed = new Date(post.date);
    const d = Number.isNaN(parsed.getTime()) ? new Date(0) : parsed;
    const year = d.getUTCFullYear();
    const monthIndex = d.getUTCMonth();
    const day = d.getUTCDate();
    const key = `${year}-${String(monthIndex + 1).padStart(2, "0")}`;

    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        year,
        monthIndex,
        monthName: MONTH_NAMES[monthIndex] ?? "",
        showYear: year !== lastYear,
        items: [],
      };
      lastYear = year;
      byKey.set(key, group);
      groups.push(group);
    }

    group.items.push({
      ...post,
      dayLabel: ordinalDay(day),
      isoDate: d.toISOString().slice(0, 10),
    });
  }

  return groups;
}

export default function ArchiveNav({ posts, currentSlug }: ArchiveNavProps) {
  if (posts.length === 0) {
    return (
      <nav id="archive" aria-label="Archive">
        <h2>Thoughts</h2>
        <p style={{ textAlign: "center", color: "var(--text-lighter)" }}>
          No thoughts published yet.
        </p>
      </nav>
    );
  }

  const latestDate = new Date(posts[0].date);
  const headerMonth = MONTH_NAMES[latestDate.getUTCMonth()] ?? "Recent";
  const groups = groupPostsByYearAndMonth(posts);

  return (
    <nav id="archive" aria-label="Thoughts Archive">
      <h2>{headerMonth}&rsquo;s Thoughts</h2>

      {groups.map((group) => (
        <section key={group.key}>
          <h3 className="archive-month-header">
            {group.showYear ? (
              <span className="year">{group.year}</span>
            ) : (
              <span className="year" aria-hidden="true" />
            )}
            <span className="month">{group.monthName}</span>
          </h3>

          <div className="archive-list">
            {group.items.map((item) => {
              const isCurrent = currentSlug === item.slug;
              return (
                <Link
                  key={item.slug}
                  href={`/${item.slug}`}
                  prefetch={false}
                  className="archive-item"
                  aria-current={isCurrent ? "page" : undefined}
                >
                  <p className="archive-title">{item.title}</p>
                  <hr className="archive-leader" />
                  <time className="archive-day" dateTime={item.isoDate}>
                    {item.dayLabel}
                  </time>
                </Link>
              );
            })}
          </div>
        </section>
      ))}
    </nav>
  );
}
