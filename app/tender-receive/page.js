"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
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
import { TenderRuleModal } from "@/components/common/TenderRuleModal";
import {
  TenderLedgerButton,
  TenderLedgerModal,
} from "@/components/common/TenderLedgerModal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS } from "@/constants/tenderConstants";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import { moveTenderToBilling, subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToTenderRules } from "@/services/tenderRuleService";
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getTodayISO,
} from "@/utils/formatters";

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

export default function TenderReceivePage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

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
  const pageSize = 10;

  const now = new Date();
  const currentMonth = now.getMonth() + 1;
  const currentYear = now.getFullYear();
  const yearOptions = Array.from({ length: 9 }, (_, i) => currentYear - 3 + i);

  useEffect(() => {
    if (!userProfile) return;
    const unsubTenders = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    }, TENDER_STATUS.TENDER_RECEIVE_RUN);

    const unsubBills = subscribeToBillingRecords(setBills);
    const unsubRules = subscribeToTenderRules(setTenderRules);
    return () => {
      unsubTenders();
      unsubBills();
      unsubRules();
    };
  }, [userProfile]);

  const billedTenderIds = useMemo(
    () => new Set(bills.map((b) => b.tenderId)),
    [bills]
  );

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

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const today = getTodayISO();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      const isOverdueUnbilled =
        t.tenderEndDate && t.tenderEndDate < today && !billedTenderIds.has(t.id);
      if (isOverdueUnbilled) return false;
      return (
        !q ||
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q)
      );
    });
  }, [tenders, billedTenderIds, search, hubContext]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

  const handleOpenBillModal = () => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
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

  return (
    <DashboardShell>
      <div className="space-y-5">
        <div className="bg-white p-4 rounded-xl border border-slate-200">
          <div className="relative max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Unique ID, Tender No, Firm, Dept..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading awarded tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={CheckCircle2}
            title="No tenders in Tender Run"
            description="Tenders marked as Tender Run from Tender Fill appear here."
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Bills Created</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">EMD</th>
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
                      {filtered.length} Tender(s) Awarded / Running
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td colSpan={3} className="text-center">-</td>
                  </tr>
                  {paginated.map((t, idx) => (
                      <tr key={t.id}>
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
                          {filtered.length - ((page - 1) * pageSize + idx)}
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
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(t.tenderValue)}
                        </td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(t.emdAmount)}
                        </td>
                        <td className="whitespace-nowrap">
                          <div className="text-[11px] text-slate-700">
                            <span className="font-semibold text-slate-500">START:</span>{" "}
                            {formatDate(t.tenderStartDate)}
                          </div>
                          <div className="text-[11px] text-slate-900 font-medium">
                            <span className="font-semibold text-slate-500">END:</span>{" "}
                            {formatDate(t.tenderEndDate)}
                          </div>
                          <div className="text-[11px] text-[#0b6e4f]">
                            <span className="font-semibold">RES:</span>{" "}
                            {formatDate(t.resultDate)}
                          </div>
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
            />
          </div>
        )}

        {/* Step-by-step Workflow Action Buttons + Sent Month Info */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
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
                        selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""
                      }`}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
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
    </DashboardShell>
  );
}
