"use client";

import { useState, useEffect, useMemo } from "react";
import { usePathname, useSearchParams, useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Calendar, ListChecks, X } from "lucide-react";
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
import { subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToEmdRecords } from "@/services/emdService";
import { recordMatchesPartner } from "@/services/partnerService";
import { formatMonthLabel, getCurrentMonthKey, getTodayISO } from "@/utils/formatters";
import {
  getBillDateOverdueInfo,
  getChequeReceiveOverdueInfo,
  getOverBillDateEntries,
} from "@/utils/billDateUtils";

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
  if (hubContext.firmId && hubContext.firmId !== "ALL") {
    const firmMatches = record.firmId
      ? record.firmId === hubContext.firmId
      : Boolean(
          hubContext.firmName &&
            record.firmName &&
            record.firmName === hubContext.firmName
        );
    if (!firmMatches) return false;
  }
  if (hubContext.partnerId && hubContext.partnerId !== "ALL") {
    if (!recordMatchesPartner(record, hubContext.partnerId)) return false;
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
  if (pathname.startsWith("/tender-bid-award")) {
    return "tender-bid-award";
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
      tab === "received" ||
      tab === "overdue-time" ||
      tab === "cheque-overdue"
    ) {
      return "bill-not-ready";
    }
    return "report-26";
  }
  if (pathname.startsWith("/tender-not-receive") || pathname.startsWith("/emd")) {
    return "tender-not-award";
  }
  if (pathname.startsWith("/over-bill-date")) return "over-bill-date";
  if (pathname.startsWith("/overdue-tenders")) return "overdue";
  if (pathname.startsWith("/staff-phones")) return "staff-phones";
  if (pathname.startsWith("/labour-attendance/work")) {
    return "labour-attendance-work";
  }
  if (pathname.startsWith("/labour-attendance")) return "labour-attendance";
  if (pathname.startsWith("/bank")) return "bank";
  if (pathname.startsWith("/labour-records/work")) return "labour-work";
  if (pathname.startsWith("/labour-records")) return "labour-records";
  if (pathname.startsWith("/reports")) return "reports";
  if (pathname.startsWith("/dashboard")) return "dashboard";
  if (
    pathname.startsWith("/masters") ||
    pathname.startsWith("/users") ||
    pathname.startsWith("/settings")
  ) {
    return "masters";
  }
  if (pathname.startsWith("/tender-edit")) {
    return "admin";
  }
  return "detail";
}

function getPageTitle(pathname, tab) {
  if (pathname === "/dashboard") return "1. DASHBOARD";
  if (pathname.startsWith("/tender-search")) return "1. TENDER SEARCH";
  if (pathname.startsWith("/tender-ready")) return "2. READY FOR ACTION";
  if (pathname.startsWith("/tender-fill")) {
    if (tab === "technical-done") return "4. TECHNICAL DONE";
    if (tab === "technical-not-done") return "5. TECHNICAL NOT DONE";
    if (tab === "financial-open") return "6. FINANCIAL (OPEN)";
    return "3. TENDER FILL";
  }
  if (pathname.startsWith("/tender-bid-award")) return "1. TENDER FIGHT (BID AWARD)";
  if (pathname.startsWith("/tender-receive")) {
    if (tab === "hold") return "2. TENDER HOLD";
    if (tab === "end") return "3. TENDER END";
    return "1. TENDER RUN";
  }
  if (pathname.startsWith("/tender-not-receive")) return "1. TENDER FIGHT (NOT AWARD)";
  if (pathname.startsWith("/bills")) {
    if (
      tab === "current-bill" ||
      tab === "not-ready" ||
      tab === "process" ||
      tab === "hold" ||
      tab === "supervisor" ||
      tab === "sent" ||
      tab === "received" ||
      tab === "overdue-time" ||
      tab === "cheque-overdue"
    ) {
      return "MAKE CURRENT BILL";
    }
    return "26 REPORT ALL MONTH";
  }
  if (pathname.startsWith("/over-bill-date")) return "1. VIEW BILL TIME LIMIT CROSS REPORT";
  if (pathname.startsWith("/overdue-tenders")) {
    if (tab === "make-application") return "2. MAKE APPLICATION";
    if (tab === "app-sent") return "3. APPLICATION DEPARTMENT SEND";
    if (tab === "amount-received") return "4. AMOUNT RECEIVED";
    return "1. 100% END TENDER";
  }
  if (pathname.startsWith("/staff-phones")) return "1. STAFFS PHONE NUMBER";
  if (pathname.startsWith("/labour-attendance/work")) {
    if (tab === "salary") return "2. SALARY SHEET";
    if (tab === "neft") return "3. SALARY NEFT SHEET";
    return "1. LABOUR ATTENDENCE";
  }
  if (pathname.startsWith("/labour-attendance")) {
    return "1. LABOUR ATTENDENCE";
  }
  if (pathname.startsWith("/bank")) {
    if (tab === "balance-sheet") return "2. BALANCE SHEET";
    return "1. BANK";
  }
  if (pathname.startsWith("/labour-records/work")) {
    if (tab === "due") return "2. DUE LABOUR DATA";
    if (tab === "current") return "3. CURRENT LABOUR DATA";
    if (tab === "left") return "4. LEFT LABOUR";
    return "1. LABOUR JOINING FORM";
  }
  if (pathname.startsWith("/labour-records")) return "1. LABOUR RECORD";
  if (pathname.startsWith("/emd")) {
    if (tab === "receive") return "3. EMD RECEIVE";
    return "2. EMD APPLICATION SEND DEPT";
  }
  if (pathname.startsWith("/reports")) return "1. TENDER REPORTS";
  if (pathname.startsWith("/masters/firms")) return "1. FIRM MASTER";
  if (pathname.startsWith("/masters/partners")) return "2. PARTNER MASTER";
  if (pathname.startsWith("/masters/departments")) return "3. DEPARTMENT MASTER";
  if (pathname.startsWith("/masters/work-types")) return "4. WORK TYPE MASTER";
  if (pathname.startsWith("/masters/branches")) return "5. BRANCH MASTER";
  if (pathname.startsWith("/masters/banks")) return "6. BANK MASTER";
  if (pathname.startsWith("/tender-edit")) return "1. EDIT TENDERS (ADMIN)";
  if (pathname.startsWith("/users")) return "7. STAFF MASTER";
  if (pathname.startsWith("/settings")) return "8. SETTINGS MASTER";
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
  const subParam = searchParams?.get("sub") || "";
  const monthParam = searchParams?.get("month") || "";
  const tenderIdParam = searchParams?.get("tenderId") || "";
  const title = getPageTitle(pathname, tab);

  const tenderById = useMemo(() => {
    const map = {};
    tenders.forEach((t) => {
      map[t.id] = t;
    });
    return map;
  }, [tenders]);

  const isOverdueTimeBill = useMemo(
    () => (bill) =>
      Boolean(
        getBillDateOverdueInfo(
          bill,
          tenderById[bill.tenderId] || null,
          getTodayISO()
        )
      ),
    [tenderById]
  );

  const isChequeOverdueBill = useMemo(
    () => (bill) =>
      Boolean(
        getChequeReceiveOverdueInfo(
          bill,
          tenderById[bill.tenderId] || null,
          getTodayISO()
        )
      ),
    [tenderById]
  );

  const particulars = useMemo(() => {
    const today = getTodayISO();
    const scopedTenders = tenders.filter((t) => matchesHubContext(t, hubContext));
    const scopedBills = bills.filter((b) => matchesHubContext(b, hubContext));
    const scopedEmds = emds.filter((e) => matchesHubContext(e, hubContext));

    const overdueCount = scopedTenders.filter(
      (t) => t.status === TENDER_STATUS.TENDER_FINAL_END
    ).length;
    const overBillDateCount = getOverBillDateEntries(
      scopedTenders,
      scopedBills,
      today
    ).length;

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
        label: `TENDER SEARCH (${countStatus(TENDER_STATUS.TENDER_SEARCH)})`,
        href: "/tender-search",
      },
      {
        section: "tender-fight",
        label: `READY FOR ACTION (${countStatus(TENDER_STATUS.TENDER_READY)})`,
        href: "/tender-ready",
      },
      {
        section: "tender-fight",
        label: `TENDER FILL (${countStatus(TENDER_STATUS.TENDER_FILL)})`,
        href: "/tender-fill",
      },
      {
        section: "tender-fight",
        label: `TECHNICAL DONE (${countStatus(
          TENDER_STATUS.TENDER_TECHNICAL_DONE
        )})`,
        href: "/tender-fill?tab=technical-done",
      },
      {
        section: "tender-fight",
        label: `TECHNICAL NOT DONE (${countStatus(
          TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE
        )})`,
        href: "/tender-fill?tab=technical-not-done",
      },
      {
        section: "tender-fight",
        label: `FINANCIAL (OPEN) (${countStatus(
          TENDER_STATUS.TENDER_FINANCIAL_OPEN
        )})`,
        href: "/tender-fill?tab=financial-open",
      },
      {
        section: "tender-bid-award",
        label: `TENDER FIGHT (BID AWARD) (${countStatus(
          TENDER_STATUS.TENDER_BID_AWARD
        )})`,
        href: "/tender-bid-award",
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
        label: `26 REPORT ALL MONTH (${scopedBills.length})`,
        href: "/bills",
      },
      {
        section: "bill-not-ready",
        label: `BILL NOT READY (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_NOT_READY || b.status === BILL_STATUS.BILL_CURRENT).length})`,
        href: "/bills?tab=not-ready",
      },
      {
        section: "bill-not-ready",
        label: `BILL PROCESS (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_PROCESS).length})`,
        href: "/bills?tab=process",
      },
      {
        section: "bill-not-ready",
        label: `BILL OFFICE HOLD (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_HOLD).length})`,
        href: "/bills?tab=hold",
      },
      {
        section: "bill-not-ready",
        label: `SEND TO SUPERVISOR (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_SUPERVISOR).length})`,
        href: "/bills?tab=supervisor",
      },
      {
        section: "bill-not-ready",
        label: `BILL DEPARTMENT SEND (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_SENT).length})`,
        href: "/bills?tab=sent",
      },
      {
        section: "bill-not-ready",
        label: `PAYMENT RECEIVE (${scopedBills.filter((b) => b.status === BILL_STATUS.BILL_RECEIVED).length})`,
        href: "/bills?tab=received",
      },
      {
        section: "bill-not-ready",
        label: `BILL DATE OVER DUE (${scopedBills.filter(isOverdueTimeBill).length})`,
        href: "/bills?tab=overdue-time",
      },
      {
        section: "bill-not-ready",
        label: `CHEQUE RECEIVE OVERDUE (${scopedBills.filter(isChequeOverdueBill).length})`,
        href: "/bills?tab=cheque-overdue",
      },
      {
        section: "over-bill-date",
        label: `VIEW BILL TIME LIMIT CROSS REPORT (${overBillDateCount})`,
        href: "/over-bill-date",
      },
      {
        section: "overdue",
        label: `100% END (${overdueCount})`,
        href: "/overdue-tenders",
      },
      {
        section: "overdue",
        label: `MAKE APPLICATION (${countStatus(
          TENDER_STATUS.TENDER_MAKE_APPLICATION
        )})`,
        href: "/overdue-tenders?tab=make-application",
      },
      {
        section: "overdue",
        label: `APPLICATION DEPARTMENT SEND (${countStatus(
          TENDER_STATUS.TENDER_APP_SENT
        )})`,
        href: "/overdue-tenders?tab=app-sent",
      },
      {
        section: "overdue",
        label: `AMOUNT RECEIVED (${countStatus(
          TENDER_STATUS.TENDER_AMOUNT_RECEIVED
        )})`,
        href: "/overdue-tenders?tab=amount-received",
      },
      {
        section: "staff-phones",
        label: `STAFFS PHONE NUMBER (${scopedTenders.length})`,
        href: "/staff-phones",
      },
      {
        section: "labour-records",
        label: `LABOUR RECORD (${
          scopedBills.filter((b) => b.status !== BILL_STATUS.BILL_PENDING).length
        })`,
        href: "/labour-records",
      },
      {
        section: "bank",
        label: "BANK",
        href: "/bank",
      },
      {
        section: "bank",
        label: "BALANCE SHEET",
        href: "/bank?tab=balance-sheet",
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
      items.push({ section: "masters", label: "BRANCH MASTER", href: "/masters/branches" });
      items.push({ section: "masters", label: "BANK MASTER", href: "/masters/banks" });
    }
    if (isAdmin) {
      items.push({ section: "admin", label: "EDIT TENDERS (ADMIN)", href: "/tender-edit" });
      items.push({ section: "masters", label: "STAFF MASTER", href: "/users" });
      items.push({ section: "masters", label: "SETTINGS MASTER", href: "/settings" });
    }
    return items;
  }, [tenders, bills, emds, hubContext, canViewReports, isAdmin, isOverdueTimeBill, isChequeOverdueBill]);

  const activeSection = getActiveSection(pathname, tab);

  const billStageMonthFilter = useMemo(() => {
    if (activeSection !== "bill-not-ready") {
      return { total: 0, options: [] };
    }
    const effectiveTab = tab === "current-bill" ? "not-ready" : tab;
    const stageBills = bills.filter((b) => {
      if (!matchesHubContext(b, hubContext)) return false;
      if (effectiveTab === "not-ready") {
        return (
          b.status === BILL_STATUS.BILL_NOT_READY ||
          b.status === BILL_STATUS.BILL_CURRENT
        );
      }
      if (effectiveTab === "process") return b.status === BILL_STATUS.BILL_PROCESS;
      if (effectiveTab === "hold") return b.status === BILL_STATUS.BILL_HOLD;
      if (effectiveTab === "supervisor") return b.status === BILL_STATUS.BILL_SUPERVISOR;
      if (effectiveTab === "sent") return b.status === BILL_STATUS.BILL_SENT;
      if (effectiveTab === "received") return b.status === BILL_STATUS.BILL_RECEIVED;
      if (effectiveTab === "overdue-time") {
        if (!isOverdueTimeBill(b)) return false;
        if (subParam === "all") return true;
        const stage = b.overdueTimeStage || "PENDING";
        const subStageMap = {
          "pf-esic": "PF_ESIC",
          gst: "GST",
          editing: "EDITING",
          "calling-1": "CALLING_1",
          "calling-2": "CALLING_2",
          "calling-3": "CALLING_3",
          "calling-4": "CALLING_4",
        };
        if (subParam && subStageMap[subParam]) {
          return stage === subStageMap[subParam];
        }
        return !b.overdueTimeStage || stage === "PENDING";
      }
      if (effectiveTab === "cheque-overdue") {
        if (!isChequeOverdueBill(b)) return false;
        if (subParam === "all") return true;
        const stage = b.chequeOverdueStage || "PENDING";
        const chequeSubMap = {
          "calling-1": "CALLING_1",
          "calling-2": "CALLING_2",
          "calling-3": "CALLING_3",
          "calling-4": "CALLING_4",
        };
        if (subParam && chequeSubMap[subParam]) {
          return stage === chequeSubMap[subParam];
        }
        return !b.chequeOverdueStage || !Object.values(chequeSubMap).includes(stage);
      }
      return false;
    });
    const counts = new Map();
    stageBills.forEach((b) => {
      if (!b.billingMonth) return;
      counts.set(b.billingMonth, (counts.get(b.billingMonth) || 0) + 1);
    });
    const options = Array.from(counts.entries())
      .sort((a, b) => b[0].localeCompare(a[0]))
      .map(([key, count]) => ({
        value: key,
        label: `${formatMonthLabel(key)} (${count})`,
      }));
    return { total: stageBills.length, options };
  }, [activeSection, tab, subParam, bills, hubContext, isOverdueTimeBill, isChequeOverdueBill]);

  const labourRecordMonthParticulars = useMemo(() => {
    const sentBills = bills.filter(
      (b) =>
        b.status !== BILL_STATUS.BILL_PENDING && matchesHubContext(b, hubContext)
    );
    const monthSet = new Set();
    sentBills.forEach((b) => {
      if (b.billingMonth && /^\d{4}-\d{2}$/.test(b.billingMonth)) {
        monthSet.add(b.billingMonth);
      }
    });
    const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
    return sortedMonths.map((mk, idx) => {
      const cnt = sentBills.filter((b) => b.billingMonth === mk).length;
      return {
        section: "labour-records",
        label: `${idx + 1}. ${formatMonthLabel(mk).toUpperCase()} (${cnt})`,
        href: `/labour-records?month=${mk}`,
      };
    });
  }, [bills, hubContext]);

  const report26MonthParticulars = useMemo(() => {
    const pendingBills = bills.filter((b) => matchesHubContext(b, hubContext));

    const monthSet = new Set();
    pendingBills.forEach((b) => {
      if (b.billingMonth && /^\d{4}-\d{2}$/.test(b.billingMonth)) {
        monthSet.add(b.billingMonth);
      }
    });

    const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
    return sortedMonths.map((mk, idx) => {
      const cnt = pendingBills.filter((b) => b.billingMonth === mk).length;
      return {
        section: "report-26",
        label: `${idx + 1}. ${formatMonthLabel(mk).toUpperCase()} (${cnt})`,
        href: `/bills?month=${mk}`,
      };
    });
  }, [bills, hubContext]);

  const labourAttendanceMonthParticulars = useMemo(() => {
    const sentBills = bills.filter(
      (b) =>
        b.status !== BILL_STATUS.BILL_PENDING && matchesHubContext(b, hubContext)
    );
    const monthSet = new Set();
    sentBills.forEach((b) => {
      if (b.billingMonth && /^\d{4}-\d{2}$/.test(b.billingMonth)) {
        monthSet.add(b.billingMonth);
      }
    });
    const sortedMonths = Array.from(monthSet).sort((a, b) => a.localeCompare(b));
    return sortedMonths.map((mk, idx) => {
      const cnt = sentBills.filter((b) => b.billingMonth === mk).length;
      return {
        section: "labour-attendance",
        label: `${idx + 1}. ${formatMonthLabel(mk).toUpperCase()} (${cnt})`,
        href: `/labour-attendance?month=${mk}`,
      };
    });
  }, [bills, hubContext]);

  const labourAttendanceWorkParticulars = useMemo(() => {
    const params = new URLSearchParams();
    if (tenderIdParam) params.set("tenderId", tenderIdParam);
    if (monthParam) params.set("month", monthParam);
    const baseQuery = params.toString();
    const prefix = baseQuery
      ? `/labour-attendance/work?${baseQuery}`
      : `/labour-attendance/work`;
    const sep = prefix.includes("?") ? "&" : "?";
    return [
      {
        section: "labour-attendance-work",
        label: "1. LABOUR ATTENDENCE",
        href: `${prefix}${sep}tab=attendance`,
      },
      {
        section: "labour-attendance-work",
        label: "2. SALARY SHEET",
        href: `${prefix}${sep}tab=salary`,
      },
      {
        section: "labour-attendance-work",
        label: "3. SALARY NEFT SHEET",
        href: `${prefix}${sep}tab=neft`,
      },
    ];
  }, [tenderIdParam, monthParam]);

  const sectionParticulars = useMemo(() => {
    if (activeSection === "detail") {
      return [{ section: "detail", label: title, href: pathname }];
    }
    if (activeSection === "labour-work") {
      const params = new URLSearchParams();
      if (tenderIdParam) params.set("tenderId", tenderIdParam);
      if (monthParam) params.set("month", monthParam);
      const baseQuery = params.toString();
      const prefix = baseQuery
        ? `/labour-records/work?${baseQuery}`
        : `/labour-records/work`;
      const sep = prefix.includes("?") ? "&" : "?";
      return [
        { section: "labour-work", label: "1. LABOUR JOINING FORM", href: `${prefix}${sep}tab=joining` },
        { section: "labour-work", label: "2. DUE LABOUR DATA", href: `${prefix}${sep}tab=due` },
        { section: "labour-work", label: "3. CURRENT LABOUR DATA", href: `${prefix}${sep}tab=current` },
        { section: "labour-work", label: "4. LEFT LABOUR", href: `${prefix}${sep}tab=left` },
      ];
    }
    if (activeSection === "labour-attendance-work") {
      return labourAttendanceWorkParticulars;
    }
    if (activeSection === "labour-attendance") {
      return labourAttendanceMonthParticulars;
    }
    if (activeSection === "labour-records") {
      return labourRecordMonthParticulars;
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
  }, [particulars, activeSection, title, pathname, report26MonthParticulars, labourRecordMonthParticulars, labourAttendanceMonthParticulars, labourAttendanceWorkParticulars, tenderIdParam, monthParam]);

  // Match current route against active section particulars
  const currentValue = useMemo(() => {
    const normalizedPath =
      pathname && pathname !== "/" ? pathname.replace(/\/+$/, "") : pathname;
    if (activeSection === "labour-work") {
      const effectiveTab = tab || "joining";
      const target = sectionParticulars.find((p) =>
        p.href.includes(`tab=${effectiveTab}`)
      );
      return target ? target.href : sectionParticulars[0]?.href || "";
    }
    if (activeSection === "labour-attendance-work") {
      const effectiveTab = tab || "attendance";
      const target = sectionParticulars.find((p) =>
        p.href.includes(`tab=${effectiveTab}`)
      );
      return target ? target.href : sectionParticulars[0]?.href || "";
    }
    if (activeSection === "labour-attendance") {
      if (monthParam && monthParam !== "ALL") {
        const targetHref = `/labour-attendance?month=${monthParam}`;
        const match = sectionParticulars.find((p) => p.href === targetHref);
        if (match) return match.href;
      }
      const currMatch = sectionParticulars.find(
        (p) => p.href === `/labour-attendance?month=${getCurrentMonthKey()}`
      );
      if (currMatch) return currMatch.href;
      return sectionParticulars[0]?.href || "";
    }
    if (activeSection === "labour-records") {
      if (monthParam && monthParam !== "ALL") {
        const targetHref = `/labour-records?month=${monthParam}`;
        const match = sectionParticulars.find((p) => p.href === targetHref);
        if (match) return match.href;
      }
      const currMatch = sectionParticulars.find(
        (p) => p.href === `/labour-records?month=${getCurrentMonthKey()}`
      );
      if (currMatch) return currMatch.href;
      return sectionParticulars[0]?.href || "";
    }
    if (activeSection === "report-26") {
      if (monthParam) {
        const targetHref = `/bills?month=${monthParam}`;
        const match = sectionParticulars.find((p) => p.href === targetHref);
        if (match) return match.href;
      }
      const currMatch = sectionParticulars.find(
        (p) => p.href === `/bills?month=${getCurrentMonthKey()}`
      );
      if (currMatch) return currMatch.href;
      return sectionParticulars[0]?.href || "";
    }
    const effectiveTab = tab === "current-bill" ? "not-ready" : tab;
    const full = effectiveTab ? `${normalizedPath}?tab=${effectiveTab}` : normalizedPath;
    const exact = sectionParticulars.find((p) => p.href === full);
    if (exact) return exact.href;
    const byPath = sectionParticulars.find((p) => p.href.split("?")[0] === normalizedPath);
    return byPath ? byPath.href : "";
  }, [activeSection, monthParam, pathname, tab, sectionParticulars]);

  if (pathname === "/tender" || pathname === "/masters") return null;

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
          {activeSection === "bill-not-ready" && (
            <div className="bg-white border border-[#9fd4b1] rounded-lg px-2 py-0.5 text-xs shadow-2xs flex items-center gap-1.5">
              <Calendar className="h-3.5 w-3.5 text-[#0b6e4f] shrink-0" />
              <select
                value={monthParam}
                onChange={(e) => {
                  const nextMonth = e.target.value;
                  const effectiveTab = tab === "current-bill" ? "not-ready" : tab;
                  const params = new URLSearchParams();
                  if (effectiveTab) params.set("tab", effectiveTab);
                  if (
                    (effectiveTab === "overdue-time" ||
                      effectiveTab === "cheque-overdue") &&
                    subParam &&
                    subParam !== "pending"
                  ) {
                    params.set("sub", subParam);
                  }
                  if (nextMonth) params.set("month", nextMonth);
                  router.push(`/bills?${params.toString()}`);
                }}
                className="py-0.5 pr-1 text-xs font-semibold text-slate-800 bg-transparent focus:outline-none cursor-pointer"
                aria-label="Filter by Billing Month"
              >
                <option value="">All Months ({billStageMonthFilter.total})</option>
                {billStageMonthFilter.options.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>
          )}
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
