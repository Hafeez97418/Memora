import Link from "next/link";
import { cn } from "@/lib/utils";

interface MemoraBrandProps {
  compact?: boolean;
  className?: string;
  onNavigate?: () => void;
}

export function MemoraBrand({
  compact = false,
  className,
  onNavigate,
}: MemoraBrandProps) {
  return (
    <Link
      href="/dashboard"
      onClick={onNavigate}
      aria-label="Memora home"
      className={cn(
        "group inline-flex min-h-11 items-center gap-2.5 rounded-lg px-1.5 text-foreground transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/40",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="flex size-8 shrink-0 items-center justify-center rounded-md border border-border bg-accent text-accent-foreground transition-colors group-hover:border-primary/40"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 20 20"
          fill="none"
          xmlns="http://www.w3.org/2000/svg"
          className="size-[18px]"
        >
          <path
            d="M4.5 3.5H13.5C14.6046 3.5 15.5 4.39543 15.5 5.5V16.5H6C4.89543 16.5 4 15.6046 4 14.5V4C4 3.72386 4.22386 3.5 4.5 3.5Z"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
          <path
            d="M7 3.5V16.5"
            stroke="currentColor"
            strokeWidth="1.5"
          />
          <path
            d="M10 7.5H13"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
          <path
            d="M10 10.5H12.25"
            stroke="currentColor"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        </svg>
      </span>
      {!compact && (
        <span className="font-serif text-[21px] font-medium tracking-tight leading-none text-foreground">
          Memora
        </span>
      )}
    </Link>
  );
}
