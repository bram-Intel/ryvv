import Image from "next/image";
import { Users } from "lucide-react";

const SUPER_APP_STACK = [
  {
    name: "RYVV Go",
    eta: "Launch Tier",
    seats: "4",
    desc: "Standard city rides · Lagos first",
    price: "Launch Tier",
    badge: "PHASE 1",
    live: true,
    img: "/fleet/go.webp"
  },
  {
    name: "RYVV Comfort",
    eta: "Planned",
    seats: "4",
    desc: "Spacious AC sedans",
    price: "Planned",
    badge: "PLANNED",
    live: false,
    img: "/fleet/comfort.webp"
  },
  {
    name: "RYVV Executive",
    eta: "Planned",
    seats: "4",
    desc: "Business & airport rides",
    price: "Planned",
    badge: "PLANNED",
    live: false,
    img: "/fleet/executive.webp"
  },
  {
    name: "RYVV Delivery",
    eta: "Roadmap",
    seats: "Box",
    desc: "Fast urban courier bikes",
    price: "Coming Soon",
    badge: "PLANNED",
    live: false,
    img: "/fleet/delivery.webp"
  },
  {
    name: "RYVV Flights",
    eta: "Roadmap",
    seats: "Air",
    desc: "Domestic & global flight booking",
    price: "Coming Soon",
    badge: "PLANNED",
    live: false,
    img: "/fleet/flights.webp"
  },
  {
    name: "RYVV Logistics",
    eta: "Roadmap",
    seats: "Van",
    desc: "Cargo vans & business freight",
    price: "Coming Soon",
    badge: "PLANNED",
    live: false,
    img: "/fleet/logistics.webp"
  }
] as const;

/**
 * inDrive-inspired Kinetic Electric-Blue Geometric Cutout Band
 * paired with Bolt-inspired 3D Perspective Tilted Phone showcasing all 6 bespoke 3D icons.
 */
export function VelocityCutoutBand() {
  return (
    <section id="ecosystem" className="relative overflow-hidden bg-[#0B4FD9] text-white">
      {/* Kinetic Sculptural Top Cutout Wedges (breaks rigid rectangular grids!) */}
      <svg
        viewBox="0 0 1440 120"
        preserveAspectRatio="none"
        className="block h-14 w-full text-canvas sm:h-20 lg:h-24"
        aria-hidden="true"
      >
        <polygon points="0,0 1440,0 1440,28 1190,112 1040,16 690,94 520,18 220,104 0,32" fill="currentColor" />
      </svg>

      {/* Subtle diagonal light beam inside the electric-blue canvas */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage:
            "radial-gradient(640px 400px at 85% 20%, rgba(24, 160, 251, 0.55), transparent 68%), radial-gradient(520px 360px at 10% 80%, rgba(4, 8, 20, 0.45), transparent 72%)"
        }}
      />

      <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-6 sm:px-6 lg:pb-28 lg:pt-10">
        <div className="mx-auto max-w-2xl text-center">
          <p className="inline-flex rounded-full bg-white/15 px-3.5 py-1 text-xs font-semibold uppercase tracking-widest text-white backdrop-blur-sm">
            One App · Four Horizons
          </p>
          <h2 className="mt-4 font-display text-3xl font-extrabold tracking-tight text-white sm:text-5xl">
            More than just a ride.
          </h2>
          <p className="mt-3 text-sm leading-relaxed text-blue-100 sm:text-base">
            Launching first with RYVV Go (Standard) in Lagos — with Abuja, Comfort, Executive,
            Delivery, Flights, and Logistics planned on the same platform as we expand.
          </p>
        </div>

        {/* 3D Perspective-Tilted Phone Showcase (Flat crisp card on mobile; 3D perspective on desktop) */}
        <div className="ryvv-perspective-stage mx-auto mt-10 max-w-xl">
          <div className="ryvv-3d-phone rounded-[28px] border-[6px] border-[#040814] bg-[#F8FBFF] p-3.5 text-[#071430] shadow-[0_36px_80px_-20px_rgba(4,8,20,0.65)] sm:rounded-[36px] sm:border-[8px] sm:p-6">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-3 text-xs font-semibold text-slate-500">
              <span className="truncate">RYVV Super-App Fleet</span>
              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#0B4FD9]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#0B4FD9]">
                <span className="md:hidden">6 Services</span>
                <span className="hidden md:inline">Hover to explore</span>
              </span>
            </div>

            <div className="mt-2 divide-y divide-slate-200/80">
              {SUPER_APP_STACK.map((item) => (
                <div
                  key={item.name}
                  className="group flex items-center justify-between gap-2 py-2.5 transition-transform sm:gap-3 sm:py-3 md:hover:translate-x-1"
                >
                  <div className="flex min-w-0 items-center gap-2.5 sm:gap-3.5">
                    <div className="relative h-10 w-12 shrink-0 sm:h-12 sm:w-16">
                      <Image
                        src={item.img}
                        alt={item.name}
                        width={128}
                        height={96}
                        className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-110"
                      />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 sm:gap-2">
                        <p className="truncate font-display text-[13px] font-extrabold text-[#071430] sm:text-base">
                          {item.name}
                        </p>
                        <span
                          className={`shrink-0 whitespace-nowrap rounded-full px-2 py-0.5 text-[9px] font-bold sm:text-[10px] ${
                            item.live
                              ? "bg-emerald-500/15 text-emerald-700"
                              : "bg-slate-200/80 text-slate-600"
                          }`}
                        >
                          {item.badge}
                        </span>
                      </div>
                      <p className="mt-0.5 flex items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-500 sm:text-xs">
                        <span>{item.eta}</span>
                        <span>·</span>
                        <span className="inline-flex items-center gap-0.5">
                          <Users className="h-3 w-3" aria-hidden="true" />
                          {item.seats}
                        </span>
                        <span className="hidden sm:inline">· {item.desc}</span>
                      </p>
                    </div>
                  </div>

                  <span
                    className={`shrink-0 whitespace-nowrap font-display text-xs font-extrabold tabular-nums sm:text-base ${
                      item.live ? "text-[#071430]" : "text-slate-400"
                    }`}
                  >
                    {item.price}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Sculptural Diagonal Wedge returning cleanly into Canvas */}
      <svg
        viewBox="0 0 1440 90"
        preserveAspectRatio="none"
        className="block h-10 w-full text-canvas sm:h-16"
        aria-hidden="true"
      >
        <polygon points="0,90 1440,90 1440,12 960,82 440,18 0,72" fill="currentColor" />
      </svg>
    </section>
  );
}
