"use client";

import { useEffect, useState } from "react";
import { AdminAuthGate } from "@/components/AdminAuthGate";
import { OpsDashboard } from "@/components/OpsDashboard";
import type { AdminSession } from "@/lib/admin-api";

const STORAGE_KEY = "ryvv-admin-session";

export default function AdminHomePage() {
  const [session, setSession] = useState<AdminSession | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        setSession(JSON.parse(raw) as AdminSession);
      }
    } catch {
      // ignore storage failure
    } finally {
      setHydrated(true);
    }
  }, []);

  const handleAuth = (next: AdminSession) => {
    setSession(next);
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const handleLogout = () => {
    setSession(null);
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
  };

  if (!hydrated) {
    return <div className="min-h-screen bg-canvas" />;
  }

  if (!session) {
    return <AdminAuthGate onAuthenticated={handleAuth} />;
  }

  return <OpsDashboard session={session} onLogout={handleLogout} />;
}
