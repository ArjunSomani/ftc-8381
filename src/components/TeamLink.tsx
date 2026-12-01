import Link from "next/link";
import { TEAM_NUMBER } from "@/lib/constants";

/**
 * A team number that links to its /team/[n] drill-down. Highlights team 8381.
 * Must never be rendered inside another anchor (no nested links).
 */
export default function TeamLink({
  team,
  name,
  className = "",
  bold = false,
}: {
  team: number;
  name?: string | null;
  className?: string;
  bold?: boolean;
}) {
  const isUs = team === TEAM_NUMBER;
  return (
    <Link
      href={`/team/${team}`}
      className={`tnum underline-offset-2 hover:underline ${
        isUs ? "font-bold text-[var(--accent)]" : bold ? "font-semibold" : ""
      } ${className}`}
    >
      {team}
      {name ? <span className="ml-1.5 font-normal text-[var(--text-faint)]">{name}</span> : null}
    </Link>
  );
}
