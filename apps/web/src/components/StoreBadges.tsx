import Link from "next/link";
import { ArrowRight, Building2, Car, Smartphone } from "lucide-react";

/**
 * Early-access registration actions (replaces store download links until iOS & Android apps are published).
 */
export function StoreBadges({ className = "" }: { className?: string }) {
  return (
    <div className={`space-y-4 ${className}`}>
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/early-access?role=rider"
          className="ryvv-cta-gradient inline-flex min-h-[48px] items-center gap-2 rounded-full px-6 text-sm font-semibold text-white shadow-lg shadow-brand-primary/30 transition-transform active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A0FB]"
        >
          <span>Join Rider Early Access</span>
          <ArrowRight className="h-4 w-4" aria-hidden="true" />
        </Link>

        <Link
          href="/early-access?role=driver"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/25 bg-white/10 px-5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:border-[#18A0FB] hover:bg-white/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A0FB]"
        >
          <Car className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <span>Register as Driver</span>
        </Link>

        <Link
          href="/early-access?role=fleet"
          className="inline-flex min-h-[48px] items-center gap-2 rounded-full border border-white/20 bg-transparent px-5 text-sm font-semibold text-slate-200 transition-colors hover:border-white/40 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#18A0FB]"
        >
          <Building2 className="h-4 w-4 text-[#38BDF8]" aria-hidden="true" />
          <span>Register a Fleet</span>
        </Link>
      </div>

      <p className="inline-flex items-center gap-2 text-xs text-slate-400">
        <Smartphone className="h-3.5 w-3.5 shrink-0 text-[#38BDF8]" aria-hidden="true" />
        <span>
          iOS &amp; Android apps launching soon on the App Store and Google Play — register now for
          Lagos launch invites.
        </span>
      </p>
    </div>
  );
}
