"use client";

import { useState, useEffect, Suspense } from "react";
import { useRouter } from "next/navigation";
import { ShieldAlert } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { Sidebar } from "@/components/layout/Sidebar";
import { Header } from "@/components/layout/Header";
import { PageContextBar } from "@/components/layout/PageContextBar";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { getCompanySettings } from "@/services/settingsService";
import { DEFAULT_COMPANY_SETTINGS } from "@/constants/tenderConstants";

export function DashboardShell({ children, allowedRoles = null }) {
  const { userProfile, loading } = useAuth();
  const router = useRouter();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [companySettings, setCompanySettings] = useState(DEFAULT_COMPANY_SETTINGS);

  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        if (window.localStorage.getItem("tf_sidebar_collapsed") === "1") {
          setSidebarCollapsed(true);
        }
      } catch {
        // ignore storage errors
      }
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  const toggleSidebarCollapse = () => {
    setSidebarCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem("tf_sidebar_collapsed", next ? "1" : "0");
      } catch {
        // ignore storage errors
      }
      return next;
    });
  };

  useEffect(() => {
    if (!loading && !userProfile) {
      router.replace("/login");
    }
  }, [loading, userProfile, router]);

  useEffect(() => {
    if (userProfile) {
      getCompanySettings().then(setCompanySettings).catch(() => {});
    }
  }, [userProfile]);

  if (loading || !userProfile) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <LoadingSpinner label="Verifying session..." />
      </div>
    );
  }

  const isAuthorized =
    !allowedRoles || allowedRoles.includes(userProfile.role);

  return (
    <div className="min-h-screen flex bg-slate-50 text-slate-900 overflow-x-hidden">
      <Suspense fallback={<div className="hidden lg:block w-64 bg-white border-r border-slate-200" />}>
        <Sidebar
          isOpenMobile={mobileOpen}
          onCloseMobile={() => setMobileOpen(false)}
          collapsed={sidebarCollapsed}
          onToggleCollapse={toggleSidebarCollapse}
          companySettings={companySettings}
        />
      </Suspense>

      <div className="flex-1 flex flex-col min-w-0">
        <Header
          onOpenMobileSidebar={() => setMobileOpen(true)}
          companySettings={companySettings}
        />
        <main className="flex-1 p-2.5 sm:p-4 lg:p-6 overflow-x-hidden">
          {isAuthorized ? (
            <>
              <Suspense fallback={null}>
                <PageContextBar />
              </Suspense>
              {children}
            </>
          ) : (
            <div className="max-w-lg mx-auto mt-12 bg-white border border-slate-200 rounded-xl p-6 text-center shadow-xs">
              <div className="h-12 w-12 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center mx-auto mb-3">
                <ShieldAlert className="h-6 w-6" />
              </div>
              <h2 className="text-base font-semibold text-slate-900">
                Access Restricted
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                Your current role ({userProfile.role}) does not have permission to view this page.
              </p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
