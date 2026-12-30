"use client";

import { useState, useMemo } from "react";
import { PhoneCall, Plus, Trash2, Download } from "lucide-react";
import * as XLSX from "xlsx";
import { Modal } from "@/components/common/Modal";
import { useToast } from "@/contexts/ToastContext";
import {
  addBillCallingRemark,
  deleteBillCallingRemark,
} from "@/services/billingService";
import { formatDate, formatMonthLabel, getTodayISO } from "@/utils/formatters";

const CALLER_PRESETS = [
  "Ummed Sir",
  "Rakshit Sir",
  "Arti mam",
  "Sharvan Sir",
  "Naveen Sir",
];

function inferDefaultCaller(stageLabel = "", userProfile = null) {
  const s = String(stageLabel || "");
  if (/ummed/i.test(s)) return "Ummed Sir";
  if (/rakshit/i.test(s)) return "Rakshit Sir";
  if (/arti/i.test(s)) return "Arti mam";
  if (/sharvan/i.test(s)) return "Sharvan Sir";
  if (/naveen/i.test(s)) return "Naveen Sir";
  return userProfile?.name || userProfile?.email || "Ummed Sir";
}

function getBillCallRemarks(bill) {
  return Array.isArray(bill?.callingRemarks) ? bill.callingRemarks : [];
}

/**
 * Excel-style Calling / Talk Remark History Table Modal for a billing record.
 */
export function CallingRemarkModal({
  isOpen,
  onClose,
  bill,
  defaultStageLabel = "",
  userProfile,
}) {
  const toast = useToast();
  const [date, setDate] = useState(() => getTodayISO());
  const [personName, setPersonName] = useState(() =>
    inferDefaultCaller(defaultStageLabel, userProfile)
  );
  const [remark, setRemark] = useState("");
  const [saving, setSaving] = useState(false);

  const remarksList = useMemo(() => {
    const raw = getBillCallRemarks(bill);
    return raw.slice().reverse();
  }, [bill]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!bill) return;
    if (!remark.trim()) {
      toast.error("Kya baat hui (Remark) likhna zaroori hai.");
      return;
    }
    setSaving(true);
    try {
      await addBillCallingRemark(
        bill,
        {
          date,
          personName,
          stageLabel: defaultStageLabel,
          remark,
        },
        userProfile
      );
      setRemark("");
      toast.success("Calling remark save ho gaya.");
    } catch (err) {
      toast.error(err?.message || "Failed to save calling remark.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (remarkId) => {
    if (!bill || !remarkId) return;
    setSaving(true);
    try {
      await deleteBillCallingRemark(bill, remarkId, userProfile);
      toast.success("Calling remark delete ho gaya.");
    } catch (err) {
      toast.error(err?.message || "Failed to delete calling remark.");
    } finally {
      setSaving(false);
    }
  };

  const monthText =
    bill?.billingMonthLabel && !/^\d{4}-\d{2}$/.test(bill.billingMonthLabel)
      ? bill.billingMonthLabel
      : bill?.billingMonth
      ? formatMonthLabel(bill.billingMonth)
      : "-";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size="xl"
      title={`Calling Remark Table — ${bill?.tenderUniqueId || ""}`}
      subtitle={`${bill?.departmentName || ""} • ${monthText}${
        bill?.billNumber ? ` • Bill No: ${bill.billNumber}` : ""
      }`}
    >
      {bill && (
        <div className="space-y-4 text-xs">
          <form onSubmit={handleSave} className="space-y-2">
            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-num-row">
                      <th>1</th>
                      <th>2</th>
                      <th>3</th>
                      <th className="text-center">4</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th>Call Date</th>
                      <th>Calling Person / Staff</th>
                      <th>Kya Baat Hui (Conversation Remark)</th>
                      <th className="text-center">Save</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="w-[135px]">
                        <input
                          type="date"
                          required
                          value={date}
                          onChange={(e) => setDate(e.target.value)}
                          className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900"
                        />
                      </td>
                      <td className="w-[180px]">
                        <div className="space-y-1">
                          <select
                            value={
                              CALLER_PRESETS.includes(personName)
                                ? personName
                                : "__CUSTOM__"
                            }
                            onChange={(e) => {
                              if (e.target.value !== "__CUSTOM__") {
                                setPersonName(e.target.value);
                              }
                            }}
                            className="w-full px-1.5 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900 font-semibold"
                          >
                            {CALLER_PRESETS.map((p) => (
                              <option key={p} value={p}>
                                {p}
                              </option>
                            ))}
                            <option value="__CUSTOM__">Other / Custom</option>
                          </select>
                          <input
                            type="text"
                            value={personName}
                            onChange={(e) => setPersonName(e.target.value)}
                            placeholder="Caller Name..."
                            className="w-full px-1.5 py-1 text-[11px] border border-slate-200 rounded bg-white text-slate-800"
                          />
                        </div>
                      </td>
                      <td>
                        <textarea
                          rows={2}
                          required
                          value={remark}
                          onChange={(e) => setRemark(e.target.value)}
                          placeholder="Call par kya baat hui, kab tak bill/cheque aayega..."
                          className="w-full min-w-[240px] px-2 py-1 text-xs border border-slate-300 rounded bg-white text-slate-900 focus:outline-none focus:border-[#0b6e4f]"
                        />
                      </td>
                      <td className="text-center whitespace-nowrap">
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                        >
                          <Plus className="h-3.5 w-3.5" />
                          <span>{saving ? "Saving..." : "Save"}</span>
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </form>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide inline-flex items-center gap-1.5">
                <PhoneCall className="h-3.5 w-3.5 text-[#0b6e4f]" />
                <span>Saved Calling Remarks ({remarksList.length})</span>
              </span>
            </div>

            <div className="ledger-table-wrap">
              <div className="overflow-x-auto">
                <table className="ledger-table">
                  <thead>
                    <tr className="ledger-num-row">
                      <th className="w-12 text-center">S.No</th>
                      <th>1</th>
                      <th>2</th>
                      <th>3</th>
                      <th>4</th>
                      <th className="w-14 text-center">Action</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th className="text-center">SN</th>
                      <th>Call Date</th>
                      <th>Calling Person / Menu</th>
                      <th>Kya Baat Hui (Remark)</th>
                      <th>Added By</th>
                      <th className="text-center"></th>
                    </tr>
                  </thead>
                  <tbody>
                    {remarksList.length === 0 ? (
                      <tr>
                        <td
                          colSpan={6}
                          className="p-6 text-center text-xs text-slate-500"
                        >
                          Abhi koi calling remark add nahi hua hai. Upar table me date, caller aur baat likh kar{" "}
                          <strong>Save</strong> karein.
                        </td>
                      </tr>
                    ) : (
                      remarksList.map((item, idx) => (
                        <tr key={item.id}>
                          <td className="text-center font-semibold text-slate-500">
                            {remarksList.length - idx}
                          </td>
                          <td className="whitespace-nowrap font-medium text-slate-800">
                            {formatDate(item.date)}
                          </td>
                          <td className="whitespace-nowrap">
                            <span className="inline-flex px-2 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200 text-[11px] font-bold">
                              {item.personName || "-"}
                            </span>
                            {item.stageLabel && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {item.stageLabel}
                              </div>
                            )}
                          </td>
                          <td className="min-w-[220px] font-medium text-slate-900 whitespace-pre-wrap">
                            {item.remark}
                          </td>
                          <td className="whitespace-nowrap text-[11px] text-slate-600">
                            {item.createdByName || "-"}
                          </td>
                          <td className="text-center">
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => handleDelete(item.id)}
                              className="inline-flex p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer disabled:opacity-40"
                              title="Delete Remark"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

/**
 * Consolidated Excel-style Calling Remark Table rendered below overdue lists so
 * every conversation logged across visible bills is visible in one place.
 */
export function CallingRemarkSummaryTable({
  bills = [],
  tenderMap = {},
  onOpenRemarkModal,
  userProfile,
}) {
  const toast = useToast();
  const [deletingKey, setDeletingKey] = useState(null);

  const remarkRows = useMemo(() => {
    const rows = [];
    bills.forEach((bill) => {
      const linked = tenderMap[bill.tenderId] || null;
      const list = getBillCallRemarks(bill);
      list.forEach((item) => {
        rows.push({
          ...item,
          bill,
          tenderUniqueId: bill.tenderUniqueId || linked?.uniqueId || "-",
          billNumber: bill.billNumber || "-",
          firmName: bill.firmName || "-",
          departmentName: bill.departmentName || linked?.departmentName || "-",
          location: bill.location || linked?.location || "-",
          monthLabel:
            bill.billingMonthLabel && !/^\d{4}-\d{2}$/.test(bill.billingMonthLabel)
              ? bill.billingMonthLabel
              : bill.billingMonth
              ? formatMonthLabel(bill.billingMonth)
              : "-",
        });
      });
    });
    return rows.sort((a, b) => {
      const dc = String(b.date || "").localeCompare(String(a.date || ""));
      if (dc !== 0) return dc;
      return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
    });
  }, [bills, tenderMap]);

  const handleDeleteRow = async (row) => {
    setDeletingKey(row.id);
    try {
      await deleteBillCallingRemark(row.bill, row.id, userProfile);
      toast.success("Calling remark removed.");
    } catch (err) {
      toast.error(err?.message || "Failed to remove remark.");
    } finally {
      setDeletingKey(null);
    }
  };

  const handleExportExcel = () => {
    const exportData = remarkRows.map((r, idx) => ({
      "S.No": idx + 1,
      "Call Date": formatDate(r.date),
      "Tender Unique ID": r.tenderUniqueId,
      "Bill No.": r.billNumber,
      Month: r.monthLabel,
      Firm: r.firmName,
      Department: r.departmentName,
      Location: r.location,
      "Calling Person": r.personName || "-",
      "Menu / Stage": r.stageLabel || "-",
      "Kya Baat Hui (Remark)": r.remark,
      "Added By": r.createdByName || "-",
    }));
    const ws = XLSX.utils.json_to_sheet(exportData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Calling Remarks");
    XLSX.writeFile(wb, `Calling_Remarks_${getTodayISO()}.xlsx`);
    toast.success("Calling Remarks Excel exported.");
  };

  return (
    <div className="space-y-2 pt-2">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <div className="inline-flex items-center gap-2">
          <PhoneCall className="h-4 w-4 text-[#0b6e4f]" />
          <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
            Calling Conversation / Remark Table ({remarkRows.length})
          </span>
        </div>
        {remarkRows.length > 0 && (
          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-bold text-[#063b2b] bg-[#e8f5ee] hover:bg-[#d3eedb] border border-[#a3d8b5] rounded-lg cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export Remarks Excel</span>
          </button>
        )}
      </div>

      <div className="ledger-table-wrap">
        <div className="overflow-x-auto">
          <table className="ledger-table">
            <thead>
              <tr className="ledger-num-row">
                <th className="w-12 text-center">S.No</th>
                <th>1</th>
                <th>2</th>
                <th>3</th>
                <th>4</th>
                <th>5</th>
                <th>6</th>
                <th className="text-center">7</th>
              </tr>
              <tr className="ledger-head-row">
                <th className="text-center">SN</th>
                <th>Call Date</th>
                <th>Tender Unique ID &amp; Month</th>
                <th>Firm &amp; Department</th>
                <th>Calling Person / Menu</th>
                <th>Kya Baat Hui (Remark)</th>
                <th>Added By</th>
                <th className="text-center">Action</th>
              </tr>
            </thead>
            <tbody>
              <tr className="ledger-total-row">
                <td className="text-center">TOTAL</td>
                <td colSpan={7}>
                  {remarkRows.length} Calling Remark(s) across {bills.length} visible bill(s)
                </td>
              </tr>
              {remarkRows.length === 0 ? (
                <tr>
                  <td colSpan={8} className="p-5 text-center text-xs text-slate-500">
                    Abhi tak koi calling remark add nahi hua hai. Upar table me kisi bhi tender ke{" "}
                    <strong>+ Add Remark</strong> button par click karke baat-cheet ki detail save karein.
                  </td>
                </tr>
              ) : (
                remarkRows.map((row, idx) => (
                  <tr key={`${row.bill.id}_${row.id}`}>
                    <td className="text-center font-semibold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="whitespace-nowrap font-medium text-slate-800">
                      {formatDate(row.date)}
                    </td>
                    <td className="whitespace-nowrap">
                      <div className="font-mono font-bold text-[#0b6e4f]">
                        {row.tenderUniqueId}
                      </div>
                      <div className="text-[10.5px] text-slate-600">
                        {row.monthLabel}
                        {row.billNumber && row.billNumber !== "-"
                          ? ` • Bill #${row.billNumber}`
                          : ""}
                      </div>
                    </td>
                    <td>
                      <div className="font-semibold text-slate-900">
                        {row.departmentName}
                      </div>
                      <div className="text-[10.5px] text-slate-500">
                        {row.firmName} • {row.location}
                      </div>
                    </td>
                    <td className="whitespace-nowrap">
                      <span className="inline-flex px-2 py-0.5 rounded bg-purple-50 text-purple-900 border border-purple-200 text-[11px] font-bold">
                        {row.personName || "-"}
                      </span>
                      {row.stageLabel && (
                        <div className="text-[10px] text-slate-500 mt-0.5">
                          {row.stageLabel}
                        </div>
                      )}
                    </td>
                    <td className="min-w-[230px] font-medium text-slate-900 whitespace-pre-wrap">
                      {row.remark}
                    </td>
                    <td className="whitespace-nowrap text-[11px] text-slate-600">
                      {row.createdByName || "-"}
                    </td>
                    <td className="text-center whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onOpenRemarkModal(row.bill)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-50 hover:bg-emerald-100 text-[#065f46] border border-emerald-200 text-[10.5px] font-bold cursor-pointer"
                          title="Add another call remark"
                        >
                          <Plus className="h-3 w-3" />
                          <span>Add</span>
                        </button>
                        <button
                          type="button"
                          disabled={deletingKey === row.id}
                          onClick={() => handleDeleteRow(row)}
                          className="inline-flex p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer disabled:opacity-40"
                          title="Delete Remark"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
