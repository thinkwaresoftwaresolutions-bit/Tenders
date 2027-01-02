"use client";

import { useMemo } from "react";
import { useRouter } from "next/navigation";
import {
  Building2,
  Users,
  Landmark,
  Briefcase,
  GitBranch,
  WalletCards,
  UserCog,
  Settings,
  ArrowRight,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { useAuth } from "@/contexts/AuthContext";
import { USER_ROLES } from "@/constants/tenderConstants";

export default function MastersHubPage() {
  const router = useRouter();
  const { userProfile, canViewReports, isAdmin } = useAuth();
  const role = userProfile?.role || USER_ROLES.EMPLOYEE;

  const masterMenus = useMemo(
    () => [
      ...(canViewReports
        ? [
            {
              id: "firms",
              label: "FIRM MASTER",
              href: "/masters/firms",
              icon: Building2,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
            {
              id: "partners",
              label: "PARTNER MASTER",
              href: "/masters/partners",
              icon: Users,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
            {
              id: "departments",
              label: "DEPARTMENT MASTER",
              href: "/masters/departments",
              icon: Landmark,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
            {
              id: "work-types",
              label: "WORK TYPE MASTER",
              href: "/masters/work-types",
              icon: Briefcase,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
            {
              id: "branches",
              label: "BRANCH MASTER (NO OF BRANCH)",
              href: "/masters/branches",
              icon: GitBranch,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
            {
              id: "banks",
              label: "BANK MASTER",
              href: "/masters/banks",
              icon: WalletCards,
              roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
            },
          ]
        : []),
      ...(isAdmin
        ? [
            {
              id: "staff",
              label: "STAFF MASTER",
              href: "/users",
              icon: UserCog,
              roles: [USER_ROLES.ADMIN],
            },
            {
              id: "settings",
              label: "SETTINGS MASTER",
              href: "/settings",
              icon: Settings,
              roles: [USER_ROLES.ADMIN],
            },
          ]
        : []),
    ],
    [canViewReports, isAdmin]
  );

  const visibleMenus = useMemo(
    () => masterMenus.filter((m) => m.roles.includes(role)),
    [masterMenus, role]
  );

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        {/* Top Title + RULES Ribbon + Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Masters Hub
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 bg-[#1e6b3a] text-white text-[10px] font-bold tracking-wider uppercase rounded-r-full shadow-xs">
              RULES
            </span>
          </div>

          <div className="text-xs text-slate-400">
            Masters <span className="mx-1">&gt;</span>{" "}
            <span className="text-slate-700 font-semibold">Main Hub</span>
          </div>
        </div>

        {/* Master Sub-Menu Table (same style as Tender Hub) */}
        <div className="max-w-lg space-y-2">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
              1. SELECT MASTER SUB-MENU
            </span>
            <span className="px-2 py-0.5 rounded bg-[#0c8f54] text-white text-[10px] font-bold uppercase">
              {visibleMenus.length} MASTERS
            </span>
          </div>

          <div className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs bg-white">
            <table className="w-full border-collapse text-left">
              <thead>
                <tr className="bg-[#fde8c8] text-slate-900 text-[11px] font-bold uppercase">
                  <th className="py-2 px-3 border-b border-r border-slate-300 w-14 text-center">
                    S.NO
                  </th>
                  <th className="py-2 px-3 border-b border-slate-300 text-center">
                    SUB-MENU NAME
                  </th>
                </tr>
              </thead>
              <tbody>
                {visibleMenus.map((menu, idx) => {
                  const Icon = menu.icon;
                  const sn = idx + 1;
                  return (
                    <tr
                      key={menu.id}
                      onClick={() => router.push(menu.href)}
                      className="cursor-pointer transition-colors bg-[#fef08a] hover:bg-[#fde047] text-slate-900 group"
                    >
                      <td className="py-2.5 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                        {sn}
                      </td>
                      <td className="py-2.5 px-3 border-b border-slate-300/80 text-xs font-bold">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <Icon className="h-3.5 w-3.5 shrink-0" />
                            <span className="truncate">{menu.label}</span>
                          </div>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0 opacity-60 group-hover:opacity-100 group-hover:translate-x-0.5 transition-all" />
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </DashboardShell>
  );
}
