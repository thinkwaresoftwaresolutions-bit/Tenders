"use client";

import { useState, useMemo } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Search,
  CheckCircle2,
  XCircle,
  Clock,
  Receipt,
  Building2,
  Users,
  Landmark,
  Briefcase,
  UserCog,
  Settings,
  ArrowRight,
  User,
  Check,
  AlertTriangle,
  Phone,
  HardHat,
  CalendarCheck,
  Award,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import { USER_ROLES } from "@/constants/tenderConstants";
import { saveHubContext } from "@/components/layout/PageContextBar";
import { getPartnerFirmIds } from "@/services/partnerService";

export default function TenderHubPage() {
  const router = useRouter();
  const { userProfile, isAdmin, canViewReports } = useAuth();
  const toast = useToast();
  const role = userProfile?.role || USER_ROLES.EMPLOYEE;
  const { partners, firms, loading } = useMasters({ activeOnly: true });

  const mainSubMenus = useMemo(
    () => [
      {
        id: "tender-search",
        label: "TENDER SEARCH (N,N,V)",
        href: "/tender-search",
        icon: Search,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "tender-bid-award",
        label: "TENDER FIGHT (BID AWARD) (Ummed Ji)",
        href: "/tender-bid-award",
        icon: Award,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "tender-receive",
        label: "TENDER RUN / HOLD / END (Ummed Ji)",
        href: "/tender-receive",
        icon: CheckCircle2,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "bills",
        label: "26 REPORT ALL MONTH (Ummed Ji)",
        href: "/bills",
        icon: Receipt,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "bill-not-ready",
        label: "MAKE CURRENT BILL (Ummed Ji)",
        href: "/bills?tab=not-ready",
        icon: FileText,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "over-bill-date",
        label: "VIEW BILL TIME LIMIT CROSS REPORT",
        href: "/over-bill-date",
        icon: AlertTriangle,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "tender-not-receive",
        label: "TENDER FIGHT (NOT AWARD) (NNV)",
        href: "/tender-not-receive",
        icon: XCircle,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "overdue-tenders",
        label: "100% END TENDER (NNV)",
        href: "/overdue-tenders",
        icon: Clock,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "staff-phones",
        label: "STAFFS PHONE NUMBER (Rakshit)",
        href: "/staff-phones",
        icon: Phone,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "labour-records",
        label: "LABOUR RECORD (P+T)",
        href: "/labour-records",
        icon: HardHat,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "labour-attendance",
        label: "LABOUR ATTENDENCE (P+T)",
        href: "/labour-attendance",
        icon: CalendarCheck,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
      {
        id: "bank",
        label: "BANK",
        href: "/bank",
        icon: Landmark,
        roles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      },
    ],
    []
  );

  const visibleSubMenus = useMemo(
    () => mainSubMenus.filter((m) => m.roles.includes(role)),
    [mainSubMenus, role]
  );

  const [selectedSubMenuId, setSelectedSubMenuId] = useState("");
  const [selectedPartnerId, setSelectedPartnerId] = useState("");
  const [selectedFirmId, setSelectedFirmId] = useState("");

  const activeSubMenu =
    visibleSubMenus.find((m) => m.id === selectedSubMenuId) || null;

  const selectedPartner =
    selectedPartnerId === "ALL"
      ? { id: "ALL", partnerName: "All Partners / Direct" }
      : partners.find((p) => p.id === selectedPartnerId) || null;

  const firmsForPartner = useMemo(() => {
    if (!selectedPartnerId) return [];
    if (selectedPartnerId === "ALL") return firms;
    const pObj = partners.find((p) => p.id === selectedPartnerId);
    const firmIds = getPartnerFirmIds(pObj);
    if (firmIds.length > 0) {
      const associated = firms.filter((f) => firmIds.includes(f.id));
      return associated.length > 0 ? associated : firms;
    }
    return firms;
  }, [selectedPartnerId, partners, firms]);

  const selectedFirm =
    selectedFirmId === "ALL"
      ? { id: "ALL", firmName: "All Firms" }
      : firms.find((f) => f.id === selectedFirmId) || null;

  const navigateToSubMenu = (menu = activeSubMenu, firmObj = selectedFirm) => {
    if (!menu) {
      toast.error("Please select a Sub-Menu first (Step 1).");
      return;
    }
    if (!selectedPartner) {
      toast.error("Please select a Partner next (Step 2).");
      return;
    }
    if (!firmObj) {
      toast.error("Please select a Firm to open (Step 3).");
      return;
    }
    saveHubContext({
      partnerId: selectedPartner?.id || "",
      partnerName: selectedPartner?.partnerName || "",
      firmId: firmObj?.id || "",
      firmName: firmObj?.firmName || "",
    });
    router.push(menu.href);
  };

  return (
    <DashboardShell>
      <div className="space-y-5">
        {/* Top Title + RULES Ribbon + Breadcrumb */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg font-bold tracking-tight text-slate-900">
              Tender Hub
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 bg-[#1e6b3a] text-white text-[10px] font-bold tracking-wider uppercase rounded-r-full shadow-xs">
              RULES
            </span>
          </div>

          <div className="text-xs text-slate-400">
            Tender <span className="mx-1">&gt;</span>{" "}
            <span className="text-slate-700 font-semibold">Main Hub</span>
          </div>
        </div>

        {/* Green Banner Card */}
        <div className="rounded-xl bg-gradient-to-r from-[#0a824c] via-[#0c9356] to-[#11a362] text-white px-5 py-4 shadow-sm space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-white shrink-0" />
                <h2 className="text-base font-bold tracking-tight">
                  Tender Master &amp; Fight Hub
                </h2>
              </div>
              <p className="text-xs text-emerald-50/95">
                Step 1: Select a Tender Sub-Menu, Step 2: Select a Partner, Step 3: Select a Firm to open.
              </p>
              <div className="pt-1 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={!activeSubMenu || !selectedPartner || !selectedFirm}
                  onClick={() => navigateToSubMenu(activeSubMenu)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-[#063b2b] hover:bg-emerald-50 text-xs font-bold shadow-xs transition-colors disabled:opacity-60 disabled:cursor-not-allowed"
                >
                  <span>
                    {activeSubMenu
                      ? `Open ${activeSubMenu.label}`
                      : "Select Menu, Partner & Firm"}
                  </span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="bg-white/15 border border-white/25 rounded-lg px-3.5 py-2.5 text-xs space-y-1 w-full sm:w-auto sm:min-w-[250px]">
              <p>
                <span className="text-emerald-100">Sub-Menu:</span>{" "}
                <span className="font-bold text-amber-300">
                  {activeSubMenu?.label || "-"}
                </span>
              </p>
              <p>
                <span className="text-emerald-100">Partner:</span>{" "}
                <span className="font-semibold text-white">
                  {selectedPartner ? selectedPartner.partnerName : "Not Selected"}
                </span>
              </p>
              <p>
                <span className="text-emerald-100">Firm:</span>{" "}
                <span className="font-semibold text-white">
                  {selectedFirm ? selectedFirm.firmName : "Click firm to open"}
                </span>
              </p>
            </div>
          </div>

          {/* Quick Admin / Masters Strip */}
          {canViewReports && (
            <div className="pt-2.5 border-t border-white/20 flex flex-wrap items-center gap-2 text-[11px]">
              <span className="text-emerald-100 font-semibold uppercase tracking-wide mr-1">
                Masters &amp; Admin:
              </span>
              <Link
                href="/masters/firms"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
              >
                <Building2 className="h-3 w-3" /> Firms
              </Link>
              <Link
                href="/masters/partners"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
              >
                <Users className="h-3 w-3" /> Partners
              </Link>
              <Link
                href="/masters/departments"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
              >
                <Landmark className="h-3 w-3" /> Departments
              </Link>
              <Link
                href="/masters/work-types"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
              >
                <Briefcase className="h-3 w-3" /> Work Types
              </Link>
              {isAdmin && (
                <>
                  <Link
                    href="/users"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
                  >
                    <UserCog className="h-3 w-3" /> Staff
                  </Link>
                  <Link
                    href="/settings"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-white/15 hover:bg-white/25 text-white font-medium"
                  >
                    <Settings className="h-3 w-3" /> Settings
                  </Link>
                </>
              )}
            </div>
          )}
        </div>

        {/* 3-Column Selection Layout */}
        {loading ? (
          <LoadingSpinner label="Loading partners & firms..." />
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 items-start">
            {/* Column 1: 1. SELECT TENDER SUB-MENU (6 Main Items) */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  1. SELECT TENDER SUB-MENU
                </span>
                <span
                  className={`px-2 py-0.5 rounded text-white text-[10px] font-bold uppercase ${
                    activeSubMenu ? "bg-[#0c8f54]" : "bg-amber-600"
                  }`}
                >
                  {activeSubMenu?.label || "Select Menu"}
                </span>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs bg-white">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[#fde8c8] text-slate-900 text-[11px] font-bold uppercase">
                      <th className="py-2 px-3 border-b border-r border-slate-300 w-12 text-center">
                        S.NO
                      </th>
                      <th className="py-2 px-3 border-b border-slate-300 text-center">
                        SUB-MENU NAME
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleSubMenus.map((menu, idx) => {
                      const Icon = menu.icon;
                      const isSelected = activeSubMenu?.id === menu.id;
                      const sn = idx + 1;
                      return (
                        <tr
                          key={menu.id}
                          onClick={() => {
                            setSelectedSubMenuId(menu.id);
                            setSelectedPartnerId("");
                            setSelectedFirmId("");
                          }}
                          className={`cursor-pointer transition-colors ${
                            isSelected
                              ? "bg-[#1f6a3b] text-white"
                              : "bg-[#fef08a] hover:bg-[#fde047] text-slate-900"
                          }`}
                        >
                          <td className="py-2 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                            {sn}
                          </td>
                          <td className="py-2 px-3 border-b border-slate-300/80 text-xs font-bold">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Icon className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">{menu.label}</span>
                              </div>
                              {isSelected && (
                                <span className="h-4 w-4 rounded bg-white text-[#1f6a3b] flex items-center justify-center shrink-0">
                                  <Check className="h-3 w-3 stroke-[3]" />
                                </span>
                              )}
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Column 2: 2. SELECT PARTNER */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  2. SELECT PARTNER
                </span>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs bg-white">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[#fde8c8] text-slate-900 text-[11px] font-bold uppercase">
                      <th className="py-2 px-3 border-b border-r border-slate-300 w-12 text-center">
                        S.NO
                      </th>
                      <th className="py-2 px-3 border-b border-slate-300 text-center">
                        PARTNER NAME
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="bg-[#fef9c3] border-b border-slate-300/80">
                      <td
                        colSpan={2}
                        className="py-1.5 px-3 text-[11px] font-bold text-slate-800"
                      >
                        <div className="flex items-center gap-2">
                          <span className="h-2 w-2 rounded-full bg-[#16a34a] inline-block" />
                          <span>ACTIVE PARTNERS ({partners.length})</span>
                        </div>
                      </td>
                    </tr>

                    <tr
                      onClick={() => {
                        if (!activeSubMenu) {
                          toast.error("Please select a Sub-Menu first (Step 1).");
                          return;
                        }
                        setSelectedPartnerId("ALL");
                        setSelectedFirmId("");
                      }}
                      className={`cursor-pointer transition-colors ${
                        selectedPartnerId === "ALL"
                          ? "bg-[#1f6a3b] text-white"
                          : "bg-[#fef08a] hover:bg-[#fde047] text-slate-900"
                      }`}
                    >
                      <td className="py-2 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                        *
                      </td>
                      <td className="py-2 px-3 border-b border-slate-300/80 text-xs font-bold">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2">
                            <Users className="h-3.5 w-3.5 shrink-0" />
                            <span>All Partners / Direct Firms</span>
                          </div>
                          {selectedPartnerId === "ALL" && (
                            <span className="h-4 w-4 rounded bg-white text-[#1f6a3b] flex items-center justify-center">
                              <Check className="h-3 w-3 stroke-[3]" />
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>

                    {partners.length === 0 ? (
                      <tr className="bg-[#fef08a]">
                        <td
                          colSpan={2}
                          className="py-5 px-3 text-center text-xs text-slate-600"
                        >
                          No active partners found.
                        </td>
                      </tr>
                    ) : (
                      partners.map((p, idx) => {
                        const isSelected = selectedPartnerId === p.id;
                        return (
                          <tr
                            key={p.id}
                            onClick={() => {
                              if (!activeSubMenu) {
                                toast.error("Please select a Sub-Menu first (Step 1).");
                                return;
                              }
                              setSelectedPartnerId(p.id);
                              setSelectedFirmId("");
                            }}
                            className={`cursor-pointer transition-colors ${
                              isSelected
                                ? "bg-[#1f6a3b] text-white"
                                : "bg-[#fef08a] hover:bg-[#fde047] text-slate-900"
                            }`}
                          >
                            <td className="py-2 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                              {idx + 1}
                            </td>
                            <td className="py-2 px-3 border-b border-slate-300/80 text-xs font-bold">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-2 min-w-0">
                                  <User className="h-3.5 w-3.5 shrink-0" />
                                  <span className="truncate">{p.partnerName}</span>
                                </div>
                                {isSelected && (
                                  <span className="h-4 w-4 rounded bg-white text-[#1f6a3b] flex items-center justify-center shrink-0">
                                    <Check className="h-3 w-3 stroke-[3]" />
                                  </span>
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

            {/* Column 3: 3. SELECT FIRM */}
            <div className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  3. SELECT FIRM
                </span>
              </div>

              <div className="border border-slate-300 rounded-xl overflow-x-auto shadow-xs bg-white">
                <table className="w-full border-collapse text-left">
                  <thead>
                    <tr className="bg-[#fde8c8] text-slate-900 text-[11px] font-bold uppercase">
                      <th className="py-2 px-3 border-b border-r border-slate-300 w-12 text-center">
                        S.NO
                      </th>
                      <th className="py-2 px-3 border-b border-slate-300 text-center">
                        FIRM NAME
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {!selectedPartnerId ? (
                      <tr className="bg-[#fef08a]">
                        <td
                          colSpan={2}
                          className="py-5 px-4 text-center text-xs text-slate-700"
                        >
                          <div className="flex flex-col items-center justify-center gap-1.5">
                            <Building2 className="h-5 w-5 text-slate-600" />
                            <span className="font-medium">
                              Please select a partner
                            </span>
                          </div>
                        </td>
                      </tr>
                    ) : (
                      <>
                        <tr
                          onClick={() => {
                            const allFirmObj = { id: "ALL", firmName: "All Firms" };
                            setSelectedFirmId("ALL");
                            navigateToSubMenu(activeSubMenu, allFirmObj);
                          }}
                          className={`cursor-pointer transition-colors ${
                            selectedFirmId === "ALL"
                              ? "bg-[#1f6a3b] text-white"
                              : "bg-[#fef08a] hover:bg-[#fde047] text-slate-900"
                          }`}
                        >
                          <td className="py-2 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                            *
                          </td>
                          <td className="py-2 px-3 border-b border-slate-300/80 text-xs font-bold">
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <Building2 className="h-3.5 w-3.5 shrink-0" />
                                <span className="truncate">All Firms</span>
                              </div>
                              <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                            </div>
                          </td>
                        </tr>
                        {firmsForPartner.length === 0 ? (
                          <tr className="bg-[#fef08a]">
                            <td
                              colSpan={2}
                              className="py-5 px-4 text-center text-xs text-slate-700"
                            >
                              No active firms available.
                            </td>
                          </tr>
                        ) : (
                          firmsForPartner.map((firm, idx) => {
                            const isSelected = selectedFirmId === firm.id;
                            return (
                              <tr
                                key={firm.id}
                                onClick={() => {
                                  setSelectedFirmId(firm.id);
                                  navigateToSubMenu(activeSubMenu, firm);
                                }}
                                className={`cursor-pointer transition-colors ${
                                  isSelected
                                    ? "bg-[#1f6a3b] text-white"
                                    : "bg-[#fef08a] hover:bg-[#fde047] text-slate-900"
                                }`}
                              >
                                <td className="py-2 px-3 border-b border-r border-slate-300/80 text-center text-xs font-bold">
                                  {idx + 1}
                                </td>
                                <td className="py-2 px-3 border-b border-slate-300/80 text-xs font-bold">
                                  <div className="flex items-center justify-between gap-2">
                                    <div className="flex items-center gap-2 min-w-0">
                                      <Building2 className="h-3.5 w-3.5 shrink-0" />
                                      <span className="truncate">{firm.firmName}</span>
                                    </div>
                                    <ArrowRight className="h-3.5 w-3.5 shrink-0" />
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
