"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  CheckCircle2,
  Download,
  Landmark,
  LogOut,
  MapPin,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Users,
  X
} from "lucide-react";
import {
  formatCommissionPercent,
  formatNgnFromKobo,
  resolveEffectiveCommissionBps,
  type DriverStatus,
  type PricingMode
} from "@ryvv/shared";
import { RYVV_BRAND } from "@ryvv/ui-tokens";
import {
  downloadDriverRegistryCsv,
  fetchDrivers,
  fetchFinanceSummary,
  fetchHealth,
  fetchZones,
  runExpiredDocSweep,
  toggleZonePricingMode,
  updateCategoryCommission,
  updateDriverLoyaltyCommission,
  updateDriverStatus,
  updateZoneBookingFee,
  type AdminDriverRow,
  type AdminSession,
  type AdminVehicleCategory,
  type AdminZone,
  type FinanceSummary,
  type SystemHealth
} from "@/lib/admin-api";
import { ThemeToggle } from "./ThemeToggle";

type NavTab = "overview" | "zones" | "drivers";

interface PendingConfirmation {
  title: string;
  description: string;
  changes: Array<{ label: string; before: string; after: string }>;
  impactNotice: string;
  confirmLabel: string;
  tone: "primary" | "danger";
  requireReason?: boolean;
  reasonPlaceholder?: string;
  onConfirm: (reason: string) => Promise<void>;
}

const STATUS_BADGE_STYLES: Record<DriverStatus, string> = {
  APPROVED: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
  UNDER_REVIEW: "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
  PENDING_KYC: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  DOCS_EXPIRED: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  SUSPENDED: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  REJECTED: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30"
};

export function OpsDashboard({
  session,
  onLogout
}: {
  session: AdminSession;
  onLogout: () => void;
}) {
  const [tab, setTab] = useState<NavTab>("overview");
  const [health, setHealth] = useState<SystemHealth | null>(null);
  const [finance, setFinance] = useState<FinanceSummary | null>(null);
  const [zones, setZones] = useState<AdminZone[]>([]);
  const [drivers, setDrivers] = useState<AdminDriverRow[]>([]);
  const [driverFilter, setDriverFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [confirmReason, setConfirmReason] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [editingCat, setEditingCat] = useState<{
    zoneId: string;
    category: AdminVehicleCategory;
    standardPct: string;
    promoPct: string;
    promoLabel: string;
    promoEndsDate: string;
  } | null>(null);

  const showToast = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4000);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, f, z, d] = await Promise.all([
        fetchHealth().catch(() => null),
        fetchFinanceSummary(session.accessToken),
        fetchZones(),
        fetchDrivers(session.accessToken, { status: driverFilter })
      ]);
      setHealth(h);
      setFinance(f);
      setZones(z.zones);
      setDrivers(d.drivers);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [session.accessToken, driverFilter, showToast]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const requestConfirmation = (config: PendingConfirmation) => {
    setConfirmReason("");
    setPendingConfirm(config);
  };

  const executeConfirmation = async () => {
    if (!pendingConfirm) return;
    const trimmedReason = confirmReason.trim();
    if (pendingConfirm.requireReason && trimmedReason.length < 3) {
      showToast("err", "Please enter a brief audit reason (at least 3 characters) to proceed.");
      return;
    }
    setConfirmBusy(true);
    try {
      await pendingConfirm.onConfirm(trimmedReason);
      setPendingConfirm(null);
      setConfirmReason("");
    } finally {
      setConfirmBusy(false);
    }
  };

  const handlePricingToggle = (zone: AdminZone, nextMode: PricingMode) => {
    if (zone.pricingMode === nextMode) return;
    const labelFor = (m: PricingMode) =>
      m === "BIDDING" ? "inDrive Bidding" : m === "FIXED" ? "Fixed Fare" : "Hybrid";

    requestConfirmation({
      title: `Switch ${zone.name} pricing model?`,
      description:
        "Changing a city's pricing model immediately affects how riders request rides and how drivers receive offers.",
      changes: [
        {
          label: "Pricing Mode",
          before: labelFor(zone.pricingMode),
          after: labelFor(nextMode)
        }
      ],
      impactNotice:
        "Applies live to all new ride requests immediately. Active and completed trips are unaffected. Logged permanently to audit_logs.",
      confirmLabel: `Confirm Switch to ${labelFor(nextMode)}`,
      tone: "primary",
      reasonPlaceholder: "Optional reason (e.g., Founder approved launch mode)",
      onConfirm: async (reason) => {
        setBusyKey(`zone:${zone.id}`);
        try {
          await toggleZonePricingMode(session.accessToken, zone.id, nextMode, reason || undefined);
          setZones((prev) =>
            prev.map((z) => (z.id === zone.id ? { ...z, pricingMode: nextMode } : z))
          );
          showToast("ok", `${zone.name} switched live to ${nextMode} mode (audit logged).`);
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const openCommissionEditor = (zoneId: string, cat: AdminVehicleCategory) => {
    setEditingCat({
      zoneId,
      category: cat,
      standardPct: (cat.commissionBps / 100).toString(),
      promoPct:
        cat.promoCommissionBps != null ? (cat.promoCommissionBps / 100).toString() : "",
      promoLabel: cat.promoLabel ?? "",
      promoEndsDate: cat.promoEndsAt ? cat.promoEndsAt.slice(0, 10) : ""
    });
  };

  const handleSaveCommission = () => {
    if (!editingCat) return;
    const stdNum = Number(editingCat.standardPct);
    if (!Number.isFinite(stdNum) || stdNum < 0 || stdNum > 50) {
      showToast("err", "Standard commission must be between 0% and 50%.");
      return;
    }

    const promoTrim = editingCat.promoPct.trim();
    let promoBps: number | null = null;
    if (promoTrim.length > 0) {
      const promoNum = Number(promoTrim);
      if (!Number.isFinite(promoNum) || promoNum < 0 || promoNum > 50) {
        showToast("err", "Promotional commission must be between 0% and 50% (or leave blank).");
        return;
      }
      promoBps = Math.round(promoNum * 100);
    }

    const stdBps = Math.round(stdNum * 100);
    const nextPromoLabel =
      promoBps !== null ? editingCat.promoLabel.trim() || "Promotional Rate" : null;
    const promoEndsAtIso =
      promoBps !== null && editingCat.promoEndsDate.trim()
        ? `${editingCat.promoEndsDate.trim()}T23:59:59.000Z`
        : null;
    const snapshot = editingCat;

    requestConfirmation({
      title: `Approve ${snapshot.category.name} commission change?`,
      description:
        "Review the before-and-after commission schedule carefully. Confirm only when authorized for live dispatch.",
      changes: [
        {
          label: "Standard Rate",
          before: formatCommissionPercent(snapshot.category.commissionBps),
          after: formatCommissionPercent(stdBps)
        },
        {
          label: "Promotional Rate",
          before:
            snapshot.category.promoCommissionBps != null
              ? `${formatCommissionPercent(snapshot.category.promoCommissionBps)} (${snapshot.category.promoLabel ?? "Promo"})`
              : "None",
          after:
            promoBps !== null
              ? `${formatCommissionPercent(promoBps)} (${nextPromoLabel}${snapshot.promoEndsDate ? ` · ends ${snapshot.promoEndsDate}` : ""})`
              : "None"
        }
      ],
      impactNotice:
        "Applies to new rides only — completed and in-progress trips retain their locked commission snapshot. Logged permanently to audit_logs.",
      confirmLabel: "Confirm & Publish Commission Rate",
      tone: "primary",
      reasonPlaceholder: "Audit note (e.g., Founder approved 5% 30-day Lagos launch promo)",
      onConfirm: async (reason) => {
        setBusyKey(`comm:${snapshot.category.id}`);
        try {
          const res = await updateCategoryCommission(
            session.accessToken,
            snapshot.zoneId,
            snapshot.category.id,
            {
              commissionBps: stdBps,
              promoCommissionBps: promoBps,
              promoLabel: nextPromoLabel,
              promoEndsAtIso,
              reason: reason || undefined
            }
          );
          setZones((prev) =>
            prev.map((z) =>
              z.id === snapshot.zoneId
                ? {
                    ...z,
                    categories: z.categories.map((c) =>
                      c.id === snapshot.category.id ? { ...c, ...res.category } : c
                    )
                  }
                : z
            )
          );
          setEditingCat(null);
          showToast(
            "ok",
            `${snapshot.category.name} commission updated & audit-logged. Applies to new rides only.`
          );
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleToggleLoyaltyRate = (drv: AdminDriverRow) => {
    const isClearing = drv.loyaltyCommissionBps != null;
    const nextBps = isClearing ? null : 750;
    const driverName = drv.fullName ?? drv.email ?? "this driver";

    requestConfirmation({
      title: isClearing
        ? `Remove loyalty rate for ${driverName}?`
        : `Grant 7.5% loyalty rate to ${driverName}?`,
      description: isClearing
        ? "This driver will return to the standard or active promotional category commission on future rides."
        : "Top-performing driver loyalty reduces this driver's commission to 7.5% on all new rides (whenever lower than the category rate).",
      changes: [
        {
          label: "Driver Loyalty Rate",
          before:
            drv.loyaltyCommissionBps != null
              ? formatCommissionPercent(drv.loyaltyCommissionBps)
              : "None (Category rate)",
          after: nextBps !== null ? "7.5% (Top-Rated Loyalty)" : "None (Category rate)"
        }
      ],
      impactNotice:
        "Applies to future trips only. Previously completed trips are unaffected. Logged to audit_logs.",
      confirmLabel: isClearing ? "Remove Loyalty Rate" : "Confirm 7.5% Loyalty Rate",
      tone: "primary",
      reasonPlaceholder: "Optional reason (e.g., 4.9+ rating & 100+ completed trips)",
      onConfirm: async (reason) => {
        setBusyKey(`loy:${drv.driverId}`);
        try {
          await updateDriverLoyaltyCommission(session.accessToken, drv.driverId, {
            loyaltyCommissionBps: nextBps,
            loyaltyLabel: nextBps !== null ? "Top-Rated Driver Loyalty (7.5%)" : null,
            reason: reason || undefined
          });
          showToast(
            "ok",
            nextBps !== null
              ? `Loyalty rate (7.5%) enabled for ${driverName} (audit logged).`
              : `Loyalty override cleared for ${driverName} (audit logged).`
          );
          await loadAll();
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleBookingFeeUpdate = (zone: AdminZone, feeKobo: number) => {
    const currentFee = zone.digitalBookingFeeKobo ?? 15_000;
    if (currentFee === feeKobo) return;

    requestConfirmation({
      title: `Change ${zone.name} digital booking fee?`,
      description:
        "This transparent fee is charged to riders on Paystack digital rides to cover payment processing and is never deducted from driver earnings.",
      changes: [
        {
          label: "Digital Booking Fee",
          before: currentFee === 0 ? "₦0 (Waived)" : formatNgnFromKobo(currentFee),
          after: feeKobo === 0 ? "₦0 (Waived)" : formatNgnFromKobo(feeKobo)
        }
      ],
      impactNotice:
        "Applies immediately to new Paystack digital ride bookings. Cash rides remain ₦0 fee. Logged to audit_logs.",
      confirmLabel: `Confirm ${feeKobo === 0 ? "₦0 (Waived)" : formatNgnFromKobo(feeKobo)} Fee`,
      tone: "primary",
      reasonPlaceholder: "Optional reason (e.g., Margin calibration for Paystack checkout)",
      onConfirm: async (reason) => {
        setBusyKey(`fee:${zone.id}`);
        try {
          await updateZoneBookingFee(session.accessToken, zone.id, feeKobo, reason || undefined);
          setZones((prev) =>
            prev.map((z) => (z.id === zone.id ? { ...z, digitalBookingFeeKobo: feeKobo } : z))
          );
          showToast(
            "ok",
            `${zone.name} digital booking fee updated to ${formatNgnFromKobo(feeKobo)} (audit logged).`
          );
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleDriverDecision = (drv: AdminDriverRow, nextStatus: DriverStatus) => {
    const isSuspend = nextStatus === "SUSPENDED";
    const driverName = drv.fullName ?? drv.email ?? "this driver";

    requestConfirmation({
      title: isSuspend ? `Suspend ${driverName}?` : `Approve ${driverName} for dispatch?`,
      description: isSuspend
        ? "Suspending this driver immediately removes them from live Redis dispatch and blocks them from going online."
        : "Approving this driver verifies all mandatory Lagos KYC documents are approved and allows them to accept live rides.",
      changes: [
        {
          label: "Driver Status",
          before: drv.status,
          after: nextStatus
        }
      ],
      impactNotice: isSuspend
        ? "Takes effect immediately and logs a permanent suspension audit record."
        : "Driver will be eligible to go online once approved. Logged permanently to audit_logs.",
      confirmLabel: isSuspend ? "Confirm Driver Suspension" : "Confirm Driver Approval",
      tone: isSuspend ? "danger" : "primary",
      requireReason: isSuspend,
      reasonPlaceholder: isSuspend
        ? "Required suspension reason (e.g., Expired LASDRI or safety review)"
        : "Optional approval note",
      onConfirm: async (reason) => {
        setBusyKey(`drv:${drv.driverId}`);
        try {
          await updateDriverStatus(
            session.accessToken,
            drv.driverId,
            nextStatus,
            reason || (isSuspend ? "Suspended by Operations" : undefined)
          );
          showToast("ok", `Driver status updated to ${nextStatus} (audit logged).`);
          await loadAll();
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleSweepExpired = () => {
    requestConfirmation({
      title: "Run expired KYC document compliance sweep?",
      description:
        "This scans all approved drivers for expired permits (LASDRI, Driver's License, Hackney Permit, Roadworthiness, Insurance) and automatically moves non-compliant drivers to DOCS_EXPIRED and offline.",
      changes: [
        {
          label: "Compliance Action",
          before: "Scheduled check",
          after: "Immediate sweep & auto-suspension of expired permits"
        }
      ],
      impactNotice:
        "Drivers with expired documents are immediately removed from active dispatch until renewed documents are approved.",
      confirmLabel: "Run Compliance Sweep Now",
      tone: "danger",
      onConfirm: async () => {
        setBusyKey("sweep");
        try {
          const res = await runExpiredDocSweep(session.accessToken);
          showToast(
            "ok",
            `Sweep complete: ${res.expiredDocumentsCount} expired docs, ${res.suspendedDriverIds.length} drivers auto-suspended, ${res.expiringSoonCount} expiring within 14d.`
          );
          await loadAll();
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleExportCsv = async (zoneId?: string) => {
    setBusyKey("export");
    try {
      await downloadDriverRegistryCsv(session.accessToken, zoneId);
      showToast("ok", "Regulatory driver registry CSV downloaded (audit logged).");
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const zoneNameById = new Map(zones.map((z) => [z.id, z.name]));

  return (
    <div className="flex min-h-screen flex-col bg-canvas text-ink-primary lg:flex-row">
      {/* Left Sidebar (Desktop) */}
      <aside className="flex flex-col justify-between border-b border-line-subtle bg-surface lg:sticky lg:top-0 lg:h-screen lg:w-64 lg:shrink-0 lg:border-b-0 lg:border-r">
        <div>
          <div className="flex h-16 items-center justify-between px-5 lg:border-b lg:border-line-subtle">
            <div className="flex items-center gap-2.5">
              <span className="flex h-9 w-9 items-center justify-center rounded-input bg-white p-1 shadow-sm ring-1 ring-black/5">
                <Image
                  src="/ryvv-logo.png"
                  alt="RYVV"
                  width={32}
                  height={32}
                  className="h-full w-full object-contain"
                />
              </span>
              <div className="leading-none">
                <p className="font-display text-base font-extrabold text-ink-primary">
                  {RYVV_BRAND.name}
                </p>
                <p className="mt-0.5 text-[11px] font-semibold text-ink-accent">Command Ops</p>
              </div>
            </div>
            <div className="lg:hidden">
              <ThemeToggle />
            </div>
          </div>

          <nav
            aria-label="Operations navigation"
            className="flex gap-1 overflow-x-auto p-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden lg:flex-col"
          >
            {(
              [
                { id: "overview", label: "Overview & Ledger", icon: Landmark },
                { id: "zones", label: "Zones & Pricing", icon: SlidersHorizontal },
                { id: "drivers", label: "Driver KYC & Compliance", icon: Users }
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-[44px] shrink-0 items-center gap-2.5 whitespace-nowrap rounded-input px-3.5 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary ${
                    active
                      ? "bg-tint text-ink-accent"
                      : "text-ink-secondary hover:bg-canvas hover:text-ink-primary"
                  }`}
                >
                  <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden border-t border-line-subtle p-4 lg:block">
          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-ink-primary">
                {session.user.fullName ?? session.user.email ?? "Admin"}
              </p>
              <p className="text-[11px] font-semibold text-ink-accent">{session.user.role}</p>
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="inline-flex h-9 w-9 items-center justify-center rounded-input border border-line-subtle text-ink-secondary hover:border-red-500/40 hover:text-red-600"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex min-h-16 items-center justify-between gap-3 border-b border-line-subtle bg-surface/80 px-4 py-2.5 backdrop-blur sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="font-display text-base font-extrabold leading-tight text-ink-primary sm:text-lg">
              {tab === "overview" && "Financial Ledger & System Health"}
              {tab === "zones" && "Service Zones & Dual Pricing Engine"}
              {tab === "drivers" && "Driver KYC Queue & Regulatory Compliance"}
            </h1>
            {health && (
              <span
                className={`hidden items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold sm:inline-flex ${
                  health.status === "ok"
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
                }`}
              >
                <Activity className="h-3 w-3" aria-hidden="true" />
                PostGIS &amp; Redis {health.status === "ok" ? "Healthy" : "Degraded"}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              aria-label="Refresh dashboard data"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-input border border-line-subtle bg-canvas px-3 text-xs font-semibold text-ink-secondary transition-colors hover:border-line-strong hover:text-ink-primary"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
              <span className="hidden sm:inline">Refresh</span>
            </button>
            <div className="hidden lg:block">
              <ThemeToggle />
            </div>
            <button
              type="button"
              onClick={onLogout}
              aria-label="Sign out"
              className="inline-flex h-10 w-10 items-center justify-center rounded-input border border-line-subtle text-ink-secondary lg:hidden"
            >
              <LogOut className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </header>

        {toast && (
          <div className="mx-4 mt-4 sm:mx-6">
            <div
              role="status"
              className={`rounded-card border px-4 py-3 text-sm font-medium ${
                toast.kind === "ok"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200"
                  : "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300"
              }`}
            >
              {toast.text}
            </div>
          </div>
        )}

        <main className="mx-auto w-full max-w-6xl flex-1 p-4 sm:p-6">
          {/* TAB 1: OVERVIEW & DOUBLE-ENTRY RECONCILIATION */}
          {tab === "overview" && (
            <div className="space-y-6">
              {/* Zero-Sum Accounting Proof Banner */}
              <div className="flex flex-wrap items-center justify-between gap-4 rounded-container border border-line-brand bg-surface p-5">
                <div className="flex items-start gap-3.5 sm:items-center">
                  <span
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-input ${
                      finance?.invariantBalanced
                        ? "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400"
                        : "bg-red-500/15 text-red-600 dark:text-red-400"
                    }`}
                  >
                    {finance?.invariantBalanced ? (
                      <CheckCircle2 className="h-6 w-6" aria-hidden="true" />
                    ) : (
                      <ShieldAlert className="h-6 w-6" aria-hidden="true" />
                    )}
                  </span>
                  <div>
                    <p className="font-display text-base font-extrabold text-ink-primary">
                      Double-Entry Ledger Conservation:{" "}
                      <span className="text-emerald-600 dark:text-emerald-400">
                        {finance?.invariantBalanced ? "Balanced (Σ = ₦0 Drift)" : "Check Required"}
                      </span>
                    </p>
                    <p className="text-xs text-ink-muted">
                      Tracking {finance?.totalAccounts ?? 0} integer-kobo accounts across riders,
                      drivers, escrow, revenue, and Lagos state levies.
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setTab("zones")}
                  className="ryvv-cta-gradient inline-flex min-h-[42px] items-center rounded-full px-5 text-xs font-semibold text-white shadow-sm"
                >
                  Manage Lagos &amp; Abuja Pricing
                </button>
              </div>

              {/* 4 Financial KPI Cards */}
              <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                {[
                  {
                    label: "Platform Commission Revenue",
                    value: formatNgnFromKobo(finance?.platformRevenueKobo ?? 0),
                    sub: "Admin-configurable per category"
                  },
                  {
                    label: "Lagos Road Levy Payable",
                    value: formatNgnFromKobo(finance?.stateLevyPayableKobo ?? 0),
                    sub: "₦20 flat per completed Lagos trip"
                  },
                  {
                    label: "Trip Escrow Holding",
                    value: formatNgnFromKobo(finance?.tripEscrowHeldKobo ?? 0),
                    sub: "Reconciled double-entry pool"
                  },
                  {
                    label: "Paystack Clearing Inflow",
                    value: formatNgnFromKobo(Math.abs(finance?.paystackClearingKobo ?? 0)),
                    sub: "Verified webhook settlements"
                  }
                ].map((kpi) => (
                  <div
                    key={kpi.label}
                    className="rounded-card border border-line-subtle bg-surface p-5"
                  >
                    <p className="text-xs font-semibold text-ink-muted">{kpi.label}</p>
                    <p className="mt-2 font-display text-2xl font-extrabold tabular-nums text-ink-primary">
                      {kpi.value}
                    </p>
                    <p className="mt-1 text-[11px] text-ink-muted">{kpi.sub}</p>
                  </div>
                ))}
              </div>

              {/* Quick Live Zone Modes Snapshot */}
              <div className="rounded-container border border-line-subtle bg-surface p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-ink-primary">
                    Active Operating Cities
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("zones")}
                    className="text-xs font-semibold text-ink-accent hover:underline"
                  >
                    Toggle pricing modes →
                  </button>
                </div>

                <div className="mt-4 grid gap-4 md:grid-cols-2">
                  {zones.map((zone) => (
                    <div
                      key={zone.id}
                      className="flex items-center justify-between rounded-card border border-line-subtle bg-canvas p-4"
                    >
                      <div className="flex items-center gap-3">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-input bg-tint text-ink-accent">
                          <MapPin className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <div>
                          <p className="font-display text-sm font-bold text-ink-primary">
                            {zone.name}
                          </p>
                          <p className="text-xs text-ink-muted">
                            {zone.requiredKycDocs.length} KYC docs · State levy{" "}
                            {formatNgnFromKobo(zone.stateLevyKobo)}
                          </p>
                        </div>
                      </div>
                      <span className="rounded-full bg-brand-primary px-3 py-1 text-xs font-bold text-white">
                        {zone.pricingMode}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: SERVICE ZONES & LIVE DUAL-MODE PRICING TOGGLE */}
          {tab === "zones" && (
            <div className="space-y-6">
              {zones.map((zone) => {
                const isBusy = busyKey === `zone:${zone.id}`;
                return (
                  <section
                    key={zone.id}
                    className="rounded-container border border-line-subtle bg-surface p-5 sm:p-6"
                  >
                    <div className="flex flex-col justify-between gap-4 border-b border-line-subtle pb-5 sm:flex-row sm:items-center">
                      <div>
                        <div className="flex items-center gap-2">
                          <h2 className="font-display text-xl font-extrabold text-ink-primary">
                            {zone.name}
                          </h2>
                          <span className="rounded bg-tint px-2 py-0.5 font-mono text-[11px] font-bold text-ink-accent">
                            {zone.stateCode}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-ink-muted">
                          State trip levy: {formatNgnFromKobo(zone.stateLevyKobo)} · Digital
                          Paystack fee:{" "}
                          <strong className="text-ink-primary">
                            {formatNgnFromKobo(zone.digitalBookingFeeKobo ?? 15_000)}
                          </strong>{" "}
                          · Switching mode takes effect live (zero app redeploy).
                        </p>
                        <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-semibold text-ink-muted">
                            Digital booking fee:
                          </span>
                          {[0, 10_000, 15_000].map((feeKobo) => {
                            const selected = (zone.digitalBookingFeeKobo ?? 15_000) === feeKobo;
                            return (
                              <button
                                key={feeKobo}
                                type="button"
                                disabled={busyKey === `fee:${zone.id}`}
                                onClick={() => handleBookingFeeUpdate(zone, feeKobo)}
                                className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold transition-colors ${
                                  selected
                                    ? "border-brand-primary bg-tint text-ink-accent"
                                    : "border-line-subtle bg-canvas text-ink-secondary hover:border-brand-primary"
                                }`}
                              >
                                {feeKobo === 0 ? "₦0 (Waived)" : formatNgnFromKobo(feeKobo)}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* 1-Click Live Pricing Mode Toggle (BIDDING | FIXED | HYBRID) */}
                      <div
                        role="group"
                        aria-label={`${zone.name} pricing mode`}
                        className="inline-flex rounded-full border border-line-strong bg-canvas p-1"
                      >
                        {(["BIDDING", "FIXED", "HYBRID"] as const).map((mode) => {
                          const active = zone.pricingMode === mode;
                          return (
                            <button
                              key={mode}
                              type="button"
                              disabled={isBusy}
                              onClick={() => handlePricingToggle(zone, mode)}
                              className={`min-h-[38px] rounded-full px-4 text-xs font-bold transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-primary disabled:opacity-60 ${
                                active
                                  ? "bg-brand-primary text-white shadow-sm"
                                  : "text-ink-secondary hover:text-ink-primary"
                              }`}
                            >
                              {mode === "BIDDING"
                                ? "inDrive Bidding"
                                : mode === "FIXED"
                                  ? "Fixed Fare"
                                  : "Hybrid"}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Vehicle Categories Rate Matrix */}
                    <div className="mt-5 overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-xs">
                        <thead>
                          <tr className="border-b border-line-subtle text-[11px] uppercase tracking-wider text-ink-muted">
                            <th className="pb-2.5 font-semibold">Category</th>
                            <th className="pb-2.5 font-semibold">Base</th>
                            <th className="pb-2.5 font-semibold">Per km</th>
                            <th className="pb-2.5 font-semibold">Per min</th>
                            <th className="pb-2.5 font-semibold">Min fare</th>
                            <th className="pb-2.5 font-semibold">Commission</th>
                            <th className="pb-2.5 font-semibold">Active Promo</th>
                            <th className="pb-2.5 font-semibold">Bid Floor</th>
                            <th className="pb-2.5 text-right font-semibold">Controls</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-line-subtle">
                          {[...zone.categories]
                            .sort((a, b) => a.baseFareKobo - b.baseFareKobo)
                            .map((cat) => {
                              const eff = resolveEffectiveCommissionBps({
                                categoryStandardBps: cat.commissionBps,
                                promoCommissionBps: cat.promoCommissionBps,
                                promoLabel: cat.promoLabel,
                                promoStartsAt: cat.promoStartsAt,
                                promoEndsAt: cat.promoEndsAt
                              });
                              return (
                                <tr key={cat.id} className="text-ink-primary">
                                  <td className="py-3 font-display font-bold">{cat.name}</td>
                                  <td className="py-3 tabular-nums">
                                    {formatNgnFromKobo(cat.baseFareKobo)}
                                  </td>
                                  <td className="py-3 tabular-nums">
                                    {formatNgnFromKobo(cat.perKmKobo)}
                                  </td>
                                  <td className="py-3 tabular-nums">
                                    {formatNgnFromKobo(cat.perMinuteKobo)}
                                  </td>
                                  <td className="py-3 font-semibold tabular-nums">
                                    {formatNgnFromKobo(cat.minFareKobo)}
                                  </td>
                                  <td className="py-3 font-semibold tabular-nums">
                                    {formatCommissionPercent(cat.commissionBps)}
                                  </td>
                                  <td className="py-3">
                                    {eff.source === "PROMO" ? (
                                      <span className="inline-flex rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                                        {formatCommissionPercent(eff.appliedCommissionBps)} ·{" "}
                                        {eff.label}
                                      </span>
                                    ) : (
                                      <span className="text-ink-muted">None</span>
                                    )}
                                  </td>
                                  <td className="py-3 tabular-nums text-ink-accent">
                                    {(cat.minBidRatioBps / 100).toFixed(0)}% of rec.
                                  </td>
                                  <td className="py-3 text-right">
                                    <button
                                      type="button"
                                      onClick={() => openCommissionEditor(zone.id, cat)}
                                      className="inline-flex min-h-[32px] items-center rounded-full border border-line-brand bg-tint px-3 text-[11px] font-bold text-ink-accent transition-colors hover:bg-brand-primary hover:text-white"
                                    >
                                      Edit Rate
                                    </button>
                                  </td>
                                </tr>
                              );
                            })}
                        </tbody>
                      </table>
                    </div>

                    {editingCat && editingCat.zoneId === zone.id && (
                      <div className="mt-4 rounded-card border border-line-brand bg-canvas p-4">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div>
                            <p className="font-display text-sm font-extrabold text-ink-primary">
                              Configure Commission · {editingCat.category.name}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              Audit-logged immediately. Applies to new rides only — completed trips
                              retain their locked historical snapshot.
                            </p>
                          </div>
                          <div className="flex flex-wrap gap-1.5">
                            {[
                              {
                                label: "5% First 30d Launch",
                                std: "10",
                                promo: "5",
                                pLabel: "First 30 Days 5% Promo"
                              },
                              {
                                label: "7.5% Intro Phase",
                                std: "10",
                                promo: "7.5",
                                pLabel: "Introductory 7.5% Rate"
                              },
                              { label: "10% Standard", std: "10", promo: "", pLabel: "" },
                              { label: "12% Alt Std", std: "12", promo: "", pLabel: "" }
                            ].map((preset) => (
                              <button
                                key={preset.label}
                                type="button"
                                onClick={() =>
                                  setEditingCat((prev) =>
                                    prev
                                      ? {
                                          ...prev,
                                          standardPct: preset.std,
                                          promoPct: preset.promo,
                                          promoLabel: preset.pLabel
                                        }
                                      : prev
                                  )
                                }
                                className="rounded-full border border-line-subtle bg-surface px-2.5 py-1 text-[11px] font-semibold text-ink-secondary hover:border-brand-primary hover:text-ink-accent"
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>
                        </div>

                        <div className="mt-4 grid gap-3 sm:grid-cols-4">
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-secondary">
                              Standard Rate (%)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="50"
                              value={editingCat.standardPct}
                              onChange={(e) =>
                                setEditingCat((prev) =>
                                  prev ? { ...prev, standardPct: e.target.value } : prev
                                )
                              }
                              className="mt-1 h-10 w-full rounded-input border border-line-strong bg-surface px-3 text-xs font-semibold text-ink-primary"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-secondary">
                              Promo Rate % (Optional)
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              min="0"
                              max="50"
                              placeholder="Blank = none"
                              value={editingCat.promoPct}
                              onChange={(e) =>
                                setEditingCat((prev) =>
                                  prev ? { ...prev, promoPct: e.target.value } : prev
                                )
                              }
                              className="mt-1 h-10 w-full rounded-input border border-line-strong bg-surface px-3 text-xs font-semibold text-ink-primary"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-secondary">
                              Promo Label
                            </label>
                            <input
                              type="text"
                              placeholder="e.g., First 30 Days 5%"
                              value={editingCat.promoLabel}
                              onChange={(e) =>
                                setEditingCat((prev) =>
                                  prev ? { ...prev, promoLabel: e.target.value } : prev
                                )
                              }
                              className="mt-1 h-10 w-full rounded-input border border-line-strong bg-surface px-3 text-xs text-ink-primary"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-semibold text-ink-secondary">
                              Promo End Date (Optional)
                            </label>
                            <input
                              type="date"
                              value={editingCat.promoEndsDate}
                              onChange={(e) =>
                                setEditingCat((prev) =>
                                  prev ? { ...prev, promoEndsDate: e.target.value } : prev
                                )
                              }
                              className="mt-1 h-10 w-full rounded-input border border-line-strong bg-surface px-3 text-xs text-ink-primary"
                            />
                          </div>
                        </div>

                        <div className="mt-4 flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCat(null)}
                            className="min-h-[36px] rounded-full border border-line-subtle px-4 text-xs font-semibold text-ink-secondary hover:text-ink-primary"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={busyKey === `comm:${editingCat.category.id}`}
                            onClick={() => handleSaveCommission()}
                            className="ryvv-cta-gradient min-h-[36px] rounded-full px-5 text-xs font-semibold text-white shadow-sm disabled:opacity-60"
                          >
                            {busyKey === `comm:${editingCat.category.id}`
                              ? "Saving..."
                              : "Review & Confirm"}
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Dynamic Regulatory KYC Checklist */}
                    <div className="mt-5 border-t border-line-subtle pt-4">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                        Mandatory State KYC Documents ({zone.requiredKycDocs.length})
                      </p>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {zone.requiredKycDocs.map((doc) => (
                          <span
                            key={doc}
                            className="rounded-full border border-line-subtle bg-canvas px-2.5 py-1 font-mono text-[11px] font-medium text-ink-secondary"
                          >
                            {doc}
                          </span>
                        ))}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          )}

          {/* TAB 3: DRIVER KYC QUEUE & REGULATORY COMPLIANCE */}
          {tab === "drivers" && (
            <div className="space-y-5">
              {/* Compliance Action Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line-subtle bg-surface p-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  {["ALL", "UNDER_REVIEW", "PENDING_KYC", "APPROVED", "DOCS_EXPIRED", "SUSPENDED"].map(
                    (st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setDriverFilter(st)}
                        className={`min-h-[36px] rounded-full px-3 text-xs font-semibold transition-colors ${
                          driverFilter === st
                            ? "bg-brand-primary text-white"
                            : "bg-canvas text-ink-secondary hover:text-ink-primary"
                        }`}
                      >
                        {st.replace("_", " ")}
                      </button>
                    )
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busyKey === "sweep"}
                    onClick={() => handleSweepExpired()}
                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-500/20 dark:text-amber-300"
                  >
                    <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>{busyKey === "sweep" ? "Sweeping..." : "Sweep Expired Docs"}</span>
                  </button>

                  <button
                    type="button"
                    disabled={busyKey === "export"}
                    onClick={() => void handleExportCsv()}
                    className="ryvv-cta-gradient inline-flex min-h-[40px] items-center gap-1.5 rounded-full px-4 text-xs font-semibold text-white shadow-sm"
                  >
                    <Download className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Export Regulatory CSV</span>
                  </button>
                </div>
              </div>

              {/* Drivers Table */}
              <div className="overflow-x-auto rounded-container border border-line-subtle bg-surface">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line-subtle bg-canvas/60 text-[11px] uppercase tracking-wider text-ink-muted">
                      <th className="px-4 py-3 font-semibold">Driver</th>
                      <th className="px-4 py-3 font-semibold">City</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Trips / Rating</th>
                      <th className="px-4 py-3 text-right font-semibold">Operations</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {drivers.length === 0 ? (
                      <tr>
                        <td colSpan={5} className="px-4 py-10 text-center text-sm text-ink-muted">
                          No drivers match this filter.
                        </td>
                      </tr>
                    ) : (
                      drivers.map((drv) => {
                        const rowBusy = busyKey === `drv:${drv.driverId}`;
                        return (
                          <tr key={drv.driverId} className="hover:bg-canvas/40">
                            <td className="px-4 py-3.5">
                              <p className="font-display text-sm font-bold text-ink-primary">
                                {drv.fullName ?? "Unnamed Driver"}
                              </p>
                              <p className="font-mono text-[11px] text-ink-muted">
                                {drv.phoneE164 ?? drv.email ?? drv.userId.slice(0, 8)}
                              </p>
                            </td>
                            <td className="px-4 py-3.5 font-medium text-ink-secondary">
                              {zoneNameById.get(drv.zoneId) ?? "—"}
                            </td>
                            <td className="px-4 py-3.5">
                              <span
                                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${STATUS_BADGE_STYLES[drv.status]}`}
                              >
                                {drv.isOnline && (
                                  <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                                )}
                                {drv.status}
                              </span>
                            </td>
                            <td className="px-4 py-3.5 tabular-nums text-ink-secondary">
                              <div>
                                {drv.completedTripsCount} trips · ★ {Number(drv.ratingAvg).toFixed(2)}
                              </div>
                              {drv.loyaltyCommissionBps != null && (
                                <span className="mt-1 inline-flex rounded-full bg-tint px-2 py-0.5 text-[10px] font-bold text-ink-accent">
                                  Loyalty {formatCommissionPercent(drv.loyaltyCommissionBps)}
                                </span>
                              )}
                            </td>
                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center gap-2">
                                <button
                                  type="button"
                                  disabled={busyKey === `loy:${drv.driverId}`}
                                  onClick={() => handleToggleLoyaltyRate(drv)}
                                  className="inline-flex min-h-[34px] items-center rounded-full border border-line-brand bg-tint px-3 text-[11px] font-semibold text-ink-accent hover:bg-brand-primary hover:text-white disabled:opacity-50"
                                >
                                  {drv.loyaltyCommissionBps != null
                                    ? "Clear Loyalty"
                                    : "7.5% Loyalty"}
                                </button>
                                {drv.status !== "APPROVED" && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => handleDriverDecision(drv, "APPROVED")}
                                    className="inline-flex min-h-[34px] items-center gap-1 rounded-full bg-emerald-600 px-3 text-[11px] font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
                                    Approve
                                  </button>
                                )}
                                {drv.status !== "SUSPENDED" && (
                                  <button
                                    type="button"
                                    disabled={rowBusy}
                                    onClick={() => handleDriverDecision(drv, "SUSPENDED")}
                                    className="inline-flex min-h-[34px] items-center rounded-full border border-red-500/40 bg-red-500/10 px-3 text-[11px] font-semibold text-red-700 hover:bg-red-500/20 disabled:opacity-50 dark:text-red-300"
                                  >
                                    Suspend
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Production-Grade Governance Confirmation Modal (Prevents Accidental 1-Click Live Changes) */}
      {pendingConfirm && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="ryvv-confirm-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#040814]/70 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-lg rounded-container border border-line-strong bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span
                  className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-input ${
                    pendingConfirm.tone === "danger"
                      ? "bg-red-500/15 text-red-600 dark:text-red-400"
                      : "bg-tint text-ink-accent"
                  }`}
                >
                  <ShieldAlert className="h-5 w-5" aria-hidden="true" />
                </span>
                <h2
                  id="ryvv-confirm-title"
                  className="font-display text-lg font-extrabold leading-tight text-ink-primary"
                >
                  {pendingConfirm.title}
                </h2>
              </div>

              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                aria-label="Close confirmation dialog"
                className="inline-flex h-8 w-8 items-center justify-center rounded-full text-ink-muted hover:bg-canvas hover:text-ink-primary"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <p className="mt-3 text-sm leading-relaxed text-ink-secondary">
              {pendingConfirm.description}
            </p>

            {/* Explicit Before -> After Diff Table */}
            <div className="mt-4 divide-y divide-line-subtle rounded-card border border-line-subtle bg-canvas px-4 py-1">
              {pendingConfirm.changes.map((chg) => (
                <div
                  key={chg.label}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-xs"
                >
                  <span className="font-semibold text-ink-muted">{chg.label}</span>
                  <span className="flex items-center gap-2 font-mono font-bold">
                    <span className="text-ink-muted line-through">{chg.before}</span>
                    <span className="text-ink-muted">→</span>
                    <span
                      className={
                        pendingConfirm.tone === "danger"
                          ? "text-red-600 dark:text-red-400"
                          : "text-ink-accent"
                      }
                    >
                      {chg.after}
                    </span>
                  </span>
                </div>
              ))}
            </div>

            {pendingConfirm.reasonPlaceholder !== undefined && (
              <div className="mt-4">
                <label
                  htmlFor="ryvv-confirm-reason"
                  className="block text-xs font-semibold text-ink-primary"
                >
                  Audit Trail Note{" "}
                  <span className="font-normal text-ink-muted">
                    ({pendingConfirm.requireReason ? "Required" : "Optional"})
                  </span>
                </label>
                <input
                  id="ryvv-confirm-reason"
                  type="text"
                  value={confirmReason}
                  onChange={(e) => setConfirmReason(e.target.value)}
                  placeholder={pendingConfirm.reasonPlaceholder}
                  className="mt-1.5 h-11 w-full rounded-input border border-line-strong bg-canvas px-3 text-xs text-ink-primary placeholder:text-ink-muted focus:border-brand-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/25"
                />
              </div>
            )}

            <p className="mt-4 rounded-input border border-line-subtle bg-canvas px-3 py-2 text-[11px] leading-relaxed text-ink-muted">
              {pendingConfirm.impactNotice}
            </p>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="min-h-[42px] rounded-full border border-line-strong bg-canvas px-5 text-xs font-semibold text-ink-primary transition-colors hover:border-brand-primary disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  confirmBusy ||
                  (pendingConfirm.requireReason === true && confirmReason.trim().length < 3)
                }
                onClick={() => void executeConfirmation()}
                className={`min-h-[42px] rounded-full px-5 text-xs font-semibold text-white shadow-sm transition-opacity disabled:opacity-50 ${
                  pendingConfirm.tone === "danger"
                    ? "bg-red-600 hover:bg-red-700"
                    : "ryvv-cta-gradient"
                }`}
              >
                {confirmBusy ? "Applying..." : pendingConfirm.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
