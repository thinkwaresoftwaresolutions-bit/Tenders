"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  Receipt,
  Search,
  FileText,
  Eye,
  ArrowRight,
  Calendar,
  Check,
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
import { BillReceiveTable } from "@/components/bills/BillReceiveTable";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { BILL_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import {
  subscribeToBillingRecords,
  moveBillToNotReady,
  moveBillToProcess,
  holdBillRecord,
  sendBillToSupervisor,
  sendBillToDepartment,
  recordBillPayment,
  updateBillAmount,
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
  isBillCompletedForDateRule,
} from "@/utils/billDateUtils";

function BillsContent() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hubContext = useHubContext();

  const rawTab = searchParams?.get("tab") || "all";
  const activeTab = rawTab === "current-bill" ? "not-ready" : rawTab;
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
  const [supervisorModalBills, setSupervisorModalBills] = useState([]);
  const [supervisorBillNo, setSupervisorBillNo] = useState("");
  const [supervisorBillDate, setSupervisorBillDate] = useState("");
  const [receiveModalBills, setReceiveModalBills] = useState([]);
  const [receiveDraftsById, setReceiveDraftsById] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [inlineDrafts, setInlineDrafts] = useState({});
  const [savingInlineKey, setSavingInlineKey] = useState(null);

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
      return false;
    });
  }, [scopedRecords, activeTab]);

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
  const remainingAfterReceiveCount =
    totalWorkflowBillCount - receivedPipelineBillCount;
  const activePipelineOneMonthTotal = useMemo(
    () => sumBillMonthlyValue(activePipelineList),
    [activePipelineList, sumBillMonthlyValue]
  );
  const totalWorkflowOneMonthTotal = useMemo(
    () =>
      Number(
        (
          activePipelineOneMonthTotal +
          sumBillMonthlyValue(receivedPipelineList)
        ).toFixed(2)
      ),
    [activePipelineOneMonthTotal, receivedPipelineList, sumBillMonthlyValue]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const activeMonth = activeTab === "all" ? effectiveReport26Month : monthParam;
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

  const selectedBills = useMemo(
    () => filtered.filter((b) => selectedIds.includes(b.id)),
    [filtered, selectedIds]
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
          `Payment (R Cheque) aane ke baad hi Bill Receive me jayega (${bill.tenderUniqueId}).`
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
        `${receiveModalBills.length} bill(s) payment recorded & moved to Bill Receive.`
      );
      setReceiveModalBills([]);
      setReceiveDraftsById({});
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to Bill Receive.");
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
      label: "Bill Receive",
      count: receivedPipelineBillCount,
      showMonthlyValue: false,
      oneMonthTotal: 0,
      activeClass: "bg-sky-700 text-white border-sky-800 ring-2 ring-sky-300 shadow-sm",
      inactiveClass: "bg-sky-100 text-sky-950 border-sky-300 hover:bg-sky-200",
      activeBadgeClass: "bg-white text-sky-800",
      inactiveBadgeClass: "bg-sky-700 text-white",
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
                return (
                  <div key={t.key} className="contents">
                    <button
                      type="button"
                      onClick={() => setTab(t.key)}
                      className={`px-2 py-1 rounded-lg border whitespace-nowrap transition-colors cursor-pointer ${
                        t.showMonthlyValue
                          ? "flex flex-col items-start justify-center text-left"
                          : "inline-flex items-center gap-1 text-[10.5px] font-bold"
                      } ${isActive ? t.activeClass : t.inactiveClass}`}
                    >
                      {t.showMonthlyValue ? (
                        <>
                          <span className="text-[9.5px] font-bold uppercase tracking-tight leading-tight whitespace-nowrap">
                            {t.label} ({t.count})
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
                        </>
                      )}
                    </button>
                    {activeTab !== "all" && t.key === "sent" && (
                      <div
                        className="flex flex-col items-start justify-center px-2 py-1 rounded-lg border border-slate-800 bg-[#043929] text-white whitespace-nowrap shadow-xs"
                        title="Total Bills & 1 Month Tender Value (Bill Not Ready se Bill Department Send tak)"
                      >
                        <span className="text-[9.5px] font-bold uppercase tracking-tight text-emerald-200 leading-tight whitespace-nowrap">
                          Total ({totalWorkflowBillCount})
                        </span>
                        <span className="text-[10px] font-extrabold text-amber-200 tabular-nums leading-tight whitespace-nowrap">
                          {formatCurrency(totalWorkflowOneMonthTotal)}
                        </span>
                      </div>
                    )}
                    {activeTab !== "all" && t.key === "received" && (
                      <div
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10.5px] font-bold border border-[#063b2b] bg-[#063b2b] text-white whitespace-nowrap shadow-xs"
                        title={`Total (${totalWorkflowBillCount}) - Bill Receive (${receivedPipelineBillCount}) = ${remainingAfterReceiveCount}`}
                      >
                        <span>Total</span>
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-300 text-[#063b2b] text-[10px] font-extrabold leading-none tabular-nums">
                          {remainingAfterReceiveCount}
                        </span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>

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
                : "No tenders in Bill Receive"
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
                : "Select tenders in Bill Department Send and click Send to Bill Receive."
            }
          />
        ) : activeTab === "received" ? (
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
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-10">
                      {activeTab !== "all" && (() => {
                        const selectableRows = paginated;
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
                    <td colSpan={2} className="text-center">-</td>
                  </tr>
                  {paginated.map((b, idx) => {
                    const linkedTender = tenderMap[b.tenderId] || null;
                    const endDate = linkedTender?.tenderEndDate || b.tenderEndDate || "";
                    const daysLeft = getDaysRemaining(endDate);
                    const isOverdue =
                      b.status !== BILL_STATUS.BILL_RECEIVED &&
                      daysLeft !== null &&
                      daysLeft < 0;
                    const sheetCompleted = isAttendanceSheetCompleted(
                      billReportMap[makeBillReportDocId(b.tenderId, b.billingMonth)]
                    );
                    const isSentToCurrentLocked =
                      activeTab === "all" && b.status !== BILL_STATUS.BILL_PENDING;
                    const tenderSentCount = sentCountByTender[b.tenderId] || 0;
                    return (
                    <tr
                      key={b.id}
                      className={isSentToCurrentLocked ? "ledger-row-sent-yellow" : ""}
                    >
                      <td>
                        <input
                          type="checkbox"
                          disabled={isSentToCurrentLocked}
                          checked={
                            !isSentToCurrentLocked && selectedIds.includes(b.id)
                          }
                          onChange={() => {
                            if (isSentToCurrentLocked) return;
                            setSelectedIds((prev) =>
                              prev.includes(b.id)
                                ? prev.filter((x) => x !== b.id)
                                : [...prev, b.id]
                            );
                          }}
                          title={
                            isSentToCurrentLocked
                              ? "Already sent to Make Current Bill (Locked)"
                              : "Select row"
                          }
                          className={`rounded border-slate-300 text-[#0b6e4f] ${
                            isSentToCurrentLocked ? "opacity-40 cursor-not-allowed" : ""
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
                          {formatDate(endDate)}
                        </div>
                        {isOverdue && (
                          <span className="inline-flex mt-0.5 px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                            Overdue {Math.abs(daysLeft)}d
                          </span>
                        )}
                        {(() => {
                          const bd = linkedTender?.tenderDate || b.tenderDate || "";
                          const brd = linkedTender?.billReceiveDate || b.billReceiveDate || "";
                          if (!bd && !brd) return null;
                          const info = bd
                            ? evaluateBillDateStatus(b.billingMonth, bd, getTodayISO())
                            : null;
                          const isFinished = isBillCompletedForDateRule(b);
                          return (
                            <div className="mt-1 space-y-0.5">
                              {bd && (
                                <div className="text-[10px] font-semibold text-indigo-700">
                                  Bill Send: {bd}
                                </div>
                              )}
                              {brd && (
                                <div className="text-[10px] font-semibold text-purple-700">
                                  Cheque Receive: {brd}
                                </div>
                              )}
                              {info?.isOverdue && !isFinished && (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Over Bill Date ({info.daysOverdue}d)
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
        )}

        {/* Step-by-step Billing Action Card */}
        {activeTab !== "received" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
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

            {activeTab === "sent" && (
              <button
                type="button"
                disabled={submitting}
                onClick={handleDirectReceiveSelected}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO BILL RECEIVE{" "}
                  {selectedBills.length > 0 ? `(${selectedBills.length})` : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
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
        title="Payment Details — Send to Bill Receive"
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
              {submitting ? "Saving..." : "Confirm Payment & Move to Bill Receive"}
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
              Payment aane ke baad hi bill Bill Receive me jayega.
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
