"use client";

import { useState, useEffect, useMemo, useRef, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Receipt,
  Search,
  FileText,
  Eye,
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  ChevronDown,
  PhoneCall,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import {
  TenderLedgerButton,
  TenderLedgerModal,
} from "@/components/common/TenderLedgerModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import {
  BillReceiveTable,
  resolveBillReceiveAmounts,
} from "@/components/bills/BillReceiveTable";
import {
  CallingRemarkModal,
  CallingRemarkSummaryTable,
} from "@/components/bills/CallingRemarkModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  BILL_STATUS,
  OVERDUE_TIME_STAGE,
  OVERDUE_TIME_STAGE_LABELS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import {
  subscribeToBillingRecords,
  moveBillToNotReady,
  moveBillToProcess,
  moveBillToStageBack,
  holdBillRecord,
  sendBillToSupervisor,
  sendBillToDepartment,
  recordBillPayment,
  updateBillAmount,
  moveBillOverdueTimeStage,
  moveBillChequeOverdueStage,
} from "@/services/billingService";
import { subscribeToTenders } from "@/services/tenderService";
import {
  subscribeToBillReportSheets,
  makeBillReportDocId,
  isAttendanceSheetCompleted,
} from "@/services/billReportService";
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getCurrentMonthKey,
  getDaysRemaining,
  getMonthlyTenderValue,
  getTodayISO,
} from "@/utils/formatters";
import {
  evaluateBillDateStatus,
  getBillDateOverdueInfo,
  getChequeReceiveOverdueInfo,
  isBillCompletedForDateRule,
} from "@/utils/billDateUtils";

function MonthWiseExcelDropdown({
  tabKey,
  isActive,
  monthParam,
  amountHeader,
  monthGroups,
  grandTotals,
  getAmount,
  getTotalAmount,
  onSelect,
}) {
  return (
    <div className="absolute right-0 sm:left-0 sm:right-auto top-full mt-1.5 z-30 min-w-[330px] max-w-[92vw] rounded-xl border-[1.5px] border-slate-800 bg-white shadow-xl overflow-hidden">
      <div className="max-h-72 overflow-y-auto">
        <table className="w-full border-collapse text-[11px]">
          <thead className="sticky top-0 z-10">
            <tr className="bg-[#c9f2cc] text-slate-900 font-bold text-[10px] text-center">
              <th className="px-2 py-1 border-r border-b border-slate-500 whitespace-nowrap">1</th>
              <th className="px-2.5 py-1 border-r border-b border-slate-500 whitespace-nowrap">2</th>
              <th className="px-2 py-1 border-r border-b border-slate-500 whitespace-nowrap">3</th>
              <th className="px-2.5 py-1 border-b border-slate-500 whitespace-nowrap">4</th>
            </tr>
            <tr className="bg-[#fadbe3] text-slate-900 font-bold text-[10.5px]">
              <th className="px-2 py-1.5 text-center border-r border-b border-slate-500 whitespace-nowrap">SN</th>
              <th className="px-2.5 py-1.5 text-left border-r border-b border-slate-500 whitespace-nowrap">Month</th>
              <th className="px-2 py-1.5 text-center border-r border-b border-slate-500 whitespace-nowrap">Bills</th>
              <th className="px-2.5 py-1.5 text-right border-b border-slate-500 whitespace-nowrap">{amountHeader}</th>
            </tr>
          </thead>
          <tbody className="[&_tr:last-child>td]:border-b-0">
            <tr
              role="button"
              tabIndex={0}
              onClick={() => onSelect(`/bills?tab=${tabKey}&month=ALL`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(`/bills?tab=${tabKey}&month=ALL`);
                }
              }}
              className={`cursor-pointer font-bold transition-colors ${
                isActive && monthParam === "ALL"
                  ? "bg-[#2e7d32] text-white"
                  : "bg-[#dcfce7] text-[#065f46] hover:bg-[#bbf7d0]"
              }`}
            >
              <td className="px-2 py-1.5 text-center border-r border-b border-slate-400">ALL</td>
              <td className="px-2.5 py-1.5 text-left border-r border-b border-slate-400 whitespace-nowrap">All Months</td>
              <td className="px-2 py-1.5 text-center border-r border-b border-slate-400 tabular-nums">{grandTotals.count}</td>
              <td className="px-2.5 py-1.5 text-right border-b border-slate-400 tabular-nums whitespace-nowrap">{formatCurrency(getTotalAmount(grandTotals))}</td>
            </tr>
            <tr
              role="button"
              tabIndex={0}
              onClick={() => onSelect(`/bills?tab=${tabKey}`)}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  onSelect(`/bills?tab=${tabKey}`);
                }
              }}
              className={`cursor-pointer font-bold transition-colors ${
                isActive && !monthParam
                  ? "bg-[#063b2b] text-white"
                  : "bg-[#fde8c8] text-slate-900 hover:bg-[#fcd9a8]"
              }`}
            >
              <td className="px-2 py-1.5 text-center border-r border-b border-slate-400">★</td>
              <td className="px-2.5 py-1.5 text-left border-r border-b border-slate-400 whitespace-nowrap">Month-wise Summary</td>
              <td className="px-2 py-1.5 text-center border-r border-b border-slate-400 tabular-nums">{grandTotals.count}</td>
              <td className="px-2.5 py-1.5 text-right border-b border-slate-400 tabular-nums whitespace-nowrap">{formatCurrency(getTotalAmount(grandTotals))}</td>
            </tr>
            {monthGroups.map((g, idx) => {
              const isSelected = isActive && monthParam === g.monthKey;
              const targetUrl = `/bills?tab=${tabKey}&month=${g.monthKey}`;
              return (
                <tr
                  key={g.monthKey}
                  role="button"
                  tabIndex={0}
                  onClick={() => onSelect(targetUrl)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect(targetUrl);
                    }
                  }}
                  className={`cursor-pointer font-semibold transition-colors ${
                    isSelected
                      ? "bg-sky-700 text-white"
                      : idx % 2 === 0
                      ? "bg-white text-slate-900 hover:bg-[#f8ecd0]"
                      : "bg-[#fdf5e2] text-slate-900 hover:bg-[#f8ecd0]"
                  }`}
                >
                  <td className="px-2 py-1.5 text-center border-r border-b border-slate-300 tabular-nums">{idx + 1}</td>
                  <td className="px-2.5 py-1.5 text-left border-r border-b border-slate-300 whitespace-nowrap">{g.monthLabel}</td>
                  <td className="px-2 py-1.5 text-center border-r border-b border-slate-300 tabular-nums font-bold">{g.count}</td>
                  <td className={`px-2.5 py-1.5 text-right border-b border-slate-300 tabular-nums font-bold whitespace-nowrap ${isSelected ? "text-sky-50" : "text-[#065f46]"}`}>
                    {formatCurrency(getAmount(g))}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

const OVERDUE_SUBTAB_STAGE_MAP = {
  "pf-esic": OVERDUE_TIME_STAGE.PF_ESIC,
  gst: OVERDUE_TIME_STAGE.GST,
  editing: OVERDUE_TIME_STAGE.EDITING,
  "calling-1": OVERDUE_TIME_STAGE.CALLING_1,
  "calling-2": OVERDUE_TIME_STAGE.CALLING_2,
  "calling-3": OVERDUE_TIME_STAGE.CALLING_3,
  "calling-4": OVERDUE_TIME_STAGE.CALLING_4,
};

const CHEQUE_SUBTAB_STAGE_MAP = {
  "calling-1": OVERDUE_TIME_STAGE.CALLING_1,
  "calling-2": OVERDUE_TIME_STAGE.CALLING_2,
  "calling-3": OVERDUE_TIME_STAGE.CALLING_3,
  "calling-4": OVERDUE_TIME_STAGE.CALLING_4,
};

function BillsContent() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hubContext = useHubContext();

  const rawTab = searchParams?.get("tab") || "all";
  const activeTab = rawTab === "current-bill" ? "not-ready" : rawTab;
  const rawOverdueSub = searchParams?.get("sub") || "pending";
  const overdueSubTab =
    rawOverdueSub === "all" || OVERDUE_SUBTAB_STAGE_MAP[rawOverdueSub]
      ? rawOverdueSub
      : "pending";
  const chequeSubTab =
    rawOverdueSub === "all" || CHEQUE_SUBTAB_STAGE_MAP[rawOverdueSub]
      ? rawOverdueSub
      : "pending";
  const monthParam = searchParams?.get("month") || "";

  const [records, setRecords] = useState([]);
  const [tenderMap, setTenderMap] = useState({});
  const [billReportMap, setBillReportMap] = useState({});
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [viewBill, setViewBill] = useState(null);
  const [reportBill, setReportBill] = useState(null);
  const [ledgerBill, setLedgerBill] = useState(null);
  const [callingRemarkBillId, setCallingRemarkBillId] = useState(null);
  const [supervisorModalBills, setSupervisorModalBills] = useState([]);
  const [supervisorBillNo, setSupervisorBillNo] = useState("");
  const [supervisorBillDate, setSupervisorBillDate] = useState("");
  const [receiveModalBills, setReceiveModalBills] = useState([]);
  const [receiveDraftsById, setReceiveDraftsById] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [inlineDrafts, setInlineDrafts] = useState({});
  const [savingInlineKey, setSavingInlineKey] = useState(null);
  const [receiveMenuOpen, setReceiveMenuOpen] = useState(false);
  const receiveMenuRef = useRef(null);
  const [chequeMenuOpen, setChequeMenuOpen] = useState(false);
  const chequeMenuRef = useRef(null);

  useEffect(() => {
    if (!receiveMenuOpen && !chequeMenuOpen) return;
    const handleOutsideClick = (e) => {
      if (
        receiveMenuOpen &&
        receiveMenuRef.current &&
        !receiveMenuRef.current.contains(e.target)
      ) {
        setReceiveMenuOpen(false);
      }
      if (
        chequeMenuOpen &&
        chequeMenuRef.current &&
        !chequeMenuRef.current.contains(e.target)
      ) {
        setChequeMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutsideClick);
    return () => document.removeEventListener("mousedown", handleOutsideClick);
  }, [receiveMenuOpen, chequeMenuOpen]);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToBillingRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setRecords(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        const firms = userProfile.assignedFirmIds || [];
        const depts = userProfile.assignedDepartmentIds || [];
        if (firms.length === 0 && depts.length === 0) {
          setRecords(list);
        } else {
          setRecords(
            list.filter(
              (b) =>
                b.createdBy === uid ||
                (b.assignedUserIds || []).includes(uid) ||
                firms.includes(b.firmId) ||
                depts.includes(b.departmentId)
            )
          );
        }
      }
      setLoading(false);
    });
    const unsubT = subscribeToTenders((list) => {
      const map = {};
      list.forEach((t) => {
        map[t.id] = t;
      });
      setTenderMap(map);
    });
    const unsubR = subscribeToBillReportSheets((list) => {
      const rMap = {};
      list.forEach((item) => {
        rMap[makeBillReportDocId(item.tenderId, item.billingMonth)] = item;
      });
      setBillReportMap(rMap);
    });
    return () => {
      unsub();
      unsubT();
      unsubR();
    };
  }, [userProfile]);

  const scopedRecords = useMemo(
    () => records.filter((r) => matchesHubContext(r, hubContext)),
    [records, hubContext]
  );

  const sentCountByTender = useMemo(() => {
    const map = {};
    scopedRecords.forEach((r) => {
      if (!r.tenderId) return;
      if (r.status !== BILL_STATUS.BILL_PENDING) {
        map[r.tenderId] = (map[r.tenderId] || 0) + 1;
      }
    });
    return map;
  }, [scopedRecords]);

  const tabRecords = useMemo(() => {
    return scopedRecords.filter((r) => {
      if (activeTab === "all") return true;
      if (activeTab === "not-ready") {
        return (
          r.status === BILL_STATUS.BILL_NOT_READY ||
          r.status === BILL_STATUS.BILL_CURRENT
        );
      }
      if (activeTab === "process") return r.status === BILL_STATUS.BILL_PROCESS;
      if (activeTab === "hold") return r.status === BILL_STATUS.BILL_HOLD;
      if (activeTab === "supervisor") return r.status === BILL_STATUS.BILL_SUPERVISOR;
      if (activeTab === "sent") return r.status === BILL_STATUS.BILL_SENT;
      if (activeTab === "received") return r.status === BILL_STATUS.BILL_RECEIVED;
      if (activeTab === "overdue-time") {
        const linked = tenderMap[r.tenderId] || null;
        if (!getBillDateOverdueInfo(r, linked, getTodayISO())) return false;
        if (overdueSubTab === "all") return true;
        const stage = r.overdueTimeStage || OVERDUE_TIME_STAGE.PENDING;
        const expectedStage = OVERDUE_SUBTAB_STAGE_MAP[overdueSubTab];
        if (expectedStage) {
          return stage === expectedStage;
        }
        return !r.overdueTimeStage || stage === OVERDUE_TIME_STAGE.PENDING;
      }
      if (activeTab === "cheque-overdue") {
        if (
          !getChequeReceiveOverdueInfo(
            r,
            tenderMap[r.tenderId] || null,
            getTodayISO()
          )
        ) {
          return false;
        }
        if (chequeSubTab === "all") return true;
        const stage = r.chequeOverdueStage || OVERDUE_TIME_STAGE.PENDING;
        const expectedStage = CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab];
        if (expectedStage) {
          return stage === expectedStage;
        }
        return (
          !r.chequeOverdueStage ||
          !Object.values(CHEQUE_SUBTAB_STAGE_MAP).includes(stage)
        );
      }
      return false;
    });
  }, [scopedRecords, activeTab, overdueSubTab, chequeSubTab, tenderMap]);

  const effectiveReport26Month = useMemo(() => {
    if (monthParam === "ALL") return "";
    if (monthParam) return monthParam;
    const curr = getCurrentMonthKey();
    const months = Array.from(
      new Set(
        tabRecords
          .map((r) => r.billingMonth)
          .filter((mk) => mk && /^\d{4}-\d{2}$/.test(mk))
      )
    ).sort((a, b) => a.localeCompare(b));
    if (months.includes(curr)) return curr;
    return months[0] || "";
  }, [monthParam, tabRecords]);

  const report26Stats = useMemo(() => {
    const list = effectiveReport26Month
      ? scopedRecords.filter((r) => r.billingMonth === effectiveReport26Month)
      : scopedRecords;
    const total = list.length;
    const pending = list.filter(
      (r) => r.status === BILL_STATUS.BILL_PENDING
    ).length;
    const sentToCurrent = total - pending;
    return { total, pending, sentToCurrent };
  }, [scopedRecords, effectiveReport26Month]);

  const activePipelineList = useMemo(
    () =>
      scopedRecords.filter((r) =>
        [
          BILL_STATUS.BILL_NOT_READY,
          BILL_STATUS.BILL_CURRENT,
          BILL_STATUS.BILL_PROCESS,
          BILL_STATUS.BILL_HOLD,
          BILL_STATUS.BILL_SUPERVISOR,
          BILL_STATUS.BILL_SENT,
        ].includes(r.status)
      ),
    [scopedRecords]
  );

  const activePipelineBillCount = activePipelineList.length;

  const receivedPipelineList = useMemo(
    () =>
      scopedRecords.filter((r) => r.status === BILL_STATUS.BILL_RECEIVED),
    [scopedRecords]
  );

  const receivedPipelineBillCount = receivedPipelineList.length;

  const sumBillMonthlyValue = useMemo(
    () => (list) =>
      Number(
        list
          .reduce((sum, bill) => {
            const linked = tenderMap[bill.tenderId];
            const tenderVal = linked?.tenderValue ?? bill.tenderValue;
            const startDate =
              linked?.tenderStartDate || bill.tenderStartDate || "";
            const endDate = linked?.tenderEndDate || bill.tenderEndDate || "";
            const { amount } = getMonthlyTenderValue(
              tenderVal,
              startDate,
              endDate
            );
            return sum + Number(amount || 0);
          }, 0)
          .toFixed(2)
      ),
    [tenderMap]
  );

  const totalWorkflowBillCount =
    activePipelineBillCount + receivedPipelineBillCount;
  const activePipelineOneMonthTotal = useMemo(
    () => sumBillMonthlyValue(activePipelineList),
    [activePipelineList, sumBillMonthlyValue]
  );
  const receivedPipelineOneMonthTotal = useMemo(
    () => sumBillMonthlyValue(receivedPipelineList),
    [receivedPipelineList, sumBillMonthlyValue]
  );
  const totalWorkflowOneMonthTotal = useMemo(
    () =>
      Number(
        (activePipelineOneMonthTotal + receivedPipelineOneMonthTotal).toFixed(2)
      ),
    [activePipelineOneMonthTotal, receivedPipelineOneMonthTotal]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeMonth =
      activeTab === "all"
        ? effectiveReport26Month
        : monthParam === "ALL"
        ? ""
        : monthParam;
    return tabRecords
      .filter((r) => {
        if (activeMonth && r.billingMonth !== activeMonth) return false;
        if (
          q &&
          !(r.tenderUniqueId || "").toLowerCase().includes(q) &&
          !(r.tenderNumber || "").toLowerCase().includes(q) &&
          !(r.billNumber || "").toLowerCase().includes(q) &&
          !(r.workOrderNumber || "").toLowerCase().includes(q) &&
          !(r.firmName || "").toLowerCase().includes(q) &&
          !(r.departmentName || tenderMap[r.tenderId]?.departmentName || "").toLowerCase().includes(q) &&
          !(r.workTypeName || tenderMap[r.tenderId]?.workTypeName || "").toLowerCase().includes(q) &&
          !(r.location || tenderMap[r.tenderId]?.location || "").toLowerCase().includes(q) &&
          !(r.billingMonthLabel || formatMonthLabel(r.billingMonth)).toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const monthCmp = (b.billingMonth || "").localeCompare(a.billingMonth || "");
        if (monthCmp !== 0) return monthCmp;
        return String(b.tenderUniqueId || "").localeCompare(
          String(a.tenderUniqueId || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      });
  }, [tabRecords, activeTab, effectiveReport26Month, monthParam, search, tenderMap]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const isOverdueTimeAssigned = (bill) =>
    Boolean(
      bill?.overdueTimeStage &&
        bill.overdueTimeStage !== OVERDUE_TIME_STAGE.PENDING
    );

  const isChequeOverdueAssigned = (bill) =>
    Boolean(
      bill?.chequeOverdueStage &&
        bill.chequeOverdueStage !== OVERDUE_TIME_STAGE.PENDING &&
        Object.values(CHEQUE_SUBTAB_STAGE_MAP).includes(bill.chequeOverdueStage)
    );

  const isRowLockedFromSending = (bill) => {
    if (!bill) return false;
    if (activeTab === "all") {
      return bill.status !== BILL_STATUS.BILL_PENDING;
    }
    if (
      activeTab === "overdue-time" &&
      (overdueSubTab === "all" || overdueSubTab === "pending")
    ) {
      return isOverdueTimeAssigned(bill);
    }
    if (
      activeTab === "cheque-overdue" &&
      (chequeSubTab === "all" || chequeSubTab === "pending")
    ) {
      return isChequeOverdueAssigned(bill);
    }
    return false;
  };

  const selectedBills = useMemo(
    () =>
      filtered.filter(
        (b) => selectedIds.includes(b.id) && !isRowLockedFromSending(b)
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filtered, selectedIds, activeTab, overdueSubTab, chequeSubTab]
  );

  const showCallingRemarkCol =
    activeTab === "overdue-time" || activeTab === "cheque-overdue";

  const activeCallingStageLabel = useMemo(() => {
    if (activeTab === "overdue-time") {
      if (overdueSubTab === "all") return "All Overdue";
      const stageKey = OVERDUE_SUBTAB_STAGE_MAP[overdueSubTab];
      return stageKey ? OVERDUE_TIME_STAGE_LABELS[stageKey] : "Bill Date Over Due";
    }
    if (activeTab === "cheque-overdue") {
      if (chequeSubTab === "all") return "All Cheque Overdue";
      const stageKey = CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab];
      return stageKey ? OVERDUE_TIME_STAGE_LABELS[stageKey] : "Cheque Receive Overdue";
    }
    return "";
  }, [activeTab, overdueSubTab, chequeSubTab]);

  const callingRemarkBill = useMemo(
    () =>
      callingRemarkBillId
        ? records.find((r) => r.id === callingRemarkBillId) || null
        : null,
    [records, callingRemarkBillId]
  );

  const setTab = (tabKey) => {
    setPage(1);
    setSelectedIds([]);
    if (tabKey === "all") {
      router.push("/bills");
    } else {
      router.push(`/bills?tab=${tabKey}`);
    }
  };

  const setOverdueSubTab = (subKey) => {
    setPage(1);
    setSelectedIds([]);
    const params = new URLSearchParams();
    params.set("tab", "overdue-time");
    if (subKey !== "pending") params.set("sub", subKey);
    if (monthParam) params.set("month", monthParam);
    router.push(`/bills?${params.toString()}`);
  };

  const handleMoveOverdueStage = async (stageKey) => {
    const label = OVERDUE_TIME_STAGE_LABELS[stageKey] || stageKey;
    const lockAlreadyAssigned =
      (overdueSubTab === "all" || overdueSubTab === "pending") &&
      stageKey !== OVERDUE_TIME_STAGE.PENDING;
    const eligible = lockAlreadyAssigned
      ? selectedBills.filter((b) => !isOverdueTimeAssigned(b))
      : selectedBills;
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    if (eligible.length === 0) {
      toast.info("Selected tender(s) pehle hi kisi stage me bheje ja chuke hain.");
      setSelectedIds([]);
      return;
    }
    return runBatchTransition(
      (bill) => moveBillOverdueTimeStage(bill, stageKey, userProfile),
      stageKey === OVERDUE_TIME_STAGE.PENDING
        ? `${eligible.length} bill(s) moved back to Bill Date Over Due.`
        : `${eligible.length} bill(s) sent to ${label}.`,
      `Failed to move bill(s) to ${label}.`
    );
  };

  const setChequeSubTab = (subKey) => {
    setPage(1);
    setSelectedIds([]);
    const params = new URLSearchParams();
    params.set("tab", "cheque-overdue");
    if (subKey !== "pending") params.set("sub", subKey);
    if (monthParam) params.set("month", monthParam);
    router.push(`/bills?${params.toString()}`);
  };

  const handleMoveChequeOverdueStage = async (stageKey) => {
    const label = OVERDUE_TIME_STAGE_LABELS[stageKey] || stageKey;
    const lockAlreadyAssigned =
      (chequeSubTab === "all" || chequeSubTab === "pending") &&
      stageKey !== OVERDUE_TIME_STAGE.PENDING;
    const eligible = lockAlreadyAssigned
      ? selectedBills.filter((b) => !isChequeOverdueAssigned(b))
      : selectedBills;
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    if (eligible.length === 0) {
      toast.info("Selected tender(s) pehle hi kisi calling stage me bheje ja chuke hain.");
      setSelectedIds([]);
      return;
    }
    return runBatchTransition(
      (bill) => moveBillChequeOverdueStage(bill, stageKey, userProfile),
      stageKey === OVERDUE_TIME_STAGE.PENDING
        ? `${eligible.length} bill(s) moved back to Cheque Receive Overdue.`
        : `${eligible.length} bill(s) sent to ${label}.`,
      `Failed to move bill(s) to ${label}.`
    );
  };

  const runBatchTransition = async (fn, successMsg, failMsg) => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const bill of selectedBills) {
        await fn(bill, today);
      }
      toast.success(successMsg);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || failMsg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectMoveToCurrent = async () => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const pendingOnly = selectedBills.filter(
      (b) => b.status === BILL_STATUS.BILL_PENDING
    );
    if (pendingOnly.length === 0) {
      toast.info(
        "Selected bill(s) Make Current Bill me pehle hi bheje ja chuke hain."
      );
      setSelectedIds([]);
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const bill of pendingOnly) {
        await moveBillToNotReady(
          bill,
          { notReadyDate: today, remarks: "Sent from 26 Report All Month" },
          userProfile
        );
      }
      const skipped = selectedBills.length - pendingOnly.length;
      toast.success(
        skipped > 0
          ? `${pendingOnly.length} tender(s) sent to Current Bill & Labour Record (${skipped} already sent).`
          : `${pendingOnly.length} tender(s) sent to Current Bill & Labour Record.`
      );
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to send to Bill Not Ready.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectMoveToProcess = () =>
    runBatchTransition(
      (bill, today) =>
        moveBillToProcess(
          bill,
          { processDate: today, remarks: "Sent from Bill Not Ready" },
          userProfile
        ),
      `${selectedBills.length} bill(s) sent to Bill Process.`,
      "Failed to send to Bill Process."
    );

  const BACK_STAGE_CONFIG = {
    "not-ready": {
      nextStatus: BILL_STATUS.BILL_PENDING,
      targetLabel: "26 Report All Month",
    },
    process: {
      nextStatus: BILL_STATUS.BILL_NOT_READY,
      targetLabel: "Bill Not Ready",
    },
    hold: {
      nextStatus: BILL_STATUS.BILL_PROCESS,
      targetLabel: "Bill Process",
    },
    supervisor: {
      nextStatus: BILL_STATUS.BILL_HOLD,
      targetLabel: "Bill Office Hold",
    },
    sent: {
      nextStatus: BILL_STATUS.BILL_SUPERVISOR,
      targetLabel: "Send to Supervisor",
    },
  };

  const activeBackConfig = BACK_STAGE_CONFIG[activeTab] || null;

  const handleDirectMoveBack = () => {
    if (!activeBackConfig) return;
    return runBatchTransition(
      (bill) =>
        moveBillToStageBack(
          bill,
          activeBackConfig.nextStatus,
          activeBackConfig.targetLabel,
          userProfile
        ),
      `${selectedBills.length} bill(s) moved back to ${activeBackConfig.targetLabel}.`,
      `Failed to move back to ${activeBackConfig.targetLabel}.`
    );
  };

  const getEffectiveBillAmount = (bill) => {
    const draftKey = `${bill.id}:billAmount`;
    if (inlineDrafts[draftKey] !== undefined) {
      const parsed = Number(inlineDrafts[draftKey]);
      return Number.isFinite(parsed) ? parsed : 0;
    }
    return Number(bill.billAmount || 0);
  };

  const handleDirectHoldSelected = async () => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const missingAmountBills = selectedBills.filter(
      (b) => !(getEffectiveBillAmount(b) > 0)
    );
    if (missingAmountBills.length > 0) {
      const preview = missingAmountBills
        .slice(0, 3)
        .map((b) => b.tenderUniqueId || b.tenderNumber)
        .join(", ");
      const extra =
        missingAmountBills.length > 3
          ? ` +${missingAmountBills.length - 3} more`
          : "";
      toast.error(
        `Bill Office Hold me bhejne se pehle Bill Amount likhna zaroori hai (${preview}${extra}).`
      );
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const bill of selectedBills) {
        const draftKey = `${bill.id}:billAmount`;
        const effectiveAmt = getEffectiveBillAmount(bill);
        let billForTransition = bill;
        if (
          inlineDrafts[draftKey] !== undefined &&
          effectiveAmt !== Number(bill.billAmount || 0)
        ) {
          await updateBillAmount(bill, effectiveAmt, userProfile);
          billForTransition = { ...bill, billAmount: effectiveAmt };
          setInlineDrafts((prev) => {
            const next = { ...prev };
            delete next[draftKey];
            return next;
          });
        }
        await holdBillRecord(
          billForTransition,
          { holdDate: today, holdReason: "Moved to Bill Office Hold" },
          userProfile
        );
      }
      toast.success(`${selectedBills.length} bill(s) moved to Bill Office Hold.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to Bill Office Hold.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectSendToSupervisor = () => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const first = selectedBills[0];
    setSupervisorBillNo(selectedBills.length === 1 ? first?.billNumber || "" : "");
    setSupervisorBillDate(
      selectedBills.length === 1 ? first?.supervisorBillDate || "" : ""
    );
    setSupervisorModalBills(selectedBills);
  };

  const handleConfirmSendToSupervisor = async (e) => {
    e.preventDefault();
    const cleanNo = supervisorBillNo.trim();
    const cleanDate = supervisorBillDate.trim();
    if (!cleanNo || !cleanDate) {
      toast.error("Bill Number aur Bill Date dono likhna zaroori hai.");
      return;
    }
    if (supervisorModalBills.length === 0) return;

    setSubmitting(true);
    try {
      for (const bill of supervisorModalBills) {
        await sendBillToSupervisor(
          bill,
          {
            billNumber: cleanNo,
            billDate: cleanDate,
            remarks: `Sent from Bill Office Hold (Bill No: ${cleanNo}, Bill Date: ${cleanDate})`,
          },
          userProfile
        );
      }
      toast.success(
        `${supervisorModalBills.length} bill(s) sent to Supervisor (Bill No: ${cleanNo}).`
      );
      setSupervisorModalBills([]);
      setSupervisorBillNo("");
      setSupervisorBillDate("");
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to send to Supervisor.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectSendDeptSelected = async () => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const bill of selectedBills) {
        await sendBillToDepartment(
          bill,
          {
            billNumber: bill.billNumber || bill.tenderNumber || bill.tenderUniqueId,
            billAmount: Number(bill.billAmount || 0),
            departmentSendDate: bill.supervisorBillDate || today,
            remarks: bill.billSendRemarks || "",
          },
          null,
          userProfile
        );
      }
      toast.success(
        `${selectedBills.length} bill(s) moved to Bill Department Send.`
      );
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to send to Department.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectReceiveSelected = () => {
    if (selectedBills.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    const today = getTodayISO();
    const initialDrafts = {};
    selectedBills.forEach((bill) => {
      const report =
        billReportMap[makeBillReportDocId(bill.tenderId, bill.billingMonth)];
      const existingRecv = Number(bill.receivedAmount || 0);
      const reportCheque = Number(report?.bReceiveCheque || 0);
      const defaultRCheque =
        existingRecv === 0 && reportCheque > 0 ? String(reportCheque) : "";
      const defaultTds =
        Number(bill.tdsAmount || 0) > 0
          ? String(bill.tdsAmount)
          : Number(report?.bTds || 0) > 0
          ? String(report.bTds)
          : "0";
      const defaultGst =
        Number(bill.gstDeductionAmount || 0) > 0
          ? String(bill.gstDeductionAmount)
          : Number(report?.bGstDeduction || 0) > 0
          ? String(report.bGstDeduction)
          : "0";
      const defaultDiff =
        Number(bill.differenceAmount || 0) > 0
          ? String(bill.differenceAmount)
          : Number(report?.bDifference || 0) > 0
          ? String(report.bDifference)
          : "0";
      initialDrafts[bill.id] = {
        receivedDate: bill.lastReceivedDate || report?.bChequeDate || today,
        receivedAmount: defaultRCheque,
        tdsAmount: defaultTds,
        gstDeductionAmount: defaultGst,
        differenceAmount: defaultDiff,
        paymentRefNumber: bill.paymentRefNumber || "",
      };
    });
    setReceiveDraftsById(initialDrafts);
    setReceiveModalBills(selectedBills);
  };

  const updateReceiveDraftField = (billId, field, value) => {
    setReceiveDraftsById((prev) => ({
      ...prev,
      [billId]: {
        ...(prev[billId] || {}),
        [field]: value,
      },
    }));
  };

  const handleConfirmSendToReceive = async (e) => {
    e.preventDefault();
    if (receiveModalBills.length === 0) return;

    for (const bill of receiveModalBills) {
      const d = receiveDraftsById[bill.id] || {};
      const rCheque = Number(d.receivedAmount || 0);
      const tds = Number(d.tdsAmount || 0);
      const gst = Number(d.gstDeductionAmount || 0);
      const diff = Number(d.differenceAmount || 0);
      if (
        !Number.isFinite(rCheque) ||
        !Number.isFinite(tds) ||
        !Number.isFinite(gst) ||
        !Number.isFinite(diff) ||
        rCheque < 0 ||
        tds < 0 ||
        gst < 0 ||
        diff < 0
      ) {
        toast.error(`Valid non-negative payment values enter karein (${bill.tenderUniqueId}).`);
        return;
      }
      if (!(rCheque > 0)) {
        toast.error(
          `Payment (R Cheque) aane ke baad hi Payment Receive me jayega (${bill.tenderUniqueId}).`
        );
        return;
      }
    }

    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const bill of receiveModalBills) {
        const d = receiveDraftsById[bill.id] || {};
        const rCheque = Number(d.receivedAmount || 0);
        const tds = Number(d.tdsAmount || 0);
        const gst = Number(d.gstDeductionAmount || 0);
        const diff = Number(d.differenceAmount || 0);
        await recordBillPayment(
          bill,
          {
            receivedDate: (d.receivedDate || "").trim() || today,
            receivedAmount: rCheque,
            tdsAmount: tds,
            gstDeductionAmount: gst,
            differenceAmount: diff,
            paymentRefNumber: (d.paymentRefNumber || "").trim() || "Payment Received",
            remarks: `R Cheque: ${rCheque}, TDS: ${tds}, GST: ${gst}, Diff: ${diff}`,
          },
          null,
          userProfile
        );
      }
      toast.success(
        `${receiveModalBills.length} bill(s) payment recorded & moved to Payment Receive.`
      );
      setReceiveModalBills([]);
      setReceiveDraftsById({});
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to Payment Receive.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveInlineAmount = async (
    bill,
    fieldKey,
    updateFn,
    label,
    rawOverride = undefined
  ) => {
    const draftKey = `${bill.id}:${fieldKey}`;
    const savedStr =
      Number(bill[fieldKey] || 0) > 0 ? String(bill[fieldKey]) : "";
    const raw =
      rawOverride !== undefined
        ? rawOverride
        : inlineDrafts[draftKey] !== undefined
        ? inlineDrafts[draftKey]
        : savedStr;
    if (raw === savedStr) return;

    const parsed = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(parsed) || parsed < 0) {
      toast.error(`Please enter a valid ${label}.`);
      return;
    }

    setSavingInlineKey(draftKey);
    try {
      await updateFn(bill, parsed, userProfile);
      setInlineDrafts((prev) => {
        const next = { ...prev };
        delete next[draftKey];
        return next;
      });
      toast.success(`${label} updated for ${bill.tenderUniqueId}.`);
    } catch (err) {
      toast.error(err?.message || `Failed to update ${label}.`);
    } finally {
      setSavingInlineKey(null);
    }
  };

  const renderInlineAmountCell = (bill, fieldKey, updateFn, label) => {
    const draftKey = `${bill.id}:${fieldKey}`;
    const savedStr =
      Number(bill[fieldKey] || 0) > 0 ? String(bill[fieldKey]) : "";
    const draftVal =
      inlineDrafts[draftKey] !== undefined ? inlineDrafts[draftKey] : savedStr;
    const isDirty = draftVal !== savedStr;
    const hasAmount = Number(draftVal || 0) > 0;
    const isSaving = savingInlineKey === draftKey;

    return (
      <div className="inline-flex items-center justify-end gap-1 min-w-[130px]">
        <span className="text-[11px] text-slate-400">₹</span>
        <input
          type="number"
          min="0"
          step="any"
          value={draftVal}
          disabled={isSaving}
          placeholder="0"
          onChange={(e) =>
            setInlineDrafts((prev) => ({
              ...prev,
              [draftKey]: e.target.value,
            }))
          }
          onBlur={(e) =>
            handleSaveInlineAmount(
              bill,
              fieldKey,
              updateFn,
              label,
              e.target.value
            )
          }
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              e.currentTarget.blur();
            }
          }}
          className={`w-28 px-2 py-1 text-xs text-right border rounded focus:outline-none focus:border-[#0b6e4f] ${
            hasAmount
              ? "bg-[#dcfce7]/50 border-emerald-400 font-bold text-[#065f46]"
              : "bg-white border-slate-300 text-slate-900"
          }`}
          title={`Enter ${label} manually`}
        />
        {isDirty && (
          <button
            type="button"
            disabled={isSaving}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() =>
              handleSaveInlineAmount(bill, fieldKey, updateFn, label)
            }
            className="p-1 rounded bg-[#0b6e4f] hover:bg-[#08523b] text-white disabled:opacity-50"
            title={`Save ${label}`}
          >
            <Check className="h-3 w-3" />
          </button>
        )}
      </div>
    );
  };

  const notReadyList = useMemo(
    () =>
      scopedRecords.filter(
        (r) =>
          r.status === BILL_STATUS.BILL_NOT_READY ||
          r.status === BILL_STATUS.BILL_CURRENT
      ),
    [scopedRecords]
  );
  const processList = useMemo(
    () => scopedRecords.filter((r) => r.status === BILL_STATUS.BILL_PROCESS),
    [scopedRecords]
  );
  const holdList = useMemo(
    () => scopedRecords.filter((r) => r.status === BILL_STATUS.BILL_HOLD),
    [scopedRecords]
  );
  const supervisorList = useMemo(
    () => scopedRecords.filter((r) => r.status === BILL_STATUS.BILL_SUPERVISOR),
    [scopedRecords]
  );
  const sentList = useMemo(
    () => scopedRecords.filter((r) => r.status === BILL_STATUS.BILL_SENT),
    [scopedRecords]
  );
  const overdueTimeList = useMemo(() => {
    const today = getTodayISO();
    return scopedRecords.filter((r) =>
      Boolean(getBillDateOverdueInfo(r, tenderMap[r.tenderId] || null, today))
    );
  }, [scopedRecords, tenderMap]);

  const chequeOverdueList = useMemo(() => {
    const today = getTodayISO();
    return scopedRecords.filter((r) =>
      Boolean(
        getChequeReceiveOverdueInfo(r, tenderMap[r.tenderId] || null, today)
      )
    );
  }, [scopedRecords, tenderMap]);

  const pendingChequeOverdueList = useMemo(
    () =>
      chequeOverdueList.filter((r) => {
        const stage = r.chequeOverdueStage || OVERDUE_TIME_STAGE.PENDING;
        return (
          !r.chequeOverdueStage ||
          !Object.values(CHEQUE_SUBTAB_STAGE_MAP).includes(stage)
        );
      }),
    [chequeOverdueList]
  );

  const chequeOverdueCounts = useMemo(() => {
    const counts = {
      total: chequeOverdueList.length,
      pending: 0,
      [OVERDUE_TIME_STAGE.CALLING_1]: 0,
      [OVERDUE_TIME_STAGE.CALLING_2]: 0,
      [OVERDUE_TIME_STAGE.CALLING_3]: 0,
      [OVERDUE_TIME_STAGE.CALLING_4]: 0,
    };
    chequeOverdueList.forEach((r) => {
      const stage = r.chequeOverdueStage || OVERDUE_TIME_STAGE.PENDING;
      if (counts[stage] !== undefined && stage !== OVERDUE_TIME_STAGE.PENDING) {
        counts[stage] += 1;
      } else {
        counts.pending += 1;
      }
    });
    return counts;
  }, [chequeOverdueList]);

  const chequeMonthGroups = useMemo(() => {
    const byMonth = new Map();
    pendingChequeOverdueList.forEach((bill) => {
      const monthKey = bill.billingMonth || "UNSPECIFIED";
      const monthLabel =
        bill.billingMonthLabel && !/^\d{4}-\d{2}$/.test(bill.billingMonthLabel)
          ? bill.billingMonthLabel
          : monthKey !== "UNSPECIFIED"
          ? formatMonthLabel(monthKey)
          : "Other";
      const linked = tenderMap[bill.tenderId];
      const { amount: oneMonthVal } = getMonthlyTenderValue(
        linked?.tenderValue ?? bill.tenderValue,
        linked?.tenderStartDate || bill.tenderStartDate || "",
        linked?.tenderEndDate || bill.tenderEndDate || ""
      );

      if (!byMonth.has(monthKey)) {
        byMonth.set(monthKey, {
          monthKey,
          monthLabel,
          count: 0,
          oneMonthValue: 0,
          billAmount: 0,
        });
      }
      const g = byMonth.get(monthKey);
      g.count += 1;
      g.oneMonthValue += Number(oneMonthVal || 0);
      g.billAmount += Number(bill.billAmount || 0);
    });
    return Array.from(byMonth.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey)
    );
  }, [pendingChequeOverdueList, tenderMap]);

  const chequeGrandTotals = useMemo(
    () =>
      chequeMonthGroups.reduce(
        (acc, g) => {
          acc.count += g.count;
          acc.oneMonthValue += g.oneMonthValue;
          acc.billAmount += g.billAmount;
          return acc;
        },
        { count: 0, oneMonthValue: 0, billAmount: 0 }
      ),
    [chequeMonthGroups]
  );

  const visibleChequeMonthGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return chequeMonthGroups;
    return chequeMonthGroups.filter((g) => {
      if (g.monthLabel.toLowerCase().includes(q)) return true;
      return pendingChequeOverdueList.some(
        (r) =>
          (r.billingMonth || "UNSPECIFIED") === g.monthKey &&
          ((r.tenderUniqueId || "").toLowerCase().includes(q) ||
            (r.tenderNumber || "").toLowerCase().includes(q) ||
            (r.billNumber || "").toLowerCase().includes(q) ||
            (r.firmName || "").toLowerCase().includes(q) ||
            (r.departmentName || "").toLowerCase().includes(q) ||
            (r.location || "").toLowerCase().includes(q))
      );
    });
  }, [chequeMonthGroups, pendingChequeOverdueList, search]);

  const overdueTimeCounts = useMemo(() => {
    const counts = {
      total: overdueTimeList.length,
      pending: 0,
      [OVERDUE_TIME_STAGE.PF_ESIC]: 0,
      [OVERDUE_TIME_STAGE.GST]: 0,
      [OVERDUE_TIME_STAGE.EDITING]: 0,
      [OVERDUE_TIME_STAGE.CALLING_1]: 0,
      [OVERDUE_TIME_STAGE.CALLING_2]: 0,
      [OVERDUE_TIME_STAGE.CALLING_3]: 0,
      [OVERDUE_TIME_STAGE.CALLING_4]: 0,
    };
    overdueTimeList.forEach((r) => {
      const stage = r.overdueTimeStage || OVERDUE_TIME_STAGE.PENDING;
      if (counts[stage] !== undefined && stage !== OVERDUE_TIME_STAGE.PENDING) {
        counts[stage] += 1;
      } else {
        counts.pending += 1;
      }
    });
    return counts;
  }, [overdueTimeList]);

  const overdueTabColors = {
    activeClass: "bg-[#2e7d32] text-white border-[#1b5e20] ring-2 ring-emerald-300 shadow-xs",
    inactiveClass: "bg-orange-100 text-orange-950 border-orange-300 hover:bg-orange-200",
    badgeActive: "bg-white text-[#1b5e20]",
    badgeInactive: "bg-orange-600 text-white",
  };

  const overdueSubTabs = [
    {
      key: "all",
      stageKey: null,
      label: "All Overdue",
      btnClass: "bg-slate-700 hover:bg-slate-800",
      count: overdueTimeCounts.total,
      ...overdueTabColors,
    },
    {
      key: "pf-esic",
      stageKey: OVERDUE_TIME_STAGE.PF_ESIC,
      label: "1. PF / ESIC (Arti mam)",
      btnClass: "bg-teal-700 hover:bg-teal-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.PF_ESIC],
      ...overdueTabColors,
    },
    {
      key: "gst",
      stageKey: OVERDUE_TIME_STAGE.GST,
      label: "2. GST (Arti mam)",
      btnClass: "bg-amber-600 hover:bg-amber-700",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.GST],
      ...overdueTabColors,
    },
    {
      key: "editing",
      stageKey: OVERDUE_TIME_STAGE.EDITING,
      label: "3. Editing (Naveen Sir)",
      btnClass: "bg-indigo-700 hover:bg-indigo-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.EDITING],
      ...overdueTabColors,
    },
    {
      key: "calling-1",
      stageKey: OVERDUE_TIME_STAGE.CALLING_1,
      label: "Calling 1 - Ummed Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.CALLING_1],
      ...overdueTabColors,
    },
    {
      key: "calling-2",
      stageKey: OVERDUE_TIME_STAGE.CALLING_2,
      label: "Calling 2 - Rakshit Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.CALLING_2],
      ...overdueTabColors,
    },
    {
      key: "calling-3",
      stageKey: OVERDUE_TIME_STAGE.CALLING_3,
      label: "Calling 3 - Arti mam",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.CALLING_3],
      ...overdueTabColors,
    },
    {
      key: "calling-4",
      stageKey: OVERDUE_TIME_STAGE.CALLING_4,
      label: "Calling 4 - Sharvan Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: overdueTimeCounts[OVERDUE_TIME_STAGE.CALLING_4],
      ...overdueTabColors,
    },
  ];

  const chequeSubTabs = [
    {
      key: "all",
      stageKey: null,
      label: "All Overdue",
      btnClass: "bg-slate-700 hover:bg-slate-800",
      count: chequeOverdueCounts.total,
      ...overdueTabColors,
    },
    {
      key: "calling-1",
      stageKey: OVERDUE_TIME_STAGE.CALLING_1,
      label: "Calling 1 - Ummed Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: chequeOverdueCounts[OVERDUE_TIME_STAGE.CALLING_1],
      ...overdueTabColors,
    },
    {
      key: "calling-2",
      stageKey: OVERDUE_TIME_STAGE.CALLING_2,
      label: "Calling 2 - Rakshit Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: chequeOverdueCounts[OVERDUE_TIME_STAGE.CALLING_2],
      ...overdueTabColors,
    },
    {
      key: "calling-3",
      stageKey: OVERDUE_TIME_STAGE.CALLING_3,
      label: "Calling 3 - Arti mam",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: chequeOverdueCounts[OVERDUE_TIME_STAGE.CALLING_3],
      ...overdueTabColors,
    },
    {
      key: "calling-4",
      stageKey: OVERDUE_TIME_STAGE.CALLING_4,
      label: "Calling 4 - Sharvan Sir",
      btnClass: "bg-purple-700 hover:bg-purple-800",
      count: chequeOverdueCounts[OVERDUE_TIME_STAGE.CALLING_4],
      ...overdueTabColors,
    },
  ];

  const receivedMonthGroups = useMemo(() => {
    const byMonth = new Map();
    receivedPipelineList.forEach((bill) => {
      const monthKey = bill.billingMonth || "UNSPECIFIED";
      const monthLabel =
        bill.billingMonthLabel && !/^\d{4}-\d{2}$/.test(bill.billingMonthLabel)
          ? bill.billingMonthLabel
          : monthKey !== "UNSPECIFIED"
          ? formatMonthLabel(monthKey)
          : "Other";
      const report =
        billReportMap[makeBillReportDocId(bill.tenderId, bill.billingMonth)];
      const { amount, received, tds, gst, difference, totalBalance } =
        resolveBillReceiveAmounts(bill, report);

      if (!byMonth.has(monthKey)) {
        byMonth.set(monthKey, {
          monthKey,
          monthLabel,
          count: 0,
          billAmount: 0,
          receivedAmount: 0,
          deductions: 0,
          balance: 0,
        });
      }
      const g = byMonth.get(monthKey);
      g.count += 1;
      g.billAmount += amount;
      g.receivedAmount += received;
      g.deductions += tds + gst + difference;
      g.balance += totalBalance;
    });

    return Array.from(byMonth.values()).sort((a, b) =>
      b.monthKey.localeCompare(a.monthKey)
    );
  }, [receivedPipelineList, billReportMap]);

  const receivedGrandTotals = useMemo(
    () =>
      receivedMonthGroups.reduce(
        (acc, g) => {
          acc.count += g.count;
          acc.billAmount += g.billAmount;
          acc.receivedAmount += g.receivedAmount;
          acc.deductions += g.deductions;
          acc.balance += g.balance;
          return acc;
        },
        { count: 0, billAmount: 0, receivedAmount: 0, deductions: 0, balance: 0 }
      ),
    [receivedMonthGroups]
  );

  const visibleReceivedMonthGroups = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return receivedMonthGroups;
    return receivedMonthGroups.filter((g) => {
      if (g.monthLabel.toLowerCase().includes(q)) return true;
      return receivedPipelineList.some(
        (r) =>
          (r.billingMonth || "UNSPECIFIED") === g.monthKey &&
          ((r.tenderUniqueId || "").toLowerCase().includes(q) ||
            (r.tenderNumber || "").toLowerCase().includes(q) ||
            (r.billNumber || "").toLowerCase().includes(q) ||
            (r.firmName || "").toLowerCase().includes(q) ||
            (r.departmentName || "").toLowerCase().includes(q) ||
            (r.location || "").toLowerCase().includes(q))
      );
    });
  }, [receivedMonthGroups, receivedPipelineList, search]);

  const tabs = [
    {
      key: "all",
      label: "26 Report All Month",
      count: scopedRecords.length,
      showMonthlyValue: false,
      oneMonthTotal: 0,
      activeClass: "bg-[#063b2b] text-white border-[#063b2b] ring-2 ring-emerald-300 shadow-sm",
      inactiveClass: "bg-slate-100 text-slate-900 border-slate-300 hover:bg-slate-200",
      activeBadgeClass: "bg-white text-[#063b2b]",
      inactiveBadgeClass: "bg-[#063b2b] text-white",
    },
    {
      key: "not-ready",
      label: "Bill Not Ready",
      count: notReadyList.length,
      showMonthlyValue: true,
      oneMonthTotal: sumBillMonthlyValue(notReadyList),
      activeClass: "bg-orange-600 text-white border-orange-700 ring-2 ring-orange-300 shadow-sm",
      inactiveClass: "bg-orange-100 text-orange-950 border-orange-300 hover:bg-orange-200",
      activeBadgeClass: "bg-white text-orange-800",
      inactiveBadgeClass: "bg-orange-600 text-white",
      amountActiveClass: "text-orange-50",
      amountInactiveClass: "text-orange-950",
    },
    {
      key: "process",
      label: "Bill Process",
      count: processList.length,
      showMonthlyValue: true,
      oneMonthTotal: sumBillMonthlyValue(processList),
      activeClass: "bg-teal-700 text-white border-teal-800 ring-2 ring-teal-300 shadow-sm",
      inactiveClass: "bg-teal-100 text-teal-950 border-teal-300 hover:bg-teal-200",
      activeBadgeClass: "bg-white text-teal-800",
      inactiveBadgeClass: "bg-teal-700 text-white",
      amountActiveClass: "text-teal-50",
      amountInactiveClass: "text-teal-950",
    },
    {
      key: "hold",
      label: "Bill Office Hold",
      count: holdList.length,
      showMonthlyValue: true,
      oneMonthTotal: sumBillMonthlyValue(holdList),
      activeClass: "bg-amber-600 text-white border-amber-700 ring-2 ring-amber-300 shadow-sm",
      inactiveClass: "bg-amber-100 text-amber-950 border-amber-300 hover:bg-amber-200",
      activeBadgeClass: "bg-white text-amber-800",
      inactiveBadgeClass: "bg-amber-600 text-white",
      amountActiveClass: "text-amber-50",
      amountInactiveClass: "text-amber-950",
    },
    {
      key: "supervisor",
      label: "Send to Supervisor",
      count: supervisorList.length,
      showMonthlyValue: true,
      oneMonthTotal: sumBillMonthlyValue(supervisorList),
      activeClass: "bg-indigo-700 text-white border-indigo-800 ring-2 ring-indigo-300 shadow-sm",
      inactiveClass: "bg-indigo-100 text-indigo-950 border-indigo-300 hover:bg-indigo-200",
      activeBadgeClass: "bg-white text-indigo-800",
      inactiveBadgeClass: "bg-indigo-700 text-white",
      amountActiveClass: "text-indigo-50",
      amountInactiveClass: "text-indigo-950",
    },
    {
      key: "sent",
      label: "Bill Department Send",
      count: sentList.length,
      showMonthlyValue: true,
      oneMonthTotal: sumBillMonthlyValue(sentList),
      activeClass: "bg-[#0b6e4f] text-white border-[#063b2b] ring-2 ring-emerald-300 shadow-sm",
      inactiveClass: "bg-emerald-100 text-emerald-950 border-emerald-300 hover:bg-emerald-200",
      activeBadgeClass: "bg-white text-[#065f46]",
      inactiveBadgeClass: "bg-[#0b6e4f] text-white",
      amountActiveClass: "text-emerald-50",
      amountInactiveClass: "text-[#063b2b]",
    },
    {
      key: "received",
      label: "Payment Receive",
      count: receivedPipelineBillCount,
      showMonthlyValue: true,
      oneMonthTotal: receivedPipelineOneMonthTotal,
      activeClass: "bg-sky-700 text-white border-sky-800 ring-2 ring-sky-300 shadow-sm",
      inactiveClass: "bg-sky-100 text-sky-950 border-sky-300 hover:bg-sky-200",
      activeBadgeClass: "bg-white text-sky-800",
      inactiveBadgeClass: "bg-sky-700 text-white",
      amountActiveClass: "text-sky-50",
      amountInactiveClass: "text-sky-950",
    },
    {
      key: "overdue-time",
      label: "Bill Date Over Due",
      count: overdueTimeList.length,
      showMonthlyValue: false,
      oneMonthTotal: 0,
      activeClass: "bg-rose-700 text-white border-rose-800 ring-2 ring-rose-300 shadow-sm",
      inactiveClass: "bg-rose-100 text-rose-950 border-rose-300 hover:bg-rose-200",
      activeBadgeClass: "bg-white text-rose-800",
      inactiveBadgeClass: "bg-rose-700 text-white",
    },
    {
      key: "cheque-overdue",
      label: "Cheque Receive Overdue",
      count: chequeOverdueList.length,
      showMonthlyValue: false,
      oneMonthTotal: 0,
      activeClass: "bg-purple-700 text-white border-purple-800 ring-2 ring-purple-300 shadow-sm",
      inactiveClass: "bg-purple-100 text-purple-950 border-purple-300 hover:bg-purple-200",
      activeBadgeClass: "bg-white text-purple-800",
      inactiveBadgeClass: "bg-purple-700 text-white",
    },
  ];

  return (
    <DashboardShell>
      <div className="space-y-5">
        {/* Submodule Tabs + Search */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-stretch gap-1">
              {(activeTab === "all"
                ? tabs.filter((t) => t.key === "all")
                : tabs.filter((t) => t.key !== "all")
              ).map((t) => {
                const isActive = activeTab === t.key;
                const isReceivedTab = t.key === "received";
                const isChequeOverdueTab = t.key === "cheque-overdue";
                const hasMonthMenu = isReceivedTab || isChequeOverdueTab;
                const menuOpen = isReceivedTab
                  ? receiveMenuOpen
                  : isChequeOverdueTab
                  ? chequeMenuOpen
                  : false;
                return (
                  <div
                    key={t.key}
                    ref={
                      isReceivedTab
                        ? receiveMenuRef
                        : isChequeOverdueTab
                        ? chequeMenuRef
                        : undefined
                    }
                    className={hasMonthMenu ? "relative inline-flex items-stretch gap-1" : "contents"}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (isReceivedTab) {
                          setChequeMenuOpen(false);
                          if (!isActive) {
                            setTab(t.key);
                            setReceiveMenuOpen(true);
                          } else {
                            setReceiveMenuOpen((prev) => !prev);
                          }
                        } else if (isChequeOverdueTab) {
                          setReceiveMenuOpen(false);
                          if (!isActive) {
                            setTab(t.key);
                            setChequeMenuOpen(true);
                          } else {
                            setChequeMenuOpen((prev) => !prev);
                          }
                        } else {
                          setReceiveMenuOpen(false);
                          setChequeMenuOpen(false);
                          setTab(t.key);
                        }
                      }}
                      className={`px-2 py-1 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                        t.showMonthlyValue
                          ? "flex flex-col items-start justify-center text-left"
                          : "inline-flex items-center gap-1 text-[10.5px] font-bold"
                      } ${isActive ? t.activeClass : t.inactiveClass}`}
                    >
                      {t.showMonthlyValue ? (
                        <>
                          <span className="inline-flex items-center gap-1 text-[9.5px] font-bold uppercase tracking-tight leading-tight whitespace-nowrap">
                            <span>
                              {t.label} ({t.count})
                            </span>
                            {isReceivedTab && (
                              <ChevronDown
                                className={`h-3 w-3 transition-transform ${
                                  receiveMenuOpen ? "rotate-180" : ""
                                }`}
                              />
                            )}
                          </span>
                          <span
                            className={`text-[10px] font-extrabold tabular-nums leading-tight whitespace-nowrap ${
                              isActive
                                ? t.amountActiveClass
                                : t.amountInactiveClass
                            }`}
                          >
                            {formatCurrency(t.oneMonthTotal)}
                          </span>
                        </>
                      ) : (
                        <>
                          <span>{t.label}</span>
                          <span
                            className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none tabular-nums ${
                              isActive ? t.activeBadgeClass : t.inactiveBadgeClass
                            }`}
                          >
                            {t.count}
                          </span>
                          {isChequeOverdueTab && (
                            <ChevronDown
                              className={`h-3 w-3 transition-transform ${
                                chequeMenuOpen ? "rotate-180" : ""
                              }`}
                            />
                          )}
                        </>
                      )}
                    </button>

                    {isReceivedTab && menuOpen && (
                      <MonthWiseExcelDropdown
                        tabKey="received"
                        isActive={isActive}
                        monthParam={monthParam}
                        amountHeader="Received Amount"
                        monthGroups={receivedMonthGroups}
                        grandTotals={receivedGrandTotals}
                        getAmount={(g) => g.receivedAmount}
                        getTotalAmount={(tot) => tot.receivedAmount}
                        onSelect={(url) => {
                          setReceiveMenuOpen(false);
                          setPage(1);
                          router.push(url);
                        }}
                      />
                    )}

                    {isChequeOverdueTab && menuOpen && (
                      <MonthWiseExcelDropdown
                        tabKey="cheque-overdue"
                        isActive={isActive}
                        monthParam={monthParam}
                        amountHeader="Bill Amount"
                        monthGroups={chequeMonthGroups}
                        grandTotals={chequeGrandTotals}
                        getAmount={(g) => g.billAmount}
                        getTotalAmount={(tot) => tot.billAmount}
                        onSelect={(url) => {
                          setChequeMenuOpen(false);
                          setPage(1);
                          router.push(url);
                        }}
                      />
                    )}
                    {activeTab !== "all" && t.key === "sent" && (
                      <div
                        className="flex flex-col items-start justify-center px-2 py-1 rounded-lg border border-slate-800 bg-[#043929] text-white whitespace-nowrap shadow-xs"
                        title="Total Bills & 1 Month Tender Value (Bill Not Ready se Bill Department Send tak)"
                      >
                        <span className="text-[9.5px] font-bold uppercase tracking-tight text-emerald-200 leading-tight whitespace-nowrap">
                          Total ({activePipelineBillCount})
                        </span>
                        <span className="text-[10px] font-extrabold text-amber-200 tabular-nums leading-tight whitespace-nowrap">
                          {formatCurrency(activePipelineOneMonthTotal)}
                        </span>
                      </div>
                    )}
                    {activeTab !== "all" && t.key === "received" && (
                      <div
                        className="flex flex-col items-start justify-center px-2 py-1 rounded-lg border border-slate-800 bg-[#063b2b] text-white whitespace-nowrap shadow-xs"
                        title={`Grand Total: Pending (${activePipelineBillCount}) + Payment Receive (${receivedPipelineBillCount}) = ${totalWorkflowBillCount} • ${formatCurrency(
                          activePipelineOneMonthTotal
                        )} + ${formatCurrency(receivedPipelineOneMonthTotal)} = ${formatCurrency(
                          totalWorkflowOneMonthTotal
                        )}`}
                      >
                        <span className="text-[9.5px] font-bold uppercase tracking-tight text-emerald-200 leading-tight whitespace-nowrap">
                          Total ({totalWorkflowBillCount})
                        </span>
                        <span className="text-[10px] font-extrabold text-amber-200 tabular-nums leading-tight whitespace-nowrap">
                          {formatCurrency(totalWorkflowOneMonthTotal)}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

            {activeTab === "overdue-time" && (
              <div className="flex flex-nowrap items-center gap-1 pt-2 border-t border-slate-200 overflow-x-auto w-full">
                {overdueSubTabs.map((sub) => {
                  const isActive = overdueSubTab === sub.key;
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => setOverdueSubTab(sub.key)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        isActive ? sub.activeClass : sub.inactiveClass
                      }`}
                    >
                      <span>{sub.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none tabular-nums ${
                          isActive ? sub.badgeActive : sub.badgeInactive
                        }`}
                      >
                        {sub.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === "cheque-overdue" && (
              <div className="flex flex-nowrap items-center gap-1 pt-2 border-t border-slate-200 overflow-x-auto w-full">
                {chequeSubTabs.map((sub) => {
                  const isActive = chequeSubTab === sub.key;
                  return (
                    <button
                      key={sub.key}
                      type="button"
                      onClick={() => setChequeSubTab(sub.key)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg border text-[10.5px] font-bold whitespace-nowrap transition-colors cursor-pointer ${
                        isActive ? sub.activeClass : sub.inactiveClass
                      }`}
                    >
                      <span>{sub.label}</span>
                      <span
                        className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold leading-none tabular-nums ${
                          isActive ? sub.badgeActive : sub.badgeInactive
                        }`}
                      >
                        {sub.count}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {activeTab === "all" && (
              <div className="flex flex-wrap items-center gap-1.5 text-xs">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-200 text-slate-800 font-semibold">
                  <span>Total:</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#063b2b] text-white text-[11px] font-bold tabular-nums">
                    {report26Stats.total}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-[#065f46] font-semibold">
                  <span>Pending in 26 Report:</span>
                  <span className="px-1.5 py-0.5 rounded bg-[#0b6e4f] text-white text-[11px] font-bold tabular-nums">
                    {report26Stats.pending}
                  </span>
                </div>
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 font-semibold">
                  <span>Sent to Current Bill:</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-600 text-white text-[11px] font-bold tabular-nums">
                    {report26Stats.sentToCurrent}
                  </span>
                </div>
              </div>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Tender ID, Bill No, Month, Firm, Location..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            {activeTab !== "all" && (monthParam || search) && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                  if (monthParam) {
                    router.push(`/bills?tab=${activeTab}`);
                  }
                }}
                className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Reset
              </button>
            )}
            {activeTab === "all" && search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setPage(1);
                }}
                className="px-2.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <LoadingSpinner label="Loading billing records..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Receipt}
            title={
              activeTab === "all"
                ? `No tenders in 26 Report (${
                    effectiveReport26Month
                      ? formatMonthLabel(effectiveReport26Month)
                      : "All Months"
                  })`
                : activeTab === "not-ready"
                ? "No tenders in Bill Not Ready"
                : activeTab === "process"
                ? "No tenders in Bill Process"
                : activeTab === "hold"
                ? "No tenders in Bill Office Hold"
                : activeTab === "supervisor"
                ? "No tenders in Send to Supervisor"
                : activeTab === "sent"
                ? "No tenders in Bill Department Send"
                : activeTab === "received"
                ? "No tenders in Payment Receive"
                : activeTab === "cheque-overdue"
                ? chequeSubTab === "all"
                  ? "No Cheque Receive Overdue tenders"
                  : CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab]
                  ? `No tenders in ${OVERDUE_TIME_STAGE_LABELS[CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab]]}`
                  : "No Cheque Receive Overdue tenders"
                : overdueSubTab === "all"
                ? "No Bill Date Over Due tenders"
                : OVERDUE_SUBTAB_STAGE_MAP[overdueSubTab]
                ? `No tenders in ${OVERDUE_TIME_STAGE_LABELS[OVERDUE_SUBTAB_STAGE_MAP[overdueSubTab]]}`
                : "No Bill Date Over Due tenders"
            }
            description={
              activeTab === "all"
                ? `Select another month from the Particular dropdown above or send tenders from Tender Run.`
                : activeTab === "not-ready"
                ? "Select tenders in 26 Report All Month and click Send to Current Bill & Labour Record."
                : activeTab === "process"
                ? "Select tenders in Bill Not Ready and click Send to Bill Process."
                : activeTab === "hold"
                ? "Select tenders in Bill Process and click Send to Bill Office Hold."
                : activeTab === "supervisor"
                ? "Select tenders in Bill Office Hold and click Send to Supervisor."
                : activeTab === "sent"
                ? "Select tenders in Send to Supervisor and click Send to Bill Department Send."
                : activeTab === "received"
                ? "Select tenders in Bill Department Send and click Send to Payment Receive."
                : activeTab === "cheque-overdue"
                ? chequeSubTab === "pending"
                  ? "Bills sent to Bill Department Send whose Cheque Receive Date has passed appear here."
                  : chequeSubTab === "all"
                  ? "No overdue cheque receive bills found."
                  : "Select tenders in Cheque Receive Overdue and send them here."
                : overdueSubTab === "pending"
                ? "Select tenders using checkboxes in Bill Date Over Due and send them to PF / ESIC, GST, Editing, or Calling boxes."
                : overdueSubTab === "all"
                ? "No bill date overdue tenders found."
                : "Select tenders in Bill Date Over Due and send them here."
            }
            action={
              activeTab === "overdue-time" &&
              overdueSubTab !== "all" &&
              overdueTimeCounts.total > 0 ? (
                <button
                  type="button"
                  onClick={() => setOverdueSubTab("all")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  <span>View All Overdue ({overdueTimeCounts.total})</span>
                </button>
              ) : activeTab === "cheque-overdue" &&
                chequeSubTab !== "all" &&
                chequeOverdueCounts.total > 0 ? (
                <button
                  type="button"
                  onClick={() => setChequeSubTab("all")}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg cursor-pointer"
                >
                  <span>View All Overdue ({chequeOverdueCounts.total})</span>
                </button>
              ) : null
            }
          />
        ) : activeTab === "received" && !monthParam ? (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">S.No</th>
                    <th>1</th>
                    <th className="text-center">2</th>
                    <th className="text-right">3</th>
                    <th className="text-right">4</th>
                    <th className="text-right">5</th>
                    <th className="text-right">6</th>
                    <th className="text-right">7</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">SN</th>
                    <th>Month</th>
                    <th className="text-center">Total Bills</th>
                    <th className="text-right">Bill Send Amount</th>
                    <th className="text-right">Payment Received</th>
                    <th className="text-right">TDS / GST / Diff</th>
                    <th className="text-right">Balance</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td className="text-center">TOTAL</td>
                    <td>{visibleReceivedMonthGroups.length} Month(s)</td>
                    <td className="text-center whitespace-nowrap">
                      {receivedGrandTotals.count} Bill(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(receivedGrandTotals.billAmount)}
                    </td>
                    <td className="text-right whitespace-nowrap text-[#065f46]">
                      +{formatCurrency(receivedGrandTotals.receivedAmount)}
                    </td>
                    <td className="text-right whitespace-nowrap text-amber-800">
                      {formatCurrency(receivedGrandTotals.deductions)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(receivedGrandTotals.balance)}
                    </td>
                    <td className="text-right">—</td>
                  </tr>
                  {visibleReceivedMonthGroups.map((g, idx) => (
                    <tr
                      key={g.monthKey}
                      onClick={() => {
                        setPage(1);
                        router.push(`/bills?tab=received&month=${g.monthKey}`);
                      }}
                      className="cursor-pointer"
                    >
                      <td className="text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-emerald-50 text-[#063b2b] border border-emerald-200 text-xs font-bold">
                          <Calendar className="h-3.5 w-3.5 text-[#0b6e4f]" />
                          {g.monthLabel}
                        </span>
                      </td>
                      <td className="text-center font-bold text-slate-800 whitespace-nowrap">
                        {g.count} Bill(s)
                      </td>
                      <td className="text-right whitespace-nowrap font-semibold text-slate-900">
                        {formatCurrency(g.billAmount)}
                      </td>
                      <td className="text-right whitespace-nowrap font-extrabold text-[#065f46]">
                        +{formatCurrency(g.receivedAmount)}
                      </td>
                      <td className="text-right whitespace-nowrap font-semibold text-amber-800">
                        {formatCurrency(g.deductions)}
                      </td>
                      <td className="text-right whitespace-nowrap font-bold text-slate-900">
                        {formatCurrency(g.balance)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPage(1);
                            router.push(`/bills?tab=received&month=${g.monthKey}`);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b6e4f] hover:bg-[#08523b] text-white text-[11px] font-bold shadow-xs cursor-pointer"
                        >
                          <span>Open Month</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === "received" ? (
          <div className="space-y-2.5">
            <div className="bg-sky-50 border border-sky-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setPage(1);
                    router.push("/bills?tab=received");
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-sky-300 text-sky-900 font-bold hover:bg-sky-100 cursor-pointer"
                >
                  <span>← Month-wise Summary</span>
                </button>
                <span className="font-bold text-slate-900">
                  {monthParam === "ALL"
                    ? "All Months"
                    : formatMonthLabel(monthParam)}
                </span>
                <span className="px-2 py-0.5 rounded-full bg-[#dcfce7] text-[#065f46] border border-emerald-300 font-extrabold">
                  {filtered.length} Bill(s) • Received:{" "}
                  {formatCurrency(
                    filtered.reduce((sum, bill) => {
                      const rep =
                        billReportMap[
                          makeBillReportDocId(bill.tenderId, bill.billingMonth)
                        ];
                      return sum + resolveBillReceiveAmounts(bill, rep).received;
                    }, 0)
                  )}
                </span>
              </div>
            </div>
            <BillReceiveTable
              filtered={filtered}
              paginated={paginated}
              page={page}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              billReportMap={billReportMap}
              tenderMap={tenderMap}
              userProfile={userProfile}
              onOpenReport={(b, sheetId) => setReportBill({ bill: b, sheetId })}
              onOpenLedger={(b) => setLedgerBill(b)}
              onViewBill={(b) => setViewBill(b)}
            />
          </div>
        ) : activeTab === "cheque-overdue" &&
          chequeSubTab === "pending" &&
          !monthParam ? (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">S.No</th>
                    <th>1</th>
                    <th className="text-center">2</th>
                    <th className="text-right">3</th>
                    <th className="text-right">4</th>
                    <th className="text-right">5</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">SN</th>
                    <th>Month</th>
                    <th className="text-center">Overdue Bills</th>
                    <th className="text-right">1 Month Tender Value</th>
                    <th className="text-right">Bill Amount</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td className="text-center">TOTAL</td>
                    <td>{visibleChequeMonthGroups.length} Month(s)</td>
                    <td className="text-center whitespace-nowrap">
                      {chequeGrandTotals.count} Bill(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(chequeGrandTotals.oneMonthValue)}
                    </td>
                    <td className="text-right whitespace-nowrap text-purple-900">
                      {formatCurrency(chequeGrandTotals.billAmount)}
                    </td>
                    <td className="text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setPage(1);
                          router.push("/bills?tab=cheque-overdue&month=ALL");
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-purple-700 hover:bg-purple-800 text-white text-[10.5px] font-bold cursor-pointer"
                      >
                        <span>View All</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </td>
                  </tr>
                  {visibleChequeMonthGroups.map((g, idx) => (
                    <tr
                      key={g.monthKey}
                      onClick={() => {
                        setPage(1);
                        router.push(`/bills?tab=cheque-overdue&month=${g.monthKey}`);
                      }}
                      className="cursor-pointer"
                    >
                      <td className="text-center font-semibold text-slate-500">
                        {idx + 1}
                      </td>
                      <td>
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-purple-50 text-purple-950 border border-purple-200 text-xs font-bold">
                          <Calendar className="h-3.5 w-3.5 text-purple-700" />
                          {g.monthLabel}
                        </span>
                      </td>
                      <td className="text-center font-bold text-purple-800 whitespace-nowrap">
                        {g.count} Bill(s)
                      </td>
                      <td className="text-right whitespace-nowrap font-semibold text-slate-900">
                        {formatCurrency(g.oneMonthValue)}
                      </td>
                      <td className="text-right whitespace-nowrap font-extrabold text-purple-900">
                        {formatCurrency(g.billAmount)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setPage(1);
                            router.push(`/bills?tab=cheque-overdue&month=${g.monthKey}`);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-700 hover:bg-purple-800 text-white text-[11px] font-bold shadow-xs cursor-pointer"
                        >
                          <span>Open Month</span>
                          <ArrowRight className="h-3.5 w-3.5" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          <div className="space-y-2.5">
            {activeTab === "cheque-overdue" &&
              (monthParam || chequeSubTab !== "pending") && (
              <div className="bg-purple-50 border border-purple-200 rounded-xl px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setPage(1);
                      setSelectedIds([]);
                      router.push("/bills?tab=cheque-overdue");
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-purple-300 text-purple-900 font-bold hover:bg-purple-100 cursor-pointer"
                  >
                    <span>← Month-wise Summary</span>
                  </button>
                  <span className="font-bold text-slate-900">
                    {CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab]
                      ? `${OVERDUE_TIME_STAGE_LABELS[CHEQUE_SUBTAB_STAGE_MAP[chequeSubTab]]}${
                          monthParam && monthParam !== "ALL"
                            ? ` • ${formatMonthLabel(monthParam)}`
                            : ""
                        }`
                      : monthParam === "ALL"
                      ? "All Months"
                      : formatMonthLabel(monthParam)}
                  </span>
                  <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-900 border border-purple-300 font-extrabold">
                    {filtered.length} Overdue Bill(s) • Bill Amt:{" "}
                    {formatCurrency(
                      filtered.reduce(
                        (sum, bill) => sum + Number(bill.billAmount || 0),
                        0
                      )
                    )}
                  </span>
                </div>
              </div>
            )}
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-10">
                      {activeTab !== "all" && (() => {
                        const selectableRows = paginated.filter(
                          (r) => !isRowLockedFromSending(r)
                        );
                        return (
                          <input
                            type="checkbox"
                            disabled={selectableRows.length === 0}
                            checked={
                              selectableRows.length > 0 &&
                              selectableRows.every((r) =>
                                selectedIds.includes(r.id)
                              )
                            }
                            onChange={() => {
                              if (
                                selectableRows.length > 0 &&
                                selectableRows.every((r) =>
                                  selectedIds.includes(r.id)
                                )
                              ) {
                                const removeSet = new Set(
                                  selectableRows.map((r) => r.id)
                                );
                                setSelectedIds((prev) =>
                                  prev.filter((id) => !removeSet.has(id))
                                );
                              } else {
                                setSelectedIds(selectableRows.map((r) => r.id));
                              }
                            }}
                            className="rounded border-slate-500 text-[#0b6e4f] disabled:opacity-40"
                          />
                        );
                      })()}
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
                    {activeTab !== "all" && activeTab !== "not-ready" && (
                      <th>10</th>
                    )}
                    {showCallingRemarkCol && <th>11</th>}
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Tender Unique ID</th>
                    <th>Tender No.</th>
                    <th>Billing Month</th>
                    <th>Firm / Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th>End Date</th>
                    <th className="text-right">Tender Value</th>
                    {activeTab !== "all" && activeTab !== "not-ready" && (
                      <th className="text-right">Bill Amount</th>
                    )}
                    <th>Bill Status</th>
                    {showCallingRemarkCol && <th>Calling Remark</th>}
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={6}>
                      {filtered.length} Billing Record(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    {activeTab !== "all" && activeTab !== "not-ready" && (
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(filtered.reduce((s, x) => s + Number(x.billAmount || 0), 0))}
                      </td>
                    )}
                    <td colSpan={showCallingRemarkCol ? 3 : 2} className="text-center">-</td>
                  </tr>
                  {paginated.map((b, idx) => {
                    const linkedTender = tenderMap[b.tenderId] || null;
                    const endDate = linkedTender?.tenderEndDate || b.tenderEndDate || "";
                    const daysLeft = getDaysRemaining(endDate);
                    const isOverdue =
                      (b.status !== BILL_STATUS.BILL_RECEIVED ||
                        activeTab === "overdue-time") &&
                      daysLeft !== null &&
                      daysLeft < 0;
                    const sheetCompleted = isAttendanceSheetCompleted(
                      billReportMap[makeBillReportDocId(b.tenderId, b.billingMonth)]
                    );
                    const isSentToCurrentLocked =
                      activeTab === "all" && b.status !== BILL_STATUS.BILL_PENDING;
                    const isRowLocked = isRowLockedFromSending(b);
                    const lockedTitle = isSentToCurrentLocked
                      ? "Already sent to Make Current Bill (Locked)"
                      : activeTab === "overdue-time" && isOverdueTimeAssigned(b)
                      ? `Already sent to ${
                          OVERDUE_TIME_STAGE_LABELS[b.overdueTimeStage] ||
                          b.overdueTimeStage
                        } (Locked)`
                      : activeTab === "cheque-overdue" &&
                        isChequeOverdueAssigned(b)
                      ? `Already sent to ${
                          OVERDUE_TIME_STAGE_LABELS[b.chequeOverdueStage] ||
                          b.chequeOverdueStage
                        } (Locked)`
                      : "Select row";
                    const tenderSentCount = sentCountByTender[b.tenderId] || 0;
                    return (
                    <tr
                      key={b.id}
                      className={isRowLocked ? "ledger-row-sent-yellow" : ""}
                    >
                      <td>
                        <input
                          type="checkbox"
                          disabled={isRowLocked}
                          checked={!isRowLocked && selectedIds.includes(b.id)}
                          onChange={() => {
                            if (isRowLocked) return;
                            setSelectedIds((prev) =>
                              prev.includes(b.id)
                                ? prev.filter((x) => x !== b.id)
                                : [...prev, b.id]
                            );
                          }}
                          title={lockedTitle}
                          className={`rounded border-slate-300 text-[#0b6e4f] ${
                            isRowLocked ? "opacity-40 cursor-not-allowed" : ""
                          }`}
                        />
                      </td>
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length - ((page - 1) * effectivePageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link href={`/tenders?id=${b.tenderId}`} className="hover:underline">
                          {b.tenderUniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {b.tenderNumber}
                      </td>
                      <td className="whitespace-nowrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#063b2b] border border-emerald-200 text-[11px] font-semibold">
                          <Calendar className="h-3 w-3 text-[#0b6e4f]" />
                          {b.billingMonthLabel && !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
                            ? b.billingMonthLabel
                            : formatMonthLabel(b.billingMonth)}
                        </span>
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">{b.firmName}</div>
                        <div className="text-[11px] text-slate-500">
                          {b.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {b.departmentName || linkedTender?.departmentName || "-"}
                        </div>
                        <div className="text-[11px] text-[#0b6e4f] font-medium">
                          {b.workTypeName || linkedTender?.workTypeName || "-"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Loc: {b.location || linkedTender?.location || "-"}
                        </div>
                      </td>
                      <td className="whitespace-nowrap">
                        <div className={isOverdue ? "font-semibold text-rose-700" : "text-slate-700"}>
                          <span className={isOverdue ? "font-semibold text-rose-600" : "font-semibold text-slate-500"}>
                            Tender End Date:
                          </span>{" "}
                          {formatDate(endDate)}
                        </div>
                        {isOverdue && (
                          <span className="inline-flex mt-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                            Overdue {Math.abs(daysLeft)}d
                          </span>
                        )}
                        {(() => {
                          const bd = linkedTender?.tenderDate || b.tenderDate || "";
                          const brd =
                            linkedTender?.billReceiveDate ||
                            b.billReceiveDate ||
                            "10-15";
                          if (!bd && !brd) return null;
                          const today = getTodayISO();
                          const deptPendingOverdue = getBillDateOverdueInfo(
                            b,
                            linkedTender,
                            today
                          );
                          const info =
                            deptPendingOverdue ||
                            (bd
                              ? evaluateBillDateStatus(b.billingMonth, bd, today)
                              : null);
                          const chequeOverdueInfo = getChequeReceiveOverdueInfo(
                            b,
                            linkedTender,
                            today
                          );
                          const isFinished =
                            !deptPendingOverdue &&
                            (b.status === BILL_STATUS.BILL_SUPERVISOR ||
                              isBillCompletedForDateRule(b));
                          return (
                            <div className="mt-1 space-y-0.5">
                              {bd && (
                                <div className="text-[10px] font-semibold text-indigo-700">
                                  Bill Send: {bd}
                                </div>
                              )}
                              <div className="text-[10px] font-semibold text-purple-700">
                                Cheque Receive Date:{" "}
                                {brd ? (
                                  brd
                                ) : (
                                  <span className="inline-flex px-1 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[9.5px] font-bold leading-none">
                                    Due
                                  </span>
                                )}
                              </div>
                              {info?.isOverdue && !isFinished && (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Over Bill Date ({info.daysOverdue}d)
                                </span>
                              )}
                              {chequeOverdueInfo && (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-purple-100 text-purple-900 border border-purple-300 text-[10px] font-bold">
                                  Cheque Overdue ({chequeOverdueInfo.daysOverdue}d)
                                </span>
                              )}
                            </div>
                          );
                        })()}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">
                        {formatCurrency(b.tenderValue)}
                      </td>
                      {activeTab !== "all" && activeTab !== "not-ready" && (
                        <td className="text-right font-semibold whitespace-nowrap">
                          {renderInlineAmountCell(
                            b,
                            "billAmount",
                            updateBillAmount,
                            "Bill Amount"
                          )}
                        </td>
                      )}
                      <td>
                        <div className="flex flex-col items-start gap-1">
                          <StatusBadge status={b.status} type="bill" />
                          {activeTab === "overdue-time" &&
                            b.overdueTimeStage &&
                            b.overdueTimeStage !== OVERDUE_TIME_STAGE.PENDING && (
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                                  isRowLocked
                                    ? "bg-amber-200/80 text-amber-950 border border-amber-500"
                                    : "bg-rose-50 text-rose-800 border border-rose-200"
                                }`}
                              >
                                {isRowLocked ? "Sent → " : ""}
                                {OVERDUE_TIME_STAGE_LABELS[b.overdueTimeStage] ||
                                  b.overdueTimeStage}
                              </span>
                            )}
                          {activeTab === "cheque-overdue" &&
                            b.chequeOverdueStage &&
                            b.chequeOverdueStage !== OVERDUE_TIME_STAGE.PENDING && (
                              <span
                                className={`inline-flex px-1.5 py-0.5 rounded text-[10px] font-bold whitespace-nowrap ${
                                  isRowLocked
                                    ? "bg-amber-200/80 text-amber-950 border border-amber-500"
                                    : "bg-purple-50 text-purple-900 border border-purple-200"
                                }`}
                              >
                                {isRowLocked ? "Sent → " : ""}
                                {OVERDUE_TIME_STAGE_LABELS[b.chequeOverdueStage] ||
                                  b.chequeOverdueStage}
                              </span>
                            )}
                          {b.billNumber && (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[10px] font-semibold whitespace-nowrap">
                              Bill No: {b.billNumber}
                            </span>
                          )}
                          {b.supervisorBillDate && (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200 text-[10px] font-medium whitespace-nowrap">
                              Bill Date: {formatDate(b.supervisorBillDate)}
                            </span>
                          )}
                          {sheetCompleted ? (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-[#dcfce7] text-[#065f46] border border-emerald-300 text-[10px] font-bold whitespace-nowrap">
                              ✓ Completed
                            </span>
                          ) : (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200 text-[10px] font-semibold whitespace-nowrap">
                              Pending
                            </span>
                          )}
                          {activeTab === "all" && tenderSentCount > 0 && (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-200/80 text-amber-950 border border-amber-500 text-[10px] font-bold whitespace-nowrap">
                              {isSentToCurrentLocked ? "Locked • " : ""}
                              Sent {tenderSentCount} time(s)
                            </span>
                          )}
                        </div>
                      </td>
                      {showCallingRemarkCol && (() => {
                        const callRemarks = Array.isArray(b.callingRemarks)
                          ? b.callingRemarks
                          : [];
                        const latest =
                          callRemarks.length > 0
                            ? callRemarks[callRemarks.length - 1]
                            : null;
                        return (
                          <td className="min-w-[200px] max-w-[260px]">
                            <div className="space-y-1">
                              {latest ? (
                                <div className="text-[11px] bg-purple-50/70 border border-purple-200 rounded-md px-2 py-1">
                                  <div className="flex items-center justify-between gap-1 text-[10px] font-bold text-purple-900">
                                    <span>{latest.personName || "Staff"}</span>
                                    <span>{formatDate(latest.date)}</span>
                                  </div>
                                  <div className="text-slate-900 font-medium line-clamp-2 mt-0.5">
                                    {latest.remark}
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[10.5px] text-slate-400">
                                  No call remark yet
                                </span>
                              )}
                              <button
                                type="button"
                                onClick={() => setCallingRemarkBillId(b.id)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#063b2b] hover:bg-[#0b6e4f] text-white text-[10.5px] font-bold cursor-pointer"
                              >
                                <PhoneCall className="h-3 w-3" />
                                <span>
                                  {callRemarks.length > 0
                                    ? `Remark Table (${callRemarks.length})`
                                    : "+ Add Remark"}
                                </span>
                              </button>
                            </div>
                          </td>
                        );
                      })()}
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <TenderBillReportButton
                            attendanceCompleted={sheetCompleted}
                            reportData={
                              billReportMap[makeBillReportDocId(b.tenderId, b.billingMonth)] ||
                              null
                            }
                            tenderId={b.tenderId}
                            billingMonth={b.billingMonth}
                            monthLabel={
                              b.billingMonthLabel && !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
                                ? b.billingMonthLabel
                                : formatMonthLabel(b.billingMonth)
                            }
                            onSelectReport={(sheetId) =>
                              setReportBill({ bill: b, sheetId })
                            }
                          />
                          <TenderLedgerButton onClick={() => setLedgerBill(b)} />
                          <button
                            type="button"
                            onClick={() => setViewBill(b)}
                            className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View Bill Details"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                        </div>
                      </td>
                    </tr>
                    );
                  })}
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
          </div>
        )}

        {/* Step-by-step Billing Action Card */}
        {activeTab === "overdue-time" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
            {overdueSubTabs
              .filter((sub) => sub.stageKey && sub.key !== overdueSubTab)
              .map((sub) => (
                <button
                  key={sub.key}
                  type="button"
                  disabled={submitting}
                  onClick={() => handleMoveOverdueStage(sub.stageKey)}
                  className={`inline-flex items-center gap-2 px-4 py-2 ${sub.btnClass} text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer`}
                >
                  <span>
                    SEND TO {sub.label}{" "}
                    {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              ))}
            {overdueSubTab !== "pending" && (
              <button
                type="button"
                disabled={submitting}
                onClick={() => handleMoveOverdueStage(OVERDUE_TIME_STAGE.PENDING)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <span>
                  MOVE TO BILL DATE OVER DUE{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        )}

        {activeTab !== "received" &&
          activeTab !== "overdue-time" &&
          !(
            activeTab === "cheque-overdue" &&
            chequeSubTab === "pending" &&
            !monthParam
          ) && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
            {activeBackConfig && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectMoveBack}
                className="inline-flex items-center gap-2 px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>
                  BACK TO {activeBackConfig.targetLabel}{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
              </button>
            )}
            {activeTab === "all" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectMoveToCurrent}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO CURRENT BILL &amp; LABOUR RECORD{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "not-ready" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectMoveToProcess}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO BILL PROCESS{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "process" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectHoldSelected}
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO BILL OFFICE HOLD{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "hold" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectSendToSupervisor}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO SUPERVISOR{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "supervisor" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectSendDeptSelected}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO BILL DEPARTMENT SEND{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {(activeTab === "sent" || activeTab === "cheque-overdue") && (
              <>
                {activeTab === "cheque-overdue" &&
                  chequeSubTabs
                    .filter((sub) => sub.stageKey && sub.key !== chequeSubTab)
                    .map((sub) => (
                      <button
                        key={sub.key}
                        type="button"
                        disabled={submitting}
                        onClick={() => handleMoveChequeOverdueStage(sub.stageKey)}
                        className={`inline-flex items-center gap-2 px-4 py-2 ${sub.btnClass} text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer`}
                      >
                        <span>
                          SEND TO {sub.label}{" "}
                          {selectedBills.length > 0
                            ? `(${selectedBills.length})`
                            : ""}
                        </span>
                        <ArrowRight className="h-4 w-4" />
                      </button>
                    ))}
                {activeTab === "cheque-overdue" && chequeSubTab !== "pending" && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() =>
                      handleMoveChequeOverdueStage(OVERDUE_TIME_STAGE.PENDING)
                    }
                    className="inline-flex items-center gap-2 px-4 py-2 bg-slate-700 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <span>
                      MOVE TO CHEQUE RECEIVE OVERDUE{" "}
                      {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                    </span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                )}
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleDirectReceiveSelected}
                  className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
                >
                  <span>
                    SEND TO PAYMENT RECEIVE{" "}
                    {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                  </span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </>
            )}
          </div>
        )}

        {showCallingRemarkCol &&
          !(
            activeTab === "cheque-overdue" &&
            chequeSubTab === "pending" &&
            !monthParam
          ) && (
            <CallingRemarkSummaryTable
              bills={filtered}
              tenderMap={tenderMap}
              onOpenRemarkModal={(bill) => setCallingRemarkBillId(bill.id)}
              userProfile={userProfile}
            />
          )}
      </div>

      {/* View Bill Details & Payment History */}
      <Modal
        isOpen={Boolean(viewBill)}
        onClose={() => setViewBill(null)}
        title={`Bill Details — ${viewBill?.tenderUniqueId || ""}`}
        subtitle={`${viewBill?.billingMonthLabel || ""} • ${viewBill?.billNumber || viewBill?.tenderNumber || ""}`}
        size="lg"
      >
        {viewBill && (
          <div className="space-y-4 text-xs">
            <dl className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-lg border border-slate-200">
              <div>
                <dt className="text-slate-500">Firm</dt>
                <dd className="font-semibold text-slate-900">{viewBill.firmName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Department</dt>
                <dd className="font-semibold text-slate-900">{viewBill.departmentName}</dd>
              </div>
              <div>
                <dt className="text-slate-500">Tender No.</dt>
                <dd className="font-medium text-slate-900">{viewBill.tenderNumber || "-"}</dd>
              </div>
              {(viewBill.billNumber || viewBill.supervisorBillDate) && (
                <div>
                  <dt className="text-slate-500">Bill No. &amp; Bill Date</dt>
                  <dd className="font-semibold text-indigo-800">
                    {viewBill.billNumber || "-"}
                    {viewBill.supervisorBillDate
                      ? ` • ${formatDate(viewBill.supervisorBillDate)}`
                      : ""}
                  </dd>
                </div>
              )}
              <div>
                <dt className="text-slate-500">Bill Amount (Manual)</dt>
                <dd className="font-bold text-slate-900">
                  {formatCurrency(viewBill.billAmount || 0)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Total Received (R Cheque)</dt>
                <dd className="font-bold text-emerald-700">{formatCurrency(viewBill.receivedAmount)}</dd>
              </div>
              <div>
                <dt className="text-slate-500">TDS / GST TDS / Difference</dt>
                <dd className="font-semibold text-slate-900">
                  {formatCurrency(viewBill.tdsAmount)} / {formatCurrency(viewBill.gstDeductionAmount)} /{" "}
                  {formatCurrency(viewBill.differenceAmount)}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">All Balance (Total)</dt>
                <dd className="font-bold text-[#065f46]">
                  {formatCurrency(
                    Number(viewBill.billAmount || 0) -
                      (Number(viewBill.receivedAmount || 0) +
                        Number(viewBill.tdsAmount || 0) +
                        Number(viewBill.gstDeductionAmount || 0) +
                        Number(viewBill.differenceAmount || 0))
                  )}
                </dd>
              </div>
              <div>
                <dt className="text-slate-500">Status</dt>
                <dd className="mt-0.5"><StatusBadge status={viewBill.status} type="bill" /></dd>
              </div>
            </dl>

            {viewBill.billDocUrl && (
              <a
                href={viewBill.billDocUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-[#0b6e4f] hover:underline font-medium"
              >
                <FileText className="h-4 w-4" />
                View Sent Bill Document ({viewBill.billDocName || "Document"})
              </a>
            )}

            <div>
              <h4 className="font-semibold text-slate-800 mb-2">
                Payment Receipts ({(viewBill.paymentReceipts || []).length})
              </h4>
              {(viewBill.paymentReceipts || []).length === 0 ? (
                <p className="text-slate-400">No payments recorded yet.</p>
              ) : (
                <div className="space-y-2">
                  {viewBill.paymentReceipts.map((p, idx) => (
                    <div
                      key={idx}
                      className="p-2.5 rounded-lg border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-slate-900">
                          {formatCurrency(p.amount)} • Ref: {p.refNumber}
                        </p>
                        <p className="text-slate-500">
                          Date: {formatDate(p.date)} • By {p.recordedByName}
                          {p.remarks ? ` — ${p.remarks}` : ""}
                        </p>
                      </div>
                      {p.receiptUrl && (
                        <a
                          href={p.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#0b6e4f] hover:underline shrink-0"
                        >
                          Receipt
                        </a>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* Send to Supervisor Modal (Bill Number & Bill Date Required) */}
      <Modal
        isOpen={supervisorModalBills.length > 0}
        onClose={() => {
          if (submitting) return;
          setSupervisorModalBills([]);
        }}
        title="Send to Supervisor"
        subtitle={
          supervisorModalBills.length === 1
            ? `${supervisorModalBills[0]?.tenderUniqueId} • ${supervisorModalBills[0]?.billingMonthLabel}`
            : `${supervisorModalBills.length} Bills Selected from Bill Office Hold`
        }
        size="md"
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setSupervisorModalBills([])}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="supervisor-send-form"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2e7d32] hover:bg-[#236127] rounded-lg disabled:opacity-50"
            >
              {submitting ? "Sending..." : "Confirm & Send to Supervisor"}
            </button>
          </>
        }
      >
        <form
          id="supervisor-send-form"
          onSubmit={handleConfirmSendToSupervisor}
          className="space-y-4"
        >
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#063b2b]">
            <p className="font-semibold">
              Selected Bill(s):{" "}
              <span className="font-mono">
                {supervisorModalBills
                  .map((b) => b.tenderUniqueId)
                  .slice(0, 4)
                  .join(", ")}
                {supervisorModalBills.length > 4
                  ? ` +${supervisorModalBills.length - 4} more`
                  : ""}
              </span>
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Supervisor ko bhejne se pehle Bill Number aur Bill Date likhna zaroori hai.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill Number <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={supervisorBillNo}
                onChange={(e) => setSupervisorBillNo(e.target.value)}
                placeholder="e.g. BILL/2026/001"
                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Bill Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                required
                value={supervisorBillDate}
                onChange={(e) => setSupervisorBillDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-semibold border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
          </div>
        </form>
      </Modal>

      {/* Send to Bill Receive Modal (R Cheque, TDS, GST TDS, Difference Required) */}
      <Modal
        isOpen={receiveModalBills.length > 0}
        onClose={() => {
          if (submitting) return;
          setReceiveModalBills([]);
        }}
        title="Payment Details — Send to Payment Receive"
        subtitle={
          receiveModalBills.length === 1
            ? `${receiveModalBills[0]?.tenderUniqueId} • Bill No: ${
                receiveModalBills[0]?.billNumber || "-"
              } • ${receiveModalBills[0]?.billingMonthLabel || ""}`
            : `${receiveModalBills.length} Bills Selected from Bill Department Send`
        }
        size={receiveModalBills.length > 1 ? "xl" : "lg"}
        footer={
          <>
            <button
              type="button"
              disabled={submitting}
              onClick={() => setReceiveModalBills([])}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="receive-payment-form"
              disabled={submitting}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#2e7d32] hover:bg-[#236127] rounded-lg disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Confirm Payment & Move to Payment Receive"}
            </button>
          </>
        }
      >
        <form
          id="receive-payment-form"
          onSubmit={handleConfirmSendToReceive}
          className="space-y-4"
        >
          <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-[#063b2b]">
            <p className="font-semibold">
              Payment aane ke baad hi bill Payment Receive me jayega.
            </p>
            <p className="text-[11px] text-slate-600 mt-0.5">
              Neeche har selected bill ke liye <strong>R Cheque</strong>,{" "}
              <strong>TDS</strong>, <strong>GST TDS</strong> aur{" "}
              <strong>Difference</strong> fill karein.
            </p>
          </div>

          <div className="space-y-3 max-h-[58vh] overflow-y-auto pr-1">
            {receiveModalBills.map((bill) => {
              const draft = receiveDraftsById[bill.id] || {};
              const billAmt = Number(bill.billAmount || 0);
              const existingRecv = Number(bill.receivedAmount || 0);
              const rCheque = Number(draft.receivedAmount || 0);
              const tds = Number(draft.tdsAmount || 0);
              const gst = Number(draft.gstDeductionAmount || 0);
              const diff = Number(draft.differenceAmount || 0);
              const balance = billAmt - (existingRecv + rCheque + tds + gst + diff);

              return (
                <div
                  key={bill.id}
                  className="p-3.5 rounded-lg border border-slate-200 bg-slate-50/70 space-y-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2 text-xs">
                    <div>
                      <span className="font-mono font-bold text-[#0b6e4f]">
                        {bill.tenderUniqueId}
                      </span>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="font-semibold text-slate-800">
                        Bill No: {bill.billNumber || "-"}
                      </span>
                      <span className="mx-1.5 text-slate-400">•</span>
                      <span className="text-slate-600">
                        {bill.departmentName}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-slate-600">
                        Bill Amount:{" "}
                        <strong className="text-slate-900">
                          {formatCurrency(billAmt)}
                        </strong>
                      </span>
                      <span className="text-slate-600">
                        All Balance:{" "}
                        <strong
                          className={
                            balance < 0 ? "text-rose-700" : "text-[#065f46]"
                          }
                        >
                          {formatCurrency(balance)}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        R Cheque (₹) <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        required
                        value={draft.receivedAmount ?? ""}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "receivedAmount",
                            e.target.value
                          )
                        }
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-sm font-semibold border border-emerald-400 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        TDS (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={draft.tdsAmount ?? "0"}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "tdsAmount",
                            e.target.value
                          )
                        }
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        GST TDS (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={draft.gstDeductionAmount ?? "0"}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "gstDeductionAmount",
                            e.target.value
                          )
                        }
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Difference (₹)
                      </label>
                      <input
                        type="number"
                        min="0"
                        step="any"
                        value={draft.differenceAmount ?? "0"}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "differenceAmount",
                            e.target.value
                          )
                        }
                        placeholder="0"
                        className="w-full px-2.5 py-1.5 text-sm font-semibold border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Cheque Date
                      </label>
                      <input
                        type="date"
                        value={draft.receivedDate ?? ""}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "receivedDate",
                            e.target.value
                          )
                        }
                        className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                        Cheque / Ref No.
                      </label>
                      <input
                        type="text"
                        value={draft.paymentRefNumber ?? ""}
                        onChange={(e) =>
                          updateReceiveDraftField(
                            bill.id,
                            "paymentRefNumber",
                            e.target.value
                          )
                        }
                        placeholder="e.g. CHQ-123"
                        className="w-full px-2.5 py-1.5 text-xs font-medium border border-slate-300 bg-white rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </form>
      </Modal>

      <TenderBillReportModal
        isOpen={Boolean(reportBill)}
        onClose={() => setReportBill(null)}
        tenderId={reportBill?.bill?.tenderId}
        initialSheet={reportBill?.sheetId || "A"}
        defaultMonth={reportBill?.bill?.billingMonth || ""}
        tenderInfo={
          reportBill?.bill
            ? {
                ...(tenderMap[reportBill.bill.tenderId] || {}),
                uniqueId: reportBill.bill.tenderUniqueId,
                tenderNumber: reportBill.bill.tenderNumber,
                firmName: reportBill.bill.firmName,
                partnerName: reportBill.bill.partnerName,
                departmentName: reportBill.bill.departmentName,
                tenderValue: reportBill.bill.tenderValue,
                tenderEndDate:
                  reportBill.bill.tenderEndDate ||
                  tenderMap[reportBill.bill.tenderId]?.tenderEndDate ||
                  "",
              }
            : null
        }
        bills={records}
      />

      <TenderLedgerModal
        isOpen={Boolean(ledgerBill)}
        onClose={() => setLedgerBill(null)}
        tenderId={ledgerBill?.tenderId}
        tenderInfo={
          ledgerBill
            ? {
                ...(tenderMap[ledgerBill.tenderId] || {}),
                id: ledgerBill.tenderId,
                uniqueId: ledgerBill.tenderUniqueId,
                tenderNumber: ledgerBill.tenderNumber,
                firmName: ledgerBill.firmName,
                departmentName: ledgerBill.departmentName,
                tenderValue: ledgerBill.tenderValue,
              }
            : null
        }
        bills={records}
      />

      <CallingRemarkModal
        key={callingRemarkBill?.id || "calling-remark-none"}
        isOpen={Boolean(callingRemarkBill)}
        onClose={() => setCallingRemarkBillId(null)}
        bill={callingRemarkBill}
        defaultStageLabel={activeCallingStageLabel}
        userProfile={userProfile}
      />
    </DashboardShell>
  );
}

export default function BillsPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading billing module..." />}>
      <BillsContent />
    </Suspense>
  );
}
