"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  FileSpreadsheet,
  Search,
  ClipboardCheck,
  FileSignature,
  CheckCircle2,
  XCircle,
  Receipt,
  Wallet,
  ShieldAlert,
  ShieldCheck,
  Calendar,
  Clock,
  Activity,
  IndianRupee,
  BarChart3,
  ArrowRight,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { StatusBadge } from "@/components/common/StatusBadge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import {
  TENDER_STATUS,
  BILL_STATUS,
  EMD_STATUS,
  USER_ROLES,
  USER_ROLE_LABELS,
} from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  getEffectiveTenderStatus,
} from "@/services/tenderService";
import { subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToEmdRecords } from "@/services/emdService";
import { getRecentActivities } from "@/services/activityService";
import { getCompanySettings } from "@/services/settingsService";
import { ensureClosingSoonNotification } from "@/services/notificationService";
import {
  formatCurrency,
  formatDate,
  formatDateTime,
  getDaysRemaining,
  getTodayISO,
  toTimestampMillis,
} from "@/utils/formatters";

export default function DashboardPage() {
  const { userProfile, canViewReports } = useAuth();

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [emds, setEmds] = useState([]);
  const [activities, setActivities] = useState([]);
  const [closingAlertDays, setClosingAlertDays] = useState(5);
  const [loading, setLoading] = useState(true);

  const [dateRangeMode, setDateRangeMode] = useState("ALL");
  const [customStart, setCustomStart] = useState("");
  const [customEnd, setCustomEnd] = useState("");

  useEffect(() => {
    if (!userProfile) return;

    const unsubT = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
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

    getRecentActivities(12).then(setActivities).catch(() => {});
    getCompanySettings()
      .then((s) => setClosingAlertDays(Number(s?.closingAlertDays || 5)))
      .catch(() => {});

    return () => {
      unsubT();
      unsubB();
      unsubE();
    };
  }, [userProfile]);

  useEffect(() => {
    if (!userProfile || tenders.length === 0) return;
    const activeStages = new Set([
      TENDER_STATUS.TENDER_SEARCH,
      TENDER_STATUS.TENDER_READY,
      TENDER_STATUS.TENDER_FILL,
    ]);
    tenders.forEach((t) => {
      if (!activeStages.has(t.status)) return;
      const days = getDaysRemaining(t.tenderEndDate);
      if (days !== null && days >= 0 && days <= closingAlertDays) {
        ensureClosingSoonNotification(t, days, userProfile).catch(() => {});
      }
    });
  }, [tenders, closingAlertDays, userProfile]);

  const dateBounds = useMemo(() => {
    const today = getTodayISO();
    const now = new Date();
    if (dateRangeMode === "TODAY") {
      return { start: today, end: today };
    }
    if (dateRangeMode === "WEEK") {
      const startObj = new Date(now);
      startObj.setDate(now.getDate() - now.getDay());
      return { start: startObj.toISOString().slice(0, 10), end: today };
    }
    if (dateRangeMode === "MONTH") {
      const s = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-01`;
      return { start: s, end: today };
    }
    if (dateRangeMode === "CUSTOM") {
      return { start: customStart || "", end: customEnd || "" };
    }
    return { start: "", end: "" };
  }, [dateRangeMode, customStart, customEnd]);

  const filteredTenders = useMemo(() => {
    const { start, end } = dateBounds;
    if (!start && !end) return tenders;
    return tenders.filter((t) => {
      let cmp = t.tenderStartDate;
      if (!cmp && t.createdAt) {
        const ms = toTimestampMillis(t.createdAt);
        if (ms) cmp = new Date(ms).toISOString().slice(0, 10);
      }
      if (!cmp) return false;
      if (start && cmp < start) return false;
      if (end && cmp > end) return false;
      return true;
    });
  }, [tenders, dateBounds]);

  const filteredBills = useMemo(() => {
    const { start, end } = dateBounds;
    if (!start && !end) return bills;
    return bills.filter((b) => {
      let cmp = b.departmentSendDate || b.workOrderDate;
      if (!cmp && b.createdAt) {
        const ms = toTimestampMillis(b.createdAt);
        if (ms) cmp = new Date(ms).toISOString().slice(0, 10);
      }
      if (!cmp) return false;
      if (start && cmp < start) return false;
      if (end && cmp > end) return false;
      return true;
    });
  }, [bills, dateBounds]);

  const filteredEmds = useMemo(() => {
    const { start, end } = dateBounds;
    if (!start && !end) return emds;
    return emds.filter((e) => {
      let cmp = e.applicationDate || e.receivedDate;
      if (!cmp && e.createdAt) {
        const ms = toTimestampMillis(e.createdAt);
        if (ms) cmp = new Date(ms).toISOString().slice(0, 10);
      }
      if (!cmp) return false;
      if (start && cmp < start) return false;
      if (end && cmp > end) return false;
      return true;
    });
  }, [emds, dateBounds]);

  const stats = useMemo(() => {
    const countByStatus = (status) =>
      filteredTenders.filter((t) => getEffectiveTenderStatus(t) === status).length;

    const billsPending = filteredBills.filter(
      (b) => b.status !== BILL_STATUS.BILL_RECEIVED
    );
    const billsReceived = filteredBills.filter(
      (b) => b.status === BILL_STATUS.BILL_RECEIVED
    );
    const emdPending = filteredEmds.filter(
      (e) => e.status !== EMD_STATUS.EMD_RECEIVED
    );
    const emdReceived = filteredEmds.filter(
      (e) => e.status === EMD_STATUS.EMD_RECEIVED
    );

    const totalTenderValue = filteredTenders.reduce(
      (sum, t) => sum + Number(t.tenderValue || 0),
      0
    );
    const awardedTenderValue = filteredTenders
      .filter((t) => t.status === TENDER_STATUS.TENDER_RECEIVE_RUN)
      .reduce((sum, t) => sum + Number(t.tenderValue || 0), 0);

    const totalEmdValue = filteredTenders.reduce(
      (sum, t) => sum + Number(t.emdAmount || 0),
      0
    );
    const pendingEmdRefundValue = emdPending.reduce(
      (sum, e) => sum + Number(e.emdAmount || 0),
      0
    );
    const receivedEmdRefundValue = emdReceived.reduce(
      (sum, e) => sum + Number(e.receivedAmount || 0),
      0
    );

    const totalBilledValue = filteredBills.reduce(
      (sum, b) => sum + Number(b.billAmount || 0),
      0
    );
    const totalCollectedValue = filteredBills.reduce(
      (sum, b) => sum + Number(b.receivedAmount || 0),
      0
    );

    return {
      totalTenders: filteredTenders.length,
      searchCount: countByStatus(TENDER_STATUS.TENDER_SEARCH),
      readyCount: countByStatus(TENDER_STATUS.TENDER_READY),
      fillCount: countByStatus(TENDER_STATUS.TENDER_FILL),
      receiveCount: countByStatus(TENDER_STATUS.TENDER_RECEIVE_RUN),
      notReceiveCount: countByStatus(TENDER_STATUS.TENDER_NOT_RECEIVE),
      billsPendingCount: billsPending.length,
      billsReceivedCount: billsReceived.length,
      emdPendingCount: emdPending.length,
      emdReceivedCount: emdReceived.length,
      totalTenderValue,
      awardedTenderValue,
      totalEmdValue,
      pendingEmdRefundValue,
      receivedEmdRefundValue,
      totalBilledValue,
      totalCollectedValue,
      billsPendingList: billsPending.slice(0, 6),
      emdPendingList: emdPending.slice(0, 6),
    };
  }, [filteredTenders, filteredBills, filteredEmds]);

  const monthStats = useMemo(() => {
    const map = {};
    filteredTenders.forEach((t) => {
      const m = (t.tenderStartDate || "").slice(0, 7) || "Unknown";
      if (!map[m]) map[m] = { month: m, count: 0, value: 0, won: 0 };
      map[m].count += 1;
      map[m].value += Number(t.tenderValue || 0);
      if (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN) map[m].won += 1;
    });
    return Object.values(map)
      .sort((a, b) => b.month.localeCompare(a.month))
      .slice(0, 6);
  }, [filteredTenders]);

  const firmStats = useMemo(() => {
    const map = {};
    filteredTenders.forEach((t) => {
      const key = t.firmName || "Unassigned";
      if (!map[key]) map[key] = { name: key, count: 0, value: 0, won: 0 };
      map[key].count += 1;
      map[key].value += Number(t.tenderValue || 0);
      if (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN) map[key].won += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [filteredTenders]);

  const deptStats = useMemo(() => {
    const map = {};
    filteredTenders.forEach((t) => {
      const key = t.departmentName || "Unassigned";
      if (!map[key]) map[key] = { name: key, count: 0, value: 0, won: 0 };
      map[key].count += 1;
      map[key].value += Number(t.tenderValue || 0);
      if (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN) map[key].won += 1;
    });
    return Object.values(map).sort((a, b) => b.count - a.count).slice(0, 6);
  }, [filteredTenders]);

  const upcomingClosings = useMemo(() => {
    const active = new Set([
      TENDER_STATUS.TENDER_SEARCH,
      TENDER_STATUS.TENDER_READY,
      TENDER_STATUS.TENDER_FILL,
    ]);
    return tenders
      .filter((t) => active.has(t.status) && t.tenderEndDate)
      .map((t) => ({ ...t, daysLeft: getDaysRemaining(t.tenderEndDate) }))
      .filter((t) => t.daysLeft !== null && t.daysLeft <= 14)
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 6);
  }, [tenders]);

  const topHighlightCards = [
    {
      label: "TOTAL TENDERS",
      value: stats.totalTenders,
      subtitle: "All active & archived tenders",
      icon: FileSpreadsheet,
      href: "/tender-search",
      borderTop: "border-t-[#063b2b]",
      iconBg: "bg-[#063b2b] text-white",
    },
    {
      label: "TENDER RUN",
      value: stats.receiveCount,
      subtitle: "Awarded & running contracts",
      icon: CheckCircle2,
      href: "/tender-receive",
      borderTop: "border-t-emerald-600",
      iconBg: "bg-emerald-600 text-white",
    },
    {
      label: "BILLS PENDING",
      value: stats.billsPendingCount,
      subtitle: "Pending, Hold & Sent bills",
      icon: Receipt,
      href: "/bills",
      borderTop: "border-t-purple-600",
      iconBg: "bg-purple-600 text-white",
    },
    {
      label: "EMD PENDING",
      value: stats.emdPendingCount,
      subtitle: `${stats.emdReceivedCount} refund(s) received`,
      icon: ShieldAlert,
      href: "/emd?tab=send",
      borderTop: "border-t-rose-600",
      iconBg: "bg-rose-600 text-white",
      badge: stats.emdPendingCount > 0 ? "Action Needed" : null,
    },
  ];

  const pipelineCards = [
    {
      label: "1. TENDER FIGHT (BID AWARD)",
      value: stats.searchCount,
      icon: Search,
      href: "/tender-search",
      cardStyle: "border-sky-200 bg-sky-50/40",
      iconBg: "bg-sky-500 text-white",
    },
    {
      label: "2. TENDER READY",
      value: stats.readyCount,
      icon: ClipboardCheck,
      href: "/tender-ready",
      cardStyle: "border-amber-200 bg-amber-50/40",
      iconBg: "bg-amber-500 text-white",
    },
    {
      label: "3. TENDER FILL",
      value: stats.fillCount,
      icon: FileSignature,
      href: "/tender-fill",
      cardStyle: "border-indigo-200 bg-indigo-50/40",
      iconBg: "bg-indigo-600 text-white",
    },
    {
      label: "4. TENDER RUN",
      value: stats.receiveCount,
      icon: CheckCircle2,
      href: "/tender-receive",
      cardStyle: "border-emerald-200 bg-emerald-50/40",
      iconBg: "bg-emerald-600 text-white",
    },
    {
      label: "5. FIGHT (NOT AWARD)",
      value: stats.notReceiveCount,
      icon: XCircle,
      href: "/tender-not-receive",
      cardStyle: "border-rose-200 bg-rose-50/40",
      iconBg: "bg-rose-600 text-white",
    },
    {
      label: "BILLS RECEIVED",
      value: stats.billsReceivedCount,
      icon: Wallet,
      href: "/bills?tab=received",
      cardStyle: "border-teal-200 bg-teal-50/40",
      iconBg: "bg-teal-600 text-white",
    },
    {
      label: "EMD RECEIVED",
      value: stats.emdReceivedCount,
      icon: ShieldCheck,
      href: "/emd?tab=receive",
      cardStyle: "border-emerald-200 bg-emerald-50/40",
      iconBg: "bg-[#0b6e4f] text-white",
    },
  ];

  return (
    <DashboardShell>
      <div className="space-y-6">
        {/* Signature Dark Forest Green Welcome Banner */}
        <div className="rounded-2xl bg-gradient-to-r from-[#063b2b] via-[#0b5a41] to-[#117a56] text-white px-6 py-5 shadow-md flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight">
                Welcome, {userProfile?.name || userProfile?.email}
              </h1>
              <span className="px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-white/15 border border-white/20 text-emerald-100">
                {USER_ROLE_LABELS[userProfile?.role] || "TENDER OVERVIEW"}
              </span>
            </div>
            <p className="text-xs text-emerald-100/85">
              High-level overview of tender lifecycle pipeline, billing collections, and EMD refund tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/tender-search"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white text-[#063b2b] hover:bg-emerald-50 text-xs font-semibold shadow-xs transition-colors"
            >
              <Search className="h-3.5 w-3.5" />
              Tender Fight (Bid Award)
            </Link>
            <Link
              href="/bills"
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-medium transition-colors"
            >
              <Receipt className="h-3.5 w-3.5" />
              Bills ({stats.billsPendingCount})
            </Link>
            {canViewReports && (
              <Link
                href="/reports"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-medium transition-colors"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                Reports
              </Link>
            )}
          </div>
        </div>

        {/* Date Filters */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider">
            Performance Overview
          </p>
          <div className="flex flex-wrap items-center gap-2">
            {[
              { key: "ALL", label: "All Time" },
              { key: "TODAY", label: "Today" },
              { key: "WEEK", label: "This Week" },
              { key: "MONTH", label: "This Month" },
              { key: "CUSTOM", label: "Custom Range" },
            ].map((btn) => (
              <button
                key={btn.key}
                type="button"
                onClick={() => setDateRangeMode(btn.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                  dateRangeMode === btn.key
                    ? "bg-[#0b6e4f] text-white border-[#0b6e4f]"
                    : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
                }`}
              >
                {btn.label}
              </button>
            ))}

            {dateRangeMode === "CUSTOM" && (
              <div className="flex items-center gap-1.5 bg-white border border-slate-200 rounded-lg px-2.5 py-1">
                <Calendar className="h-3.5 w-3.5 text-slate-400" />
                <input
                  type="date"
                  value={customStart}
                  onChange={(e) => setCustomStart(e.target.value)}
                  className="text-xs focus:outline-none"
                />
                <span className="text-xs text-slate-400">to</span>
                <input
                  type="date"
                  value={customEnd}
                  onChange={(e) => setCustomEnd(e.target.value)}
                  className="text-xs focus:outline-none"
                />
              </div>
            )}
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Calculating live dashboard metrics..." />
        ) : (
          <>
            {/* Top 4 Colored-Top-Border KPI Cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              {topHighlightCards.map((card) => {
                const Icon = card.icon;
                return (
                  <Link
                    key={card.label}
                    href={card.href}
                    className={`bg-white rounded-xl border border-slate-200 border-t-4 ${card.borderTop} p-4 shadow-xs hover:shadow-sm transition-shadow`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-[11px] font-bold tracking-wider text-slate-500 uppercase">
                        {card.label}
                      </p>
                      <div className={`p-2 rounded-lg shrink-0 ${card.iconBg}`}>
                        <Icon className="h-4 w-4" />
                      </div>
                    </div>
                    <div className="flex items-center gap-2.5 mt-2">
                      <p className="text-2xl font-bold text-slate-900">{card.value}</p>
                      {card.badge && (
                        <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-rose-500 text-white">
                          {card.badge}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1.5">{card.subtitle}</p>
                  </Link>
                );
              })}
            </div>

            {/* Tender Workflow Pipeline */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2.5">
                    <h2 className="text-sm font-bold text-slate-900">
                      Tender Workflow Pipeline
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-[#0b6e4f] border border-emerald-200">
                      {stats.totalTenders} Total Tenders
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Sequential tender progression from search to award, billing, and EMD refund.
                  </p>
                </div>
                <Link
                  href="/tender-search"
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#0b6e4f] hover:underline"
                >
                  Open Tender Fight (Bid Award)
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
                {pipelineCards.map((stage) => {
                  const Icon = stage.icon;
                  return (
                    <Link
                      key={stage.label}
                      href={stage.href}
                      className={`rounded-xl border p-3.5 transition-all hover:shadow-xs ${stage.cardStyle}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold text-slate-600 tracking-wide">
                          {stage.label}
                        </span>
                        <div className={`p-1.5 rounded-lg shrink-0 ${stage.iconBg}`}>
                          <Icon className="h-3.5 w-3.5" />
                        </div>
                      </div>
                      <p className="text-2xl font-bold text-slate-900 mt-2.5">
                        {stage.value}
                      </p>
                    </Link>
                  );
                })}
              </div>
            </div>

            {/* Financial Summaries */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <IndianRupee className="h-4 w-4 text-[#0b6e4f]" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    Tender Value & Billing Summary
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Total Tender Value</p>
                    <p className="text-base font-bold text-slate-900 mt-1">
                      {formatCurrency(stats.totalTenderValue)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-100">
                    <p className="text-emerald-800">Awarded (Receive / Run)</p>
                    <p className="text-base font-bold text-[#0b6e4f] mt-1">
                      {formatCurrency(stats.awardedTenderValue)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/60 border border-emerald-100">
                    <p className="text-[#0b6e4f]">Total Billed Amount</p>
                    <p className="text-base font-bold text-emerald-950 mt-1">
                      {formatCurrency(stats.totalBilledValue)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Total Bill Collected</p>
                    <p className="text-base font-bold text-emerald-700 mt-1">
                      {formatCurrency(stats.totalCollectedValue)}
                    </p>
                  </div>
                </div>
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
                <div className="flex items-center gap-2 mb-4">
                  <ShieldCheck className="h-4 w-4 text-[#0b6e4f]" />
                  <h2 className="text-sm font-semibold text-slate-900">
                    EMD Amount Summary
                  </h2>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 rounded-lg bg-slate-50 border border-slate-100">
                    <p className="text-slate-500">Total EMD Deposited</p>
                    <p className="text-base font-bold text-slate-900 mt-1">
                      {formatCurrency(stats.totalEmdValue)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-amber-50/70 border border-amber-100">
                    <p className="text-amber-700">EMD Refund Pending</p>
                    <p className="text-base font-bold text-amber-800 mt-1">
                      {formatCurrency(stats.pendingEmdRefundValue)}
                    </p>
                  </div>
                  <div className="p-3 rounded-lg bg-emerald-50/70 border border-emerald-100">
                    <p className="text-emerald-800">EMD Refund Received</p>
                    <p className="text-base font-bold text-[#0b6e4f] mt-1">
                      {formatCurrency(stats.receivedEmdRefundValue)}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Month-wise, Firm-wise, Department-wise */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Month-wise Tender Statistics
                </h3>
                {monthStats.length === 0 ? (
                  <p className="text-xs text-slate-400">No data in range.</p>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {monthStats.map((m) => (
                      <div
                        key={m.month}
                        className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0"
                      >
                        <div>
                          <p className="font-semibold text-slate-800">{m.month}</p>
                          <p className="text-[11px] text-slate-500">
                            {m.count} tender(s) • {m.won} won
                          </p>
                        </div>
                        <span className="font-semibold text-slate-900">
                          {formatCurrency(m.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Firm-wise Tender Statistics
                </h3>
                {firmStats.length === 0 ? (
                  <p className="text-xs text-slate-400">No data in range.</p>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {firmStats.map((f) => (
                      <div
                        key={f.name}
                        className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-slate-800 truncate">{f.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {f.count} tender(s) • {f.won} won
                          </p>
                        </div>
                        <span className="font-semibold text-slate-900 shrink-0">
                          {formatCurrency(f.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900 mb-3">
                  Department-wise Tender Statistics
                </h3>
                {deptStats.length === 0 ? (
                  <p className="text-xs text-slate-400">No data in range.</p>
                ) : (
                  <div className="space-y-2.5 text-xs">
                    {deptStats.map((d) => (
                      <div
                        key={d.name}
                        className="flex items-center justify-between border-b border-slate-100 pb-2 last:border-0"
                      >
                        <div className="min-w-0 pr-2">
                          <p className="font-semibold text-slate-800 truncate">{d.name}</p>
                          <p className="text-[11px] text-slate-500">
                            {d.count} tender(s) • {d.won} won
                          </p>
                        </div>
                        <span className="font-semibold text-slate-900 shrink-0">
                          {formatCurrency(d.value)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Upcoming Closings, Recent Activities, Pending Bills, Pending EMDs */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5">
                    <Clock className="h-4 w-4 text-amber-600" />
                    Upcoming Tender Closing Dates
                  </h3>
                  <Link href="/tender-ready" className="text-xs text-[#0b6e4f] font-medium hover:underline">
                    View Ready
                  </Link>
                </div>
                {upcomingClosings.length === 0 ? (
                  <p className="text-xs text-slate-400">No tenders closing in the next 14 days.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {upcomingClosings.map((t) => (
                      <div key={t.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <Link
                            href={`/tenders?id=${t.id}`}
                            className="font-semibold text-[#0b6e4f] hover:underline"
                          >
                            {t.uniqueId}
                          </Link>{" "}
                          <span className="text-slate-700">• {t.tenderNumber}</span>
                          <p className="text-[11px] text-slate-500 truncate">
                            {t.firmName} — {t.departmentName}
                          </p>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[11px] font-semibold shrink-0 ${
                            t.daysLeft < 0
                              ? "bg-rose-50 text-rose-700"
                              : t.daysLeft <= closingAlertDays
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-700"
                          }`}
                        >
                          {t.daysLeft < 0
                            ? `Overdue ${Math.abs(t.daysLeft)}d`
                            : t.daysLeft === 0
                            ? "Today"
                            : `${t.daysLeft}d left`}{" "}
                          ({formatDate(t.tenderEndDate)})
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <h3 className="text-sm font-semibold text-slate-900 flex items-center gap-1.5 mb-3">
                  <Activity className="h-4 w-4 text-[#0b6e4f]" />
                  Recent Tender Activities
                </h3>
                {activities.length === 0 ? (
                  <p className="text-xs text-slate-400">No activity logs recorded yet.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs max-h-64 overflow-y-auto">
                    {activities.map((a) => (
                      <div key={a.id} className="py-2 flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-medium text-slate-900">
                            {a.actionName}{" "}
                            {a.tenderUniqueId && (
                              <span className="text-[#0b6e4f] font-mono">
                                ({a.tenderUniqueId})
                              </span>
                            )}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            By {a.performedByName}
                            {a.remarks ? ` — ${a.remarks}` : ""}
                          </p>
                        </div>
                        <span className="text-[11px] text-slate-400 shrink-0">
                          {formatDateTime(a.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pending Bill Alerts ({stats.billsPendingCount})
                  </h3>
                  <Link href="/bills" className="text-xs text-[#0b6e4f] font-medium hover:underline">
                    Open Bills
                  </Link>
                </div>
                {stats.billsPendingList.length === 0 ? (
                  <p className="text-xs text-slate-400">No pending bills.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {stats.billsPendingList.map((b) => (
                      <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            {b.tenderUniqueId} • {b.billingMonthLabel}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {b.firmName} • {b.billNumber || `WO: ${b.workOrderNumber || "-"}`}
                          </p>
                        </div>
                        <StatusBadge status={b.status} type="bill" />
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs">
                <div className="flex items-center justify-between mb-3">
                  <h3 className="text-sm font-semibold text-slate-900">
                    Pending EMD Refund Alerts ({stats.emdPendingCount})
                  </h3>
                  <Link href="/emd?tab=send" className="text-xs text-[#0b6e4f] font-medium hover:underline">
                    Open EMD
                  </Link>
                </div>
                {stats.emdPendingList.length === 0 ? (
                  <p className="text-xs text-slate-400">No pending EMD refunds.</p>
                ) : (
                  <div className="divide-y divide-slate-100 text-xs">
                    {stats.emdPendingList.map((e) => (
                      <div key={e.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-800 truncate">
                            {e.tenderUniqueId} • {formatCurrency(e.emdAmount)}
                          </p>
                          <p className="text-[11px] text-slate-500 truncate">
                            {e.firmName} • {e.departmentName}
                          </p>
                        </div>
                        <StatusBadge status={e.status} type="emd" />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </DashboardShell>
  );
}
