"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  FileSignature,
  Search,
  Eye,
  Upload,
  CheckCircle2,
  XCircle,
  FileText,
  Edit3,
  ArrowRight,
  X,
  Calendar,
  Users,
  ShieldCheck,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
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
  markTenderReceiveRun,
  markTenderNotReceive,
  getSplitUniqueIds,
} from "@/services/tenderService";
import {
  formatCurrency,
  formatDate,
  getTodayISO,
  addDaysISO,
  getDaysBetween,
  sanitizePhoneInput,
  isValidOptionalPhone,
} from "@/utils/formatters";

const INITIAL_RUN_DETAILS = {
  tntInformation: "",
  tntXyz: "",
  tntFirmPercent: "70",
  tntXyzPercent: "30",
  securityDepositMode: "NONE",
  securityDepositPercent: "",
  securityDepositAmount: "",
  securityDepositRemarks: "",
  deptHeadName: "",
  deptHeadMobile: "",
  tenderHeadName: "",
  tenderHeadMobile: "",
  fieldWorkHeadName: "",
  fieldWorkHeadMobile: "",
  companySupervisorName: "",
  companySupervisorMobile: "",
};

const RUN_HEAD_FIELDS = [
  {
    label: "Department Head",
    nameKey: "deptHeadName",
    mobKey: "deptHeadMobile",
    cardClass: "border-emerald-200 bg-gradient-to-br from-emerald-50/80 to-white",
    headerClass: "text-[#065f46] border-emerald-200",
    dotClass: "bg-emerald-600",
  },
  {
    label: "Tender Head",
    nameKey: "tenderHeadName",
    mobKey: "tenderHeadMobile",
    cardClass: "border-indigo-200 bg-gradient-to-br from-indigo-50/80 to-white",
    headerClass: "text-indigo-800 border-indigo-200",
    dotClass: "bg-indigo-600",
  },
  {
    label: "Field Work Head",
    nameKey: "fieldWorkHeadName",
    mobKey: "fieldWorkHeadMobile",
    cardClass: "border-amber-200 bg-gradient-to-br from-amber-50/80 to-white",
    headerClass: "text-amber-800 border-amber-200",
    dotClass: "bg-amber-600",
  },
  {
    label: "Company Supervisor",
    nameKey: "companySupervisorName",
    mobKey: "companySupervisorMobile",
    cardClass: "border-rose-200 bg-gradient-to-br from-rose-50/80 to-white",
    headerClass: "text-rose-800 border-rose-200",
    dotClass: "bg-rose-600",
  },
];

export default function TenderFillPage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [reportTender, setReportTender] = useState(null);
  const [page, setPage] = useState(1);
  const pageSize = 10;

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
  const [resultDate, setResultDate] = useState(getTodayISO());
  const [tenderStartDate, setTenderStartDate] = useState(getTodayISO());
  const [tenderEndDate, setTenderEndDate] = useState("");
  const [holdDays, setHoldDays] = useState("");
  const [noOfBills, setNoOfBills] = useState("1");
  const [runDetails, setRunDetails] = useState(INITIAL_RUN_DETAILS);
  const [runDocFile, setRunDocFile] = useState(null);
  const [resultRemarks, setResultRemarks] = useState("");

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    }, TENDER_STATUS.TENDER_FILL);
    return () => unsub();
  }, [userProfile]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      return (
        !q ||
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q)
      );
    });
  }, [tenders, search, hubContext]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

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
    const first = list[0];
    const firmPct =
      first?.tntFirmPercent !== undefined && first?.tntFirmPercent !== ""
        ? Number(first.tntFirmPercent)
        : 70;
    const xyzPct =
      first?.tntXyzPercent !== undefined && first?.tntXyzPercent !== ""
        ? Number(first.tntXyzPercent)
        : Math.max(0, Number((100 - firmPct).toFixed(2)));
    setResultModal({ type, tenders: list });
    setResultDate(getTodayISO());
    setTenderStartDate(first?.tenderStartDate || getTodayISO());
    setTenderEndDate(first?.tenderEndDate || "");
    setHoldDays(
      first?.holdDays !== undefined && first?.holdDays !== null
        ? String(first.holdDays)
        : ""
    );
    setNoOfBills("1");
    setRunDocFile(null);
    setRunDetails({
      tntInformation: first?.firmName || first?.tntInformation || "",
      tntXyz: first?.tntXyz || "",
      tntFirmPercent: String(firmPct),
      tntXyzPercent: String(xyzPct),
      securityDepositMode: first?.securityDepositMode || "NONE",
      securityDepositPercent:
        first?.securityDepositPercent !== undefined &&
        Number(first.securityDepositPercent) > 0
          ? String(first.securityDepositPercent)
          : "",
      securityDepositAmount:
        first?.securityDepositAmount !== undefined &&
        Number(first.securityDepositAmount) > 0
          ? String(first.securityDepositAmount)
          : "",
      securityDepositRemarks: first?.securityDepositRemarks || "",
      deptHeadName: first?.deptHeadName || "",
      deptHeadMobile: first?.deptHeadMobile || "",
      tenderHeadName: first?.tenderHeadName || "",
      tenderHeadMobile: first?.tenderHeadMobile || "",
      fieldWorkHeadName: first?.fieldWorkHeadName || "",
      fieldWorkHeadMobile: first?.fieldWorkHeadMobile || "",
      companySupervisorName: first?.companySupervisorName || "",
      companySupervisorMobile: first?.companySupervisorMobile || "",
    });
    setResultRemarks("");
  };

  const autoTntFirmNames = useMemo(() => {
    const names = Array.from(
      new Set(resultModal.tenders.map((t) => t?.firmName).filter(Boolean))
    );
    return names.join(", ");
  }, [resultModal.tenders]);

  const modalTenderValueTotal = useMemo(
    () =>
      resultModal.tenders.reduce(
        (sum, t) => sum + Number(t?.tenderValue || 0),
        0
      ),
    [resultModal.tenders]
  );

  const modalTotalDays = useMemo(
    () => getDaysBetween(tenderStartDate, tenderEndDate),
    [tenderStartDate, tenderEndDate]
  );

  const computedHoldEndDate = useMemo(() => {
    const parsed = Number(holdDays);
    if (
      holdDays === "" ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      !tenderStartDate
    ) {
      return "";
    }
    return addDaysISO(tenderStartDate, parsed);
  }, [holdDays, tenderStartDate]);

  const handleSharePercentChange = (changedKey, rawValue) => {
    if (rawValue === "") {
      setRunDetails((prev) => ({
        ...prev,
        [changedKey]: "",
      }));
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(100, Math.max(0, parsed));
    const counterpart = Number((100 - clamped).toFixed(2));
    setRunDetails((prev) => ({
      ...prev,
      tntFirmPercent:
        changedKey === "tntFirmPercent" ? String(clamped) : String(counterpart),
      tntXyzPercent:
        changedKey === "tntXyzPercent" ? String(clamped) : String(counterpart),
    }));
  };

  const handleConfirmResult = async (e) => {
    e.preventDefault();
    const { type, tenders: targetTenders } = resultModal;
    if (!targetTenders || targetTenders.length === 0) {
      toast.error("Please select at least one tender.");
      return;
    }
    if (type !== "WIN" && !resultDate) {
      toast.error("Result date is required.");
      return;
    }
    if (type === "WIN") {
      if (!tenderStartDate || !tenderEndDate) {
        toast.error("Tender Start Date and End Date are required for Tender Run.");
        return;
      }
      if (tenderEndDate < tenderStartDate) {
        toast.error("Tender End Date cannot be earlier than Start Date.");
        return;
      }
      if (holdDays !== "") {
        const parsedHold = Number(holdDays);
        if (!Number.isInteger(parsedHold) || parsedHold < 1) {
          toast.error("Hold Time (Days) must be a whole number of at least 1 day.");
          return;
        }
        if (modalTotalDays !== null && parsedHold > modalTotalDays) {
          toast.error(
            `Hold Time (${parsedHold} days) cannot exceed total tender duration (${modalTotalDays} days).`
          );
          return;
        }
      }
      for (const field of RUN_HEAD_FIELDS) {
        if (!isValidOptionalPhone(runDetails[field.mobKey])) {
          toast.error(`${field.label} Mobile Number must be exactly 10 digits.`);
          return;
        }
      }
      const sdAmt = Number(runDetails.securityDepositAmount || 0);
      if (sdAmt < 0 || Number.isNaN(sdAmt)) {
        toast.error("Security Deposit Amount cannot be negative.");
        return;
      }
      const sdPct = Number(runDetails.securityDepositPercent || 0);
      if (sdPct < 0 || sdPct > 100 || Number.isNaN(sdPct)) {
        toast.error("Security Deposit (%) must be between 0 and 100.");
        return;
      }
      const parsedBills = Number(noOfBills);
      if (
        !Number.isInteger(parsedBills) ||
        parsedBills < 1 ||
        parsedBills > 26
      ) {
        toast.error("No. of Bills must be a whole number between 1 and 26.");
        return;
      }
    }
    setSaving(true);
    try {
      const billCount =
        type === "WIN"
          ? Math.max(1, Math.min(26, Math.floor(Number(noOfBills) || 1)))
          : 1;
      for (const tender of targetTenders) {
        if (type === "WIN") {
          const firmPct = Number(runDetails.tntFirmPercent || 0);
          const xyzPct = Number(runDetails.tntXyzPercent || 0);
          const val = Number(tender?.tenderValue || 0);
          const sdPct = Number(runDetails.securityDepositPercent || 0);
          const sdMode =
            runDetails.securityDepositMode &&
            runDetails.securityDepositMode !== "NONE"
              ? runDetails.securityDepositMode
              : "";
          const sdAmountForTender =
            targetTenders.length > 1 && sdPct > 0
              ? Number(((val * sdPct) / 100).toFixed(2))
              : Number(runDetails.securityDepositAmount || 0);
          await markTenderReceiveRun(
            tender,
            {
              resultDate: resultDate || getTodayISO(),
              tenderStartDate,
              tenderEndDate,
              holdDays: holdDays !== "" ? Number(holdDays) : null,
              holdEndDate: computedHoldEndDate,
              noOfBills: billCount,
              runDocumentFile: runDocFile,
              remarks: "",
              ...runDetails,
              tntInformation: tender?.firmName || runDetails.tntInformation,
              tntFirmPercent: firmPct,
              tntXyzPercent: xyzPct,
              tntFirmAmount: Number(((val * firmPct) / 100).toFixed(2)),
              tntXyzAmount: Number(((val * xyzPct) / 100).toFixed(2)),
              securityDepositMode:
                sdMode || (sdAmountForTender > 0 ? "FIXED" : ""),
              securityDepositPercent: sdPct,
              securityDepositAmount: sdAmountForTender,
              securityDepositRemarks: runDetails.securityDepositRemarks || "",
            },
            userProfile
          );
        } else {
          await markTenderNotReceive(
            tender,
            { resultDate, remarks: resultRemarks },
            userProfile
          );
        }
      }
      toast.success(
        type === "WIN"
          ? billCount > 1
            ? `${targetTenders.length * billCount} bill entries (${billCount} per tender) moved to Tender Run.`
            : `${targetTenders.length} tender(s) moved to Tender Run.`
          : `${targetTenders.length} tender(s) moved to Tender Fight (Not Award) & EMD tracking created.`
      );
      setResultModal({ type: null, tenders: [] });
      setActiveTender(null);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to update tender result.");
    } finally {
      setSaving(false);
    }
  };

  const selectedTenders = useMemo(
    () => tenders.filter((t) => selectedIds.includes(t.id)),
    [tenders, selectedIds]
  );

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
          <LoadingSpinner label="Loading tenders in Fill stage..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileSignature}
            title="No tenders in Tender Fill"
            description="Move tenders from Tender Ready to record bid filling and results."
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
                        {filtered.length - ((page - 1) * pageSize + idx)}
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
            />
          </div>
        )}

        {/* Step-by-step Workflow Action Buttons */}
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                if (selectedTenders.length === 0) {
                  toast.error("Please select at least one tender checkbox first.");
                  return;
                }
                openResultConfirm("WIN", selectedTenders);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors"
            >
              <span>
                SEND TO TENDER RUN{" "}
                {selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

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
                {selectedTenders.length > 0 ? `(${selectedTenders.length})` : ""}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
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
                  onClick={() => openResultConfirm("WIN", activeTender)}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg shadow-xs"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  TENDER RUN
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

      {/* Result Confirmation Modal */}
      <Modal
        isOpen={Boolean(resultModal.type)}
        onClose={() => setResultModal({ type: null, tenders: [] })}
        title={
          resultModal.type === "WIN"
            ? "Confirm Tender Run"
            : "Confirm Tender Fight (Not Award)"
        }
        subtitle={`${
          resultModal.tenders.length === 1
            ? `Tender ${resultModal.tenders[0]?.uniqueId || ""}`
            : `${resultModal.tenders.length} Selected Tenders`
        } — ${
          resultModal.type === "WIN"
            ? "Awarded / Running tender"
            : "Creates EMD refund tracking record automatically"
        }`}
        size={resultModal.type === "WIN" ? "lg" : "sm"}
        footer={
          <>
            <button
              type="button"
              onClick={() => setResultModal({ type: null, tenders: [] })}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="result-confirm-form"
              disabled={saving}
              className={`px-4 py-2 text-xs font-medium text-white rounded-lg disabled:opacity-50 ${
                resultModal.type === "WIN"
                  ? "bg-emerald-600 hover:bg-emerald-700"
                  : "bg-rose-600 hover:bg-rose-700"
              }`}
            >
              {saving ? "Confirming..." : "Confirm Result"}
            </button>
          </>
        }
      >
        <form id="result-confirm-form" onSubmit={handleConfirmResult} className="space-y-4">
          {resultModal.type === "WIN" && (
            <div className="space-y-4">
              {/* Top Colorful Tender Summary Banner */}
              <div className="rounded-xl bg-gradient-to-r from-[#043929] via-[#065f46] to-[#0b6e4f] text-white px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                    Tender Award &amp; Run Setup
                  </p>
                  <p className="text-xs sm:text-sm font-bold mt-0.5">
                    {resultModal.tenders.length === 1
                      ? `${resultModal.tenders[0]?.uniqueId} — ${resultModal.tenders[0]?.tenderNumber || ""}`
                      : `${resultModal.tenders.length} Tenders Selected`}
                  </p>
                </div>
                <div className="px-3 py-1.5 rounded-lg bg-white/15 border border-white/25 text-right">
                  <p className="text-[10px] uppercase tracking-wide text-emerald-100">
                    Total Tender Value
                  </p>
                  <p className="text-xs sm:text-sm font-extrabold text-amber-200">
                    {formatCurrency(modalTenderValueTotal)}
                  </p>
                </div>
              </div>

              {/* Section 1: Dates & No. of Bills */}
              <div className="p-3.5 rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 space-y-3">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#065f46]">
                  <Calendar className="h-3.5 w-3.5 text-[#0b6e4f]" />
                  <span>Schedule &amp; Billing Split</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-emerald-950 mb-1">
                      Tender Start Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={tenderStartDate}
                      onChange={(e) => setTenderStartDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-amber-950 mb-1">
                      Tender End Date <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={tenderEndDate}
                      onChange={(e) => setTenderEndDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-orange-950 mb-1">
                      Hold Time (Days)
                    </label>
                    <input
                      type="number"
                      min={1}
                      max={modalTotalDays && modalTotalDays >= 1 ? modalTotalDays : undefined}
                      step={1}
                      value={holdDays}
                      onChange={(e) => setHoldDays(e.target.value)}
                      placeholder={
                        modalTotalDays && modalTotalDays > 0
                          ? `e.g. ${Math.max(1, modalTotalDays - 50)}`
                          : "e.g. 250"
                      }
                      className="w-full px-3 py-2 text-sm font-bold text-amber-900 border border-orange-300 rounded-lg bg-white focus:outline-none focus:border-amber-600"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-teal-950 mb-1">
                      No. of Bills <span className="text-rose-500">*</span>
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={26}
                      step={1}
                      value={noOfBills}
                      onChange={(e) => setNoOfBills(e.target.value)}
                      placeholder="1"
                      className="w-full px-3 py-2 text-sm font-bold text-[#065f46] border border-teal-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
                    />
                  </div>
                </div>
                {(modalTotalDays !== null || computedHoldEndDate) && (
                  <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 rounded-lg bg-white border border-amber-200 text-xs">
                    {modalTotalDays !== null && (
                      <span className="text-slate-700 font-medium">
                        Total Tender Duration:{" "}
                        <strong className="text-[#065f46]">
                          {modalTotalDays} day(s)
                        </strong>
                      </span>
                    )}
                    {computedHoldEndDate ? (
                      <span
                        className={`font-semibold ${
                          modalTotalDays !== null && Number(holdDays) > modalTotalDays
                            ? "text-rose-600"
                            : "text-amber-800"
                        }`}
                      >
                        {modalTotalDays !== null && Number(holdDays) > modalTotalDays
                          ? `Hold Time (${holdDays}d) exceeds Tender Duration (${modalTotalDays}d)`
                          : `Auto Hold Date: ${formatDate(computedHoldEndDate)} (${holdDays}d from Start${
                              computedHoldEndDate <= getTodayISO()
                                ? " — already 0, moves to Hold"
                                : ""
                            })`}
                      </span>
                    ) : (
                      <span className="text-[11px] text-slate-500">
                        Optional: Fill Hold Time (e.g. 250 days) — 0 hote hi tender Run se Hold me auto jayega.
                      </span>
                    )}
                  </div>
                )}
                {Number(noOfBills) > 1 && resultModal.tenders.length > 0 && (
                  <div className="px-3 py-2 rounded-lg bg-white border border-emerald-300 text-xs text-[#063b2b]">
                    <span className="font-bold text-[#0b6e4f]">Run Entries Preview:</span>{" "}
                    <span className="font-mono font-semibold">
                      {getSplitUniqueIds(
                        resultModal.tenders[0].uniqueId,
                        Number(noOfBills)
                      ).join(", ")}
                    </span>
                  </div>
                )}
              </div>

              {/* Section 2: T&T Information */}
              <div className="p-3.5 rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50/70 via-white to-emerald-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[11px] font-bold uppercase tracking-wide text-amber-900">
                    T&amp;T Information &amp; Share Split
                  </p>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900 border border-amber-300">
                    Value: {formatCurrency(modalTenderValueTotal)}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Firm <span className="text-[#0b6e4f] font-bold">(Auto)</span>
                    </label>
                    <input
                      type="text"
                      readOnly
                      value={autoTntFirmNames || runDetails.tntInformation || "-"}
                      className="w-full px-3 py-2 text-sm border border-emerald-300 rounded-lg bg-emerald-50 text-[#063b2b] font-semibold focus:outline-none cursor-default"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      XYZ
                    </label>
                    <input
                      type="text"
                      value={runDetails.tntXyz}
                      onChange={(e) =>
                        setRunDetails((prev) => ({
                          ...prev,
                          tntXyz: e.target.value,
                        }))
                      }
                      placeholder="Enter XYZ..."
                      className="w-full px-3 py-2 text-sm border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="p-2.5 rounded-lg bg-gradient-to-br from-emerald-50 to-white border border-emerald-300 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-[#065f46]">
                        Firm Share (%)
                      </label>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-emerald-100 text-[#065f46]">
                        {formatCurrency(
                          (modalTenderValueTotal *
                            Number(runDetails.tntFirmPercent || 0)) /
                            100
                        )}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={runDetails.tntFirmPercent}
                      onChange={(e) =>
                        handleSharePercentChange("tntFirmPercent", e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-semibold border border-emerald-300 rounded-md bg-white focus:outline-none focus:border-[#0b6e4f]"
                    />
                  </div>

                  <div className="p-2.5 rounded-lg bg-gradient-to-br from-amber-50 to-white border border-amber-300 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-[11px] font-bold text-amber-900">
                        XYZ Share (%)
                      </label>
                      <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-900">
                        {formatCurrency(
                          (modalTenderValueTotal *
                            Number(runDetails.tntXyzPercent || 0)) /
                            100
                        )}
                      </span>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={runDetails.tntXyzPercent}
                      onChange={(e) =>
                        handleSharePercentChange("tntXyzPercent", e.target.value)
                      }
                      className="w-full px-2.5 py-1.5 text-sm font-semibold border border-amber-300 rounded-md bg-white focus:outline-none focus:border-amber-600"
                    />
                  </div>
                </div>
              </div>

              {/* Section 2.5: Security Deposit Option */}
              <div className="p-3.5 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-900">
                    <ShieldCheck className="h-3.5 w-3.5 text-indigo-700" />
                    <span>Security Deposit (SD) Option</span>
                  </div>
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-200">
                    SD: {formatCurrency(Number(runDetails.securityDepositAmount || 0))}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Security Deposit Mode
                    </label>
                    <select
                      value={runDetails.securityDepositMode}
                      onChange={(e) => {
                        const mode = e.target.value;
                        setRunDetails((prev) => ({
                          ...prev,
                          securityDepositMode: mode,
                          ...(mode === "NONE"
                            ? {
                                securityDepositPercent: "",
                                securityDepositAmount: "",
                                securityDepositRemarks: "",
                              }
                            : {}),
                        }));
                      }}
                      className="w-full px-2.5 py-2 text-xs font-medium border border-indigo-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
                    >
                      <option value="NONE">Not Required / None</option>
                      <option value="FDR">FDR (Fixed Deposit)</option>
                      <option value="BG">Bank Guarantee (BG)</option>
                      <option value="DD_ONLINE">DD / Cheque / Online</option>
                      <option value="BILL_DEDUCTION">Bill Deduction</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      SD Percent (%) — Optional
                    </label>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={runDetails.securityDepositPercent}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const pct = Number(raw);
                        const calcAmount =
                          raw !== "" && Number.isFinite(pct) && pct >= 0
                            ? String(
                                Number(
                                  ((modalTenderValueTotal * Math.min(100, pct)) / 100).toFixed(2)
                                )
                              )
                            : "";
                        setRunDetails((prev) => ({
                          ...prev,
                          securityDepositPercent: raw,
                          securityDepositAmount: calcAmount,
                          securityDepositMode:
                            prev.securityDepositMode === "NONE" && raw !== "" && pct > 0
                              ? "FDR"
                              : prev.securityDepositMode,
                        }));
                      }}
                      placeholder="e.g. 5%"
                      className="w-full px-2.5 py-2 text-xs font-semibold border border-indigo-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                      Security Deposit Amount (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={runDetails.securityDepositAmount}
                      onChange={(e) => {
                        const raw = e.target.value;
                        const amt = Number(raw);
                        setRunDetails((prev) => ({
                          ...prev,
                          securityDepositAmount: raw,
                          securityDepositMode:
                            prev.securityDepositMode === "NONE" && raw !== "" && amt > 0
                              ? "FDR"
                              : prev.securityDepositMode,
                        }));
                      }}
                      placeholder="Enter SD amount"
                      className="w-full px-2.5 py-2 text-xs font-bold text-indigo-950 border border-indigo-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                    SD Reference / Details (FDR/BG No., Bank, Remarks)
                  </label>
                  <input
                    type="text"
                    value={runDetails.securityDepositRemarks}
                    onChange={(e) =>
                      setRunDetails((prev) => ({
                        ...prev,
                        securityDepositRemarks: e.target.value,
                      }))
                    }
                    placeholder="e.g. FDR #12345, SBI Bank, or 5% deducted from bills..."
                    className="w-full px-3 py-1.5 text-xs border border-indigo-200 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
                  />
                </div>
              </div>

              {/* Section 3: Key Contacts */}
              <div className="space-y-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                  <Users className="h-3.5 w-3.5 text-[#0b6e4f]" />
                  <span>Key Contact Heads</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {RUN_HEAD_FIELDS.map((field) => (
                    <div
                      key={field.nameKey}
                      className={`p-3 rounded-xl border ${field.cardClass} space-y-2 shadow-2xs`}
                    >
                      <div className={`flex items-center gap-1.5 pb-1.5 border-b ${field.headerClass}`}>
                        <span className={`h-2 w-2 rounded-full ${field.dotClass}`} />
                        <p className="text-[11px] font-bold uppercase tracking-wide">
                          {field.label}
                        </p>
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                          Name
                        </label>
                        <input
                          type="text"
                          value={runDetails[field.nameKey]}
                          onChange={(e) =>
                            setRunDetails((prev) => ({
                              ...prev,
                              [field.nameKey]: e.target.value,
                            }))
                          }
                          placeholder={`Enter ${field.label} name`}
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0b6e4f]"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                          Mobile Number
                        </label>
                        <input
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          pattern="[0-9]{10}"
                          value={runDetails[field.mobKey]}
                          onChange={(e) =>
                            setRunDetails((prev) => ({
                              ...prev,
                              [field.mobKey]: sanitizePhoneInput(e.target.value),
                            }))
                          }
                          placeholder="Enter 10-digit mobile number"
                          className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0b6e4f]"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Section 4: Upload Document of Tender */}
              <div className="p-3.5 rounded-xl border-2 border-dashed border-teal-300 bg-teal-50/50 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label className="flex items-center gap-1.5 text-xs font-bold text-teal-950">
                    <Upload className="h-4 w-4 text-[#0b6e4f]" />
                    <span>Upload Document of Tender</span>
                  </label>
                  <span className="text-[11px] text-teal-800">
                    PDF / Word / Image (Optional)
                  </span>
                </div>
                <input
                  type="file"
                  accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                  onChange={(e) => setRunDocFile(e.target.files?.[0] || null)}
                  className="block w-full text-xs text-slate-700 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#063b2b] file:text-white hover:file:bg-[#0b5a41] cursor-pointer"
                />
                {runDocFile && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-white border border-teal-200 text-xs">
                    <span className="font-medium text-teal-950 truncate">
                      Selected: {runDocFile.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => setRunDocFile(null)}
                      className="inline-flex items-center gap-1 text-rose-600 hover:text-rose-700 font-semibold shrink-0"
                    >
                      <X className="h-3.5 w-3.5" />
                      Remove
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
          {resultModal.type !== "WIN" && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tender Result Date <span className="text-rose-500">*</span>
                </label>
                <input
                  type="date"
                  required
                  value={resultDate}
                  onChange={(e) => setResultDate(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Remarks
                </label>
                <textarea
                  rows={2}
                  value={resultRemarks}
                  onChange={(e) => setResultRemarks(e.target.value)}
                  placeholder="Bid outcome, L1 rate, or award details..."
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
            </>
          )}
        </form>
      </Modal>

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
