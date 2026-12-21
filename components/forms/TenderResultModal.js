"use client";

import { useState, useMemo } from "react";
import { Upload, X, Calendar, Users, ShieldCheck } from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { DayRangeInput } from "@/components/forms/DayRangeInput";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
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
import {
  parseBillDateSpec,
  splitDayRangeInputs,
  combineDayRangeInputs,
} from "@/utils/billDateUtils";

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
    label: "Bill Head",
    nameKey: "companySupervisorName",
    mobKey: "companySupervisorMobile",
    cardClass: "border-rose-200 bg-gradient-to-br from-rose-50/80 to-white",
    headerClass: "text-rose-800 border-rose-200",
    dotClass: "bg-rose-600",
  },
  {
    label: "Field Work Head",
    nameKey: "fieldWorkHeadName",
    mobKey: "fieldWorkHeadMobile",
    cardClass: "border-amber-200 bg-gradient-to-br from-amber-50/80 to-white",
    headerClass: "text-amber-800 border-amber-200",
    dotClass: "bg-amber-600",
  },
];

function TenderResultModalInner({ type, tenders, onClose, onSuccess }) {
  const { userProfile } = useAuth();
  const toast = useToast();

  const first = tenders[0];
  const initFirmPct =
    first?.tntFirmPercent !== undefined && first?.tntFirmPercent !== ""
      ? Number(first.tntFirmPercent)
      : 70;
  const initXyzPct =
    first?.tntXyzPercent !== undefined && first?.tntXyzPercent !== ""
      ? Number(first.tntXyzPercent)
      : Math.max(0, Number((100 - initFirmPct).toFixed(2)));
  const billSendInit = splitDayRangeInputs(first?.tenderDate);
  const chequeInit = splitDayRangeInputs(first?.billReceiveDate);

  const [resultDate, setResultDate] = useState(getTodayISO());
  const [billSendStart, setBillSendStart] = useState(billSendInit.start);
  const [billSendEnd, setBillSendEnd] = useState(billSendInit.end);
  const [chequeReceiveStart, setChequeReceiveStart] = useState(chequeInit.start);
  const [chequeReceiveEnd, setChequeReceiveEnd] = useState(chequeInit.end);
  const [tenderStartDate, setTenderStartDate] = useState(
    first?.tenderStartDate || getTodayISO()
  );
  const [tenderEndDate, setTenderEndDate] = useState(
    first?.tenderEndDate || ""
  );
  const [holdDays, setHoldDays] = useState(
    first?.holdDays !== undefined && first?.holdDays !== null
      ? String(first.holdDays)
      : ""
  );
  const [noOfBills, setNoOfBills] = useState("1");
  const [runDetails, setRunDetails] = useState({
    tntInformation: first?.firmName || first?.tntInformation || "",
    tntXyz: first?.tntXyz || "",
    tntFirmPercent: String(initFirmPct),
    tntXyzPercent: String(initXyzPct),
    securityDepositAmount:
      first?.securityDepositAmount !== undefined &&
      Number(first.securityDepositAmount) > 0
        ? String(first.securityDepositAmount)
        : "",
    deptHeadName: first?.deptHeadName || "",
    deptHeadMobile: first?.deptHeadMobile || "",
    tenderHeadName: first?.tenderHeadName || "",
    tenderHeadMobile: first?.tenderHeadMobile || "",
    fieldWorkHeadName: first?.fieldWorkHeadName || "",
    fieldWorkHeadMobile: first?.fieldWorkHeadMobile || "",
    companySupervisorName: first?.companySupervisorName || "",
    companySupervisorMobile: first?.companySupervisorMobile || "",
  });
  const [runDocFile, setRunDocFile] = useState(null);
  const [resultRemarks, setResultRemarks] = useState("");
  const [saving, setSaving] = useState(false);

  const autoTntFirmNames = useMemo(() => {
    const names = Array.from(
      new Set(tenders.map((t) => t?.firmName).filter(Boolean))
    );
    return names.join(", ");
  }, [tenders]);

  const modalTenderValueTotal = useMemo(
    () => tenders.reduce((sum, t) => sum + Number(t?.tenderValue || 0), 0),
    [tenders]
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
      !tenderEndDate
    ) {
      return "";
    }
    return addDaysISO(tenderEndDate, -parsed);
  }, [holdDays, tenderEndDate]);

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
    if (!tenders || tenders.length === 0) {
      toast.error("Please select at least one tender.");
      return;
    }
    if (type !== "WIN" && !resultDate) {
      toast.error("Result date is required.");
      return;
    }
    const billSendCombined = combineDayRangeInputs(billSendStart, billSendEnd);
    const chequeReceiveCombined = combineDayRangeInputs(
      chequeReceiveStart,
      chequeReceiveEnd
    );
    if (type === "WIN") {
      if (!billSendCombined.valid || !parseBillDateSpec(billSendCombined.value)) {
        toast.error(
          "Valid Bill Send Start aur End Date (1 se 31, jaise 25 aur 7) dalna mandatory hai."
        );
        return;
      }
      if (
        !chequeReceiveCombined.valid ||
        !parseBillDateSpec(chequeReceiveCombined.value)
      ) {
        toast.error(
          "Valid Cheque Receive Start aur End Date (1 se 31, jaise 11 aur 20) dalna mandatory hai."
        );
        return;
      }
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
      for (const tender of tenders) {
        if (type === "WIN") {
          const firmPct = Number(runDetails.tntFirmPercent || 0);
          const xyzPct = Number(runDetails.tntXyzPercent || 0);
          const val = Number(tender?.tenderValue || 0);
          const sdAmountForTender = Number(runDetails.securityDepositAmount || 0);
          await markTenderReceiveRun(
            tender,
            {
              resultDate: resultDate || getTodayISO(),
              tenderDate: billSendCombined.value,
              billReceiveDate: chequeReceiveCombined.value,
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
              securityDepositMode: sdAmountForTender > 0 ? "FIXED" : "",
              securityDepositPercent: 0,
              securityDepositAmount: sdAmountForTender,
              securityDepositRemarks: "",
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
            ? `${tenders.length * billCount} bill entries (${billCount} per tender) moved to Tender Run.`
            : `${tenders.length} tender(s) moved to Tender Run.`
          : `${tenders.length} tender(s) moved to Tender Fight (Not Award) & EMD tracking created.`
      );
      onSuccess?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to update tender result.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={
        type === "WIN"
          ? "Confirm Tender Run"
          : "Confirm Tender Fight (Not Award)"
      }
      subtitle={`${
        tenders.length === 1
          ? `Tender ${tenders[0]?.uniqueId || ""}`
          : `${tenders.length} Selected Tenders`
      } — ${
        type === "WIN"
          ? "Awarded / Running tender"
          : "Creates EMD refund tracking record automatically"
      }`}
      size={type === "WIN" ? "lg" : "sm"}
      footer={
        <>
          <button
            type="button"
            disabled={saving}
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="result-confirm-form"
            disabled={saving}
            className={`px-4 py-2 text-xs font-medium text-white rounded-lg disabled:opacity-50 ${
              type === "WIN"
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-rose-600 hover:bg-rose-700"
            }`}
          >
            {saving ? "Confirming..." : "Confirm Result"}
          </button>
        </>
      }
    >
      <form
        id="result-confirm-form"
        onSubmit={handleConfirmResult}
        className="space-y-4"
      >
        {type === "WIN" ? (
          <div className="space-y-4">
            <div className="rounded-xl bg-gradient-to-r from-[#043929] via-[#065f46] to-[#0b6e4f] text-white px-4 py-3 shadow-xs flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                  Tender Award &amp; Run Setup
                </p>
                <p className="text-xs sm:text-sm font-bold mt-0.5">
                  {tenders.length === 1
                    ? `${tenders[0]?.uniqueId} — ${tenders[0]?.tenderNumber || ""}`
                    : `${tenders.length} Tenders Selected`}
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

            <div className="p-3.5 rounded-xl border border-emerald-200 bg-gradient-to-br from-emerald-50/70 to-teal-50/40 space-y-3">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#065f46]">
                <Calendar className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>Schedule &amp; Billing Split</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <DayRangeInput
                  label="Bill Send"
                  required
                  startValue={billSendStart}
                  endValue={billSendEnd}
                  onStartChange={setBillSendStart}
                  onEndChange={setBillSendEnd}
                  startPlaceholder="25"
                  endPlaceholder="7"
                  labelClass="text-xs font-semibold text-indigo-950"
                  borderClass="border-indigo-300 focus:border-indigo-600"
                />
                <DayRangeInput
                  label="Cheque Receive Date"
                  required
                  startValue={chequeReceiveStart}
                  endValue={chequeReceiveEnd}
                  onStartChange={setChequeReceiveStart}
                  onEndChange={setChequeReceiveEnd}
                  startPlaceholder="11"
                  endPlaceholder="20"
                  labelClass="text-xs font-semibold text-purple-950"
                  borderClass="border-purple-300 focus:border-purple-600"
                />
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
                    placeholder="e.g. 60"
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
                        : `Run Days: ${
                            modalTotalDays !== null
                              ? `${modalTotalDays - Number(holdDays)}d left`
                              : "-"
                          } • Auto Hold Date: ${formatDate(computedHoldEndDate)} (${holdDays}d before End${
                            computedHoldEndDate <= getTodayISO()
                              ? " — already 0, moves to Hold"
                              : ""
                          })`}
                    </span>
                  ) : (
                    <span className="text-[11px] text-slate-500">
                      Optional: Jaise 364 days ke tender me 60 days hold dene par 304 din pure hote hi tender Hold me jayega.
                    </span>
                  )}
                </div>
              )}
              {Number(noOfBills) > 1 && tenders.length > 0 && (
                <div className="px-3 py-2 rounded-lg bg-white border border-emerald-300 text-xs text-[#063b2b]">
                  <span className="font-bold text-[#0b6e4f]">Run Entries Preview:</span>{" "}
                  <span className="font-mono font-semibold">
                    {getSplitUniqueIds(tenders[0].uniqueId, Number(noOfBills)).join(
                      ", "
                    )}
                  </span>
                </div>
              )}
            </div>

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

            <div className="p-3.5 rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/70 via-white to-violet-50/50 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-900">
                  <ShieldCheck className="h-3.5 w-3.5 text-indigo-700" />
                  <span>Security Deposit</span>
                </div>
                <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[11px] font-bold bg-indigo-100 text-indigo-900 border border-indigo-200">
                  SD: {formatCurrency(Number(runDetails.securityDepositAmount || 0))}
                </span>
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
                  onChange={(e) =>
                    setRunDetails((prev) => ({
                      ...prev,
                      securityDepositAmount: e.target.value,
                    }))
                  }
                  placeholder="Enter security deposit amount"
                  className="w-full px-3 py-2 text-sm font-bold text-indigo-950 border border-indigo-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
                <Users className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>Department Staff Mobile Number</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {RUN_HEAD_FIELDS.map((field) => (
                  <div
                    key={field.nameKey}
                    className={`p-3 rounded-xl border ${field.cardClass} space-y-2 shadow-2xs`}
                  >
                    <div
                      className={`flex items-center gap-1.5 pb-1.5 border-b ${field.headerClass}`}
                    >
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
        ) : (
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
  );
}

export function TenderResultModal({
  type,
  tenders,
  onClose,
  onSuccess,
}) {
  if (!type || !tenders || tenders.length === 0) return null;
  const resetKey = `${type}:${tenders.map((t) => t.id).join(",")}`;
  return (
    <TenderResultModalInner
      key={resetKey}
      type={type}
      tenders={tenders}
      onClose={onClose}
      onSuccess={onSuccess}
    />
  );
}
