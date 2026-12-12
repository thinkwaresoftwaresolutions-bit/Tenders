"use client";

import { useState, useEffect, useMemo } from "react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ListChecks, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";
import {
  BILL_STATUS,
  EMD_STATUS,
  TENDER_STATUS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  isTenderHoldTimeReached,
} from "@/services/tenderService";
import { subscribeToBillingRecords, isBillRecordOverdue } from "@/services/billingService";
import { subscribeToEmdRecords } from "@/services/emdService";
import { recordMatchesPartner } from "@/services/partnerService";
import { formatMonthLabel, getCurrentMonthKey, getTodayISO } from "@/utils/formatters";

const CONTEXT_STORAGE_KEY = "tf_selected_hub_context";
const HUB_EVENT = "tf_hub_context_change";

export function saveHubContext(ctx) {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(CONTEXT_STORAGE_KEY, JSON.stringify(ctx));
    window.dispatchEvent(new Event(HUB_EVENT));
  } catch {
    // ignore storage errors
  }
}

export function clearHubContext() {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(CONTEXT_STORAGE_KEY);
    window.dispatchEvent(new Event(HUB_EVENT));
  } catch {
    // ignore
  }
}

export function readHubContext() {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(CONTEXT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function useHubContext() {
  const [ctx, setCtx] = useState(() => readHubContext());

  useEffect(() => {
    const sync = () => setCtx(readHubContext());
    window.addEventListener(HUB_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => {
      window.removeEventListener(HUB_EVENT, sync);
      window.removeEventListener("storage", sync);
    };
  }, []);

  return ctx;
}

export function matchesHubContext(record, hubContext) {
  if (!record || !hubContext) return true;
  if (hubContext.firmId) {
    if (record.firmId) return record.firmId === hubContext.firmId;
    if (hubContext.firmName && record.firmName) {
      return record.firmName === hubContext.firmName;
    }
    return false;
  }
  if (hubContext.partnerId && hubContext.partnerId !== "ALL") {
    return recordMatchesPartner(record, hubContext.partnerId);
  }
  return true;
}

function getActiveSection(pathname, tab = "") {
  if (
    pathname.startsWith("/tender-search") ||
    pathname.startsWith("/tender-ready") ||
    pathname.startsWith("/tender-fill")
  ) {
    return "tender-fight";
  }
  if (pathname.startsWith("/tender-receive")) {
    return "tender-run";
  }
  if (pathname.startsWith("/bills")) {
    if (
      tab === "current-bill" ||
      tab === "not-ready" ||
      tab === "process" ||
      tab === "hold" ||
      tab === "supervisor" ||
      tab === "sent" ||
      tab === "received"
    ) {
      return "bill-not-ready";
    }
    return "report-26";
  }
  if (pathname.startsWith("/tender-not-receive") || pathname.startsWith("/emd")) {
    return "tender-not-award";
  }
  if (pathname.startsWith("/overdue-tenders")) return "overdue";
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname.startsWith("/dashboard")) return "dashboard";
  if (pathname.startsWith("/masters")) return "masters";
  if (
    pathname.startsWith("/tender-edit") ||
    pathname.startsWith("/users") ||
    pathname.startsWith("/settings")
  ) {
    return "admin";
  }
  return "detail";
}

function getPageTitle(pathname, tab) {
  if (pathname === "/dashboard") return "1. DASHBOARD";
  if (pathname.startsWith("/tender-search")) return "1. TENDER FIGHT (BID AWARD)";
  if (pathname.startsWith("/tender-ready")) return "2. TENDER READY";
  if (pathname.startsWith("/tender-fill")) return "3. TENDER FILL";
  if (pathname.startsWith("/tender-receive")) {
    if (tab === "hold") return "2. TENDER HOLD";
    if (tab === "end") return "3. TENDER END";
    return "1. TENDER RUN";
  }
  if (pathname.startsWith("/tender-not-receive")) return "1. TENDER FIGHT (NOT AWARD)";
  if (pathname.startsWith("/bills")) {
    if (tab === "current-bill") return "1. MAKE CURRENT BILL";
    if (tab === "not-ready") return "2. BILL NOT READY";
    if (tab === "process") return "3. BILL PROCESS";
    if (tab === "hold") return "4. BILL OFFICE HOLD";
    if (tab === "supervisor") return "5. SEND TO SUPERVISOR";
    if (tab === "sent") return "6. BILL DEPARTMENT";
    if (tab === "received") return "7. BILL RECEIVE";
    return "26 REPORT ALL MONTH";
  }
  if (pathname.startsWith("/overdue-tenders")) return "1. 100% END TENDER";
  if (pathname.startsWith("/emd")) {
    if (tab === "receive") return "3. EMD RECEIVE";
    return "2. EMD APPLICATION SEND DEPT";
  }
  if (pathname.startsWith("/reports")) return "1. TENDER REPORTS";
  if (pathname.startsWith("/masters/firms")) return "1. FIRM MASTER";
  if (pathname.startsWith("/masters/partners")) return "2. PARTNER MASTER";
  if (pathname.startsWith("/masters/departments")) return "3. DEPARTMENT MASTER";
  if (pathname.startsWith("/masters/work-types")) return "4. WORK TYPE MASTER";
  if (pathname.startsWith("/tender-edit")) return "1. EDIT TENDERS (ADMIN)";
  if (pathname.startsWith("/users")) return "1. STAFF MANAGEMENT";
  if (pathname.startsWith("/settings")) return "2. SETTINGS";
  if (pathname.startsWith("/tenders")) return "1. TENDER DETAILS & TIMELINE";
  return "TENDER";
}

export function PageContextBar() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { userProfile, isAdmin, canViewReports } = useAuth();

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [emds, setEmds] = useState([]);
  const hubContext = useHubContext();

  useEffect(() => {
    if (!userProfile) return;
    const unsubT = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
    });
    const unsubB = subscribeToBillingRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setBills(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        setBills(
          list.filter(
            (b) => b.createdBy === uid || (b.assignedUserIds || []).includes(uid)
          )
        );
      }
    });
    const unsubE = subscribeToEmdRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setEmds(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        setEmds(
          list.filter(
            (e) => e.createdBy === uid || (e.assignedUserIds || []).includes(uid)
          )
        );
      }
    });

    return () => {
      unsubT();
      unsubB();
      unsubE();
    };
  }, [userProfile]);

  const tab = searchParams?.get("tab") || "";
  const monthParam = searchParams?.get("month") || "";
  const title = getPageTitle(pathname, tab);

  const particulars = useMemo(() => {
    const today = getTodayISO();
    const scopedTenders = tenders.filter((t) => matchesHubContext(t, hubContext));
    const scopedBills = bills.filter((b) => matchesHubContext(b, hubContext));
    const scopedEmds = emds.filter((e) => matchesHubContext(e, hubContext));

    const tenderById = new Map();
    scopedTenders.forEach((t) => tenderById.set(t.id, t));
    const billedTenderIds = new Set(scopedBills.map((b) => b.tenderId));

    const isBillOverdue = (b) =>
      isBillRecordOverdue(
        b,
        tenderById.get(b.tenderId)?.tenderEndDate || b.tenderEndDate || "",
        today
      );

    const overdueUnbilledTendersCount = scopedTenders.filter(
      (t) =>
        t.status === TENDER_STATUS.TENDER_FINAL_END ||
        (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
          !billedTenderIds.has(t.id) &&
          t.tenderEndDate &&
          t.tenderEndDate < today)
    ).length;

    const overdueCount =
      scopedBills.filter(isBillOverdue).length + overdueUnbilledTendersCount;

    const countStatus = (st) => {
      if (st === TENDER_STATUS.TENDER_RECEIVE_RUN) {
        return scopedTenders.filter(
          (t) =>
            t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
            !isTenderHoldTimeReached(t, today)
        ).length;
      }
      if (st === TENDER_STATUS.TENDER_HOLD) {
        return scopedTenders.filter(
          (t) =>
            t.status === TENDER_STATUS.TENDER_HOLD ||
            (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
              isTenderHoldTimeReached(t, today))
        ).length;
      }
      return scopedTenders.filter((t) => t.status === st).length;
    };
    const items = [
      {
        section: "tender-fight",
        label: `TENDER FIGHT (BID AWARD) (${countStatus(TENDER_STATUS.TENDER_SEARCH)})`,
        href: "/tender-search",
      },
      {
        section: "tender-fight",
        label: `TENDER READY (${countStatus(TENDER_STATUS.TENDER_READY)})`,
        href: "/tender-ready",
      },
      {
        section: "tender-fight",
        label: `TENDER FILL (${countStatus(TENDER_STATUS.TENDER_FILL)})`,
        href: "/tender-fill",
      },
      {
        section: "tender-run",
        label: `TENDER RUN (${countStatus(
          TENDER_STATUS.TENDER_RECEIVE_RUN
        )})`,
        href: "/tender-receive",
      },
      {
        section: "tender-run",
        label: `TENDER HOLD (${countStatus(TENDER_STATUS.TENDER_HOLD)})`,
        href: "/tender-receive?tab=hold",
      },
      {
        section: "tender-run",
        label: `TENDER END (${countStatus(TENDER_STATUS.TENDER_END)})`,
        href: "/tender-receive?tab=end",
      },
      {
        section: "tender-not-award",
        label: `TENDER FIGHT (NOT AWARD) (${countStatus(
          TENDER_STATUS.TENDER_NOT_RECEIVE
        )})`,
        href: "/tender-not-receive",
      },
      {
        section: "report-26",
        label: `26 REPORT ALL MONTH (${scopedBills.filter((b) => !isBillOverdue(b)).length})`,
        href: "/bills",
      },
      {
        section: "bill-not-ready",
        label: `MAKE CURRENT BILL (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_CURRENT).length})`,
        href: "/bills?tab=current-bill",
      },
      {
        section: "bill-not-ready",
        label: `BILL NOT READY (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_NOT_READY).length})`,
        href: "/bills?tab=not-ready",
      },
      {
        section: "bill-not-ready",
        label: `BILL PROCESS (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_PROCESS).length})`,
        href: "/bills?tab=process",
      },
      {
        section: "bill-not-ready",
        label: `BILL OFFICE HOLD (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_HOLD).length})`,
        href: "/bills?tab=hold",
      },
      {
        section: "bill-not-ready",
        label: `SEND TO SUPERVISOR (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_SUPERVISOR).length})`,
        href: "/bills?tab=supervisor",
      },
      {
        section: "bill-not-ready",
        label: `BILL DEPARTMENT (${scopedBills.filter((b) => !isBillOverdue(b) && b.status === BILL_STATUS.BILL_SENT).length})`,
        href: "/bills?tab=sent",
      },
      {
        section: "bill-not-ready",
        label: `BILL RECEIVE (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_RECEIVED).length})`,
        href: "/bills?tab=received",
      },
      {
        section: "overdue",
        label: `100% END TENDER (${overdueCount})`,
        href: "/overdue-tenders",
      },
      {
        section: "tender-not-award",
        label: `EMD APPLICATION SEND DEPT (${scopedEmds.filter((e) => e.status === EMD_STATUS.EMD_SENT).length})`,
        href: "/emd?tab=send",
      },
      {
        section: "tender-not-award",
        label: `EMD RECEIVE (${scopedEmds.filter((e) => e.status === EMD_STATUS.EMD_RECEIVED).length})`,
        href: "/emd?tab=receive",
      },
      {
        section: "dashboard",
        label: "DASHBOARD OVERVIEW",
        href: "/dashboard",
      },
    ];

    if (canViewReports) {
      items.push({ section: "reports", label: "TENDER REPORTS", href: "/reports" });
      items.push({ section: "masters", label: "FIRM MASTER", href: "/masters/firms" });
      items.push({ section: "masters", label: "PARTNER MASTER", href: "/masters/partners" });
      items.push({ section: "masters", label: "DEPARTMENT MASTER", href: "/masters/departments" });
      items.push({ section: "masters", label: "WORK TYPE MASTER", href: "/masters/work-types" });
    }
    if (isAdmin) {
      items.push({ section: "admin", label: "EDIT TENDERS (ADMIN)", href: "/tender-edit" });
      items.push({ section: "admin", label: "STAFF MANAGEMENT", href: "/users" });
      items.push({ section: "admin", label: "SETTINGS", href: "/settings" });
    }
    return items;
  }, [tenders, bills, emds, hubContext, canViewReports, isAdmin]);

  const activeSection = getActiveSection(pathname, tab);

  const report26MonthParticulars = useMemo(() => {
    const today = getTodayISO();
    const scopedBills = bills.filter((b) => matchesHubContext(b, hubContext));
    const tenderById = new Map();
    tenders
      .filter((t) => matchesHubContext(t, hubContext))
      .forEach((t) => tenderById.set(t.id, t));

    const pendingBills = scopedBills.filter(
      (b) =>
        !isBillRecordOverdue(
          b,
          tenderById.get(b.tenderId)?.tenderEndDate || b.tenderEndDate || "",
          today
        )
    );

    const monthSet = new Set();
    pendingBills.forEach((b) => {
      if (b.billingMonth && /^\d{4}-\d{2}$/.test(b.billingMonth)) {
        monthSet.add(b.billingMonth);
      }
    });

    const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
    const list = sortedMonths.map((mk, idx) => {
      const cnt = pendingBills.filter((b) => b.billingMonth === mk).length;
      return {
        section: "report-26",
        label: `${idx + 1}. ${formatMonthLabel(mk).toUpperCase()} (${cnt})`,
        href: `/bills?month=${mk}`,
      };
    });
    list.push({
      section: "report-26",
      label: `ALL MONTHS (${pendingBills.length})`,
      href: "/bills?month=ALL",
    });
    return list;
  }, [bills, tenders, hubContext]);

  const sectionParticulars = useMemo(() => {
    if (activeSection === "detail") {
      return [{ section: "detail", label: title, href: pathname }];
    }
    if (activeSection === "report-26") {
      return report26MonthParticulars;
    }
    return particulars
      .filter((item) => item.section === activeSection)
      .map((item, idx) => ({
        ...item,
        label: `${idx + 1}. ${item.label}`,
      }));
  }, [particulars, activeSection, title, pathname, report26MonthParticulars]);

  // Match current route against active section particulars
  const currentValue = useMemo(() => {
    if (activeSection === "report-26") {
      if (monthParam === "ALL") return "/bills?month=ALL";
      if (monthParam) {
        const targetHref = `/bills?month=${monthParam}`;
        const match = sectionParticulars.find((p) => p.href === targetHref);
        if (match) return match.href;
      }
      const currMatch = sectionParticulars.find(
        (p) => p.href === `/bills?month=${getCurrentMonthKey()}`
      );
      if (currMatch) return currMatch.href;
      return sectionParticulars[0]?.href || "/bills?month=ALL";
    }
    const full = tab ? `${pathname}?tab=${tab}` : pathname;
    const exact = sectionParticulars.find((p) => p.href === full);
    if (exact) return exact.href;
    const byPath = sectionParticulars.find((p) => p.href.split("?")[0] === pathname);
    return byPath ? byPath.href : "";
  }, [activeSection, monthParam, pathname, tab, sectionParticulars]);

  if (pathname === "/tender") return null;

  return (
    <div className="space-y-3 mb-5 no-print">
      {/* Row 1: Title + RULES ribbon + Breadcrumb + Red Back Button */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h2 className="text-base sm:text-lg font-bold tracking-tight text-slate-900">
            {title}
          </h2>
          <span className="inline-flex items-center px-2.5 py-0.5 bg-[#1e6b3a] text-white text-[10px] font-bold tracking-wider uppercase rounded-r-full shadow-xs">
            RULES
          </span>
        </div>

        <div className="flex items-center gap-2.5">
          <div className="hidden sm:block text-xs text-slate-400">
            <Link href="/tender" className="hover:text-[#0b6e4f] font-medium">
              Tender
            </Link>{" "}
            <span className="mx-1">&gt;</span>{" "}
            <span className="text-slate-700 font-semibold">{title}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              if (typeof window !== "undefined" && window.history.length > 1) {
                router.back();
              } else {
                router.push("/tender");
              }
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-semibold shadow-xs transition-colors"
            title="Go Back One Step"
          >
            <ArrowLeft className="h-3 w-3" />
            <span>Back</span>
          </button>
        </div>
      </div>

      {/* Row 2: Mint-green PARTICULAR bar + Partner & Firm pills */}
      <div className="bg-[#d3eedb] border border-[#a3d8b5] rounded-xl px-3 sm:px-3.5 py-2 flex flex-col md:flex-row md:items-center justify-between gap-2.5 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2 w-full md:w-auto min-w-0">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#063b2b] uppercase tracking-wide shrink-0">
            <ListChecks className="h-4 w-4 text-[#0b6e4f]" />
            <span>PARTICULAR:</span>
          </div>

          <select
            value={currentValue}
            onChange={(e) => {
              if (e.target.value && e.target.value !== currentValue) {
                router.push(e.target.value);
              }
            }}
            className="w-full sm:w-auto sm:min-w-[270px] max-w-full px-2.5 py-1.5 text-xs font-bold text-slate-900 bg-white border-2 border-[#0b6e4f] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]/20 cursor-pointer"
          >
            {!currentValue && <option value="">-- Select Particular --</option>}
            {sectionParticulars.map((item) => (
              <option key={item.href} value={item.href}>
                {item.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="bg-white border border-[#9fd4b1] rounded-lg px-2.5 py-1 text-xs shadow-2xs">
            <span className="text-slate-500">Partner:</span>{" "}
            <span className="font-bold text-[#063b2b]">
              {hubContext?.partnerName || "All Partners"}
            </span>
          </div>
          <div className="bg-white border border-[#9fd4b1] rounded-lg px-2.5 py-1 text-xs shadow-2xs flex items-center gap-2">
            <div>
              <span className="text-slate-500">Firm:</span>{" "}
              <span className="font-bold text-[#0b6e4f]">
                {hubContext?.firmName || "All Firms"}
              </span>
            </div>
            {(hubContext?.partnerName || hubContext?.firmName) && (
              <button
                type="button"
                onClick={clearHubContext}
                className="text-slate-400 hover:text-rose-600"
                title="Clear Partner & Firm selection"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
