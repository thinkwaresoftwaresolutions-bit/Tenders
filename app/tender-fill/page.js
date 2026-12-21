"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  FileSignature,
  Search,
  Eye,
  Upload,
  XCircle,
  FileText,
  Edit3,
  ArrowRight,
  Award,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { TenderResultModal } from "@/components/forms/TenderResultModal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  updateTenderFillDetails,
  moveTendersToTechnicalDone,
  moveTendersToTechnicalNotDone,
  moveTendersToFinancialOpen,
  moveTendersToBidAward,
} from "@/services/tenderService";
import { formatCurrency, formatDate, getTodayISO } from "@/utils/formatters";

function TenderFillContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const rawTab = searchParams?.get("tab") || "fill";
  const activeTab = [
    "fill",
    "technical-done",
    "technical-not-done",
    "financial-open",
  ].includes(rawTab)
    ? rawTab
    : "fill";

  const [allTenders, setAllTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [reportTender, setReportTender] = useState(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  // Fill Details Modal
  const [activeTender, setActiveTender] = useState(null);
  const [fillForm, setFillForm] = useState({
    fillingDate: "",
    submissionDate: "",
    filledBy: "",
    submissionRemarks: "",
  });
  const [receiptFile, setReceiptFile] = useState(null);
  const [supportingFiles, setSupportingFiles] = useState([]);
  const [saving, setSaving] = useState(false);

  // Result Confirmation Modal ('WIN' | 'LOST' | null)
  const [resultModal, setResultModal] = useState({ type: null, tenders: [] });

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setAllTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    });
    return () => unsub();
  }, [userProfile]);

  const activeStatus =
    activeTab === "technical-done"
      ? TENDER_STATUS.TENDER_TECHNICAL_DONE
      : activeTab === "technical-not-done"
      ? TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE
      : activeTab === "financial-open"
      ? TENDER_STATUS.TENDER_FINANCIAL_OPEN
      : TENDER_STATUS.TENDER_FILL;

  const tenders = useMemo(
    () => allTenders.filter((t) => t.status === activeStatus),
    [allTenders, activeStatus]
  );

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

  const stageCounts = useMemo(() => {
    const scoped = allTenders.filter((t) => matchesHubContext(t, hubContext));
    return {
      fill: scoped.filter((t) => t.status === TENDER_STATUS.TENDER_FILL).length,
      technicalDone: scoped.filter(
        (t) => t.status === TENDER_STATUS.TENDER_TECHNICAL_DONE
      ).length,
      technicalNotDone: scoped.filter(
        (t) => t.status === TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE
      ).length,
      financialOpen: scoped.filter(
        (t) => t.status === TENDER_STATUS.TENDER_FINANCIAL_OPEN
      ).length,
    };
  }, [allTenders, hubContext]);

  const switchStageTab = (nextTab) => {
    setSelectedIds([]);
    setPage(1);
    router.push(
      nextTab === "fill" ? "/tender-fill" : `/tender-fill?tab=${nextTab}`
    );
  };

  const handleStageTransition = async (stageAction) => {
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSaving(true);
    try {
      let count = 0;
      let targetLabel = "";
      if (stageAction === "TECHNICAL_DONE") {
        count = await moveTendersToTechnicalDone(
          selectedTenders,
          {},
          userProfile
        );
        targetLabel = "Technical Done";
      } else if (stageAction === "TECHNICAL_NOT_DONE") {
        count = await moveTendersToTechnicalNotDone(
          selectedTenders,
          {},
          userProfile
        );
        targetLabel = "Technical Not Done";
      } else if (stageAction === "FINANCIAL_OPEN") {
        count = await moveTendersToFinancialOpen(
          selectedTenders,
          {},
          userProfile
        );
        targetLabel = "Financial (Open)";
      } else if (stageAction === "BID_AWARD") {
        count = await moveTendersToBidAward(selectedTenders, {}, userProfile);
        targetLabel = "Tender Fight (Bid Award)";
      }
      toast.success(`${count} tender(s) moved to ${targetLabel}.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to update tender stage.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      return (
        !q ||
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q) ||
        (t.workTypeName || "").toLowerCase().includes(q) ||
        (t.location || "").toLowerCase().includes(q)
      );
    });
  }, [tenders, search, hubContext]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const openFillModal = (t) => {
    setActiveTender(t);
    setFillForm({
      fillingDate: t.fillingDate || getTodayISO(),
      submissionDate: t.submissionDate || "",
      filledBy: t.filledBy || userProfile?.name || "",
      submissionRemarks: t.submissionRemarks || "",
    });
    setReceiptFile(null);
    setSupportingFiles([]);
  };

  const handleSaveFill = async (e) => {
    e.preventDefault();
    if (!activeTender) return;
    setSaving(true);
    try {
      await updateTenderFillDetails(
        activeTender,
        fillForm,
        receiptFile,
        supportingFiles,
        userProfile
      );
      toast.success(`Submission details updated for ${activeTender.uniqueId}.`);
      setActiveTender(null);
    } catch (err) {
      toast.error(err?.message || "Failed to save submission details.");
    } finally {
      setSaving(false);
    }
  };

  const openResultConfirm = (type, tenderOrList) => {
    const list = Array.isArray(tenderOrList) ? tenderOrList : [tenderOrList];
    setResultModal({ type, tenders: list });
  };

  return (
    <DashboardShell>
      <div className="space-y-5">
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center gap-1.5">
            {[
              {
                key: "fill",
                label: "3. Tender Fill",
                count: stageCounts.fill,
                activeClass: "bg-indigo-700 text-white border-indigo-800",
                inactiveClass:
                  "bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100",
              },
              {
                key: "technical-done",
                label: "4. Technical Done",
                count: stageCounts.technicalDone,
                activeClass: "bg-teal-700 text-white border-teal-800",
                inactiveClass:
                  "bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100",
              },
              {
                key: "technical-not-done",
                label: "5. Technical Not Done",
                count: stageCounts.technicalNotDone,
                activeClass: "bg-rose-700 text-white border-rose-800",
                inactiveClass:
                  "bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100",
              },
              {
                key: "financial-open",
                label: "6. Financial (Open)",
                count: stageCounts.financialOpen,
                activeClass: "bg-amber-600 text-white border-amber-700",
                inactiveClass:
                  "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100",
              },
            ].map((m) => {
              const isActive = activeTab === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => switchStageTab(m.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    isActive ? m.activeClass : m.inactiveClass
                  }`}
                >
                  <span>{m.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      isActive
                        ? "bg-white text-slate-900"
                        : "bg-slate-800 text-white"
                    }`}
                  >
                    {m.count}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative max-w-md">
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
        </div>

        {loading ? (
          <LoadingSpinner label="Loading tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileSignature}
            title={`No tenders in ${
              activeTab === "technical-done"
                ? "Technical Done"
                : activeTab === "technical-not-done"
                ? "Technical Not Done"
                : activeTab === "financial-open"
                ? "Financial (Open)"
                : "Tender Fill"
            }`}
            description="Select tenders from earlier stage to move them here."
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">EMD</th>
                    <th>Filling &amp; Sub. Date</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} Tender(s) in Fill
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td colSpan={2} className="text-center">-</td>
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
                        {filtered.length - ((page - 1) * effectivePageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link href={`/tenders?id=${t.id}`} className="hover:underline">
                          {t.uniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {t.tenderNumber}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">{t.firmName}</div>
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
                        <div className="text-[11px] text-slate-600">
                          <span className="font-semibold text-slate-500">FILL:</span>{" "}
                          {formatDate(t.fillingDate)}
                        </div>
                        <div className="text-[11px] text-slate-800 font-medium mt-0.5">
                          <span className="font-semibold text-slate-500">SUB:</span>{" "}
                          {formatDate(t.submissionDate)}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-1">
                          <TenderBillReportButton
                            tenderId={t.id}
                            onSelectReport={(sheetId) =>
                              setReportTender({ tender: t, sheetId })
                            }
                          />
                          <Link
                            href={`/tenders?id=${t.id}`}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View Timeline"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => openFillModal(t)}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="Update Submission Details & Receipts"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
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

        {/* Step-by-step Workflow Action Buttons */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            {(activeTab === "fill" || activeTab === "technical-not-done") && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleStageTransition("TECHNICAL_DONE")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO TECHNICAL DONE{" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {(activeTab === "fill" || activeTab === "technical-done") && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleStageTransition("TECHNICAL_NOT_DONE")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO TECHNICAL NOT DONE{" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "technical-done" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleStageTransition("FINANCIAL_OPEN")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-700 hover:bg-indigo-800 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <span>
                  SEND TO FINANCIAL (OPEN){" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {activeTab === "financial-open" && (
              <button
                type="button"
                disabled={saving}
                onClick={() => handleStageTransition("BID_AWARD")}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <Award className="h-4 w-4" />
                <span>
                  SEND TO TENDER FIGHT (BID AWARD){" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            {(activeTab === "technical-not-done" ||
              activeTab === "financial-open") && (
              <button
                type="button"
                onClick={() => {
                  if (selectedTenders.length === 0) {
                    toast.error("Please select at least one tender checkbox first.");
                    return;
                  }
                  openResultConfirm("LOST", selectedTenders);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors"
              >
                <span>
                  SEND TO TENDER FIGHT (NOT AWARD){" "}
                  {selectedTenders.length > 0
                    ? `(${selectedTenders.length})`
                    : ""}
                </span>
                <ArrowRight className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Manage Submission & Result Modal */}
      <Modal
        isOpen={Boolean(activeTender)}
        onClose={() => setActiveTender(null)}
        title={`Tender Fill — ${activeTender?.uniqueId || ""}`}
        subtitle={`${activeTender?.tenderNumber || ""} • ${activeTender?.firmName || ""}`}
        size="lg"
      >
        {activeTender && (
          <div className="space-y-6">
            <form onSubmit={handleSaveFill} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Filling Date
                  </label>
                  <input
                    type="date"
                    value={fillForm.fillingDate}
                    onChange={(e) =>
                      setFillForm({ ...fillForm, fillingDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Submission Date
                  </label>
                  <input
                    type="date"
                    value={fillForm.submissionDate}
                    onChange={(e) =>
                      setFillForm({ ...fillForm, submissionDate: e.target.value })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Filled By
                  </label>
                  <input
                    type="text"
                    value={fillForm.filledBy}
                    onChange={(e) =>
                      setFillForm({ ...fillForm, filledBy: e.target.value })
                    }
                    placeholder="Employee name"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Upload Submission Receipt
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 text-xs border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                    <Upload className="h-4 w-4 text-[#0b6e4f] shrink-0" />
                    <span className="truncate text-slate-600">
                      {receiptFile
                        ? receiptFile.name
                        : activeTender.submissionReceiptName || "Select receipt file..."}
                    </span>
                    <input
                      type="file"
                      onChange={(e) => setReceiptFile(e.target.files?.[0] || null)}
                      className="hidden"
                    />
                  </label>
                  {activeTender.submissionReceiptUrl && (
                    <a
                      href={activeTender.submissionReceiptUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#0b6e4f] hover:underline mt-1"
                    >
                      <FileText className="h-3 w-3" />
                      View uploaded receipt
                    </a>
                  )}
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Upload Supporting Documents
                  </label>
                  <label className="flex items-center gap-2 px-3 py-2 text-xs border border-dashed border-slate-300 rounded-lg cursor-pointer hover:bg-slate-50">
                    <Upload className="h-4 w-4 text-[#0b6e4f] shrink-0" />
                    <span className="truncate text-slate-600">
                      {supportingFiles.length > 0
                        ? `${supportingFiles.length} file(s) selected`
                        : "Select supporting file(s)..."}
                    </span>
                    <input
                      type="file"
                      multiple
                      onChange={(e) =>
                        setSupportingFiles(Array.from(e.target.files || []))
                      }
                      className="hidden"
                    />
                  </label>
                  {(activeTender.supportingDocs || []).length > 0 && (
                    <p className="text-[11px] text-slate-500 mt-1">
                      {activeTender.supportingDocs.length} supporting doc(s) already attached.
                    </p>
                  )}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tender Submission Remarks
                </label>
                <textarea
                  rows={2}
                  value={fillForm.submissionRemarks}
                  onChange={(e) =>
                    setFillForm({ ...fillForm, submissionRemarks: e.target.value })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
                >
                  {saving ? "Saving..." : "Save Submission Details"}
                </button>
              </div>
            </form>

            {/* Exclusive Result Buttons */}
            <div className="pt-4 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Record Tender Result (Mutually Exclusive)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    setSaving(true);
                    try {
                      await moveTendersToBidAward(
                        [activeTender],
                        {},
                        userProfile
                      );
                      toast.success(
                        `${activeTender.uniqueId} moved to Tender Fight (Bid Award).`
                      );
                      setActiveTender(null);
                      setSelectedIds([]);
                    } catch (err) {
                      toast.error(
                        err?.message || "Failed to move to Bid Award."
                      );
                    } finally {
                      setSaving(false);
                    }
                  }}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs disabled:opacity-50"
                >
                  <Award className="h-4 w-4" />
                  TENDER FIGHT (BID AWARD)
                </button>
                <button
                  type="button"
                  onClick={() => openResultConfirm("LOST", activeTender)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold rounded-lg shadow-xs"
                >
                  <XCircle className="h-4 w-4" />
                  TENDER FIGHT (NOT AWARD)
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      <TenderResultModal
        type={resultModal.type}
        tenders={resultModal.tenders}
        onClose={() => setResultModal({ type: null, tenders: [] })}
        onSuccess={() => {
          setActiveTender(null);
          setSelectedIds([]);
        }}
      />

      <TenderBillReportModal
        isOpen={Boolean(reportTender)}
        onClose={() => setReportTender(null)}
        tenderId={reportTender?.tender?.id}
        initialSheet={reportTender?.sheetId || "A"}
        tenderInfo={reportTender?.tender}
      />
    </DashboardShell>
  );
}

export default function TenderFillPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading tender fill stages..." />}>
      <TenderFillContent />
    </Suspense>
  );
}
