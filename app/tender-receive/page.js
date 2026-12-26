"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  CheckCircle2,
  Search,
  Eye,
  ArrowRight,
  ArrowLeft,
  Calendar,
  ScrollText,
  Plus,
  FileText,
  Pencil,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { AdminTenderEditModal } from "@/components/forms/AdminTenderEditModal";
import { useMasters } from "@/hooks/useMasters";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { TenderRuleModal } from "@/components/common/TenderRuleModal";
import {
  TenderLedgerButton,
  TenderLedgerModal,
} from "@/components/common/TenderLedgerModal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  isTenderHoldTimeReached,
  moveTendersToHold,
  resumeTendersToRun,
  moveTendersToEnd,
  moveTendersToFinalEnd,
} from "@/services/tenderService";
import { moveTenderToBilling, subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToTenderRules } from "@/services/tenderRuleService";
import {
  addDaysISO,
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getMonthlyTenderValue,
  getTimeRemainingParts,
  getTodayISO,
} from "@/utils/formatters";
import { parseBillDateSpec } from "@/utils/billDateUtils";

const BILL_MONTHS = [
  { value: 1, label: "January" },
  { value: 2, label: "February" },
  { value: 3, label: "March" },
  { value: 4, label: "April" },
  { value: 5, label: "May" },
  { value: 6, label: "June" },
  { value: 7, label: "July" },
  { value: 8, label: "August" },
  { value: 9, label: "September" },
  { value: 10, label: "October" },
  { value: 11, label: "November" },
  { value: 12, label: "December" },
];

function getTenderBillCountValue(tender) {
  if (
    Boolean(tender?.parentTenderId) ||
    Number(tender?.billSplitIndex || 0) > 1
  ) {
    return 0;
  }
  return Math.max(1, Number(tender?.billSplitTotal || 1));
}

function TenderReceiveContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();
  const { firms, partners, departments, workTypes } = useMasters({
    activeOnly: false,
  });

  const rawTab = searchParams?.get("tab") || "run";
  const activeTab =
    rawTab === "hold" || rawTab === "end" ? rawTab : "run";

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [tenderRules, setTenderRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const [submitting, setSubmitting] = useState(false);
  const [billModalOpen, setBillModalOpen] = useState(false);
  const [billStep, setBillStep] = useState("month");
  const [selectedMonth, setSelectedMonth] = useState(null);
  const [billModalError, setBillModalError] = useState("");
  const [reportTender, setReportTender] = useState(null);
  const [ledgerTender, setLedgerTender] = useState(null);
  const [ruleModalState, setRuleModalState] = useState(null);
  const [billsPopupTender, setBillsPopupTender] = useState(null);
  const [extendModalOpen, setExtendModalOpen] = useState(false);
  const [extendEndDate, setExtendEndDate] = useState("");
  const [extendHoldDays, setExtendHoldDays] = useState("");
  const [adminEditTender, setAdminEditTender] = useState(null);
  const [nowMs, setNowMs] = useState(null);
  const [pageSize, setPageSize] = useState(10);

  useEffect(() => {
    const initTimer = setTimeout(() => setNowMs(Date.now()), 0);
    const timer = setInterval(() => {
      setNowMs(Date.now());
    }, 15000);
    return () => {
      clearTimeout(initTimer);
      clearInterval(timer);
    };
  }, []);

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const yearOptions = Array.from({ length: 9 }, (_, i) => currentYear - 3 + i);

  useEffect(() => {
    if (!userProfile) return;
    const unsubTenders = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    });

    const unsubBills = subscribeToBillingRecords(setBills);
    const unsubRules = subscribeToTenderRules(setTenderRules);
    return () => {
      unsubTenders();
      unsubBills();
      unsubRules();
    };
  }, [userProfile]);

  const billsByTender = useMemo(() => {
    const map = {};
    bills.forEach((b) => {
      if (!b.tenderId) return;
      if (!map[b.tenderId]) map[b.tenderId] = [];
      map[b.tenderId].push(b);
    });
    Object.keys(map).forEach((tid) => {
      map[tid].sort((a, b) =>
        String(a.billingMonth || "").localeCompare(String(b.billingMonth || ""))
      );
    });
    return map;
  }, [bills]);

  const sentMonthsByTender = useMemo(() => {
    const map = {};
    Object.entries(billsByTender).forEach(([tid, list]) => {
      map[tid] = Array.from(
        new Set(list.map((b) => b.billingMonth).filter(Boolean))
      ).sort();
    });
    return map;
  }, [billsByTender]);

  const rulesByTender = useMemo(() => {
    const map = {};
    tenderRules.forEach((r) => {
      if (!r.tenderId) return;
      if (!map[r.tenderId]) map[r.tenderId] = [];
      map[r.tenderId].push(r);
    });
    return map;
  }, [tenderRules]);

  const scopedByContext = useMemo(
    () => tenders.filter((t) => matchesHubContext(t, hubContext)),
    [tenders, hubContext]
  );

  const isHoldTender = useMemo(() => {
    const today = getTodayISO();
    return (t) =>
      t.status === TENDER_STATUS.TENDER_HOLD ||
      (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
        isTenderHoldTimeReached(t, today));
  }, []);

  const isRunTender = useMemo(() => {
    const today = getTodayISO();
    return (t) =>
      t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
      !isTenderHoldTimeReached(t, today);
  }, []);

  const stageSummary = useMemo(() => {
    const summarize = (list) => ({
      count: list.length,
      bills: list.reduce((s, x) => s + getTenderBillCountValue(x), 0),
      oneMonthTotal: list.reduce((s, x) => {
        const { amount } = getMonthlyTenderValue(
          x.tenderValue,
          x.tenderStartDate,
          x.tenderEndDate
        );
        return s + Number(amount || 0);
      }, 0),
    });

    const runList = scopedByContext.filter(isRunTender);
    const holdList = scopedByContext.filter(isHoldTender);
    const endList = scopedByContext.filter(
      (t) => t.status === TENDER_STATUS.TENDER_END
    );

    const run = summarize(runList);
    const hold = summarize(holdList);
    const end = summarize(endList);

    return {
      run,
      hold,
      end,
      total: {
        count: run.count + hold.count + end.count,
        bills: run.bills + hold.bills + end.bills,
        oneMonthTotal: Number(
          (run.oneMonthTotal + hold.oneMonthTotal + end.oneMonthTotal).toFixed(2)
        ),
      },
    };
  }, [scopedByContext, isRunTender, isHoldTender]);

  const tabCounts = useMemo(
    () => ({
      run: stageSummary.run.count,
      hold: stageSummary.hold.count,
      end: stageSummary.end.count,
    }),
    [stageSummary]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedByContext.filter((t) => {
      const inTab =
        activeTab === "hold"
          ? isHoldTender(t)
          : activeTab === "end"
          ? t.status === TENDER_STATUS.TENDER_END
          : isRunTender(t);
      if (!inTab) return false;
      return (
        !q ||
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q) ||
        (t.workTypeName || "").toLowerCase().includes(q) ||
        (t.location || "").toLowerCase().includes(q) ||
        (t.tenderDate || "").toLowerCase().includes(q) ||
        (t.billReceiveDate || "").toLowerCase().includes(q)
      );
    });
  }, [scopedByContext, activeTab, isRunTender, isHoldTender, search]);

  const setTab = (tabKey) => {
    setPage(1);
    setSelectedIds([]);
    if (tabKey === "run") {
      router.push("/tender-receive");
    } else {
      router.push(`/tender-receive?tab=${tabKey}`);
    }
  };

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

  const getMissingBillDateTenders = () =>
    selectedTenders.filter((t) => !parseBillDateSpec(t.tenderDate));

  const formatMissingBillDateMsg = (missing) => {
    const preview = missing
      .slice(0, 4)
      .map((t) => t.uniqueId || t.tenderNumber)
      .join(", ");
    const extra = missing.length > 4 ? ` +${missing.length - 4} more` : "";
    return `Bina Bill Send ke tender 26 Report me nahi bhej sakte. Pehle Bill Send (jaise 25-7 ya 25-30) set karein: ${preview}${extra}`;
  };

  const handleOpenBillModal = () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const missingBillDate = getMissingBillDateTenders();
    if (missingBillDate.length > 0) {
      toast.error(formatMissingBillDateMsg(missingBillDate));
      return;
    }
    setSelectedMonth(null);
    setBillModalError("");
    setBillStep("month");
    setBillModalOpen(true);
  };

  const handleSelectMonth = (monthValue) => {
    setSelectedMonth(monthValue);
    setBillModalError("");
    setBillStep("year");
  };

  const getAlreadySentTenders = (monthKey) =>
    selectedTenders.filter((t) =>
      bills.some((b) => b.tenderId === t.id && b.billingMonth === monthKey)
    );

  const handleSendToBillWithMonthYear = async (yearValue) => {
    if (selectedTenders.length === 0 || !selectedMonth || !yearValue) return;
    const missingBillDate = getMissingBillDateTenders();
    if (missingBillDate.length > 0) {
      const msg = formatMissingBillDateMsg(missingBillDate);
      setBillModalError(msg);
      toast.error(msg);
      return;
    }
    const monthKey = `${yearValue}-${String(selectedMonth).padStart(2, "0")}`;
    const monthLabel = formatMonthLabel(monthKey);
    const alreadySent = getAlreadySentTenders(monthKey);

    if (alreadySent.length > 0) {
      const ids = alreadySent.map((t) => t.uniqueId || t.tenderNumber).join(", ");
      const msg = `${ids} ko ${monthLabel} me aapne pehle hi bhej diya hai. Wapas same month & year me nahi bhej sakte.`;
      setBillModalError(msg);
      toast.error(msg);
      return;
    }

    setBillModalError("");
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const tender of selectedTenders) {
        await moveTenderToBilling(
          tender,
          {
            billingMonth: monthKey,
            workOrderNumber: "",
            workOrderDate: today,
            remarks: "",
            skipAutoOverdue: true,
          },
          userProfile
        );
      }
      toast.success(
        `${selectedTenders.length} tender(s) sent to 26 Report All Month (${monthLabel}).`
      );
      setSelectedIds([]);
      setBillModalOpen(false);
      setSelectedMonth(null);
      setBillModalError("");
      setBillStep("month");
    } catch (err) {
      const msg = err?.message || "Failed to send tenders to billing.";
      setBillModalError(msg);
      toast.error(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveToHold = async () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const count = await moveTendersToHold(selectedTenders, {}, userProfile);
      toast.success(`${count} tender(s) moved to Tender Hold.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to Tender Hold.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveToFinalEnd = async () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const count = await moveTendersToFinalEnd(selectedTenders, {}, userProfile);
      toast.success(`${count} tender(s) marked as 100% End.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to mark 100% End.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleMoveToEnd = async () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const count = await moveTendersToEnd(selectedTenders, {}, userProfile);
      toast.success(`${count} tender(s) moved to Tender End.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to Tender End.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenRestoreOrExtend = () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const today = getTodayISO();
    const needsNewDate = selectedTenders.some((t) =>
      isTenderHoldTimeReached(t, today)
    );
    if (needsNewDate) {
      const firstEnd = selectedTenders[0]?.tenderEndDate || "";
      setExtendEndDate(firstEnd && firstEnd > today ? firstEnd : "");
      setExtendHoldDays("");
      setExtendModalOpen(true);
      return;
    }
    handleRestoreToRun("", "");
  };

  const handleRestoreToRun = async (newEndDate = "", newHoldDaysRaw = "") => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const today = getTodayISO();
    if (newEndDate && newEndDate <= today) {
      toast.error("Please select a future Tender End Date.");
      return;
    }
    let parsedHoldDays = null;
    let newHoldEndDate;
    if (extendModalOpen) {
      if (newHoldDaysRaw !== "") {
        const parsed = Number(newHoldDaysRaw);
        if (!Number.isInteger(parsed) || parsed < 1) {
          toast.error("New Hold Time (Days) must be a whole number of at least 1 day.");
          return;
        }
        const computed = newEndDate ? addDaysISO(newEndDate, -parsed) : "";
        if (!computed || computed <= today) {
          toast.error(
            "New Hold Date is already today or past. Increase End Date or enter fewer Hold Days."
          );
          return;
        }
        parsedHoldDays = parsed;
        newHoldEndDate = computed;
      } else {
        newHoldEndDate = "";
      }
    }
    setSubmitting(true);
    try {
      const count = await resumeTendersToRun(
        selectedTenders,
        {
          tenderEndDate: newEndDate,
          holdDays: parsedHoldDays,
          holdEndDate: newHoldEndDate,
        },
        userProfile
      );
      toast.success(`${count} tender(s) restored to Tender Run.`);
      setExtendModalOpen(false);
      setExtendEndDate("");
      setExtendHoldDays("");
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to restore to Tender Run.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-3">
        {/* Compact 50%-Width Summary Strip (1, 2, 3 & Total) */}
        <div className="w-full lg:w-1/2 bg-white border border-slate-200 rounded-lg p-1 shadow-2xs grid grid-cols-2 sm:grid-cols-4 gap-1">
          <button
            type="button"
            onClick={() => setTab("run")}
            className={`rounded-md border-l-[3px] border-l-emerald-600 px-1.5 py-0.5 text-left transition-colors cursor-pointer ${
              activeTab === "run"
                ? "bg-emerald-50/90 text-[#063b2b]"
                : "bg-slate-50/70 hover:bg-emerald-50/50 text-slate-800"
            }`}
          >
            <div className="text-[9.5px] font-bold uppercase tracking-tight text-[#065f46] whitespace-nowrap">
              1. Run ({stageSummary.run.count})
            </div>
            <div className="text-[10px] font-extrabold text-[#063b2b] tabular-nums whitespace-nowrap">
              {formatCurrency(stageSummary.run.oneMonthTotal)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("hold")}
            className={`rounded-md border-l-[3px] border-l-amber-500 px-1.5 py-0.5 text-left transition-colors cursor-pointer ${
              activeTab === "hold"
                ? "bg-amber-50/90 text-amber-950"
                : "bg-slate-50/70 hover:bg-amber-50/50 text-slate-800"
            }`}
          >
            <div className="text-[9.5px] font-bold uppercase tracking-tight text-amber-800 whitespace-nowrap">
              2. Hold ({stageSummary.hold.count})
            </div>
            <div className="text-[10px] font-extrabold text-amber-900 tabular-nums whitespace-nowrap">
              {formatCurrency(stageSummary.hold.oneMonthTotal)}
            </div>
          </button>

          <button
            type="button"
            onClick={() => setTab("end")}
            className={`rounded-md border-l-[3px] border-l-rose-500 px-1.5 py-0.5 text-left transition-colors cursor-pointer ${
              activeTab === "end"
                ? "bg-rose-50/90 text-rose-950"
                : "bg-slate-50/70 hover:bg-rose-50/50 text-slate-800"
            }`}
          >
            <div className="text-[9.5px] font-bold uppercase tracking-tight text-rose-800 whitespace-nowrap">
              3. End ({stageSummary.end.count})
            </div>
            <div className="text-[10px] font-extrabold text-rose-900 tabular-nums whitespace-nowrap">
              {formatCurrency(stageSummary.end.oneMonthTotal)}
            </div>
          </button>

          <div className="rounded-md border-l-[3px] border-l-amber-400 bg-[#043929] text-white px-1.5 py-0.5">
            <div className="text-[9.5px] font-bold uppercase tracking-tight text-emerald-200 whitespace-nowrap">
              Total ({stageSummary.total.count})
            </div>
            <div className="text-[10px] font-extrabold text-amber-200 tabular-nums whitespace-nowrap">
              {formatCurrency(stageSummary.total.oneMonthTotal)}
            </div>
          </div>
        </div>

        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap gap-2">
            {[
              { key: "run", label: "Tender Run", count: tabCounts.run },
              { key: "hold", label: "Tender Hold", count: tabCounts.hold },
              { key: "end", label: "Tender End", count: tabCounts.end },
            ].map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setTab(item.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                  activeTab === item.key
                    ? "bg-[#063b2b] text-white border-[#063b2b]"
                    : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                }`}
              >
                {item.label} ({item.count})
              </button>
            ))}
          </div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative max-w-md flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Unique ID, Tender No, Firm, Dept, Location..."
                className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            <PageSizeSelect
              value={pageSize}
              onChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              label="Show Tenders:"
              suffix=""
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title={
              activeTab === "hold"
                ? "No tenders in Tender Hold"
                : activeTab === "end"
                ? "No tenders in Tender End"
                : "No tenders in Tender Run"
            }
            description={
              activeTab === "hold"
                ? "Hold Time / End Time 0 hone par tenders automatic Tender Hold me aa jayengi."
                : activeTab === "end"
                ? "Tenders moved to Tender End appear here."
                : "Tenders marked as Tender Run from Tender Fill appear here."
            }
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-10">
                      <input
                        type="checkbox"
                        checked={
                          paginated.length > 0 &&
                          paginated.every((t) => selectedIds.includes(t.id))
                        }
                        onChange={() => {
                          if (paginated.every((t) => selectedIds.includes(t.id))) {
                            setSelectedIds([]);
                          } else {
                            setSelectedIds(paginated.map((t) => t.id));
                          }
                        }}
                        className="rounded border-slate-500 text-[#0b6e4f]"
                      />
                    </th>
                    <th>S.No</th>
                    <th>1</th>
                    <th>2</th>
                    <th>3</th>
                    <th>4</th>
                    <th>5</th>
                    <th>6</th>
                    <th>7</th>
                    <th>8</th>
                    <th>9</th>
                    <th>10</th>
                    <th>11</th>
                    <th>12</th>
                    <th>13</th>
                    <th>14</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Bills Created</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-center">Number of Bill</th>
                    <th className="text-right">All Month Tender Value</th>
                    <th className="text-right">1 Month Tender Value</th>
                    <th className="text-right">EMD</th>
                    <th className="text-right">Security Deposit</th>
                    <th className="text-right">Total</th>
                    <th>Start, End &amp; Result Date</th>
                    <th>Rule</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={5}>
                      {filtered.length} Tender(s) in{" "}
                      {activeTab === "hold"
                        ? "Tender Hold"
                        : activeTab === "end"
                        ? "Tender End"
                        : "Tender Run"}
                    </td>
                    <td className="text-center font-bold text-[#063b2b] whitespace-nowrap">
                      {filtered.reduce((s, x) => s + getTenderBillCountValue(x), 0)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td className="text-right font-bold text-[#065f46] whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce((s, x) => {
                          const { amount } = getMonthlyTenderValue(
                            x.tenderValue,
                            x.tenderStartDate,
                            x.tenderEndDate
                          );
                          return s + Number(amount || 0);
                        }, 0)
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) => s + Number(x.securityDepositAmount || 0),
                          0
                        )
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap font-bold text-[#063b2b]">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) =>
                            s +
                            Number(x.emdAmount || 0) +
                            Number(x.securityDepositAmount || 0),
                          0
                        )
                      )}
                    </td>
                    <td colSpan={3} className="text-center">-</td>
                  </tr>
                  {paginated.map((t, idx) => (
                      <tr
                        key={t.id}
                        className={
                          getTenderBillCountValue(t) === 0
                            ? "ledger-row-split-yellow"
                            : undefined
                        }
                      >
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(t.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(t.id)
                                  ? prev.filter((x) => x !== t.id)
                                  : [...prev, t.id]
                              )
                            }
                            className="rounded border-slate-300 text-[#0b6e4f]"
                          />
                        </td>
                        <td className="text-slate-500 font-semibold text-center">
                          {filtered.length - ((page - 1) * effectivePageSize + idx)}
                        </td>
                        <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                          <Link href={`/tenders?id=${t.id}`} className="hover:underline">
                            {t.uniqueId}
                          </Link>
                        </td>
                        <td className="font-medium text-slate-900 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>{t.tenderNumber}</span>
                            {(t.runDocumentUrl || t.documentUrl) && (
                              <a
                                href={t.runDocumentUrl || t.documentUrl}
                                target="_blank"
                                rel="noreferrer"
                                title={
                                  t.runDocumentName ||
                                  t.documentName ||
                                  "Open Tender Document"
                                }
                                className="text-[#0b6e4f] hover:text-[#063b2b]"
                              >
                                <FileText className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          {(() => {
                            const tenderBills = billsByTender[t.id] || [];
                            const cycleCount = Math.max(
                              tenderBills.length,
                              Number(t.billingCount || 0)
                            );
                            return (
                              <div className="flex flex-col items-start gap-1.5">
                                <span className="inline-flex px-2 py-0.5 rounded-full text-[11px] font-medium bg-emerald-50 text-[#0b6e4f] border border-emerald-200 whitespace-nowrap">
                                  {cycleCount} cycle(s)
                                </span>
                                {tenderBills.length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => setBillsPopupTender(t)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 transition-colors whitespace-nowrap"
                                    title="View Bill Months & Dates"
                                  >
                                    <Calendar className="h-3.5 w-3.5" />
                                    <span>View Dates</span>
                                  </button>
                                ) : (
                                  <div className="text-[10px] text-slate-400 whitespace-nowrap">
                                    Not sent yet
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td>
                          <div className="font-medium text-slate-800">{t.firmName}</div>
                          <div className="text-[11px] text-slate-500">
                            {t.partnerName || "Direct"}
                          </div>
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">{t.departmentName}</div>
                          <div className="text-[11px] text-[#0b6e4f] font-medium">
                            {t.workTypeName || "-"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Loc: {t.location || "-"}
                          </div>
                        </td>
                        <td className="text-center font-bold whitespace-nowrap">
                          {(() => {
                            const billCnt = getTenderBillCountValue(t);
                            return (
                              <span
                                className={`inline-flex items-center justify-center min-w-[28px] px-2 py-0.5 rounded-full text-xs font-bold border ${
                                  billCnt > 0
                                    ? "bg-emerald-50 text-[#065f46] border-emerald-200"
                                    : "bg-slate-100 text-slate-500 border-slate-200"
                                }`}
                              >
                                {billCnt}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(t.tenderValue)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {(() => {
                            const { amount, days } = getMonthlyTenderValue(
                              t.tenderValue,
                              t.tenderStartDate,
                              t.tenderEndDate
                            );
                            if (amount === null) {
                              return (
                                <span className="text-xs text-slate-400">-</span>
                              );
                            }
                            return (
                              <div>
                                <div className="font-semibold text-[#065f46]">
                                  {formatCurrency(amount)}
                                </div>
                                {days !== null && Number(t.tenderValue || 0) > 0 && (
                                  <div className="text-[10px] text-slate-500">
                                    {days}d (30d val)
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(t.emdAmount)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="font-medium text-indigo-800">
                            {formatCurrency(t.securityDepositAmount || 0)}
                          </div>
                          {t.securityDepositMode &&
                            t.securityDepositMode !== "NONE" && (
                              <div className="text-[10px] text-slate-500">
                                {t.securityDepositMode}
                                {Number(t.securityDepositPercent || 0) > 0
                                  ? ` (${t.securityDepositPercent}%)`
                                  : ""}
                              </div>
                            )}
                        </td>
                        <td className="text-right font-bold text-[#063b2b] whitespace-nowrap">
                          {formatCurrency(
                            Number(t.emdAmount || 0) +
                              Number(t.securityDepositAmount || 0)
                          )}
                        </td>
                        <td className="whitespace-nowrap">
                          {t.tenderDate && (
                            <div className="text-[11px] text-indigo-800 font-semibold">
                              <span className="font-semibold text-indigo-600">BILL SEND:</span>{" "}
                              {t.tenderDate}
                            </div>
                          )}
                          {t.billReceiveDate && (
                            <div className="text-[11px] text-purple-800 font-semibold">
                              <span className="font-semibold text-purple-600">CHEQUE RECEIVE DATE:</span>{" "}
                              {t.billReceiveDate}
                            </div>
                          )}
                          <div className="text-[11px] text-slate-700">
                            <span className="font-semibold text-slate-500">START:</span>{" "}
                            {formatDate(t.tenderStartDate)}
                          </div>
                          <div className="text-[11px] text-slate-900 font-medium">
                            <span className="font-semibold text-slate-500">TENDER END DATE:</span>{" "}
                            {formatDate(t.tenderEndDate)}
                          </div>
                          {t.holdEndDate && (
                            <div className="text-[11px] text-amber-800 font-medium">
                              <span className="font-semibold text-amber-700">HOLD:</span>{" "}
                              {formatDate(t.holdEndDate)}
                              {t.holdDays ? ` (${t.holdDays}d)` : ""}
                            </div>
                          )}
                          <div className="text-[11px] text-[#0b6e4f]">
                            <span className="font-semibold">RES:</span>{" "}
                            {formatDate(t.resultDate)}
                          </div>
                          {(() => {
                            const holdTargetDate = t.holdEndDate || t.tenderEndDate;
                            const holdParts =
                              holdTargetDate && nowMs !== null
                                ? getTimeRemainingParts(holdTargetDate, nowMs)
                                : null;
                            const endParts =
                              nowMs !== null &&
                              t.holdEndDate &&
                              t.tenderEndDate &&
                              t.holdEndDate !== t.tenderEndDate
                                ? getTimeRemainingParts(t.tenderEndDate, nowMs)
                                : null;

                            if (!holdParts && !endParts) return null;

                            return (
                              <div className="flex flex-col items-start gap-1 mt-1">
                                {holdParts && (
                                  <span
                                    className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold ${
                                      holdParts.isExpired
                                        ? "bg-amber-100 text-amber-900 border border-amber-300"
                                        : "bg-emerald-50 text-[#065f46] border border-emerald-200"
                                    }`}
                                  >
                                    {holdParts.isExpired
                                      ? "Hold Time: 0d 0h 0m (Hold)"
                                      : `Hold in: ${holdParts.days}d ${holdParts.hours}h ${holdParts.minutes}m`}
                                  </span>
                                )}
                                {endParts && (
                                  <span
                                    className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      endParts.isExpired
                                        ? "bg-rose-100 text-rose-800 border border-rose-200"
                                        : "bg-slate-100 text-slate-700 border border-slate-200"
                                    }`}
                                  >
                                    {endParts.isExpired
                                      ? "End: 0d 0h 0m"
                                      : `End in: ${endParts.days}d ${endParts.hours}h ${endParts.minutes}m`}
                                  </span>
                                )}
                              </div>
                            );
                          })()}
                        </td>
                        <td className="whitespace-nowrap">
                          <div className="flex flex-col items-stretch gap-1 min-w-[95px]">
                            <button
                              type="button"
                              onClick={() =>
                                setRuleModalState({ tender: t, mode: "add" })
                              }
                              className="inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100 transition-colors"
                              title="Add Rules"
                            >
                              <Plus className="h-3.5 w-3.5" />
                              <span>Add Rules</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setRuleModalState({ tender: t, mode: "view" })
                              }
                              className={`inline-flex items-center justify-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold border transition-colors ${
                                (rulesByTender[t.id]?.length || 0) > 0
                                  ? "bg-emerald-50 text-[#065f46] border-emerald-300 hover:bg-emerald-100"
                                  : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                              }`}
                              title="View Rules"
                            >
                              <ScrollText className="h-3.5 w-3.5" />
                              <span>
                                View Rules
                                {(rulesByTender[t.id]?.length || 0) > 0
                                  ? ` (${rulesByTender[t.id].length})`
                                  : ""}
                              </span>
                            </button>
                          </div>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <TenderBillReportButton
                              tenderId={t.id}
                              onSelectReport={(sheetId) =>
                                setReportTender({ tender: t, sheetId })
                              }
                            />
                            <TenderLedgerButton onClick={() => setLedgerTender(t)} />
                            {isAdmin && (
                              <button
                                type="button"
                                onClick={() => setAdminEditTender(t)}
                                className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                                title="Edit Tender (Admin Only)"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                            )}
                            <Link
                              href={`/tenders?id=${t.id}`}
                              className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="View Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                          </div>
                        </td>
                      </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}

        {/* Step-by-step Workflow Action Buttons + Sent Month Info */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              {activeTab === "run" && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleOpenBillModal}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      {submitting
                        ? "SENDING..."
                        : `SEND TO 26 REPORT ${
                            selectedTenders.length > 0
                              ? `(${selectedTenders.length})`
                              : ""
                          }`}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleMoveToEnd}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      SEND TO TENDER END{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}

              {activeTab === "hold" && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleOpenBillModal}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      SEND TO 26 REPORT{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleOpenRestoreOrExtend}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      EXTEND / SEND TO TENDER RUN{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleMoveToEnd}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      SEND TO TENDER END{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}

              {activeTab === "end" && (
                <>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleMoveToHold}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      SEND TO TENDER HOLD{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={handleMoveToFinalEnd}
                    className="inline-flex items-center gap-2 px-4 py-2 bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                  >
                    <span>
                      100% END{" "}
                      {selectedTenders.length > 0
                        ? `(${selectedTenders.length})`
                        : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </>
              )}
            </div>
            {selectedTenders.length === 0 && (
              <p className="text-xs text-slate-500">
                Select tender checkbox to view sent months &amp; send to 26 Report.
              </p>
            )}
          </div>

          {selectedTenders.length > 0 && (
            <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2.5 space-y-1.5">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#063b2b]">
                <Calendar className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>Selected Tender Sent Month Information</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {selectedTenders.map((st) => {
                  const sentMonths = sentMonthsByTender[st.id] || [];
                  return (
                    <div
                      key={st.id}
                      className="flex flex-wrap items-center gap-1.5 text-xs"
                    >
                      <span className="font-mono font-bold text-[#0b6e4f]">
                        {st.uniqueId || st.tenderNumber}
                      </span>
                      <span className="text-slate-400">→</span>
                      {sentMonths.length > 0 ? (
                        <>
                          <span className="text-slate-600 font-medium">
                            Sent in:
                          </span>
                          {sentMonths.map((mk) => (
                            <span
                              key={mk}
                              className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-semibold bg-amber-100 text-amber-900 border border-amber-300"
                            >
                              {formatMonthLabel(mk)}
                            </span>
                          ))}
                        </>
                      ) : (
                        <span className="text-slate-500 italic">
                          Abhi kisi month me nahi bheja gaya hai
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Sequential Step 1: Select Month -> Step 2: Select Year -> Send to 26 Report All Month */}
      <Modal
        isOpen={billModalOpen}
        onClose={() => {
          if (submitting) return;
          setBillModalOpen(false);
          setSelectedMonth(null);
          setBillModalError("");
          setBillStep("month");
        }}
        size="md"
        title={billStep === "month" ? "Select Month" : "Select Year"}
        subtitle={
          billStep === "month"
            ? `${selectedTenders.length} selected tender(s) — pehle billing month select karein`
            : `Selected Month: ${
                BILL_MONTHS.find((m) => m.value === selectedMonth)?.label || ""
              } • Year select karte hi bill send ho jayegi`
        }
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs">
            <div className="flex items-center gap-2 text-[#063b2b] font-semibold">
              <Calendar className="h-4 w-4 text-[#0b6e4f]" />
              <span>
                {billStep === "month"
                  ? "Step 1 of 2: Select Billing Month"
                  : "Step 2 of 2: Select Billing Year"}
              </span>
            </div>
            {billStep === "year" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setBillModalError("");
                  setBillStep("month");
                }}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b6e4f] hover:underline disabled:opacity-50"
              >
                <ArrowLeft className="h-3 w-3" />
                Change Month
              </button>
            )}
          </div>

          {billModalError && (
            <div className="px-3 py-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-semibold">
              {billModalError}
            </div>
          )}

          {billStep === "month" ? (
            <div className="space-y-3">
              {selectedTenders.some((st) => (sentMonthsByTender[st.id] || []).length > 0) && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 space-y-1 text-xs">
                  <div className="font-bold text-amber-900">
                    Already Sent Month(s):
                  </div>
                  {selectedTenders.map((st) => {
                    const sentMonths = sentMonthsByTender[st.id] || [];
                    if (sentMonths.length === 0) return null;
                    return (
                      <div key={st.id} className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono font-bold text-[#0b6e4f]">
                          {st.uniqueId || st.tenderNumber}:
                        </span>
                        {sentMonths.map((mk) => (
                          <span
                            key={mk}
                            className="px-1.5 py-0.5 rounded bg-white border border-amber-300 text-amber-900 text-[11px] font-semibold"
                          >
                            {formatMonthLabel(mk)}
                          </span>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                {BILL_MONTHS.map((m) => {
                  const isCurrent = m.value === currentMonth;
                  const mm = String(m.value).padStart(2, "0");
                  const sentYears = Array.from(
                    new Set(
                      selectedTenders.flatMap((st) =>
                        (sentMonthsByTender[st.id] || [])
                          .filter((mk) => mk.endsWith(`-${mm}`))
                          .map((mk) => mk.slice(0, 4))
                      )
                    )
                  ).sort();
                  const hasSent = sentYears.length > 0;
                  return (
                    <button
                      key={m.value}
                      type="button"
                      onClick={() => handleSelectMonth(m.value)}
                      className={`px-3 py-2.5 rounded-lg border text-xs font-bold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer ${
                        hasSent
                          ? "border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                          : isCurrent
                          ? "border-[#0b6e4f] bg-emerald-50 text-[#063b2b] hover:bg-[#0b6e4f] hover:text-white"
                          : "border-slate-200 bg-white text-slate-800 hover:border-[#0b6e4f] hover:bg-emerald-50"
                      }`}
                    >
                      <span>{m.label}</span>
                      {hasSent ? (
                        <span className="text-[10px] font-semibold text-amber-700">
                          Sent: {sentYears.join(", ")}
                        </span>
                      ) : (
                        isCurrent && (
                          <span className="text-[10px] font-medium opacity-75">
                            Current
                          </span>
                        )
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {yearOptions.map((y) => {
                const isCurrent = y === currentYear;
                const monthKey = `${y}-${String(selectedMonth || 1).padStart(2, "0")}`;
                const dupCount = getAlreadySentTenders(monthKey).length;
                const isAlreadySent = dupCount > 0;
                return (
                  <button
                    key={y}
                    type="button"
                    disabled={submitting}
                    onClick={() => handleSendToBillWithMonthYear(y)}
                    className={`px-3 py-3 rounded-lg border text-sm font-bold transition-colors flex flex-col items-center justify-center gap-0.5 cursor-pointer disabled:opacity-50 ${
                      isAlreadySent
                        ? "border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"
                        : isCurrent
                        ? "border-[#0b6e4f] bg-emerald-50 text-[#063b2b] hover:bg-[#0b6e4f] hover:text-white"
                        : "border-slate-200 bg-white text-slate-800 hover:border-[#0b6e4f] hover:bg-emerald-50"
                    }`}
                  >
                    <span>{submitting ? "Sending..." : y}</span>
                    {isAlreadySent ? (
                      <span className="text-[10px] font-semibold text-amber-700">
                        Already Sent
                      </span>
                    ) : (
                      isCurrent &&
                      !submitting && (
                        <span className="text-[10px] font-medium opacity-75">
                          Current Year
                        </span>
                      )
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </Modal>

      <Modal
        isOpen={Boolean(billsPopupTender)}
        onClose={() => setBillsPopupTender(null)}
        title={`Bills Created — ${billsPopupTender?.uniqueId || ""}`}
        subtitle={
          billsPopupTender
            ? `${billsPopupTender.tenderNumber || ""} • ${billsPopupTender.firmName || ""}`
            : ""
        }
        size="md"
        footer={
          <button
            type="button"
            onClick={() => setBillsPopupTender(null)}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Close
          </button>
        }
      >
        {(() => {
          const rows = billsPopupTender
            ? billsByTender[billsPopupTender.id] || []
            : [];
          if (rows.length === 0) {
            return (
              <p className="text-xs text-slate-500 py-4 text-center">
                No bill cycles sent yet for this tender.
              </p>
            );
          }
          return (
            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-head-row">
                      <th className="w-14 text-center">SN</th>
                      <th>Billing Month</th>
                      <th>Sent Date</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.map((bill, idx) => (
                      <tr key={bill.id}>
                        <td className="text-center font-semibold text-slate-500">
                          {idx + 1}
                        </td>
                        <td className="font-semibold text-slate-900">
                          {formatMonthLabel(bill.billingMonth) || bill.billingMonthLabel || "-"}
                        </td>
                        <td className="text-slate-700 whitespace-nowrap">
                          {formatDate(bill.workOrderDate || bill.createdAt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          );
        })()}
      </Modal>

      <Modal
        isOpen={extendModalOpen}
        onClose={() => setExtendModalOpen(false)}
        title="Extend Hold / Tender End Date"
        subtitle="Is tender ka Hold / End Time 0 ho chuka hai. Tender Run me wapas bhejne ke liye nayi End Date / Hold Time set karein."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setExtendModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={submitting || !extendEndDate}
              onClick={() => handleRestoreToRun(extendEndDate, extendHoldDays)}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0b6e4f] hover:bg-[#065f46] rounded-lg disabled:opacity-50"
            >
              {submitting ? "Updating..." : "Update & Move to Run"}
            </button>
          </>
        }
      >
        <div className="space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Tender End Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              required
              value={extendEndDate}
              onChange={(e) => setExtendEndDate(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              New Hold Time (Days before End Date) — Optional
            </label>
            <input
              type="number"
              min={1}
              step={1}
              value={extendHoldDays}
              onChange={(e) => setExtendHoldDays(e.target.value)}
              placeholder="e.g. 60 (Leave blank to run until End Date)"
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
            {extendEndDate && extendHoldDays && Number(extendHoldDays) >= 1 && (
              <p className="text-[11px] text-amber-800 font-medium mt-1">
                New Auto Hold Date:{" "}
                {formatDate(addDaysISO(extendEndDate, -Number(extendHoldDays)))} (
                {extendHoldDays}d before End Date)
              </p>
            )}
          </div>
        </div>
      </Modal>

      <TenderBillReportModal
        isOpen={Boolean(reportTender)}
        onClose={() => setReportTender(null)}
        tenderId={reportTender?.tender?.id}
        initialSheet={reportTender?.sheetId || "A"}
        tenderInfo={reportTender?.tender}
        bills={bills}
      />

      <TenderRuleModal
        isOpen={Boolean(ruleModalState)}
        onClose={() => setRuleModalState(null)}
        tender={ruleModalState?.tender}
        initialMode={ruleModalState?.mode || "view"}
        rules={
          ruleModalState?.tender
            ? rulesByTender[ruleModalState.tender.id] || []
            : []
        }
      />

      <TenderLedgerModal
        isOpen={Boolean(ledgerTender)}
        onClose={() => setLedgerTender(null)}
        tenderId={ledgerTender?.id}
        tenderInfo={ledgerTender}
        bills={bills}
      />

      <AdminTenderEditModal
        isOpen={Boolean(adminEditTender)}
        tender={adminEditTender}
        firms={firms}
        partners={partners}
        departments={departments}
        workTypes={workTypes}
        onClose={() => setAdminEditTender(null)}
      />
    </DashboardShell>
  );
}

export default function TenderReceivePage() {
  return (
    <Suspense
      fallback={
        <DashboardShell>
          <LoadingSpinner label="Loading Tender Run..." />
        </DashboardShell>
      }
    >
      <TenderReceiveContent />
    </Suspense>
  );
}
