"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Mail,
  Plus,
  Search,
  Send,
  Smartphone,
  Tag,
  Trash2,
  UserCheck,
  UserX
} from "lucide-react";
import { formatNgnFromKobo } from "@ryvv/shared";
import {
  createPromo,
  deletePromo,
  fetchAdminUsers,
  fetchBroadcasts,
  fetchPromos,
  sendBroadcast,
  togglePromo,
  updateAdminUser,
  type AdminBroadcastsResponse,
  type AdminPromoRow,
  type AdminSession,
  type AdminUserRow
} from "@/lib/admin-api";

export function UsersManagementPanel({
  session,
  showToast
}: {
  session: AdminSession;
  showToast: (kind: "ok" | "err", text: string) => void;
}) {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roleFilter, setRoleFilter] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetchAdminUsers(session.accessToken, { role: roleFilter, q: search });
      setUsers(res.users);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [session.accessToken, roleFilter, search, showToast]);

  useEffect(() => {
    const t = setTimeout(() => void loadUsers(), 160);
    return () => clearTimeout(t);
  }, [loadUsers]);

  const handleToggleActive = async (u: AdminUserRow) => {
    setBusyId(u.id);
    try {
      await updateAdminUser(session.accessToken, u.id, {
        isActive: !u.isActive,
        reason: u.isActive ? "Suspended by Admin" : "Reactivated by Admin"
      });
      await loadUsers();
      showToast("ok", `${u.fullName ?? u.email ?? "User"} ${u.isActive ? "suspended" : "reactivated"}.`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <section className="space-y-5 rounded-[24px] border border-line-subtle bg-surface p-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-extrabold text-ink-primary">
            Riders &amp; User Accounts
          </h2>
          <p className="text-xs text-ink-muted">
            Search riders, drivers, and ops accounts; inspect ride activity, push reachability, and
            account status.
          </p>
        </div>

        <div className="relative min-w-[240px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, email, phone..."
            className="w-full rounded-xl border border-line-strong bg-canvas py-2 pl-9 pr-3 text-xs font-medium text-ink-primary placeholder:text-ink-muted"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {["ALL", "RIDER", "DRIVER", "ADMIN", "OPS"].map((r) => {
          const active = roleFilter === r;
          return (
            <button
              key={r}
              type="button"
              onClick={() => setRoleFilter(r)}
              className={`rounded-full border px-3.5 py-1.5 text-xs font-bold transition-colors ${
                active
                  ? "border-line-brand bg-tint text-ink-accent"
                  : "border-line-subtle bg-canvas text-ink-muted hover:text-ink-primary"
              }`}
            >
              {r === "ALL" ? `All (${users.length})` : r}
            </button>
          );
        })}
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[740px] text-left text-xs">
          <thead>
            <tr className="border-b border-line-subtle text-[11px] font-bold uppercase tracking-wider text-ink-muted">
              <th className="pb-3 pr-3">Account</th>
              <th className="pb-3 pr-3">Role</th>
              <th className="pb-3 pr-3">Activity</th>
              <th className="pb-3 pr-3">Status</th>
              <th className="pb-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line-subtle">
            {loading ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-ink-muted">
                  Loading users...
                </td>
              </tr>
            ) : users.length === 0 ? (
              <tr>
                <td colSpan={5} className="py-8 text-center text-ink-muted">
                  No accounts match your filter.
                </td>
              </tr>
            ) : (
              users.map((u) => (
                <tr key={u.id} className="hover:bg-canvas/60">
                  <td className="py-3.5 pr-3">
                    <p className="font-bold text-ink-primary">{u.fullName ?? "Unnamed User"}</p>
                    <p className="text-ink-muted">
                      {u.email ?? "No email"}
                      {u.phoneE164 ? ` · ${u.phoneE164}` : ""}
                    </p>
                  </td>
                  <td className="py-3.5 pr-3">
                    <span className="rounded-full border border-line-brand bg-tint px-2.5 py-0.5 text-[10px] font-extrabold text-ink-accent">
                      {u.role}
                    </span>
                  </td>
                  <td className="py-3.5 pr-3 font-medium text-ink-secondary">
                    {u.ridesCount} rides ·{" "}
                    <span className={u.pushDevicesCount > 0 ? "font-bold text-emerald-500" : "text-ink-muted"}>
                      {u.pushDevicesCount} push {u.pushDevicesCount === 1 ? "device" : "devices"}
                    </span>
                  </td>
                  <td className="py-3.5 pr-3">
                    <span
                      className={`inline-flex rounded-full border px-2.5 py-0.5 text-[10px] font-extrabold ${
                        u.isActive
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-red-500/35 bg-red-500/15 text-red-600 dark:text-red-400"
                      }`}
                    >
                      {u.isActive ? "ACTIVE" : "SUSPENDED"}
                    </span>
                  </td>
                  <td className="py-3.5 text-right">
                    {u.id === session.user.id ? (
                      <span className="text-[11px] font-semibold text-ink-muted">Current admin</span>
                    ) : (
                      <button
                        type="button"
                        disabled={busyId === u.id}
                        onClick={() => void handleToggleActive(u)}
                        className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-[11px] font-bold transition-colors ${
                          u.isActive
                            ? "border-red-500/35 bg-red-500/10 text-red-600 hover:bg-red-600 hover:text-white dark:text-red-400"
                            : "border-emerald-500/35 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                        }`}
                      >
                        {u.isActive ? <UserX className="h-3.5 w-3.5" /> : <UserCheck className="h-3.5 w-3.5" />}
                        {u.isActive ? "Suspend" : "Activate"}
                      </button>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PromoCodesPanel({
  session,
  showToast
}: {
  session: AdminSession;
  showToast: (kind: "ok" | "err", text: string) => void;
}) {
  const [promos, setPromos] = useState<AdminPromoRow[]>([]);
  const [code, setCode] = useState("");
  const [description, setDescription] = useState("");
  const [discountType, setDiscountType] = useState<"PERCENT" | "FIXED_KOBO">("PERCENT");
  const [discountAmount, setDiscountAmount] = useState("20");
  const [maxUses, setMaxUses] = useState("100");
  const [audience, setAudience] = useState<"ALL" | "NEW_RIDERS">("ALL");
  const [expiresDate, setExpiresDate] = useState("");
  const [busy, setBusy] = useState(false);

  const loadPromos = useCallback(async () => {
    try {
      const res = await fetchPromos(session.accessToken);
      setPromos(res.promos);
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  }, [session.accessToken, showToast]);

  useEffect(() => {
    void loadPromos();
  }, [loadPromos]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const numericVal = Number(discountAmount);
    if (!code.trim() || !Number.isFinite(numericVal) || numericVal <= 0) {
      showToast("err", "Enter a valid promo code and discount value.");
      return;
    }
    setBusy(true);
    try {
      await createPromo(session.accessToken, {
        code: code.trim().toUpperCase(),
        description: description.trim() || undefined,
        discountType,
        discountValue: discountType === "FIXED_KOBO" ? Math.round(numericVal * 100) : Math.round(numericVal),
        maxUses: maxUses.trim() ? Number(maxUses) : null,
        audience,
        expiresAtIso: expiresDate.trim() ? new Date(`${expiresDate.trim()}T23:59:59Z`).toISOString() : null
      });
      setCode("");
      setDescription("");
      await loadPromos();
      showToast("ok", `Promo code ${code.trim().toUpperCase()} created.`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (p: AdminPromoRow) => {
    setBusy(true);
    try {
      await togglePromo(session.accessToken, p.id, !p.isActive);
      await loadPromos();
      showToast("ok", `${p.code} ${p.isActive ? "paused" : "activated"}.`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (p: AdminPromoRow) => {
    setBusy(true);
    try {
      await deletePromo(session.accessToken, p.id);
      await loadPromos();
      showToast("ok", `${p.code} deleted.`);
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Create Promo Form */}
      <form
        onSubmit={(e) => void handleCreate(e)}
        className="space-y-4 rounded-[24px] border border-line-subtle bg-surface p-6 lg:col-span-5"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-tint text-ink-accent ring-1 ring-line-brand">
            <Tag className="h-5 w-5" />
          </span>
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink-primary">
              Create Promo Code
            </h2>
            <p className="text-xs text-ink-muted">Launch Lagos rider discounts instantly.</p>
          </div>
        </div>

        <label className="block">
          <span className="text-[11px] font-bold text-ink-muted">Code (e.g. LAGOS20)</span>
          <input
            type="text"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="LAGOS20"
            className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 font-mono text-sm font-bold text-ink-primary"
          />
        </label>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Discount Type</span>
            <select
              value={discountType}
              onChange={(e) => setDiscountType(e.target.value as "PERCENT" | "FIXED_KOBO")}
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-bold text-ink-primary"
            >
              <option value="PERCENT">Percentage (%)</option>
              <option value="FIXED_KOBO">Fixed Naira (₦)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">
              {discountType === "PERCENT" ? "Percent Off (%)" : "Amount Off (₦)"}
            </span>
            <input
              type="number"
              value={discountAmount}
              onChange={(e) => setDiscountAmount(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-bold text-ink-primary"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Audience</span>
            <select
              value={audience}
              onChange={(e) => setAudience(e.target.value as "ALL" | "NEW_RIDERS")}
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-bold text-ink-primary"
            >
              <option value="ALL">All Riders</option>
              <option value="NEW_RIDERS">New Riders Only</option>
            </select>
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Max Uses (opt)</span>
            <input
              type="number"
              value={maxUses}
              onChange={(e) => setMaxUses(e.target.value)}
              placeholder="Unlimited"
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-bold text-ink-primary"
            />
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Expiry Date (opt)</span>
            <input
              type="date"
              value={expiresDate}
              onChange={(e) => setExpiresDate(e.target.value)}
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink-primary"
            />
          </label>
          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Description</span>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="First 2 Lagos rides"
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink-primary"
            />
          </label>
        </div>

        <button
          type="submit"
          disabled={busy}
          className="ryvv-cta-gradient flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-extrabold text-white shadow-sm disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Publish Promo Code
        </button>
      </form>

      {/* Active Promos List */}
      <section className="space-y-4 rounded-[24px] border border-line-subtle bg-surface p-6 lg:col-span-7">
        <div>
          <h2 className="font-display text-lg font-extrabold text-ink-primary">
            Active &amp; Past Promo Codes ({promos.length})
          </h2>
          <p className="text-xs text-ink-muted">Pause, reactivate, or remove rider discount codes.</p>
        </div>

        {promos.length === 0 ? (
          <div className="rounded-2xl border border-line-subtle bg-canvas p-8 text-center text-xs text-ink-muted">
            No promo codes created yet. Create your first Lagos launch code on the left.
          </div>
        ) : (
          <div className="space-y-3">
            {promos.map((p) => (
              <div
                key={p.id}
                className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line-subtle bg-canvas p-4"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-sm font-extrabold text-ink-primary">
                      {p.code}
                    </span>
                    <span className="rounded-full border border-line-brand bg-tint px-2.5 py-0.5 text-[11px] font-extrabold text-ink-accent">
                      {p.discountType === "PERCENT"
                        ? `${p.discountValue}% OFF`
                        : `${formatNgnFromKobo(p.discountValue)} OFF`}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-extrabold ${
                        p.isActive
                          ? "border-emerald-500/30 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
                          : "border-slate-500/30 bg-slate-500/15 text-ink-muted"
                      }`}
                    >
                      {p.isActive ? "LIVE" : "PAUSED"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-ink-muted">
                    {p.description ?? p.audience.replace("_", " ")} · Used {p.usedCount}
                    {p.maxUses ? `/${p.maxUses}` : ""}
                    {p.expiresAt ? ` · Exp ${new Date(p.expiresAt).toLocaleDateString()}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleToggle(p)}
                    className="rounded-xl border border-line-strong bg-surface px-3 py-1.5 text-[11px] font-bold text-ink-primary hover:border-line-brand"
                  >
                    {p.isActive ? "Pause" : "Activate"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleDelete(p)}
                    title="Delete promo"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-red-500/30 bg-red-500/10 text-red-500 hover:bg-red-600 hover:text-white"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

export function PushBroadcastsPanel({
  session,
  showToast
}: {
  session: AdminSession;
  showToast: (kind: "ok" | "err", text: string) => void;
}) {
  const [data, setData] = useState<AdminBroadcastsResponse | null>(null);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [audience, setAudience] = useState<"ALL" | "RIDERS" | "DRIVERS" | "APPROVED_DRIVERS">("ALL");
  const [usePush, setUsePush] = useState(true);
  const [useEmail, setUseEmail] = useState(false);
  const [sending, setSending] = useState(false);

  const loadData = useCallback(async () => {
    try {
      const res = await fetchBroadcasts(session.accessToken);
      setData(res);
    } catch (err) {
      showToast("err", (err as Error).message);
    }
  }, [session.accessToken, showToast]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    const channels: Array<"PUSH" | "EMAIL"> = [];
    if (usePush) channels.push("PUSH");
    if (useEmail) channels.push("EMAIL");
    if (!title.trim() || !body.trim() || channels.length === 0) {
      showToast("err", "Enter a title, message, and select Push or Email.");
      return;
    }

    setSending(true);
    try {
      const res = await sendBroadcast(session.accessToken, {
        title: title.trim(),
        body: body.trim(),
        channels,
        audience
      });
      setTitle("");
      setBody("");
      await loadData();
      showToast(
        "ok",
        `Campaign sent to ${res.campaign.targetCount} users (Push: ${res.campaign.pushSent}, Email: ${res.campaign.emailSent}).`
      );
    } catch (err) {
      showToast("err", (err as Error).message);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Channel Health Strip */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-[20px] border border-line-subtle bg-surface p-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
            REGISTERED MOBILE DEVICES
          </p>
          <p className="mt-1 font-display text-2xl font-extrabold text-ink-primary">
            {data?.stats.totalPushDevices ?? 0}
          </p>
          <p className="text-xs text-ink-muted">
            {data?.stats.riderDevices ?? 0} Rider · {data?.stats.driverDevices ?? 0} Driver
          </p>
        </div>
        <div className="rounded-[20px] border border-line-subtle bg-surface p-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
            FIREBASE FCM PUSH
          </p>
          <p className="mt-1 font-display text-lg font-extrabold text-emerald-500">
            {data?.stats.fcmConfigured ? "Connected (HTTP v1)" : "Expo Push Only"}
          </p>
          <p className="text-xs text-ink-muted">Android &amp; iOS direct push delivery</p>
        </div>
        <div className="rounded-[20px] border border-line-subtle bg-surface p-4">
          <p className="text-[11px] font-extrabold uppercase tracking-wider text-ink-muted">
            RESEND EMAIL ENGINE
          </p>
          <p className="mt-1 font-display text-lg font-extrabold text-emerald-500">
            {data?.stats.emailConfigured ? "Connected (send.ryvv.net)" : "Not Configured"}
          </p>
          <p className="text-xs text-ink-muted">Branded RYVV announcement emails</p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Broadcast Composer */}
        <form
          onSubmit={(e) => void handleSend(e)}
          className="space-y-4 rounded-[24px] border border-line-subtle bg-surface p-6 lg:col-span-5"
        >
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-2xl bg-tint text-ink-accent ring-1 ring-line-brand">
              <Bell className="h-5 w-5" />
            </span>
            <div>
              <h2 className="font-display text-lg font-extrabold text-ink-primary">
                Send Push / Email Broadcast
              </h2>
              <p className="text-xs text-ink-muted">
                Reach Lagos riders and drivers with instant alerts or promo blasts.
              </p>
            </div>
          </div>

          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Target Audience</span>
            <select
              value={audience}
              onChange={(e) =>
                setAudience(e.target.value as "ALL" | "RIDERS" | "DRIVERS" | "APPROVED_DRIVERS")
              }
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-bold text-ink-primary"
            >
              <option value="ALL">All Active Users (Riders + Drivers)</option>
              <option value="RIDERS">Riders Only</option>
              <option value="DRIVERS">All Drivers</option>
              <option value="APPROVED_DRIVERS">Approved Drivers Only</option>
            </select>
          </label>

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setUsePush((v) => !v)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                usePush
                  ? "border-line-brand bg-tint text-ink-accent"
                  : "border-line-subtle bg-canvas text-ink-muted"
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Mobile Push
            </button>
            <button
              type="button"
              onClick={() => setUseEmail((v) => !v)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl border py-2 text-xs font-bold ${
                useEmail
                  ? "border-line-brand bg-tint text-ink-accent"
                  : "border-line-subtle bg-canvas text-ink-muted"
              }`}
            >
              <Mail className="h-3.5 w-3.5" />
              Branded Email
            </button>
          </div>

          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Notification Title</span>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Weekend Lagos Promo — 5% Driver Commission!"
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-sm font-bold text-ink-primary"
            />
          </label>

          <label className="block">
            <span className="text-[11px] font-bold text-ink-muted">Message</span>
            <textarea
              rows={4}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder="Go online across Lekki, VI, and Ikeja today and keep 95% of your fare..."
              className="mt-1 w-full rounded-xl border border-line-strong bg-canvas px-3 py-2 text-xs font-medium text-ink-primary"
            />
          </label>

          <button
            type="submit"
            disabled={sending}
            className="ryvv-cta-gradient flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-xs font-extrabold text-white shadow-sm disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            {sending ? "Sending Broadcast..." : "Send Broadcast Now"}
          </button>
        </form>

        {/* Campaign History */}
        <section className="space-y-4 rounded-[24px] border border-line-subtle bg-surface p-6 lg:col-span-7">
          <div>
            <h2 className="font-display text-lg font-extrabold text-ink-primary">
              Recent Broadcast Campaigns ({data?.campaigns.length ?? 0})
            </h2>
            <p className="text-xs text-ink-muted">Audit-logged delivery metrics per campaign.</p>
          </div>

          {(data?.campaigns ?? []).length === 0 ? (
            <div className="rounded-2xl border border-line-subtle bg-canvas p-8 text-center text-xs text-ink-muted">
              No push or email campaigns sent yet.
            </div>
          ) : (
            <div className="space-y-3">
              {(data?.campaigns ?? []).map((c) => (
                <div
                  key={c.id}
                  className="space-y-1.5 rounded-2xl border border-line-subtle bg-canvas p-4"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-sm font-extrabold text-ink-primary">{c.title}</p>
                    <span className="text-[11px] text-ink-muted">
                      {new Date(c.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-xs text-ink-secondary">{c.body}</p>
                  <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] font-bold">
                    <span className="rounded-full border border-line-brand bg-tint px-2.5 py-0.5 text-ink-accent">
                      {c.audience.replace("_", " ")} ({c.targetCount})
                    </span>
                    <span className="text-emerald-500">Push sent: {c.pushSent}</span>
                    {c.emailSent > 0 ? (
                      <span className="text-sky-500">Email sent: {c.emailSent}</span>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
