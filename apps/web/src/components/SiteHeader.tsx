import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import { ThemeToggle } from "./ThemeToggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-subtle bg-canvas/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link
          href="/"
          className="flex min-w-0 items-center gap-2.5 rounded-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <span className="relative flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-input bg-white p-1 shadow-sm ring-1 ring-black/5 sm:h-10 sm:w-10">
            <Image
              src="/ryvv-logo.png"
              alt="RYVV"
              width={36}
              height={36}
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <span className="flex min-w-0 flex-col leading-none">
            <span className="font-display text-base font-extrabold tracking-tight text-ink-primary sm:text-lg">
              {RYVV_BRAND.name}
            </span>
            <span className="hidden truncate text-[11px] font-medium text-ink-muted sm:block">
              {RYVV_BRAND.tagline}
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          <Link
            href="/#ride"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Ride
          </Link>
          <Link
            href="/#ecosystem"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Roadmap
          </Link>
          <Link
            href="/early-access?role=driver"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Drive
          </Link>
          <Link
            href="/early-access?role=fleet"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Fleet
          </Link>
        </nav>

        <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
          <ThemeToggle />
          <Link
            href="/early-access"
            className="ryvv-cta-gradient inline-flex min-h-[42px] items-center gap-1.5 whitespace-nowrap rounded-full px-4 text-xs font-semibold text-white shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas sm:min-h-[44px] sm:gap-2 sm:px-5 sm:text-sm"
          >
            <span>Early Access</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </header>
  );
}
