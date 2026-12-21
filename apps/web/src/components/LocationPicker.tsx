"use client";

import { useEffect, useRef, useState } from "react";
import { Check, ChevronDown, MapPin } from "lucide-react";

export interface LandmarkOption {
  label: string;
  area: string;
  lat: number;
  lng: number;
}

interface LocationPickerProps {
  id: string;
  tag: "PICKUP" | "DROPOFF";
  valueIndex: number;
  options: readonly LandmarkOption[];
  onChange: (index: number) => void;
}

/**
 * Bespoke RYVV Landmark Picker Popover (replaces native OS <select> completely).
 * Smooth Light & Dark surface tokens, keyboard Escape support, WCAG AA touch targets.
 */
export function LocationPicker({
  id,
  tag,
  valueIndex,
  options,
  onChange
}: LocationPickerProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const selected = options[valueIndex] ?? options[0]!;

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleKey);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative">
      <button
        id={id}
        type="button"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className={`flex min-h-[54px] w-full items-center justify-between gap-3 rounded-input px-3.5 py-2 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
          open ? "bg-tint/70" : "hover:bg-surface/80"
        }`}
      >
        <div className="flex min-w-0 items-center gap-3">
          {tag === "PICKUP" ? (
            <span
              aria-hidden="true"
              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full border-[3px] border-brand-primary bg-canvas"
            />
          ) : (
            <span
              aria-hidden="true"
              className="flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[4px] bg-gradient-to-br from-[#0B4FD9] to-[#18A0FB]"
            />
          )}

          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-ink-muted">
              {tag === "PICKUP" ? "Pickup point" : "Destination"}
            </p>
            <p className="truncate text-sm font-semibold text-ink-primary">{selected.label}</p>
          </div>
        </div>

        <ChevronDown
          className={`h-4 w-4 shrink-0 text-ink-muted transition-transform duration-200 ${
            open ? "rotate-180 text-ink-accent" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <ul
          role="listbox"
          aria-labelledby={id}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-50 overflow-hidden rounded-card border border-line-strong bg-elevated p-1.5 shadow-2xl shadow-brand-primary/15"
        >
          {options.map((opt, idx) => {
            const isSelected = idx === valueIndex;
            return (
              <li key={opt.label} role="option" aria-selected={isSelected}>
                <button
                  type="button"
                  onClick={() => {
                    onChange(idx);
                    setOpen(false);
                  }}
                  className={`flex min-h-[44px] w-full items-center justify-between gap-2 rounded-input px-3 py-2 text-left transition-colors ${
                    isSelected
                      ? "bg-tint text-ink-accent"
                      : "text-ink-primary hover:bg-surface"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <MapPin
                      className={`h-4 w-4 shrink-0 ${
                        isSelected ? "text-brand-primary" : "text-ink-muted"
                      }`}
                      aria-hidden="true"
                    />
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{opt.label}</span>
                      <span className="block text-[11px] text-ink-muted">{opt.area}</span>
                    </span>
                  </span>
                  {isSelected && (
                    <Check className="h-4 w-4 shrink-0 text-brand-primary" aria-hidden="true" />
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
