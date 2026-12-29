"use client";

import Image from "next/image";
import { useCallback, useEffect, useState } from "react";
import {
  Activity,
  AlertTriangle,
  Bell,
  Car,
  CheckCircle2,
  Download,
  ExternalLink,
  Eye,
  Landmark,
  LogOut,
  MapPin,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Tag,
  UserCog,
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
  fetchDriverDocuments,
  fetchDrivers,
  fetchFinanceSummary,
  fetchHealth,
  fetchOpsOverview,
  fetchZones,
  forceCancelTrip,
  resolveIncident,
  reviewDriverDocument,
  runExpiredDocSweep,
  toggleZonePricingMode,
  updateCategoryCommission,
  updateCategoryPricingMode,
  updateDriverLoyaltyCommission,
  updateDriverStatus,
  updateZoneBookingFee,
  type AdminDriverDocumentsResponse,
  type AdminDriverRow,
  type AdminSession,
  type AdminVehicleCategory,
  type AdminZone,
  type FinanceSummary,
  type OpsOverviewResponse,
  type SystemHealth
} from "@/lib/admin-api";
import { PromoCodesPanel, PushBroadcastsPanel, UsersManagementPanel } from "./GrowthPanels";
import { ThemeToggle } from "./ThemeToggle";

type NavTab = "overview" | "live" | "zones" | "drivers" | "users" | "promos" | "broadcasts";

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
  UNDER_REVIEW: "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30",
  PENDING_KYC: "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
  DOCS_EXPIRED: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  SUSPENDED: "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30",
  REJECTED: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/30"
};

function tripStatusBadgeClass(status: string): string {
  if (status === "COMPLETED") {
    return "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30";
  }
  if (status === "IN_PROGRESS" || status === "ACCEPTED" || status === "DRIVER_ARRIVED") {
    return "bg-sky-500/15 text-sky-700 dark:text-sky-300 border-sky-500/30";
  }
  if (status === "BIDDING_OPEN" || status === "REQUESTED" || status === "DISPATCHING") {
    return "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30";
  }
  return "bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30";
}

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
  const [ops, setOps] = useState<OpsOverviewResponse | null>(null);
  const [zones, setZones] = useState<AdminZone[]>([]);
  const [drivers, setDrivers] = useState<AdminDriverRow[]>([]);
  const [driverFilter, setDriverFilter] = useState<string>("ALL");
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: "ok" | "err"; text: string } | null>(null);

  // Governance Confirmation Modal
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmation | null>(null);
  const [confirmReason, setConfirmReason] = useState("");
  const [confirmBusy, setConfirmBusy] = useState(false);

  // Commission Editor Modal
  const [editingCat, setEditingCat] = useState<{
    zoneId: string;
    category: AdminVehicleCategory;
    standardPct: string;
    promoPct: string;
    promoLabel: string;
    promoEndsDate: string;
  } | null>(null);

  // R2 KYC Document Image Viewer Modal
  const [kycModalLoading, setKycModalLoading] = useState(false);
  const [kycViewer, setKycViewer] = useState<AdminDriverDocumentsResponse | null>(null);

  const showToast = useCallback((kind: "ok" | "err", text: string) => {
    setToast({ kind, text });
    setTimeout(() => setToast(null), 4200);
  }, []);

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [h, f, o, z, d] = await Promise.all([
        fetchHealth().catch(() => null),
        fetchFinanceSummary(session.accessToken),
        fetchOpsOverview(session.accessToken).catch(() => null),
        fetchZones(),
        fetchDrivers(session.accessToken, { status: driverFilter })
      ]);
      setHealth(h);
      setFinance(f);
      setOps(o);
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

  // ---- Zone & Pricing Governance Mutations ----
  const handlePricingToggle = (zone: AdminZone, nextMode: PricingMode) => {
    if (zone.pricingMode === nextMode) return;
    const labelFor = (m: PricingMode) =>
      m === "BIDDING" ? "Fair Bidding" : m === "FIXED" ? "Fixed Fare" : "Hybrid";

    requestConfirmation({
      title: `Switch ${zone.name} pricing model?`,
      description:
        nextMode === "HYBRID"
          ? "Hybrid lets you set Fair Bidding or Fixed Fare independently per ride tier (e.g. RYVV Go on Fair Bidding, Comfort & Executive on Fixed Fare)."
          : "Changing a city's pricing model immediately affects how riders request rides and how drivers receive offers.",
      changes: [
        { label: "Pricing Mode", before: labelFor(zone.pricingMode), after: labelFor(nextMode) }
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
          showToast("ok", `${zone.name} switched live to ${labelFor(nextMode)} (audit logged).`);
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleCategoryHybridMode = (
    zone: AdminZone,
    cat: AdminVehicleCategory,
    nextOverride: "BIDDING" | "FIXED"
  ) => {
    const currentEffective: "BIDDING" | "FIXED" =
      cat.pricingModeOverride ?? (cat.code.toUpperCase() === "ECONOMY" ? "BIDDING" : "FIXED");
    if (currentEffective === nextOverride) return;

    requestConfirmation({
      title: `Switch ${cat.name} to ${nextOverride === "BIDDING" ? "Fair Bidding" : "Fixed Fare"}?`,
      description: `Applies specifically to ${cat.name} while ${zone.name} is operating in Hybrid mode.`,
      changes: [
        {
          label: `${cat.name} Mode`,
          before: currentEffective === "BIDDING" ? "Fair Bidding" : "Fixed Fare",
          after: nextOverride === "BIDDING" ? "Fair Bidding" : "Fixed Fare"
        }
      ],
      impactNotice: "Takes effect immediately on all new ride estimates and bookings.",
      confirmLabel: `Set ${cat.name} to ${nextOverride === "BIDDING" ? "Fair Bidding" : "Fixed Fare"}`,
      tone: "primary",
      onConfirm: async (reason) => {
        setBusyKey(`catmode:${cat.id}`);
        try {
          await updateCategoryPricingMode(
            session.accessToken,
            zone.id,
            cat.id,
            nextOverride,
            reason || undefined
          );
          await loadAll();
          showToast(
            "ok",
            `${cat.name} set to ${nextOverride === "BIDDING" ? "Fair Bidding" : "Fixed Fare"}.`
          );
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleBookingFeeChange = (zone: AdminZone, nextFeeKobo: number) => {
    const currentFee = zone.digitalBookingFeeKobo ?? 0;
    if (currentFee === nextFeeKobo) return;

    requestConfirmation({
      title: `Update ${zone.name} digital booking fee?`,
      description:
        "Adjusts the transparent rider digital-payment fee added to Paystack rides (Cash rides always stay ₦0).",
      changes: [
        {
          label: "Digital Booking Fee",
          before: formatNgnFromKobo(currentFee),
          after: formatNgnFromKobo(nextFeeKobo)
        }
      ],
      impactNotice:
        "Never deducted from driver net earnings. Logged permanently to audit_logs.",
      confirmLabel: `Apply ${formatNgnFromKobo(nextFeeKobo)} Fee`,
      tone: "primary",
      reasonPlaceholder: "Optional reason (e.g., Paystack margin protection)",
      onConfirm: async (reason) => {
        setBusyKey(`fee:${zone.id}`);
        try {
          await updateZoneBookingFee(
            session.accessToken,
            zone.id,
            nextFeeKobo,
            reason || undefined
          );
          setZones((prev) =>
            prev.map((z) =>
              z.id === zone.id ? { ...z, digitalBookingFeeKobo: nextFeeKobo } : z
            )
          );
          showToast("ok", `${zone.name} digital booking fee set to ${formatNgnFromKobo(nextFeeKobo)}.`);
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
      promoPct: cat.promoCommissionBps != null ? (cat.promoCommissionBps / 100).toString() : "",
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
    const nextPromoLabel = promoBps != null ? editingCat.promoLabel.trim() || "Launch Promo" : null;
    const nextPromoEndsIso =
      promoBps != null && editingCat.promoEndsDate.trim()
        ? new Date(`${editingCat.promoEndsDate.trim()}T23:59:59Z`).toISOString()
        : null;

    const target = editingCat;
    requestConfirmation({
      title: `Update ${target.category.name} commission rates?`,
      description:
        "New rates apply strictly to future trips accepted after confirmation. Completed trips retain their immutable rate snapshots.",
      changes: [
        {
          label: "Standard Commission",
          before: formatCommissionPercent(target.category.commissionBps),
          after: formatCommissionPercent(stdBps)
        },
        {
          label: "Promotional Rate",
          before:
            target.category.promoCommissionBps != null
              ? `${formatCommissionPercent(target.category.promoCommissionBps)} (${target.category.promoLabel ?? "Promo"})`
              : "None",
          after:
            promoBps != null
              ? `${formatCommissionPercent(promoBps)} (${nextPromoLabel})`
              : "None"
        }
      ],
      impactNotice:
        "Zero retroactive impact on completed rides. Recorded permanently in audit_logs.",
      confirmLabel: "Publish Commission Update",
      tone: "primary",
      requireReason: true,
      reasonPlaceholder: "Required approval reference (e.g., Founder approved 5% launch promo)",
      onConfirm: async (reason) => {
        setBusyKey(`cat:${target.category.id}`);
        try {
          await updateCategoryCommission(session.accessToken, target.zoneId, target.category.id, {
            commissionBps: stdBps,
            promoCommissionBps: promoBps,
            promoLabel: nextPromoLabel,
            promoEndsAtIso: nextPromoEndsIso,
            reason
          });
          setEditingCat(null);
          await loadAll();
          showToast("ok", `${target.category.name} commission updated and audit logged.`);
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  // ---- Driver KYC & Loyalty Governance Mutations ----
  const handleReviewDoc = async (
    driverId: string,
    docId: string,
    decision: "APPROVED" | "REJECTED"
  ) => {
    setBusyKey(`doc:${docId}`);
    try {
      await reviewDriverDocument(
        session.accessToken,
        driverId,
        docId,
        decision,
        decision === "REJECTED" ? "Document illegible or invalid — please re-upload" : undefined
      );
      const refreshed = await fetchDriverDocuments(session.accessToken, driverId);
      setKycViewer(refreshed);
      showToast("ok", `Document marked ${decision}.`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyKey(null);
    }
  };

  const handleDriverAction = (
    driver: AdminDriverRow,
    nextStatus: DriverStatus,
    options?: { approvePendingDocsFirst?: AdminDriverDocumentsResponse["documents"] }
  ) => {
    const isDestructive = nextStatus === "SUSPENDED" || nextStatus === "REJECTED";
    const pendingDocs =
      options?.approvePendingDocsFirst?.filter((d) => d.status !== "APPROVED") ?? [];
    requestConfirmation({
      title: `${nextStatus === "APPROVED" ? "Approve" : "Suspend"} ${driver.fullName ?? "Driver"}?`,
      description:
        nextStatus === "APPROVED"
          ? pendingDocs.length > 0
            ? `This will approve ${pendingDocs.length} remaining document(s) and unlock live Lagos dispatch for this driver.`
            : "Approving unlocks live Lagos dispatch and background GPS matching for this driver."
          : "Suspending immediately blocks dispatch and removes the driver from live Redis GEO matching.",
      changes: [
        ...(pendingDocs.length > 0
          ? [{ label: "KYC Documents", before: `${pendingDocs.length} pending`, after: "All Approved" }]
          : []),
        { label: "Driver Status", before: driver.status, after: nextStatus }
      ],
      impactNotice: "Action is written to immutable audit_logs with actor identity and timestamp.",
      confirmLabel:
        nextStatus === "APPROVED"
          ? pendingDocs.length > 0
            ? "Approve All Docs & Activate Driver"
            : "Approve Driver"
          : "Suspend Driver",
      tone: isDestructive ? "danger" : "primary",
      requireReason: isDestructive,
      reasonPlaceholder: isDestructive
        ? "Required reason (e.g., Expired LASDRI or safety report)"
        : "Optional verification note (e.g., All 7 Lagos docs inspected)",
      onConfirm: async (reason) => {
        setBusyKey(`drv:${driver.driverId}`);
        try {
          for (const doc of pendingDocs) {
            await reviewDriverDocument(session.accessToken, driver.driverId, doc.id, "APPROVED");
          }
          await updateDriverStatus(session.accessToken, driver.driverId, nextStatus, reason || undefined);
          setKycViewer(null);
          await loadAll();
          showToast("ok", `${driver.fullName ?? "Driver"} updated to ${nextStatus}.`);
        } catch (err) {
          const msg = (err as Error).message;
          if (nextStatus === "APPROVED" && msg.toLowerCase().includes("required city kyc")) {
            showToast("err", "Inspect and approve the driver's documents first.");
            await handleOpenKycViewer(driver.driverId);
          } else {
            showToast("err", msg);
          }
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleToggleLoyalty = (driver: AdminDriverRow) => {
    const currentlyActive = driver.loyaltyCommissionBps != null;
    const nextBps = currentlyActive ? null : 750; // 7.5% High-Performing Driver Loyalty
    requestConfirmation({
      title: currentlyActive
        ? `Remove Loyalty 7.5% rate for ${driver.fullName ?? "Driver"}?`
        : `Grant 7.5% Loyalty Tier to ${driver.fullName ?? "Driver"}?`,
      description:
        "High-performing Lagos drivers retain a 7.5% loyalty commission override instead of the 10% standard rate.",
      changes: [
        {
          label: "Driver Loyalty Override",
          before: currentlyActive
            ? formatCommissionPercent(driver.loyaltyCommissionBps!)
            : "Standard Category Rate",
          after: nextBps != null ? "7.5% (Top Driver Loyalty)" : "Standard Category Rate"
        }
      ],
      impactNotice: "Applies to future completed trips only. Logged in audit_logs.",
      confirmLabel: currentlyActive ? "Remove Loyalty Rate" : "Activate 7.5% Loyalty",
      tone: "primary",
      reasonPlaceholder: "Optional note (e.g., 4.9★ rating & 50+ Lagos trips)",
      onConfirm: async (reason) => {
        setBusyKey(`loy:${driver.driverId}`);
        try {
          await updateDriverLoyaltyCommission(session.accessToken, driver.driverId, {
            loyaltyCommissionBps: nextBps,
            loyaltyLabel: nextBps != null ? "Top Driver Loyalty (7.5%)" : null,
            reason: reason || undefined
          });
          await loadAll();
          showToast(
            "ok",
            nextBps != null
              ? `${driver.fullName ?? "Driver"} granted 7.5% loyalty tier.`
              : `Loyalty override cleared for ${driver.fullName ?? "Driver"}.`
          );
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleOpenKycViewer = async (driverId: string) => {
    setKycModalLoading(true);
    try {
      const res = await fetchDriverDocuments(session.accessToken, driverId);
      setKycViewer(res);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setKycModalLoading(false);
    }
  };

  const handleSweepExpired = () => {
    requestConfirmation({
      title: "Run Lagos KYC Expiry Compliance Sweep?",
      description:
        "Scans all active drivers for expired LASDRI, LASRRA, Insurance, Hackney Permit, or Driver's License records and suspends non-compliant accounts.",
      changes: [{ label: "Compliance Action", before: "Idle", after: "Suspend Expired Drivers" }],
      impactNotice: "Suspended drivers are evicted from live Redis dispatch immediately.",
      confirmLabel: "Run Expiry Sweep",
      tone: "danger",
      onConfirm: async () => {
        setBusyKey("sweep");
        try {
          const res = await runExpiredDocSweep(session.accessToken);
          await loadAll();
          showToast(
            "ok",
            `Sweep complete: ${res.expiredDocumentsCount} expired docs, ${res.suspendedDriverIds.length} drivers suspended.`
          );
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  // ---- Live SOS & Stuck-Trip Governance Mutations ----
  const handleResolveSos = (inc: OpsOverviewResponse["incidents"][number]) => {
    requestConfirmation({
      title: `Resolve Emergency SOS #${inc.id.slice(0, 8).toUpperCase()}?`,
      description: `Reported by ${inc.reporterName}: "${inc.description}"`,
      changes: [{ label: "Incident Status", before: inc.status, after: "RESOLVED" }],
      impactNotice: "Permanently logs resolution timestamp and operator note in audit_logs.",
      confirmLabel: "Mark Incident Resolved",
      tone: "primary",
      requireReason: true,
      reasonPlaceholder: "Required resolution summary (e.g., Called rider & driver, confirmed safe)",
      onConfirm: async (reason) => {
        setBusyKey(`sos:${inc.id}`);
        try {
          await resolveIncident(session.accessToken, inc.id, reason);
          await loadAll();
          showToast("ok", `Incident #${inc.id.slice(0, 8)} marked RESOLVED.`);
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const handleForceCancelTrip = (trip: OpsOverviewResponse["recentTrips"][number]) => {
    requestConfirmation({
      title: `Force-cancel active trip #${trip.id.slice(0, 8).toUpperCase()}?`,
      description: `${trip.riderName} · ${trip.pickupAddress} → ${trip.dropoffAddress}`,
      changes: [{ label: "Trip Status", before: trip.status, after: "CANCELLED (Admin Ops)" }],
      impactNotice:
        "Releases assigned driver immediately and refunds any held escrow balance. Audit logged.",
      confirmLabel: "Force Cancel Trip",
      tone: "danger",
      requireReason: true,
      reasonPlaceholder: "Required ops reason (e.g., Driver phone lost network during pickup)",
      onConfirm: async (reason) => {
        setBusyKey(`trip:${trip.id}`);
        try {
          await forceCancelTrip(session.accessToken, trip.id, reason);
          await loadAll();
          showToast("ok", `Trip #${trip.id.slice(0, 8)} force-cancelled by Ops.`);
        } catch (err) {
          showToast("err", (err as Error).message);
        } finally {
          setBusyKey(null);
        }
      }
    });
  };

  const openSosCount = ops?.kpis.openSosCount ?? 0;

  return (
    <div className="min-h-screen bg-canvas text-ink-primary">
      {/* Frosted RYVV v3 Command Top Bar */}
      <header className="sticky top-0 z-30 border-b border-line-subtle bg-surface/85 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-black/5">
              <Image
                src="/ryvv-logo.png"
                alt="RYVV"
                width={36}
                height={36}
                className="h-full w-full object-contain"
              />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="font-display text-base font-extrabold tracking-tight text-ink-primary">
                  {RYVV_BRAND.name} Command
                </span>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-500" />
                  {health?.status === "ok" ? "Lagos Core Live" : "Connecting..."}
                </span>
              </div>
              <p className="text-[11px] font-medium text-ink-muted">
                {session.user.fullName ?? session.user.email ?? "Admin"} · {session.user.role}
              </p>
            </div>
          </div>

          {/* Modular Segmented Command Navigation */}
          <nav
            aria-label="Admin sections"
            className="flex flex-wrap items-center gap-1 rounded-2xl border border-line-subtle bg-canvas p-1"
          >
            {(
              [
                { id: "overview", label: "Overview", icon: Activity },
                { id: "live", label: "Live & SOS", icon: Radio, badge: openSosCount },
                { id: "zones", label: "Pricing", icon: SlidersHorizontal },
                { id: "drivers", label: "Driver KYC", icon: Users },
                { id: "users", label: "Users", icon: UserCog },
                { id: "promos", label: "Promos", icon: Tag },
                { id: "broadcasts", label: "Push", icon: Bell }
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`flex min-h-[38px] items-center gap-1.5 rounded-xl px-3.5 text-xs font-bold transition-all ${
                    active
                      ? "bg-tint text-ink-accent ring-1 ring-line-brand shadow-sm"
                      : "text-ink-muted hover:text-ink-primary"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{item.label}</span>
                  {"badge" in item && item.badge > 0 ? (
                    <span className="ml-0.5 rounded-full bg-red-600 px-1.5 py-0.5 text-[10px] font-extrabold text-white">
                      {item.badge}
                    </span>
                  ) : null}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void loadAll()}
              disabled={loading}
              title="Refresh telemetry"
              className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-subtle bg-canvas text-ink-secondary transition-colors hover:border-line-brand hover:text-ink-accent"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
            <ThemeToggle />
            <button
              type="button"
              onClick={onLogout}
              className="flex h-10 items-center gap-1.5 rounded-xl border border-line-subtle bg-canvas px-3 text-xs font-bold text-ink-secondary transition-colors hover:border-red-500/40 hover:text-red-500"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Sign out</span>
            </button>
          </div>
        </div>
      </header>

      {/* Toast Notification */}
      {toast ? (
        <div className="fixed bottom-5 right-5 z-50 max-w-md">
          <div
            className={`flex items-center gap-2.5 rounded-2xl border px-4 py-3 text-xs font-bold shadow-xl backdrop-blur-xl ${
              toast.kind === "err"
                ? "border-red-500/40 bg-red-950/90 text-red-100"
                : "border-line-brand bg-surface/95 text-ink-primary"
            }`}
          >
            {toast.kind === "err" ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-red-400" />
            ) : (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-500" />
            )}
            <span>{toast.text}</span>
          </div>
        </div>
      ) : null}

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* ================= TAB 1: EXECUTIVE OVERVIEW ================= */}
        {tab === "overview" ? (
          <div className="space-y-6">
            {/* 6 Modular Bento KPI Capsules */}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-[22px] border border-line-brand bg-tint/60 p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-accent">
                  COMPLETED RIDE GMV
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-ink-primary">
                  {formatNgnFromKobo(ops?.kpis.totalGmvKobo ?? 0)}
                </p>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  {ops?.kpis.completedTripsCount ?? 0} completed · {ops?.kpis.totalTrips ?? 0} total
                  requests
                </p>
              </div>

              <div className="rounded-[22px] border border-line-subtle bg-surface p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                  PLATFORM COMMISSION REVENUE
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-ink-primary">
                  {formatNgnFromKobo(finance?.platformRevenueKobo ?? 0)}
                </p>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Lagos road levy payable: {formatNgnFromKobo(finance?.stateLevyPayableKobo ?? 0)}
                </p>
              </div>

              <div className="rounded-[22px] border border-line-subtle bg-surface p-5">
                <div className="flex items-center justify-between">
                  <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                    ONLINE LAGOS DRIVERS
                  </p>
                  <span className="h-2.5 w-2.5 animate-pulse rounded-full bg-emerald-500" />
                </div>
                <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-ink-primary">
                  {ops?.kpis.onlineDriversCount ?? 0}
                </p>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  Active across Lagos Metropolitan
                </p>
              </div>

              <div className="rounded-[22px] border border-line-subtle bg-surface p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                  ACTIVE TRIPS RIGHT NOW
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-ink-accent">
                  {ops?.kpis.activeTripsCount ?? 0}
                </p>
                <button
                  type="button"
                  onClick={() => setTab("live")}
                  className="mt-1 text-xs font-bold text-ink-accent hover:underline"
                >
                  Open live dispatch monitor →
                </button>
              </div>

              <div className="rounded-[22px] border border-line-subtle bg-surface p-5">
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-muted">
                  COMPLETION RATE
                </p>
                <p className="mt-2 font-display text-3xl font-extrabold tabular-nums text-ink-primary">
                  {ops?.kpis.completionRatePct ?? 100}%
                </p>
                <p className="mt-1 text-xs font-medium text-ink-muted">
                  {ops?.kpis.cancelledTripsCount ?? 0} cancelled / expired trips
                </p>
              </div>

              <div
                className={`rounded-[22px] border p-5 ${
                  openSosCount > 0
                    ? "border-red-500/50 bg-red-500/10"
                    : "border-line-subtle bg-surface"
                }`}
              >
                <p
                  className={`text-[11px] font-extrabold uppercase tracking-[0.12em] ${
                    openSosCount > 0 ? "text-red-500" : "text-ink-muted"
                  }`}
                >
                  OPEN SOS INCIDENTS
                </p>
                <p
                  className={`mt-2 font-display text-3xl font-extrabold tabular-nums ${
                    openSosCount > 0 ? "text-red-500" : "text-emerald-600 dark:text-emerald-400"
                  }`}
                >
                  {openSosCount}
                </p>
                <button
                  type="button"
                  onClick={() => setTab("live")}
                  className="mt-1 text-xs font-bold text-ink-secondary hover:text-ink-primary"
                >
                  {openSosCount > 0 ? "Inspect & resolve alerts →" : "All safety queues clear"}
                </button>
              </div>
            </div>

            {/* Accounting & Payout Health Capsule */}
            <section className="rounded-[24px] border border-line-subtle bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-tint text-ink-accent ring-1 ring-line-brand">
                    <Landmark className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-ink-primary">
                      Accounting &amp; Payout Health
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Every fare, commission, and driver payout reconciles to the exact kobo across{" "}
                      {finance?.totalAccounts ?? 0} ledger accounts.
                    </p>
                  </div>
                </div>
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-extrabold ${
                    finance?.invariantBalanced
                      ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                      : "border-red-500/40 bg-red-500/15 text-red-600 dark:text-red-400"
                  }`}
                >
                  <ShieldCheck className="h-4 w-4" />
                  {finance?.invariantBalanced
                    ? "All Accounts Balanced"
                    : `Reconciliation Alert (${finance?.globalNetSumKobo ?? 0} kobo)`}
                </span>
              </div>

              <div className="mt-5 grid gap-3 sm:grid-cols-3">
                <div className="rounded-2xl border border-line-subtle bg-canvas p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Paystack Processed Volume
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-ink-primary">
                    {formatNgnFromKobo(Math.abs(finance?.paystackClearingKobo ?? 0))}
                  </p>
                </div>
                <div className="rounded-2xl border border-line-subtle bg-canvas p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    Pending Trip Holds
                  </p>
                  <p className="mt-1 font-mono text-lg font-extrabold tabular-nums text-ink-primary">
                    {formatNgnFromKobo(finance?.tripEscrowHeldKobo ?? 0)}
                  </p>
                </div>
                <div className="rounded-2xl border border-line-subtle bg-canvas p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    System Status
                  </p>
                  <p className="mt-1 text-sm font-bold text-ink-primary">
                    Database: {health?.checks?.postgres === "ok" ? "Online" : "Offline"} · Live
                    Dispatch: {health?.checks?.redis === "ok" ? "Online" : "Offline"}
                  </p>
                </div>
              </div>
            </section>
          </div>
        ) : null}

        {/* ================= TAB 2: LIVE TRIPS & SOS MONITOR ================= */}
        {tab === "live" ? (
          <div className="space-y-6">
            {/* Emergency SOS Incidents Console */}
            <section className="rounded-[24px] border border-line-subtle bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-red-500/15 text-red-500 ring-1 ring-red-500/30">
                    <ShieldAlert className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-ink-primary">
                      Emergency SOS &amp; Safety Queue
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Real-time panic alerts triggered by riders or drivers with GPS coordinates.
                    </p>
                  </div>
                </div>
                <span className="rounded-full border border-line-subtle bg-canvas px-3 py-1 text-xs font-bold text-ink-secondary">
                  {openSosCount} Open · {(ops?.incidents.length ?? 0) - openSosCount} Resolved
                </span>
              </div>

              {(ops?.incidents ?? []).length === 0 ? (
                <p className="mt-5 rounded-2xl border border-line-subtle bg-canvas p-5 text-center text-xs font-medium text-ink-muted">
                  No SOS safety incidents recorded.
                </p>
              ) : (
                <div className="mt-4 space-y-3">
                  {(ops?.incidents ?? []).map((inc) => (
                    <div
                      key={inc.id}
                      className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
                        inc.status === "OPEN"
                          ? "border-red-500/40 bg-red-500/5"
                          : "border-line-subtle bg-canvas"
                      }`}
                    >
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                              inc.status === "OPEN"
                                ? "border-red-500/40 bg-red-600 text-white"
                                : "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                            }`}
                          >
                            {inc.status}
                          </span>
                          <span className="font-mono text-xs font-bold text-ink-primary">
                            #{inc.id.slice(0, 8).toUpperCase()}
                          </span>
                          <span className="text-xs font-semibold text-ink-secondary">
                            {inc.reporterName}
                          </span>
                          <span className="text-[11px] text-ink-muted">
                            {new Date(inc.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-ink-primary">{inc.description}</p>
                        {inc.lat != null && inc.lng != null ? (
                          <a
                            href={`https://www.google.com/maps?q=${inc.lat},${inc.lng}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs font-bold text-ink-accent hover:underline"
                          >
                            <MapPin className="h-3.5 w-3.5" />
                            View GPS Pin ({inc.lat.toFixed(4)}, {inc.lng.toFixed(4)})
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : null}
                      </div>

                      {inc.status === "OPEN" ? (
                        <button
                          type="button"
                          disabled={busyKey === `sos:${inc.id}`}
                          onClick={() => handleResolveSos(inc)}
                          className="ryvv-cta-gradient rounded-full px-4 py-2 text-xs font-bold text-white shadow-sm"
                        >
                          Resolve Incident
                        </button>
                      ) : null}
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Live Fleet & Recent Trips Table */}
            <section className="rounded-[24px] border border-line-subtle bg-surface p-6">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-tint text-ink-accent ring-1 ring-line-brand">
                    <Car className="h-5 w-5" />
                  </span>
                  <div>
                    <h2 className="font-display text-lg font-extrabold text-ink-primary">
                      Live &amp; Recent Lagos Trips
                    </h2>
                    <p className="text-xs text-ink-muted">
                      Monitor live dispatch states, cancellation reasons, and intervene on stuck rides.
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full min-w-[780px] text-left text-xs">
                  <thead>
                    <tr className="border-b border-line-subtle text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                      <th className="pb-3 pr-3">Status</th>
                      <th className="pb-3 pr-3">Route</th>
                      <th className="pb-3 pr-3">Rider / Driver</th>
                      <th className="pb-3 pr-3">Fare &amp; Mode</th>
                      <th className="pb-3 text-right">Ops Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line-subtle">
                    {(ops?.recentTrips ?? []).length === 0 ? (
                      <tr>
                        <td colSpan={5} className="py-8 text-center text-ink-muted">
                          No trips recorded yet.
                        </td>
                      </tr>
                    ) : (
                      (ops?.recentTrips ?? []).map((trip) => (
                        <tr key={trip.id} className="hover:bg-canvas/60">
                          <td className="py-3.5 pr-3">
                            <span
                              className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${tripStatusBadgeClass(trip.status)}`}
                            >
                              {trip.status}
                            </span>
                            <p className="mt-1 font-mono text-[10px] text-ink-muted">
                              #{trip.id.slice(0, 8)}
                            </p>
                          </td>
                          <td className="max-w-[260px] py-3.5 pr-3">
                            <p className="truncate font-bold text-ink-primary">
                              {trip.pickupAddress}
                            </p>
                            <p className="truncate text-ink-muted">→ {trip.dropoffAddress}</p>
                            {trip.cancellationReason ? (
                              <p className="mt-0.5 text-[11px] font-semibold text-red-500">
                                Reason: {trip.cancellationReason}
                              </p>
                            ) : null}
                          </td>
                          <td className="py-3.5 pr-3">
                            <p className="font-bold text-ink-primary">{trip.riderName}</p>
                            <p className="text-ink-muted">
                              {trip.driverName ? (
                                <>
                                  {trip.driverName}
                                  {trip.plateNumber ? ` · ${trip.plateNumber}` : ""}
                                </>
                              ) : (
                                "Unassigned"
                              )}
                            </p>
                          </td>
                          <td className="py-3.5 pr-3">
                            <p className="font-mono text-sm font-extrabold tabular-nums text-ink-primary">
                              {formatNgnFromKobo(trip.fareKobo)}
                            </p>
                            <p className="text-[11px] text-ink-muted">
                              {trip.pricingMode} · {trip.paymentMethod}
                            </p>
                          </td>
                          <td className="py-3.5 text-right">
                            {trip.isActive ? (
                              <button
                                type="button"
                                disabled={busyKey === `trip:${trip.id}`}
                                onClick={() => handleForceCancelTrip(trip)}
                                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] font-bold text-red-600 transition-colors hover:bg-red-600 hover:text-white dark:text-red-400"
                              >
                                Force Cancel
                              </button>
                            ) : (
                              <span className="text-[11px] text-ink-muted">
                                {new Date(trip.createdAt).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit"
                                })}
                              </span>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        ) : null}

        {/* ================= TAB 3: ZONES, PRICING & COMMISSION ENGINE ================= */}
        {tab === "zones" ? (
          <div className="space-y-6">
            {zones.map((zone) => (
              <section
                key={zone.id}
                className="rounded-[24px] border border-line-subtle bg-surface p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-accent">
                      {zone.stateCode} · {zone.currency} · {zone.requiredKycDocs.length} MANDATORY
                      KYC DOCS
                    </p>
                    <h2 className="font-display text-xl font-extrabold text-ink-primary">
                      {zone.name}
                    </h2>
                  </div>

                  {/* Governance-Confirmed Pricing Mode Switch */}
                  <div className="flex items-center gap-1 rounded-2xl border border-line-subtle bg-canvas p-1">
                    {(["BIDDING", "FIXED", "HYBRID"] as const).map((mode) => {
                      const active = zone.pricingMode === mode;
                      return (
                        <button
                          key={mode}
                          type="button"
                          disabled={busyKey === `zone:${zone.id}`}
                          onClick={() => handlePricingToggle(zone, mode)}
                          className={`rounded-xl px-3.5 py-2 text-xs font-bold transition-all ${
                            active
                              ? "bg-tint text-ink-accent ring-1 ring-line-brand shadow-sm"
                              : "text-ink-muted hover:text-ink-primary"
                          }`}
                        >
                          {mode === "BIDDING"
                            ? "Fair Bidding"
                            : mode === "FIXED"
                              ? "Fixed Fare"
                              : "Hybrid"}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <p className="rounded-xl border border-line-subtle bg-canvas/70 px-3.5 py-2 text-xs text-ink-secondary">
                  {zone.pricingMode === "BIDDING"
                    ? "Fair Bidding active across all tiers: riders set an offer above the minimum fair floor and nearby drivers accept or counter-offer."
                    : zone.pricingMode === "FIXED"
                      ? "Fixed Fare active across all tiers: riders book instantly at the upfront fare and the first nearby driver to accept claims the trip."
                      : "Hybrid active: configure Fair Bidding or Fixed Fare independently on each ride tier below (e.g. RYVV Go on Fair Bidding, Comfort & Executive on Fixed Fare)."}
                </p>

                {/* Transparent Digital Booking Fee Row */}
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-subtle bg-canvas px-4 py-3">
                  <div>
                    <p className="text-xs font-bold text-ink-primary">
                      Digital Payment Booking Fee (Paystack Rides Only)
                    </p>
                    <p className="text-[11px] text-ink-muted">
                      Protects Paystack processing margin without touching driver net. Cash rides
                      always stay ₦0.
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {[0, 10_000, 15_000, 20_000].map((fee) => {
                      const active = (zone.digitalBookingFeeKobo ?? 0) === fee;
                      return (
                        <button
                          key={fee}
                          type="button"
                          disabled={busyKey === `fee:${zone.id}`}
                          onClick={() => handleBookingFeeChange(zone, fee)}
                          className={`rounded-xl border px-3 py-1.5 text-xs font-bold transition-colors ${
                            active
                              ? "border-line-brand bg-tint text-ink-accent"
                              : "border-line-subtle bg-surface text-ink-secondary hover:text-ink-primary"
                          }`}
                        >
                          {formatNgnFromKobo(fee)}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Vehicle Category Commission Cards */}
                <div className="grid gap-4 md:grid-cols-3">
                  {zone.categories.map((cat) => {
                    const effective = resolveEffectiveCommissionBps({
                      categoryStandardBps: cat.commissionBps,
                      promoCommissionBps: cat.promoCommissionBps,
                      promoLabel: cat.promoLabel,
                      promoStartsAt: cat.promoStartsAt ? new Date(cat.promoStartsAt) : null,
                      promoEndsAt: cat.promoEndsAt ? new Date(cat.promoEndsAt) : null
                    });
                    return (
                      <div
                        key={cat.id}
                        className="flex flex-col justify-between gap-4 rounded-2xl border border-line-subtle bg-canvas p-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-center justify-between">
                            <span className="font-display text-base font-extrabold text-ink-primary">
                              {cat.name}
                            </span>
                            <span className="rounded-full border border-line-brand bg-tint px-2.5 py-0.5 font-mono text-xs font-extrabold text-ink-accent">
                              {formatCommissionPercent(effective.appliedCommissionBps)} live
                            </span>
                          </div>
                          <p className="text-xs text-ink-muted">
                            Base {formatNgnFromKobo(cat.baseFareKobo)} ·{" "}
                            {formatNgnFromKobo(cat.perKmKobo)}/km · Min{" "}
                            {formatNgnFromKobo(cat.minFareKobo)}
                          </p>
                          <p className="text-[11px] font-semibold text-ink-secondary">
                            Standard: {formatCommissionPercent(cat.commissionBps)}
                            {cat.promoCommissionBps != null
                              ? ` · Promo: ${formatCommissionPercent(cat.promoCommissionBps)} (${cat.promoLabel ?? "Promo"})`
                              : ""}
                          </p>
                          {zone.pricingMode === "HYBRID" ? (
                            <div className="flex items-center gap-1 rounded-xl border border-line-subtle bg-surface p-1 pt-1">
                              {(["BIDDING", "FIXED"] as const).map((tierMode) => {
                                const effectiveMode =
                                  cat.pricingModeOverride ??
                                  (cat.code.toUpperCase() === "ECONOMY" ? "BIDDING" : "FIXED");
                                const isActive = effectiveMode === tierMode;
                                return (
                                  <button
                                    key={tierMode}
                                    type="button"
                                    disabled={busyKey === `catmode:${cat.id}`}
                                    onClick={() => handleCategoryHybridMode(zone, cat, tierMode)}
                                    className={`flex-1 rounded-lg py-1.5 text-[11px] font-bold transition-colors ${
                                      isActive
                                        ? "bg-tint text-ink-accent ring-1 ring-line-brand"
                                        : "text-ink-muted hover:text-ink-primary"
                                    }`}
                                  >
                                    {tierMode === "BIDDING" ? "Fair Bidding" : "Fixed Fare"}
                                  </button>
                                );
                              })}
                            </div>
                          ) : null}
                        </div>

                        <button
                          type="button"
                          onClick={() => openCommissionEditor(zone.id, cat)}
                          className="w-full rounded-xl border border-line-strong bg-surface py-2 text-xs font-bold text-ink-primary transition-colors hover:border-line-brand hover:text-ink-accent"
                        >
                          Configure Commission &amp; Promo
                        </button>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>
        ) : null}

        {/* ================= TAB 4: DRIVER KYC & COMPLIANCE ================= */}
        {tab === "drivers" ? (
          <section className="rounded-[24px] border border-line-subtle bg-surface p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-xl font-extrabold text-ink-primary">
                  Driver Verification &amp; Compliance Queue
                </h2>
                <p className="text-xs text-ink-muted">
                  Inspect private Cloudflare R2 KYC uploads, grant 7.5% loyalty tiers, or run
                  automated expiry sweeps.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={busyKey === "sweep"}
                  onClick={handleSweepExpired}
                  className="flex items-center gap-1.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-3.5 py-2 text-xs font-bold text-amber-700 dark:text-amber-300"
                >
                  <ShieldAlert className="h-3.5 w-3.5" />
                  Sweep Expired Docs
                </button>
                <button
                  type="button"
                  onClick={() => void downloadDriverRegistryCsv(session.accessToken)}
                  className="flex items-center gap-1.5 rounded-xl border border-line-strong bg-canvas px-3.5 py-2 text-xs font-bold text-ink-primary hover:border-line-brand"
                >
                  <Download className="h-3.5 w-3.5" />
                  Export Registry CSV
                </button>
              </div>
            </div>

            {/* Filter Pills */}
            <div className="flex flex-wrap gap-1.5">
              {["ALL", "UNDER_REVIEW", "PENDING_KYC", "APPROVED", "DOCS_EXPIRED", "SUSPENDED"].map(
                (st) => {
                  const active = driverFilter === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setDriverFilter(st)}
                      className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                        active
                          ? "border-line-brand bg-tint text-ink-accent"
                          : "border-line-subtle bg-canvas text-ink-muted hover:text-ink-primary"
                      }`}
                    >
                      {st.replace(/_/g, " ")}
                    </button>
                  );
                }
              )}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-xs">
                <thead>
                  <tr className="border-b border-line-subtle text-[11px] font-bold uppercase tracking-wider text-ink-muted">
                    <th className="pb-3 pr-3">Driver</th>
                    <th className="pb-3 pr-3">Status</th>
                    <th className="pb-3 pr-3">Rating &amp; Trips</th>
                    <th className="pb-3 pr-3">Loyalty Tier</th>
                    <th className="pb-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line-subtle">
                  {drivers.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-ink-muted">
                        No drivers match this filter.
                      </td>
                    </tr>
                  ) : (
                    drivers.map((drv) => (
                      <tr key={drv.driverId} className="hover:bg-canvas/60">
                        <td className="py-3.5 pr-3">
                          <p className="font-bold text-ink-primary">
                            {drv.fullName ?? "Unnamed Driver"}
                          </p>
                          <p className="text-ink-muted">{drv.phoneE164 ?? drv.email ?? "—"}</p>
                        </td>
                        <td className="py-3.5 pr-3">
                          <span
                            className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${STATUS_BADGE_STYLES[drv.status]}`}
                          >
                            {drv.status}
                          </span>
                        </td>
                        <td className="py-3.5 pr-3 font-semibold text-ink-primary">
                          ★ {Number(drv.ratingAvg).toFixed(2)} · {drv.completedTripsCount} trips
                        </td>
                        <td className="py-3.5 pr-3">
                          <button
                            type="button"
                            disabled={busyKey === `loy:${drv.driverId}`}
                            onClick={() => handleToggleLoyalty(drv)}
                            className={`rounded-xl border px-2.5 py-1 text-[11px] font-bold ${
                              drv.loyaltyCommissionBps != null
                                ? "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                                : "border-line-subtle bg-canvas text-ink-muted hover:text-ink-primary"
                            }`}
                          >
                            {drv.loyaltyCommissionBps != null
                              ? `${formatCommissionPercent(drv.loyaltyCommissionBps)} Active`
                              : "Grant 7.5%"}
                          </button>
                        </td>
                        <td className="py-3.5 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              disabled={kycModalLoading}
                              onClick={() => void handleOpenKycViewer(drv.driverId)}
                              className="inline-flex items-center gap-1 rounded-xl border border-line-brand bg-tint px-3 py-1.5 text-[11px] font-bold text-ink-accent"
                            >
                              <Eye className="h-3.5 w-3.5" />
                              Inspect Docs
                            </button>
                            {drv.status !== "APPROVED" ? (
                              <button
                                type="button"
                                disabled={busyKey === `drv:${drv.driverId}`}
                                onClick={() => handleDriverAction(drv, "APPROVED")}
                                className="rounded-xl bg-emerald-600 px-3 py-1.5 text-[11px] font-bold text-white hover:bg-emerald-700"
                              >
                                Approve
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={busyKey === `drv:${drv.driverId}`}
                                onClick={() => handleDriverAction(drv, "SUSPENDED")}
                                className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] font-bold text-red-600 dark:text-red-400"
                              >
                                Suspend
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </section>
        ) : null}
        {tab === "users" ? (
          <UsersManagementPanel session={session} showToast={showToast} />
        ) : null}

        {tab === "promos" ? (
          <PromoCodesPanel session={session} showToast={showToast} />
        ) : null}

        {tab === "broadcasts" ? (
          <PushBroadcastsPanel session={session} showToast={showToast} />
        ) : null}
      </main>

      {/* ================= MODAL 1: R2 KYC DOCUMENT IMAGE VIEWER ================= */}
      {kycViewer ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="max-h-[88vh] w-full max-w-3xl overflow-y-auto rounded-[28px] border border-line-subtle bg-surface p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4 border-b border-line-subtle pb-4">
              <div>
                <p className="text-[11px] font-extrabold uppercase tracking-[0.12em] text-ink-accent">
                  PRIVATE CLOUDFLARE R2 KYC INSPECTION
                </p>
                <h3 className="font-display text-xl font-extrabold text-ink-primary">
                  {kycViewer.driver.fullName ?? "Driver"} · {kycViewer.zoneName}
                </h3>
                <p className="text-xs text-ink-muted">
                  {kycViewer.driver.phoneE164 ?? kycViewer.driver.email} · Status:{" "}
                  <strong className="text-ink-primary">{kycViewer.driver.status}</strong>
                  {kycViewer.vehicles[0]
                    ? ` · ${kycViewer.vehicles[0].year} ${kycViewer.vehicles[0].make} ${kycViewer.vehicles[0].model} (${kycViewer.vehicles[0].plateNumber}, ${kycViewer.vehicles[0].engineCc ?? "—"}cc)`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setKycViewer(null)}
                className="flex h-9 w-9 items-center justify-center rounded-full border border-line-subtle bg-canvas text-ink-primary"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {kycViewer.documents.length === 0 ? (
              <p className="py-10 text-center text-sm text-ink-muted">
                No KYC documents uploaded by this driver yet.
              </p>
            ) : (
              <div className="mt-5 grid gap-4 sm:grid-cols-2">
                {kycViewer.documents.map((doc) => (
                  <div
                    key={doc.id}
                    className="overflow-hidden rounded-2xl border border-line-subtle bg-canvas"
                  >
                    <div className="relative flex h-44 items-center justify-center bg-slate-900/40">
                      {doc.provider === "cloudflare-r2" ? (
                        // Signed 5-minute R2 object preview
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={doc.viewUrl}
                          alt={doc.docType}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <span className="px-4 text-center text-xs text-ink-muted">
                          Local dev placeholder ({doc.storageKey})
                        </span>
                      )}
                    </div>
                    <div className="space-y-2.5 p-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="truncate text-xs font-extrabold text-ink-primary">
                            {doc.docType.replace(/_/g, " ")}
                          </p>
                          <p className="mt-0.5 flex items-center gap-1.5 text-[11px]">
                            <span
                              className={`font-extrabold ${
                                doc.status === "APPROVED"
                                  ? "text-emerald-500"
                                  : doc.status === "REJECTED"
                                    ? "text-red-400"
                                    : "text-amber-400"
                              }`}
                            >
                              {doc.status}
                            </span>
                            {doc.expiresAt ? (
                              <span className="text-ink-muted">
                                · Exp {new Date(doc.expiresAt).toLocaleDateString()}
                              </span>
                            ) : null}
                          </p>
                        </div>
                        <a
                          href={doc.viewUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-line-brand bg-tint px-2.5 py-1 text-[11px] font-bold text-ink-accent"
                        >
                          Full view <ExternalLink className="h-3 w-3" />
                        </a>
                      </div>

                      <div className="flex items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busyKey === `doc:${doc.id}` || doc.status === "APPROVED"}
                          onClick={() =>
                            void handleReviewDoc(kycViewer.driver.driverId, doc.id, "APPROVED")
                          }
                          className="flex-1 rounded-xl border border-emerald-500/40 bg-emerald-500/15 py-1.5 text-[11px] font-extrabold text-emerald-400 transition hover:bg-emerald-500/25 disabled:opacity-45"
                        >
                          {doc.status === "APPROVED" ? "Approved ✓" : "Approve Doc"}
                        </button>
                        <button
                          type="button"
                          disabled={busyKey === `doc:${doc.id}` || doc.status === "REJECTED"}
                          onClick={() =>
                            void handleReviewDoc(kycViewer.driver.driverId, doc.id, "REJECTED")
                          }
                          className="rounded-xl border border-red-500/35 bg-red-500/10 px-3 py-1.5 text-[11px] font-bold text-red-400 transition hover:bg-red-500/20 disabled:opacity-45"
                        >
                          Reject
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="mt-6 flex flex-wrap justify-end gap-2 border-t border-line-subtle pt-4">
              <button
                type="button"
                onClick={() => setKycViewer(null)}
                className="rounded-full border border-line-strong bg-canvas px-5 py-2.5 text-xs font-bold text-ink-primary"
              >
                Close
              </button>
              {kycViewer.driver.status !== "APPROVED" ? (
                <button
                  type="button"
                  onClick={() => {
                    const row = drivers.find((d) => d.driverId === kycViewer.driver.driverId);
                    if (row) {
                      handleDriverAction(row, "APPROVED", {
                        approvePendingDocsFirst: kycViewer.documents
                      });
                    }
                  }}
                  className="ryvv-cta-gradient rounded-full px-5 py-2.5 text-xs font-bold text-white"
                >
                  Approve All Docs &amp; Activate Driver
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* ================= MODAL 2: COMMISSION & PROMO EDITOR ================= */}
      {editingCat ? (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[26px] border border-line-subtle bg-surface p-6 shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-lg font-extrabold text-ink-primary">
                {editingCat.category.name} Commission
              </h3>
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="flex h-8 w-8 items-center justify-center rounded-full border border-line-subtle bg-canvas"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Founder-Approved Launch Ladder Presets */}
            <div className="flex flex-wrap gap-1.5">
              {[
                { label: "5% Launch Promo", std: "10", promo: "5", tag: "First 30 Days Launch" },
                { label: "7.5% Intro", std: "10", promo: "7.5", tag: "Lagos Intro Rate" },
                { label: "10% Standard", std: "10", promo: "", tag: "" }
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
                            promoLabel: preset.tag
                          }
                        : prev
                    )
                  }
                  className="rounded-full border border-line-brand bg-tint px-3 py-1 text-[11px] font-bold text-ink-accent"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-bold text-ink-muted">Standard Rate (%)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingCat.standardPct}
                  onChange={(e) =>
                    setEditingCat((p) => (p ? { ...p, standardPct: e.target.value } : p))
                  }
                  className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-bold text-ink-primary"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-bold text-ink-muted">Promo Rate (% opt)</span>
                <input
                  type="number"
                  step="0.1"
                  value={editingCat.promoPct}
                  onChange={(e) =>
                    setEditingCat((p) => (p ? { ...p, promoPct: e.target.value } : p))
                  }
                  placeholder="Blank = off"
                  className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-bold text-ink-primary"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block">
                <span className="text-[11px] font-bold text-ink-muted">Promo Label</span>
                <input
                  type="text"
                  value={editingCat.promoLabel}
                  onChange={(e) =>
                    setEditingCat((p) => (p ? { ...p, promoLabel: e.target.value } : p))
                  }
                  placeholder="Launch Promo"
                  className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-medium text-ink-primary"
                />
              </label>
              <label className="block">
                <span className="text-[11px] font-bold text-ink-muted">Promo End Date</span>
                <input
                  type="date"
                  value={editingCat.promoEndsDate}
                  onChange={(e) =>
                    setEditingCat((p) => (p ? { ...p, promoEndsDate: e.target.value } : p))
                  }
                  className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-medium text-ink-primary"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingCat(null)}
                className="rounded-full border border-line-strong bg-canvas px-4 py-2 text-xs font-bold"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSaveCommission}
                className="ryvv-cta-gradient rounded-full px-5 py-2 text-xs font-bold text-white"
              >
                Review &amp; Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* ================= MODAL 3: GOVERNANCE CONFIRMATION (BEFORE -> AFTER DIFF) ================= */}
      {pendingConfirm ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-[26px] border border-line-subtle bg-surface p-6 shadow-2xl space-y-4">
            <div>
              <p className="text-[10px] font-extrabold uppercase tracking-[0.14em] text-ink-accent">
                GOVERNANCE CONFIRMATION
              </p>
              <h3 className="mt-1 font-display text-lg font-extrabold text-ink-primary">
                {pendingConfirm.title}
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                {pendingConfirm.description}
              </p>
            </div>

            <div className="space-y-2 rounded-2xl border border-line-subtle bg-canvas p-3.5 text-xs">
              {pendingConfirm.changes.map((c) => (
                <div key={c.label} className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-ink-muted">{c.label}</span>
                  <span className="font-bold text-ink-primary">
                    <span className="text-ink-muted line-through">{c.before}</span> →{" "}
                    <span className="text-ink-accent">{c.after}</span>
                  </span>
                </div>
              ))}
            </div>

            <p className="rounded-xl border border-line-brand bg-tint/70 px-3 py-2 text-[11px] font-medium text-ink-secondary">
              {pendingConfirm.impactNotice}
            </p>

            <label className="block">
              <span className="text-[11px] font-bold text-ink-secondary">
                Audit Log Reason {pendingConfirm.requireReason ? "(Required)" : "(Optional)"}
              </span>
              <input
                type="text"
                value={confirmReason}
                onChange={(e) => setConfirmReason(e.target.value)}
                placeholder={pendingConfirm.reasonPlaceholder ?? "Enter audit note..."}
                className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3.5 py-2.5 text-xs font-medium text-ink-primary focus:border-brand-primary focus:outline-none"
              />
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => setPendingConfirm(null)}
                className="rounded-full border border-line-strong bg-canvas px-4 py-2.5 text-xs font-bold text-ink-primary"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={() => void executeConfirmation()}
                className={`rounded-full px-5 py-2.5 text-xs font-bold text-white shadow-md ${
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
      ) : null}
    </div>
  );
}
