import Image from "next/image";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import { ThemeToggle } from "./ThemeToggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 border-b border-line-subtle bg-canvas/85 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-input focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
        >
          <span className="relative flex h-10 w-10 items-center justify-center overflow-hidden rounded-input bg-white p-1 shadow-sm ring-1 ring-black/5">
            <Image
              src="/ryvv-logo.png"
              alt="RYVV"
              width={36}
              height={36}
              priority
              className="h-full w-full object-contain"
            />
          </span>
          <span className="flex flex-col leading-none">
            <span className="font-display text-lg font-extrabold tracking-tight text-ink-primary">
              {RYVV_BRAND.name}
            </span>
            <span className="text-[11px] font-medium text-ink-muted">
              {RYVV_BRAND.tagline}
            </span>
          </span>
        </Link>

        <nav aria-label="Primary" className="hidden items-center gap-7 md:flex">
          <a
            href="#ride"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Ride
          </a>
          <a
            href="#ecosystem"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Ecosystem
          </a>
          <a
            href="#drive"
            className="text-sm font-medium text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary"
          >
            Drive
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <ThemeToggle />
          <a
            href="#download"
            className="ryvv-cta-gradient inline-flex min-h-[44px] items-center gap-2 rounded-full px-5 text-sm font-semibold text-white shadow-sm transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary focus-visible:ring-offset-2 focus-visible:ring-offset-canvas"
          >
            <span>Get RYVV</span>
            <ArrowRight className="h-4 w-4" aria-hidden="true" />
          </a>
        </div>
      </div>
    </header>
  );
}
