"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import {
  ChevronDown,
  X,
  Plus,
  Calendar,
  ShieldCheck,
  Users,
  Upload,
  FileSpreadsheet,
} from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { DayRangeInput } from "@/components/forms/DayRangeInput";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  TENDER_STATUS,
  TENDER_STATUS_LABELS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import { adminUpdateTenderFull } from "@/services/tenderService";
import { getLocations, createLocation } from "@/services/locationService";
import { getRecordPartnerIds } from "@/services/partnerService";
import {
  addDaysISO,
  formatCurrency,
  formatDate,
  getDaysBetween,
  getTodayISO,
  isValidOptionalPhone,
  sanitizePhoneInput,
} from "@/utils/formatters";
import {
  splitDayRangeInputs,
  combineDayRangeInputs,
} from "@/utils/billDateUtils";

const HEAD_FIELDS = [
  {
    label: "Department Head",
    nameKey: "deptHeadName",
    mobKey: "deptHeadMobile",
    cardClass: "border-emerald-200 bg-emerald-50/40",
  },
  {
    label: "Tender Head",
    nameKey: "tenderHeadName",
    mobKey: "tenderHeadMobile",
    cardClass: "border-indigo-200 bg-indigo-50/40",
  },
  {
    label: "Bill Head",
    nameKey: "companySupervisorName",
    mobKey: "companySupervisorMobile",
    cardClass: "border-rose-200 bg-rose-50/40",
  },
  {
    label: "Field Work Head",
    nameKey: "fieldWorkHeadName",
    mobKey: "fieldWorkHeadMobile",
    cardClass: "border-amber-200 bg-amber-50/40",
  },
];

function AdminTenderEditModalInner({
  tender,
  firms,
  partners,
  departments,
  workTypes,
  onClose,
  onSaved,
}) {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState(() => ({
    uniqueId: tender?.uniqueId || "",
    tenderNumber: tender?.tenderNumber || "",
    firmId: tender?.firmId || "",
    partnerIds: getRecordPartnerIds(tender),
    departmentId: tender?.departmentId || "",
    workTypeId: tender?.workTypeId || "",
    location: tender?.location || "",
    tenderValue: tender?.tenderValue ?? "",
    emdAmount: tender?.emdAmount ?? "",
    securityDepositAmount: tender?.securityDepositAmount ?? "",
    status: tender?.status || TENDER_STATUS.TENDER_SEARCH,
    billSendStart: splitDayRangeInputs(tender?.tenderDate).start,
    billSendEnd: splitDayRangeInputs(tender?.tenderDate).end,
    chequeReceiveStart: splitDayRangeInputs(tender?.billReceiveDate).start,
    chequeReceiveEnd: splitDayRangeInputs(tender?.billReceiveDate).end,
    resultDate: tender?.resultDate || "",
    tenderStartDate: tender?.tenderStartDate || "",
    tenderEndDate: tender?.tenderEndDate || "",
    holdDays:
      tender?.holdDays !== undefined && tender?.holdDays !== null
        ? String(tender.holdDays)
        : "",
    tntXyz: tender?.tntXyz || "",
    tntFirmPercent:
      tender?.tntFirmPercent !== undefined && tender?.tntFirmPercent !== ""
        ? String(tender.tntFirmPercent)
        : "70",
    tntXyzPercent:
      tender?.tntXyzPercent !== undefined && tender?.tntXyzPercent !== ""
        ? String(tender.tntXyzPercent)
        : "30",
    deptHeadName: tender?.deptHeadName || "",
    deptHeadMobile: tender?.deptHeadMobile || "",
    tenderHeadName: tender?.tenderHeadName || "",
    tenderHeadMobile: tender?.tenderHeadMobile || "",
    fieldWorkHeadName: tender?.fieldWorkHeadName || "",
    fieldWorkHeadMobile: tender?.fieldWorkHeadMobile || "",
    companySupervisorName: tender?.companySupervisorName || "",
    companySupervisorMobile: tender?.companySupervisorMobile || "",
    remarks: tender?.remarks || "",
  }));

  const [tenderDocFile, setTenderDocFile] = useState(null);
  const [runDocFile, setRunDocFile] = useState(null);
  const [saving, setSaving] = useState(false);

  const [partnerMenuOpen, setPartnerMenuOpen] = useState(false);
  const partnerMenuRef = useRef(null);
  const [locations, setLocations] = useState([]);
  const [addingLocation, setAddingLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [savingLocation, setSavingLocation] = useState(false);

  useEffect(() => {
    let active = true;
    getLocations({ activeOnly: false })
      .then((list) => {
        if (active) setLocations(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!partnerMenuOpen) return;
    const handleOutside = (event) => {
      if (
        partnerMenuRef.current &&
        !partnerMenuRef.current.contains(event.target)
      ) {
        setPartnerMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [partnerMenuOpen]);

  const togglePartner = (partnerId) => {
    setForm((prev) => {
      const current = prev.partnerIds || [];
      const exists = current.includes(partnerId);
      return {
        ...prev,
        partnerIds: exists
          ? current.filter((id) => id !== partnerId)
          : [...current, partnerId],
      };
    });
  };

  const selectedFirmObj = useMemo(
    () => firms.find((f) => f.id === form.firmId) || null,
    [firms, form.firmId]
  );

  const selectedPartnerItems = useMemo(() => {
    const ids = form.partnerIds || [];
    const fallbackNames = Array.isArray(tender?.partnerNames)
      ? tender.partnerNames
      : tender?.partnerName
      ? String(tender.partnerName)
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const oldIds = getRecordPartnerIds(tender);
    return ids.map((id) => {
      const match = partners.find((p) => p.id === id);
      if (match) return { id, partnerName: match.partnerName };
      const oldIdx = oldIds.indexOf(id);
      return { id, partnerName: (oldIdx >= 0 && fallbackNames[oldIdx]) || id };
    });
  }, [form.partnerIds, partners, tender]);

  const totalTenderDays = useMemo(
    () => getDaysBetween(form.tenderStartDate, form.tenderEndDate),
    [form.tenderStartDate, form.tenderEndDate]
  );

  const computedHoldEndDate = useMemo(() => {
    const parsed = Number(form.holdDays);
    if (
      form.holdDays === "" ||
      !Number.isInteger(parsed) ||
      parsed < 1 ||
      !form.tenderEndDate
    ) {
      return "";
    }
    return addDaysISO(form.tenderEndDate, -parsed);
  }, [form.holdDays, form.tenderEndDate]);

  const handleSharePercentChange = (changedKey, rawValue) => {
    if (rawValue === "") {
      setForm((prev) => ({ ...prev, [changedKey]: "" }));
      return;
    }
    const parsed = Number(rawValue);
    if (!Number.isFinite(parsed)) return;
    const clamped = Math.min(100, Math.max(0, parsed));
    const counterpart = Number((100 - clamped).toFixed(2));
    setForm((prev) => ({
      ...prev,
      tntFirmPercent:
        changedKey === "tntFirmPercent" ? String(clamped) : String(counterpart),
      tntXyzPercent:
        changedKey === "tntXyzPercent" ? String(clamped) : String(counterpart),
    }));
  };

  const handleAddLocation = async () => {
    const trimmed = newLocationName.trim();
    if (!trimmed) {
      toast.error("Please enter location name.");
      return;
    }
    setSavingLocation(true);
    try {
      const created = await createLocation(trimmed, userProfile);
      setLocations((prev) => {
        if (prev.some((l) => l.name.toLowerCase() === created.name.toLowerCase())) {
          return prev;
        }
        return [...prev, created].sort((a, b) => a.name.localeCompare(b.name));
      });
      setForm((prev) => ({ ...prev, location: created.name }));
      setNewLocationName("");
      setAddingLocation(false);
      toast.success(`Location "${created.name}" added.`);
    } catch (err) {
      toast.error(err?.message || "Failed to add location.");
    } finally {
      setSavingLocation(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!isAdmin || userProfile?.role !== USER_ROLES.ADMIN) {
      toast.error("Only Admin can edit tender details.");
      return;
    }
    if (!form.uniqueId.trim() || !form.tenderNumber.trim()) {
      toast.error("Unique ID and Tender Number are required.");
      return;
    }
    if (!form.firmId || !form.departmentId || !form.workTypeId) {
      toast.error("Please select Firm, Department, and Work Type.");
      return;
    }
    if (!form.location.trim()) {
      toast.error("Location is required.");
      return;
    }
    if (
      form.tenderStartDate &&
      form.tenderEndDate &&
      form.tenderEndDate < form.tenderStartDate
    ) {
      toast.error("Tender End Date cannot be earlier than Start Date.");
      return;
    }
    if (form.holdDays !== "") {
      if (!form.tenderEndDate) {
        toast.error("Tender End Date is required to calculate Hold Time.");
        return;
      }
      const parsedHold = Number(form.holdDays);
      if (!Number.isInteger(parsedHold) || parsedHold < 1) {
        toast.error("Hold Time (Days) must be a whole number of at least 1 day.");
        return;
      }
      if (totalTenderDays !== null && parsedHold > totalTenderDays) {
        toast.error(
          `Hold Time (${parsedHold} days) cannot exceed total tender duration (${totalTenderDays} days).`
        );
        return;
      }
    }
    if (Number(form.securityDepositAmount || 0) < 0) {
      toast.error("Security Deposit Amount cannot be negative.");
      return;
    }
    for (const h of HEAD_FIELDS) {
      if (!isValidOptionalPhone(form[h.mobKey])) {
        toast.error(`${h.label} Mobile Number must be exactly 10 digits.`);
        return;
      }
    }

    const billSendCombined = combineDayRangeInputs(
      form.billSendStart,
      form.billSendEnd
    );
    if (!billSendCombined.empty && !billSendCombined.valid) {
      toast.error("Bill Send Start aur End Date 1 se 31 ke beech valid number hone chahiye.");
      return;
    }
    const chequeCombined = combineDayRangeInputs(
      form.chequeReceiveStart,
      form.chequeReceiveEnd
    );
    if (!chequeCombined.empty && !chequeCombined.valid) {
      toast.error(
        "Cheque Receive Date Start aur End Date 1 se 31 ke beech valid number hone chahiye."
      );
      return;
    }

    const firmObj = firms.find((f) => f.id === form.firmId);
    const deptObj = departments.find((d) => d.id === form.departmentId);
    const wtObj = workTypes.find((w) => w.id === form.workTypeId);
    const selectedPartners = (form.partnerIds || [])
      .map((id) => {
        const match = partners.find((p) => p.id === id);
        if (match) return match;
        const fallback = selectedPartnerItems.find((item) => item.id === id);
        return fallback ? { id, partnerName: fallback.partnerName } : null;
      })
      .filter(Boolean);

    setSaving(true);
    try {
      await adminUpdateTenderFull(
        tender,
        {
          ...form,
          tenderDate: billSendCombined.valid ? billSendCombined.value : "",
          billReceiveDate: chequeCombined.valid ? chequeCombined.value : "",
          firmName: firmObj?.firmName || tender?.firmName || "",
          partnerId: selectedPartners[0]?.id || "",
          partnerName: selectedPartners.map((p) => p.partnerName).join(", "),
          partnerIds: selectedPartners.map((p) => p.id),
          partnerNames: selectedPartners.map((p) => p.partnerName),
          departmentName:
            deptObj?.departmentName || tender?.departmentName || "",
          workTypeName: wtObj?.name || tender?.workTypeName || "",
        },
        { tenderDocFile, runDocFile },
        userProfile
      );
      toast.success(`Tender ${form.uniqueId} updated successfully.`);
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to update tender.");
    } finally {
      setSaving(false);
    }
  };

  const firmDisplayName =
    selectedFirmObj?.firmName || tender?.firmName || "-";
  const modalValueNum = Number(form.tenderValue || 0);

  return (
    <Modal
      isOpen
      onClose={onClose}
      title={`Admin Edit Tender — ${tender?.uniqueId || ""}`}
      subtitle="Tender Add Form aur Tender Run Form ke sabhi fields yahan se update karein (Admin Only)"
      size="lg"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="admin-tender-edit-form"
            disabled={saving}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
          >
            {saving ? "Saving Changes..." : "Save Tender Changes"}
          </button>
        </>
      }
    >
      <form
        id="admin-tender-edit-form"
        onSubmit={handleSubmit}
        className="space-y-4"
      >
        {/* Section 1: Tender Add Form Fields */}
        <div className="p-3.5 rounded-xl border border-emerald-200 bg-emerald-50/40 space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[#065f46]">
            <FileSpreadsheet className="h-3.5 w-3.5 text-[#0b6e4f]" />
            <span>1. Tender Basic &amp; Add Form Details</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Unique ID <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.uniqueId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, uniqueId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-mono font-bold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tender No. <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.tenderNumber}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tenderNumber: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Workflow Stage / Status
              </label>
              <select
                value={form.status}
                onChange={(e) =>
                  setForm((p) => ({ ...p, status: e.target.value }))
                }
                className="w-full px-2.5 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                {Object.entries(TENDER_STATUS_LABELS).map(([val, label]) => (
                  <option key={val} value={val}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Firm <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={form.firmId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, firmId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="">Select firm</option>
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.firmName}
                  </option>
                ))}
              </select>
            </div>

            <div className="relative" ref={partnerMenuRef}>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Partner(s)
              </label>
              <button
                type="button"
                onClick={() => setPartnerMenuOpen((o) => !o)}
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white flex items-center justify-between gap-2 text-left focus:outline-none focus:border-[#0b6e4f]"
              >
                <span
                  className={
                    selectedPartnerItems.length > 0
                      ? "text-slate-900 font-medium truncate"
                      : "text-slate-400"
                  }
                >
                  {selectedPartnerItems.length > 0
                    ? selectedPartnerItems.map((p) => p.partnerName).join(", ")
                    : "Direct / No Partner"}
                </span>
                <ChevronDown className="h-3.5 w-3.5 text-slate-400 shrink-0" />
              </button>
              {partnerMenuOpen && (
                <div className="absolute z-30 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-44 overflow-y-auto p-1.5 space-y-0.5">
                  {partners.map((p) => {
                    const checked = (form.partnerIds || []).includes(p.id);
                    return (
                      <label
                        key={p.id}
                        className={`flex items-center gap-2 px-2 py-1.5 rounded text-xs cursor-pointer ${
                          checked
                            ? "bg-emerald-50 text-[#063b2b] font-semibold"
                            : "text-slate-700 hover:bg-slate-50"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePartner(p.id)}
                          className="rounded border-slate-300 text-[#0b6e4f]"
                        />
                        <span className="truncate">{p.partnerName}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Department <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={form.departmentId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, departmentId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="">Select department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.departmentName}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Work Type <span className="text-rose-500">*</span>
              </label>
              <select
                required
                value={form.workTypeId}
                onChange={(e) =>
                  setForm((p) => ({ ...p, workTypeId: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="">Select work type</option>
                {workTypes.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-[11px] font-semibold text-slate-700">
                  Location <span className="text-rose-500">*</span>
                </label>
                <button
                  type="button"
                  onClick={() => setAddingLocation((v) => !v)}
                  className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-[#0b6e4f] hover:underline"
                >
                  <Plus className="h-3 w-3" />
                  {addingLocation ? "Close" : "Add New"}
                </button>
              </div>
              {addingLocation ? (
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={newLocationName}
                    onChange={(e) => setNewLocationName(e.target.value)}
                    placeholder="New location..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
                  />
                  <button
                    type="button"
                    disabled={savingLocation}
                    onClick={handleAddLocation}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#063b2b] rounded-lg"
                  >
                    Add
                  </button>
                </div>
              ) : (
                <input
                  type="text"
                  required
                  list="admin-edit-locations-list"
                  value={form.location}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, location: e.target.value }))
                  }
                  placeholder="Enter or select location"
                  className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
                />
              )}
              <datalist id="admin-edit-locations-list">
                {locations.map((loc) => (
                  <option key={loc.id || loc.name} value={loc.name} />
                ))}
              </datalist>
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tender Value (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.tenderValue}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tenderValue: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                EMD Amount (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.emdAmount}
                onChange={(e) =>
                  setForm((p) => ({ ...p, emdAmount: e.target.value }))
                }
                className="w-full px-3 py-2 text-xs font-bold border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Remarks / Work Detail
              </label>
              <textarea
                rows={2}
                value={form.remarks}
                onChange={(e) =>
                  setForm((p) => ({ ...p, remarks: e.target.value }))
                }
                placeholder="Work detail or tender notes..."
                className="w-full px-3 py-1.5 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tender Document (Optional)
              </label>
              <input
                type="file"
                accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
                onChange={(e) => setTenderDocFile(e.target.files?.[0] || null)}
                className="block w-full text-xs text-slate-700 file:mr-2.5 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-[#063b2b] file:text-white cursor-pointer"
              />
              {tenderDocFile ? (
                <p className="text-[11px] text-emerald-700 mt-1 truncate">
                  New: {tenderDocFile.name}
                </p>
              ) : tender?.documentName ? (
                <p className="text-[11px] text-slate-500 mt-1 truncate">
                  Current: {tender.documentName}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        {/* Section 2: Tender Run Dates, Hold Time & Security Deposit */}
        <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-amber-900">
              <Calendar className="h-3.5 w-3.5 text-amber-700" />
              <span>2. Tender Run Schedule, Hold Time &amp; Security Deposit</span>
            </div>
            {totalTenderDays !== null && (
              <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-white border border-amber-300 text-[#065f46]">
                Total Duration: {totalTenderDays} day(s)
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            <DayRangeInput
              label="Bill Send"
              startValue={form.billSendStart}
              endValue={form.billSendEnd}
              onStartChange={(val) =>
                setForm((p) => ({ ...p, billSendStart: val }))
              }
              onEndChange={(val) =>
                setForm((p) => ({ ...p, billSendEnd: val }))
              }
              startPlaceholder="25"
              endPlaceholder="7"
              labelClass="text-[11px] font-semibold text-indigo-900"
              borderClass="border-indigo-300 focus:border-indigo-600"
              inputTextClass="text-xs"
            />

            <DayRangeInput
              label="Cheque Receive Date"
              startValue={form.chequeReceiveStart}
              endValue={form.chequeReceiveEnd}
              onStartChange={(val) =>
                setForm((p) => ({ ...p, chequeReceiveStart: val }))
              }
              onEndChange={(val) =>
                setForm((p) => ({ ...p, chequeReceiveEnd: val }))
              }
              startPlaceholder="11"
              endPlaceholder="20"
              labelClass="text-[11px] font-semibold text-purple-900"
              borderClass="border-purple-300 focus:border-purple-600"
              inputTextClass="text-xs"
            />

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tender Start Date
              </label>
              <input
                type="date"
                value={form.tenderStartDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tenderStartDate: e.target.value }))
                }
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Tender End Date
              </label>
              <input
                type="date"
                value={form.tenderEndDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tenderEndDate: e.target.value }))
                }
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-amber-900 mb-1">
                Hold Time (Days)
              </label>
              <input
                type="number"
                min={1}
                step={1}
                value={form.holdDays}
                onChange={(e) =>
                  setForm((p) => ({ ...p, holdDays: e.target.value }))
                }
                placeholder="e.g. 60"
                className="w-full px-2.5 py-2 text-xs font-bold text-amber-900 border border-amber-300 rounded-lg bg-white focus:outline-none focus:border-amber-600"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Result Date
              </label>
              <input
                type="date"
                value={form.resultDate}
                onChange={(e) =>
                  setForm((p) => ({ ...p, resultDate: e.target.value }))
                }
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
          </div>

          {computedHoldEndDate && (
            <p className="text-[11px] font-semibold text-amber-800 bg-white px-3 py-1.5 rounded-lg border border-amber-200">
              {totalTenderDays !== null
                ? `Run Days: ${totalTenderDays - Number(form.holdDays)}d • `
                : ""}
              Auto Hold Date: {formatDate(computedHoldEndDate)} ({form.holdDays}d before End Date
              {computedHoldEndDate <= getTodayISO() ? " — Hold Time reached (0)" : ""})
            </p>
          )}

          <div className="p-3 rounded-lg border border-indigo-200 bg-indigo-50/50 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-indigo-900">
                <ShieldCheck className="h-3.5 w-3.5 text-indigo-700" />
                <span>Security Deposit Amount (₹)</span>
              </div>
              <span className="text-[11px] font-bold text-indigo-900">
                {formatCurrency(Number(form.securityDepositAmount || 0))}
              </span>
            </div>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.securityDepositAmount}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  securityDepositAmount: e.target.value,
                }))
              }
              placeholder="Enter security deposit amount"
              className="w-full px-3 py-2 text-xs font-bold text-indigo-950 border border-indigo-300 rounded-lg bg-white focus:outline-none focus:border-indigo-600"
            />
          </div>
        </div>

        {/* Section 3: T&T Information & Share Split */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/60 space-y-3">
          <p className="text-[11px] font-bold uppercase tracking-wide text-slate-700">
            3. T&amp;T Information &amp; Share Split
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Firm (Auto)
              </label>
              <input
                type="text"
                readOnly
                value={firmDisplayName}
                className="w-full px-2.5 py-2 text-xs font-semibold border border-emerald-200 rounded-lg bg-emerald-50 text-[#063b2b] cursor-default"
              />
            </div>
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                XYZ
              </label>
              <input
                type="text"
                value={form.tntXyz}
                onChange={(e) =>
                  setForm((p) => ({ ...p, tntXyz: e.target.value }))
                }
                placeholder="Enter XYZ..."
                className="w-full px-2.5 py-2 text-xs border border-slate-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-[#065f46]">
                  Firm Share (%)
                </label>
                <span className="text-[10px] font-bold text-[#065f46]">
                  {formatCurrency(
                    (modalValueNum * Number(form.tntFirmPercent || 0)) / 100
                  )}
                </span>
              </div>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.tntFirmPercent}
                onChange={(e) =>
                  handleSharePercentChange("tntFirmPercent", e.target.value)
                }
                className="w-full px-2.5 py-2 text-xs font-semibold border border-emerald-300 rounded-lg bg-white"
              />
            </div>
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[11px] font-semibold text-amber-900">
                  XYZ Share (%)
                </label>
                <span className="text-[10px] font-bold text-amber-900">
                  {formatCurrency(
                    (modalValueNum * Number(form.tntXyzPercent || 0)) / 100
                  )}
                </span>
              </div>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                value={form.tntXyzPercent}
                onChange={(e) =>
                  handleSharePercentChange("tntXyzPercent", e.target.value)
                }
                className="w-full px-2.5 py-2 text-xs font-semibold border border-amber-300 rounded-lg bg-white"
              />
            </div>
          </div>
        </div>

        {/* Section 4: Department Staff Mobile Number & Run Document */}
        <div className="p-3.5 rounded-xl border border-slate-200 bg-white space-y-3">
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            <Users className="h-3.5 w-3.5 text-[#0b6e4f]" />
            <span>4. Department Staff Mobile Number &amp; Run Document</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {HEAD_FIELDS.map((field) => (
              <div
                key={field.nameKey}
                className={`p-2.5 rounded-lg border ${field.cardClass} space-y-2`}
              >
                <p className="text-[11px] font-bold uppercase text-slate-800">
                  {field.label}
                </p>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={form[field.nameKey]}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        [field.nameKey]: e.target.value,
                      }))
                    }
                    placeholder="Name"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[0-9]{10}"
                    value={form[field.mobKey]}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        [field.mobKey]: sanitizePhoneInput(e.target.value),
                      }))
                    }
                    placeholder="10-digit Mobile"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="p-3 rounded-lg border border-dashed border-teal-300 bg-teal-50/40 space-y-1.5">
            <label className="flex items-center gap-1.5 text-xs font-bold text-teal-950">
              <Upload className="h-3.5 w-3.5 text-[#0b6e4f]" />
              <span>Upload Document of Tender (Tender Run Doc)</span>
            </label>
            <input
              type="file"
              accept=".pdf,.doc,.docx,.xls,.xlsx,.png,.jpg,.jpeg"
              onChange={(e) => setRunDocFile(e.target.files?.[0] || null)}
              className="block w-full text-xs text-slate-700 file:mr-2.5 file:py-1 file:px-2.5 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#063b2b] file:text-white cursor-pointer"
            />
            {runDocFile ? (
              <div className="flex items-center justify-between text-xs text-teal-900">
                <span className="truncate">Selected: {runDocFile.name}</span>
                <button
                  type="button"
                  onClick={() => setRunDocFile(null)}
                  className="text-rose-600 font-semibold inline-flex items-center gap-0.5"
                >
                  <X className="h-3.5 w-3.5" /> Remove
                </button>
              </div>
            ) : tender?.runDocumentName ? (
              <p className="text-[11px] text-slate-500 truncate">
                Current Run Doc: {tender.runDocumentName}
              </p>
            ) : null}
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function AdminTenderEditModal({
  isOpen,
  tender,
  firms = [],
  partners = [],
  departments = [],
  workTypes = [],
  onClose,
  onSaved,
}) {
  const { isAdmin } = useAuth();
  if (!isAdmin || !isOpen || !tender) return null;

  return (
    <AdminTenderEditModalInner
      key={tender.id}
      tender={tender}
      firms={firms}
      partners={partners}
      departments={departments}
      workTypes={workTypes}
      onClose={onClose}
      onSaved={onSaved}
    />
  );
}
