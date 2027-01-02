"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  FileSpreadsheet,
  LogOut,
  X,
  Menu,
  LayoutGrid,
  LayoutDashboard,
  BarChart3,
  Pencil,
  Download,
  FolderKanban,
} from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLE_LABELS } from "@/constants/tenderConstants";
import { exportFullBackupExcel } from "@/services/syncService";

export function Sidebar({
  isOpenMobile,
  onCloseMobile,
  collapsed = false,
  onToggleCollapse,
  companySettings,
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { userProfile, logout, canViewReports, isAdmin } = useAuth();
  const toast = useToast();
  const [downloadingBackup, setDownloadingBackup] = useState(false);

  const handleQuickBackupDownload = async () => {
    setDownloadingBackup(true);
    try {
      const res = await exportFullBackupExcel();
      toast.success(
        `Backup (${res.totalRecords} records) downloaded: ${res.filename}`
      );
    } catch (err) {
      toast.error(err?.message || "Backup download nahi ho paya.");
    } finally {
      setDownloadingBackup(false);
    }
  };

  const isDashboardActive = pathname.startsWith("/dashboard");
  const isMastersActive =
    pathname.startsWith("/masters") ||
    pathname.startsWith("/users") ||
    pathname.startsWith("/settings");
  const isReportsActive = pathname.startsWith("/reports");
  const isTenderEditActive = pathname.startsWith("/tender-edit");
  const isTenderHubActive =
    !isDashboardActive &&
    !isMastersActive &&
    !isReportsActive &&
    !isTenderEditActive &&
    (pathname === "/tender" ||
      pathname.startsWith("/tender") ||
      pathname.startsWith("/bills") ||
      pathname.startsWith("/over-bill-date") ||
      pathname.startsWith("/overdue-tenders") ||
      pathname.startsWith("/staff-phones") ||
      pathname.startsWith("/labour-records") ||
      pathname.startsWith("/labour-attendance") ||
      pathname.startsWith("/bank") ||
      pathname.startsWith("/emd"));

  const navItems = [
    {
      label: "Dashboard",
      href: "/dashboard",
      icon: LayoutDashboard,
      active: isDashboardActive,
    },
    ...(canViewReports || isAdmin
      ? [
          {
            label: "Masters",
            href: "/masters",
            icon: FolderKanban,
            active: isMastersActive,
          },
        ]
      : []),
    {
      label: "Tender Hub",
      href: "/tender",
      icon: FileSpreadsheet,
      active: isTenderHubActive,
    },
    ...(canViewReports
      ? [
          {
            label: "Tender Reports",
            href: "/reports",
            icon: BarChart3,
            active: isReportsActive,
          },
        ]
      : []),
    ...(isAdmin
      ? [
          {
            label: "Edit Tenders",
            href: "/tender-edit",
            icon: Pencil,
            active: isTenderEditActive,
          },
        ]
      : []),
  ];

  const handleLogout = async () => {
    await logout();
    router.replace("/login");
  };

  const renderSidebarContent = (isCollapsedDesktop) => (
    <div
      className={`flex flex-col h-full bg-[#c2d6c5] border-r border-[#adc6b1] select-none transition-all duration-200 ${
        isCollapsedDesktop ? "w-[68px]" : "w-64"
      }`}
    >
      {/* Top Deep Forest Green Brand Bar */}
      <div
        className={`h-16 flex items-center bg-[#043929] text-white shrink-0 border-b border-[#02241a] ${
          isCollapsedDesktop ? "justify-center px-2" : "justify-between px-4"
        }`}
      >
        {!isCollapsedDesktop && (
          <Link href="/tender" className="flex items-center gap-2.5 min-w-0">
            <LayoutGrid className="h-5 w-5 text-[#4fd1b2] shrink-0" />
            <span className="text-sm font-extrabold tracking-wider uppercase text-white truncate">
              {companySettings?.shortName || "TENDERFLOW"}
            </span>
          </Link>
        )}
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 rounded-lg text-emerald-100 hover:bg-white/10"
          aria-label="Close sidebar"
        >
          <X className="h-5 w-5" />
        </button>
        <button
          type="button"
          onClick={onToggleCollapse}
          className="hidden lg:inline-flex items-center justify-center p-1.5 rounded-lg text-[#b7d6cb] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          aria-label={isCollapsedDesktop ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsedDesktop ? "Expand sidebar" : "Collapse sidebar"}
        >
          <Menu className="h-5 w-5 shrink-0" />
        </button>
      </div>

      {/* Sidebar Navigation Links */}
      <nav className="flex-1 overflow-y-auto">
        {navItems.map((item) => {
          const Icon = item.icon;
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onCloseMobile}
              title={item.label}
              className={`flex items-center py-2.5 text-[13px] transition-colors border-b border-[#b2cab5]/60 ${
                isCollapsedDesktop ? "justify-center px-2" : "gap-3 px-4"
              } ${
                item.active
                  ? "bg-white text-[#c200b8] font-bold"
                  : "bg-[#d5e4d7] text-[#0c3526] font-semibold hover:bg-[#c8dccb]"
              }`}
            >
              <Icon
                className={`h-4 w-4 shrink-0 ${
                  item.active ? "text-[#c200b8]" : "text-[#0f5b43]"
                }`}
              />
              {!isCollapsedDesktop && <span className="truncate">{item.label}</span>}
            </Link>
          );
        })}
      </nav>

      {/* Bottom Profile Card + Logout */}
      <div className="p-3 border-t border-[#a8c2ab] bg-[#c2d6c5] space-y-2.5 shrink-0">
        {isCollapsedDesktop ? (
          <div
            className="h-9 w-9 mx-auto rounded-md bg-white border border-[#b0c8b3] flex items-center justify-center text-xs font-bold text-[#063b2b]"
            title={`${userProfile?.name || userProfile?.email} (${
              USER_ROLE_LABELS[userProfile?.role] || userProfile?.role
            })`}
          >
            {(userProfile?.name || userProfile?.email || "U")
              .slice(0, 2)
              .toUpperCase()}
          </div>
        ) : (
          <div className="bg-white rounded-md px-3 py-2 border border-[#b0c8b3]">
            <p className="text-xs font-bold text-slate-900 truncate">
              {userProfile?.name || userProfile?.email}
            </p>
            <p className="text-[11px] text-slate-500 truncate mt-0.5">
              {USER_ROLE_LABELS[userProfile?.role] || userProfile?.role}
            </p>
          </div>
        )}
        {isAdmin && (
          <button
            type="button"
            disabled={downloadingBackup}
            onClick={handleQuickBackupDownload}
            title="Download Full Data Backup (.xlsx)"
            className={`w-full flex items-center py-1.5 text-xs font-semibold text-[#063b2b] bg-white hover:bg-emerald-50 border border-[#b0c8b3] rounded-md transition-colors disabled:opacity-50 ${
              isCollapsedDesktop ? "justify-center px-1" : "gap-2 px-2.5"
            }`}
          >
            <Download className="h-3.5 w-3.5 shrink-0 text-[#0b6e4f]" />
            {!isCollapsedDesktop && (
              <span>
                {downloadingBackup ? "Downloading..." : "Download Backup"}
              </span>
            )}
          </button>
        )}
        <button
          type="button"
          onClick={handleLogout}
          title="Logout"
          className={`w-full flex items-center py-1 text-xs font-semibold text-[#d92638] hover:text-rose-800 rounded transition-colors ${
            isCollapsedDesktop ? "justify-center px-1" : "gap-2 px-2"
          }`}
        >
          <LogOut className="h-3.5 w-3.5 shrink-0" />
          {!isCollapsedDesktop && <span>Logout</span>}
        </button>
      </div>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0">{renderSidebarContent(collapsed)}</aside>
      {isOpenMobile && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={onCloseMobile}
          />
          <div className="relative z-50">{renderSidebarContent(false)}</div>
        </div>
      )}
    </>
  );
}
