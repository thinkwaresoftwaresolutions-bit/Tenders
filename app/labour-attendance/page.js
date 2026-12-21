"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarCheck,
  FileSpreadsheet,
  Landmark,
  Search,
  Download,
  Save,
  Calendar,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { BILL_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { subscribeToBillingRecords } from "@/services/billingService";
import {
  LABOUR_STAGE,
  getLabourStage,
  subscribeToLabourRecords,
  subscribeToAllLabourAttendance,
  saveTenderMonthlyAttendance,
} from "@/services/labourService";
import { exportRowsToExcel } from "@/utils/excelExport";
import {
  formatCurrency,
  formatMonthLabel,
  getCurrentMonthKey,
  getTodayISO,
} from "@/utils/formatters";

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function LabourAttendanceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const rawTab = searchParams?.get("tab") || "attendance";
  const activeTab = ["attendance", "salary", "neft"].includes(rawTab)
    ? rawTab
    : "attendance";
  const monthParam = searchParams?.get("month") || "";

  const [bills, setBills] = useState([]);
  const [labourRecords, setLabourRecords] = useState([]);
  const [attendanceDocs, setAttendanceDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [tenderFilter, setTenderFilter] = useState("");
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsubB = subscribeToBillingRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setBills(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        const firms = userProfile.assignedFirmIds || [];
        const depts = userProfile.assignedDepartmentIds || [];
        if (firms.length === 0 && depts.length === 0) {
          setBills(list);
        } else {
          setBills(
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
    const unsubL = subscribeToLabourRecords((list) => {
      setLabourRecords(list);
    });
    const unsubA = subscribeToAllLabourAttendance((docs) => {
      setAttendanceDocs(docs);
    });
    return () => {
      unsubB();
      unsubL();
      unsubA();
    };
  }, [userProfile]);

  const scopedSentBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.status !== BILL_STATUS.BILL_PENDING &&
          matchesHubContext(b, hubContext)
      ),
    [bills, hubContext]
  );

  const monthOptions = useMemo(() => {
    const counts = new Map();
    scopedSentBills.forEach((b) => {
      if (!b.billingMonth) return;
      counts.set(b.billingMonth, (counts.get(b.billingMonth) || 0) + 1);
    });
    return Array.from(counts.entries())
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([mk, count]) => ({
        value: mk,
        label: formatMonthLabel(mk),
        count,
      }));
  }, [scopedSentBills]);

  const effectiveMonth = useMemo(() => {
    if (monthParam) return monthParam;
    const curr = getCurrentMonthKey();
    if (monthOptions.some((m) => m.value === curr)) return curr;
    return monthOptions[0]?.value || curr;
  }, [monthParam, monthOptions]);

  const monthBills = useMemo(
    () => scopedSentBills.filter((b) => b.billingMonth === effectiveMonth),
    [scopedSentBills, effectiveMonth]
  );

  const monthTenderMap = useMemo(() => {
    const map = {};
    monthBills.forEach((b) => {
      if (b.tenderId) map[b.tenderId] = b;
    });
    return map;
  }, [monthBills]);

  const currentWorkersForMonth = useMemo(() => {
    const q = search.trim().toLowerCase();
    return labourRecords
      .filter((r) => {
        if (getLabourStage(r) === LABOUR_STAGE.LEFT) return false;
        if (!matchesHubContext(r, hubContext)) return false;
        if (!monthTenderMap[r.tenderId]) return false;
        if (tenderFilter && r.tenderId !== tenderFilter) return false;
        if (!q) return true;
        return (
          String(r.serialNumber || "").includes(q) ||
          (r.labourName || "").toLowerCase().includes(q) ||
          (r.fatherName || "").toLowerCase().includes(q) ||
          (r.designation || "").toLowerCase().includes(q) ||
          (r.uanNumber || "").toLowerCase().includes(q) ||
          (r.pfNumber || "").toLowerCase().includes(q) ||
          (r.esicNumber || "").toLowerCase().includes(q) ||
          (r.bankAccountNo || "").toLowerCase().includes(q) ||
          (r.ifscCode || "").toLowerCase().includes(q) ||
          (r.tenderUniqueId || "").toLowerCase().includes(q) ||
          (r.departmentName || "").toLowerCase().includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const tCmp = String(a.tenderUniqueId || "").localeCompare(
          String(b.tenderUniqueId || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
        if (tCmp !== 0) return tCmp;
        return Number(a.serialNumber || 0) - Number(b.serialNumber || 0);
      });
  }, [labourRecords, hubContext, monthTenderMap, tenderFilter, search]);

  const savedByMonthTender = useMemo(() => {
    const map = {};
    attendanceDocs.forEach((doc) => {
      if (doc.monthKey && doc.tenderId) {
        if (!map[doc.monthKey]) map[doc.monthKey] = {};
        map[doc.monthKey][doc.tenderId] = doc.entries || {};
      }
    });
    return map;
  }, [attendanceDocs]);

  const savedByTenderId = useMemo(
    () => savedByMonthTender[effectiveMonth] || {},
    [savedByMonthTender, effectiveMonth]
  );

  const allMonthKeys = useMemo(() => {
    const set = new Set();
    Object.keys(savedByMonthTender).forEach((mk) => set.add(mk));
    Object.keys(drafts).forEach((k) => {
      const mk = k.split(":")[0];
      if (mk) set.add(mk);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [savedByMonthTender, drafts]);

  const getEntryForMonth = (worker, monthKey) => {
    const key = `${monthKey}:${worker.id}`;
    if (drafts[key]) return drafts[key];
    return (
      savedByMonthTender[monthKey]?.[worker.tenderId]?.[worker.id] || {
        salaryAtt: "",
        pfAtt: "",
        ratePerDay: "",
        paid: "",
        narration: "",
      }
    );
  };

  const getEntry = (worker) => getEntryForMonth(worker, effectiveMonth);

  const updateEntry = (worker, field, value) => {
    const key = `${effectiveMonth}:${worker.id}`;
    const curr = getEntry(worker);
    const next = {
      ...curr,
      [field]: value,
    };
    if (field === "paid") {
      const paidNum = toNum(value);
      if (paidNum > 0 && !curr.paymentDate) {
        next.paymentDate = getTodayISO();
      } else if (String(value || "").trim() === "" || paidNum <= 0) {
        delete next.paymentDate;
      }
    }
    if (field === "advLastMonth") {
      const advNum = toNum(value);
      if (advNum > 0 && !curr.prevAdvDate) {
        next.prevAdvDate = getTodayISO();
      } else if (String(value || "").trim() === "" || advNum <= 0) {
        delete next.prevAdvDate;
      }
    }
    setDrafts((prev) => ({
      ...prev,
      [key]: next,
    }));
  };

  const computeSalaryForMonth = (worker, monthKey, visited = new Set()) => {
    if (!monthKey || visited.has(monthKey)) {
      return {
        ent: {},
        carriedDueLast: 0,
        carriedAdvLast: 0,
        dueLastMonth: 0,
        advLastMonth: 0,
        salaryAtt: 0,
        pfAtt: 0,
        rate: 0,
        thisMonthSalary: 0,
        grossSalary: 0,
        paid: 0,
        dueThisMonth: 0,
        advThisMonth: 0,
        neftAmount: 0,
      };
    }
    visited.add(monthKey);

    let carriedDueLast = 0;
    let carriedAdvLast = 0;
    const prevMonths = allMonthKeys.filter((mk) => {
      if (mk >= monthKey) return false;
      const draftKey = `${mk}:${worker.id}`;
      return Boolean(
        drafts[draftKey] ||
          savedByMonthTender[mk]?.[worker.tenderId]?.[worker.id]
      );
    });
    if (prevMonths.length > 0) {
      const prevCalc = computeSalaryForMonth(
        worker,
        prevMonths[prevMonths.length - 1],
        visited
      );
      carriedDueLast = prevCalc.dueThisMonth;
      carriedAdvLast = prevCalc.advThisMonth;
    }

    const ent = getEntryForMonth(worker, monthKey);
    const hasDueLast =
      ent.dueLastMonth !== undefined &&
      ent.dueLastMonth !== null &&
      String(ent.dueLastMonth).trim() !== "";
    const hasAdvLast =
      ent.advLastMonth !== undefined &&
      ent.advLastMonth !== null &&
      String(ent.advLastMonth).trim() !== "";

    const dueLastMonth =
      ent.dueLastMonth === undefined
        ? carriedDueLast
        : hasDueLast
        ? toNum(ent.dueLastMonth)
        : 0;
    const advLastMonth =
      ent.advLastMonth === undefined
        ? carriedAdvLast
        : hasAdvLast
        ? toNum(ent.advLastMonth)
        : 0;

    const salaryAtt = toNum(ent.salaryAtt);
    const pfAtt = toNum(ent.pfAtt);
    const hasCustomRate =
      ent.ratePerDay !== undefined &&
      ent.ratePerDay !== null &&
      String(ent.ratePerDay).trim() !== "";
    const baseSalary = toNum(worker.monthlyWages);
    const isPerDay = worker.salaryType === "PER_DAY";
    const rate = hasCustomRate
      ? toNum(ent.ratePerDay)
      : isPerDay
      ? baseSalary
      : 0;
    const thisMonthSalary =
      hasCustomRate || isPerDay ? salaryAtt * rate : baseSalary;
    const grossSalary = thisMonthSalary + dueLastMonth - advLastMonth;

    const hasPaid =
      ent.paid !== undefined &&
      ent.paid !== null &&
      String(ent.paid).trim() !== "";
    const paid = hasPaid ? toNum(ent.paid) : 0;
    const balance = grossSalary - paid;
    const dueThisMonth = balance > 0 ? balance : 0;
    const advThisMonth = balance < 0 ? Math.abs(balance) : 0;
    const neftAmount = hasPaid ? Math.max(0, paid) : Math.max(0, grossSalary);

    return {
      ent,
      carriedDueLast,
      carriedAdvLast,
      dueLastMonth,
      advLastMonth,
      salaryAtt,
      pfAtt,
      rate,
      thisMonthSalary,
      grossSalary,
      paid,
      dueThisMonth,
      advThisMonth,
      neftAmount,
    };
  };

  const computeSalaryRow = (worker) =>
    computeSalaryForMonth(worker, effectiveMonth);

  const salaryTotals = currentWorkersForMonth.reduce(
    (acc, w) => {
      const c = computeSalaryForMonth(w, effectiveMonth);
      acc.dueLast += c.dueLastMonth;
      acc.advLast += c.advLastMonth;
      acc.thisMonth += c.thisMonthSalary;
      acc.gross += c.grossSalary;
      acc.paid += c.paid;
      acc.dueThis += c.dueThisMonth;
      acc.advThis += c.advThisMonth;
      acc.neft += c.neftAmount;
      return acc;
    },
    {
      dueLast: 0,
      advLast: 0,
      thisMonth: 0,
      gross: 0,
      paid: 0,
      dueThis: 0,
      advThis: 0,
      neft: 0,
    }
  );

  const handleSaveAll = async () => {
    if (currentWorkersForMonth.length === 0) return;
    setSaving(true);
    try {
      const groupedByTender = {};
      currentWorkersForMonth.forEach((w) => {
        if (!w.tenderId) return;
        if (!groupedByTender[w.tenderId]) {
          groupedByTender[w.tenderId] = {
            ...(savedByTenderId[w.tenderId] || {}),
          };
        }
        groupedByTender[w.tenderId][w.id] = getEntry(w);
      });

      for (const [tId, entries] of Object.entries(groupedByTender)) {
        await saveTenderMonthlyAttendance(
          { tenderId: tId, monthKey: effectiveMonth, entries },
          userProfile
        );
      }
      toast.success(
        `${
          activeTab === "salary"
            ? "Salary Sheet"
            : activeTab === "neft"
            ? "Salary NEFT Sheet"
            : "Labour Attendence"
        } saved for ${formatMonthLabel(effectiveMonth)}!`
      );
    } catch (err) {
      toast.error(err?.message || "Failed to save data.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (currentWorkersForMonth.length === 0) {
      toast.error("No labour data to export.");
      return;
    }

    if (activeTab === "salary") {
      const rows = currentWorkersForMonth.map((w, idx) => {
        const calc = computeSalaryRow(w);
        return {
          "S.NO": w.serialNumber || idx + 1,
          "TENDER ID": w.tenderUniqueId || "-",
          "DEPARTMENT": w.departmentName || "-",
          "MONTH": formatMonthLabel(effectiveMonth),
          "UAN": w.uanNumber || "-",
          "PF NO.": w.pfNumber || "-",
          "ESIC": w.esicNumber || "-",
          "NAME": w.labourName || "-",
          "FATHER NAME": w.fatherName || "-",
          "POST": w.designation || "-",
          "DUE LAST MONTH": calc.dueLastMonth,
          "ADV LAST MONTH": calc.advLastMonth,
          "SALARY ATT.": calc.salaryAtt,
          "RATE / DAY": calc.rate,
          "THIS MONTH SALARY": calc.thisMonthSalary,
          "GROSS SALARY": calc.grossSalary,
          "PAID": calc.paid,
          "DUE THIS MONTH": calc.dueThisMonth,
          "ADV THIS MONTH": calc.advThisMonth,
        };
      });
      exportRowsToExcel(
        rows,
        `salary-sheet-${effectiveMonth}.xlsx`,
        "Salary Sheet"
      );
      toast.success(`Exported ${rows.length} Salary Sheet row(s).`);
      return;
    }

    if (activeTab === "neft") {
      const rows = currentWorkersForMonth.map((w, idx) => {
        const calc = computeSalaryRow(w);
        return {
          "S.NO": w.serialNumber || idx + 1,
          "TENDER ID": w.tenderUniqueId || "-",
          "DEPARTMENT": w.departmentName || "-",
          "MONTH": formatMonthLabel(effectiveMonth),
          "BENEFICIARY NAME": w.labourName || "-",
          "ACCOUNT NO.": w.bankAccountNo || "-",
          "IFSC CODE": w.ifscCode || "-",
          "NET SALARY AMOUNT": calc.neftAmount,
          "NARRATION":
            calc.ent.narration ||
            `Salary ${formatMonthLabel(effectiveMonth)}`,
        };
      });
      exportRowsToExcel(
        rows,
        `salary-neft-sheet-${effectiveMonth}.xlsx`,
        "Salary NEFT Sheet"
      );
      toast.success(`Exported ${rows.length} Salary NEFT Sheet row(s).`);
      return;
    }

    const rows = currentWorkersForMonth.map((w, idx) => {
      const ent = getEntry(w);
      return {
        "S.NO": w.serialNumber || idx + 1,
        "TENDER ID": w.tenderUniqueId || "-",
        "DEPARTMENT": w.departmentName || "-",
        "MONTH": formatMonthLabel(effectiveMonth),
        "UAN": w.uanNumber || "-",
        "PF NO.": w.pfNumber || "-",
        "ESIC": w.esicNumber || "-",
        "NAME": w.labourName || "-",
        "FATHER NAME": w.fatherName || "-",
        "POST": w.designation || "-",
        "AS PER SALARY ATT.": ent.salaryAtt || 0,
        "AS PER PF ATT.": ent.pfAtt || 0,
      };
    });
    exportRowsToExcel(
      rows,
      `labour-attendence-${effectiveMonth}.xlsx`,
      "Labour Attendence"
    );
    toast.success(`Exported ${rows.length} attendence row(s).`);
  };

  const tabMenus = [
    {
      key: "attendance",
      label: "1. Labour Attendence",
      icon: CalendarCheck,
      activeClass: "bg-[#063b2b] text-white border-[#063b2b]",
      inactiveClass:
        "bg-emerald-50 text-[#063b2b] border-emerald-200 hover:bg-emerald-100",
    },
    {
      key: "salary",
      label: "2. Salary Sheet",
      icon: FileSpreadsheet,
      activeClass: "bg-indigo-700 text-white border-indigo-800",
      inactiveClass:
        "bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100",
    },
    {
      key: "neft",
      label: "3. Salary NEFT Sheet",
      icon: Landmark,
      activeClass: "bg-amber-600 text-white border-amber-700",
      inactiveClass:
        "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100",
    },
  ];

  const switchTab = (tabKey) => {
    const mQuery = effectiveMonth ? `&month=${effectiveMonth}` : "";
    router.push(`/labour-attendance?tab=${tabKey}${mQuery}`);
  };

  const switchMonth = (mk) => {
    setTenderFilter("");
    router.push(`/labour-attendance?tab=${activeTab}&month=${mk}`);
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Top Controls: 3 Menu Pills + Month Selector + Save/Export */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {tabMenus.map((m) => {
                const Icon = m.icon;
                const isActive = activeTab === m.key;
                return (
                  <button
                    key={m.key}
                    type="button"
                    onClick={() => switchTab(m.key)}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      isActive ? m.activeClass : m.inactiveClass
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{m.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleExportExcel}
                disabled={currentWorkersForMonth.length === 0}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1b5e20] hover:bg-[#144718] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
              >
                <Download className="h-3.5 w-3.5" />
                <span>Export Excel ({currentWorkersForMonth.length})</span>
              </button>
              <button
                type="button"
                disabled={saving || currentWorkersForMonth.length === 0}
                onClick={handleSaveAll}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg disabled:opacity-50 cursor-pointer"
              >
                <Save className="h-3.5 w-3.5" />
                <span>
                  {saving
                    ? "Saving..."
                    : activeTab === "salary"
                    ? "Save Salary Sheet"
                    : activeTab === "neft"
                    ? "Save NEFT Sheet"
                    : "Save Attendence"}
                </span>
              </button>
            </div>
          </div>

          {/* Month Pills + Search + Tender Filter */}
          <div className="flex flex-wrap items-center gap-2">
            {monthOptions.map((m) => {
              const isActive = effectiveMonth === m.value;
              return (
                <button
                  key={m.value}
                  type="button"
                  onClick={() => switchMonth(m.value)}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    isActive
                      ? "bg-[#0b6e4f] text-white border-[#063b2b]"
                      : "bg-slate-50 text-slate-700 border-slate-300 hover:bg-slate-100"
                  }`}
                >
                  <Calendar className="h-3 w-3" />
                  <span>{m.label}</span>
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                      isActive
                        ? "bg-white text-[#063b2b]"
                        : "bg-slate-700 text-white"
                    }`}
                  >
                    {m.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[220px] max-w-md">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search Name, UAN, PF, ESIC, Account, IFSC, Post, Tender ID..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <select
              value={tenderFilter}
              onChange={(e) => setTenderFilter(e.target.value)}
              className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg bg-white text-slate-800 focus:outline-none focus:border-[#0b6e4f] max-w-[280px]"
            >
              <option value="">
                All {formatMonthLabel(effectiveMonth)} Tenders ({monthBills.length})
              </option>
              {monthBills.map((b) => (
                <option key={b.id} value={b.tenderId}>
                  {b.tenderUniqueId} — {b.departmentName}
                </option>
              ))}
            </select>

            <span className="text-xs text-slate-600 ml-auto">
              Active Labour ({formatMonthLabel(effectiveMonth)}):{" "}
              <strong className="text-[#063b2b]">
                {currentWorkersForMonth.length}
              </strong>
              {activeTab === "salary" && (
                <>
                  {" "}
                  • Gross:{" "}
                  <strong className="text-slate-900">
                    {formatCurrency(salaryTotals.gross)}
                  </strong>{" "}
                  • Paid:{" "}
                  <strong className="text-emerald-700">
                    {formatCurrency(salaryTotals.paid)}
                  </strong>{" "}
                  • Due:{" "}
                  <strong className="text-amber-700">
                    {formatCurrency(salaryTotals.dueThis)}
                  </strong>
                </>
              )}
              {activeTab === "neft" && (
                <>
                  {" "}
                  • NEFT Total:{" "}
                  <strong className="text-emerald-700">
                    {formatCurrency(salaryTotals.neft)}
                  </strong>
                </>
              )}
            </span>
          </div>
        </div>

        {/* Content Tables */}
        {loading ? (
          <LoadingSpinner label="Loading labour attendence & salary data..." />
        ) : currentWorkersForMonth.length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title={`No Current Labour found for ${formatMonthLabel(effectiveMonth)}`}
            description="Pehle '9. LABOUR RECORD' me jaakar tender ke Current Labour Data me workers add karein."
          />
        ) : activeTab === "attendance" ? (
          /* 1. LABOUR ATTENDENCE TABLE */
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">1</th>
                    <th>Tender</th>
                    <th>3</th>
                    <th>4</th>
                    <th>5</th>
                    <th>11</th>
                    <th>12</th>
                    <th>13</th>
                    <th>14</th>
                    <th>15</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">S.NO</th>
                    <th>Tender ID &amp; Dept</th>
                    <th>UAN</th>
                    <th>PF NO.</th>
                    <th>ESIC</th>
                    <th>NAME</th>
                    <th>FATHER NAME</th>
                    <th>POST</th>
                    <th>AS PER SALARY ATT.</th>
                    <th>AS PER PF ATT.</th>
                  </tr>
                </thead>
                <tbody>
                  {currentWorkersForMonth.map((w, idx) => {
                    const ent = getEntry(w);
                    return (
                      <tr key={w.id}>
                        <td className="text-center font-bold text-slate-600">
                          {w.serialNumber || idx + 1}
                        </td>
                        <td className="whitespace-nowrap">
                          <Link
                            href={`/labour-records/work?tenderId=${w.tenderId}&month=${effectiveMonth}&tab=current`}
                            className="font-mono font-bold text-[#0b6e4f] hover:underline"
                          >
                            {w.tenderUniqueId || "-"}
                          </Link>
                          <div className="text-[11px] text-slate-600 max-w-[180px] truncate">
                            {w.departmentName || "-"}
                          </div>
                        </td>
                        <td className="font-mono text-xs">{w.uanNumber || "-"}</td>
                        <td className="font-mono text-xs">{w.pfNumber || "-"}</td>
                        <td className="font-mono text-xs">{w.esicNumber || "-"}</td>
                        <td className="font-bold text-slate-900 whitespace-nowrap">
                          {w.labourName || "-"}
                        </td>
                        <td className="whitespace-nowrap">
                          {w.fatherName || "-"}
                        </td>
                        <td className="text-xs font-medium text-indigo-800 whitespace-nowrap">
                          {w.designation || "-"}
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max="31"
                            step="0.5"
                            value={ent.salaryAtt ?? ""}
                            onChange={(e) =>
                              updateEntry(w, "salaryAtt", e.target.value)
                            }
                            placeholder="0"
                            className="w-24 px-2 py-1 text-xs font-bold text-right border border-emerald-400 rounded bg-white focus:outline-none focus:border-[#0b6e4f]"
                          />
                        </td>
                        <td>
                          <input
                            type="number"
                            min="0"
                            max="31"
                            step="0.5"
                            value={ent.pfAtt ?? ""}
                            onChange={(e) =>
                              updateEntry(w, "pfAtt", e.target.value)
                            }
                            placeholder="0"
                            className="w-24 px-2 py-1 text-xs font-bold text-right border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0b6e4f]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : activeTab === "salary" ? (
          /* 2. SALARY SHEET TABLE */
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">1</th>
                    <th className="text-center">2</th>
                    <th className="text-center">3</th>
                    <th className="text-center">4</th>
                    <th className="text-center">5</th>
                    <th className="text-center">6</th>
                    <th className="text-center">7</th>
                    <th className="text-center">8</th>
                    <th className="text-center">9</th>
                    <th className="text-center">10</th>
                    <th className="text-center">11</th>
                    <th className="text-center">12</th>
                    <th className="text-center">13</th>
                    <th className="text-center">14</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">S.NO</th>
                    <th>Tender ID &amp; Dept</th>
                    <th>UAN / PF / ESIC</th>
                    <th>NAME &amp; FATHER</th>
                    <th>POST</th>
                    <th className="text-right">DUE LAST MONTH</th>
                    <th className="text-right">ADV LAST MONTH</th>
                    <th className="text-right">SALARY ATT.</th>
                    <th className="text-right">RATE / DAY (₹)</th>
                    <th className="text-right">THIS MONTH SALARY</th>
                    <th className="text-right">GROSS SALARY</th>
                    <th className="text-right">PAID (₹)</th>
                    <th className="text-right">DUE THIS MONTH</th>
                    <th className="text-right">ADV THIS MONTH</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {currentWorkersForMonth.length} Labour(s) •{" "}
                      {formatMonthLabel(effectiveMonth)}
                    </td>
                    <td className="text-right whitespace-nowrap text-amber-800">
                      {formatCurrency(salaryTotals.dueLast)}
                    </td>
                    <td className="text-right whitespace-nowrap text-rose-700">
                      {formatCurrency(salaryTotals.advLast)}
                    </td>
                    <td>-</td>
                    <td>-</td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(salaryTotals.thisMonth)}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(salaryTotals.gross)}
                    </td>
                    <td className="text-right whitespace-nowrap text-[#065f46]">
                      {formatCurrency(salaryTotals.paid)}
                    </td>
                    <td className="text-right whitespace-nowrap text-amber-800">
                      {formatCurrency(salaryTotals.dueThis)}
                    </td>
                    <td className="text-right whitespace-nowrap text-indigo-700">
                      {formatCurrency(salaryTotals.advThis)}
                    </td>
                  </tr>
                  {currentWorkersForMonth.map((w, idx) => {
                    const calc = computeSalaryRow(w);
                    const dueLastVal =
                      calc.ent.dueLastMonth !== undefined
                        ? calc.ent.dueLastMonth
                        : calc.carriedDueLast > 0
                        ? String(calc.carriedDueLast)
                        : "";
                    const advLastVal =
                      calc.ent.advLastMonth !== undefined
                        ? calc.ent.advLastMonth
                        : calc.carriedAdvLast > 0
                        ? String(calc.carriedAdvLast)
                        : "";
                    return (
                      <tr key={w.id}>
                        <td className="text-center font-bold text-slate-600">
                          {w.serialNumber || idx + 1}
                        </td>
                        <td className="whitespace-nowrap">
                          <Link
                            href={`/labour-records/work?tenderId=${w.tenderId}&month=${effectiveMonth}&tab=current`}
                            className="font-mono font-bold text-[#0b6e4f] hover:underline"
                          >
                            {w.tenderUniqueId || "-"}
                          </Link>
                          <div className="text-[11px] text-slate-600 max-w-[160px] truncate">
                            {w.departmentName || "-"}
                          </div>
                        </td>
                        <td className="text-[11px] font-mono whitespace-nowrap">
                          <div>UAN: {w.uanNumber || "-"}</div>
                          <div>PF: {w.pfNumber || "-"}</div>
                          <div>ESIC: {w.esicNumber || "-"}</div>
                        </td>
                        <td className="whitespace-nowrap">
                          <div className="font-bold text-slate-900">
                            {w.labourName || "-"}
                          </div>
                          {w.fatherName && (
                            <div className="text-[11px] text-slate-500">
                              S/O: {w.fatherName}
                            </div>
                          )}
                        </td>
                        <td className="text-xs font-medium text-indigo-800 whitespace-nowrap">
                          {w.designation || "-"}
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={dueLastVal}
                            onChange={(e) =>
                              updateEntry(w, "dueLastMonth", e.target.value)
                            }
                            placeholder="0"
                            className="w-20 px-2 py-1 text-xs font-semibold text-right border border-amber-300 rounded bg-white focus:outline-none focus:border-amber-600"
                          />
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={advLastVal}
                            onChange={(e) =>
                              updateEntry(w, "advLastMonth", e.target.value)
                            }
                            placeholder="0"
                            className="w-20 px-2 py-1 text-xs font-semibold text-right border border-rose-300 rounded bg-white focus:outline-none focus:border-rose-600"
                          />
                          {toNum(advLastVal) > 0 && (
                            <input
                              type="date"
                              value={calc.ent.prevAdvDate || ""}
                              onChange={(e) =>
                                updateEntry(w, "prevAdvDate", e.target.value)
                              }
                              title="Prev Adv Date"
                              className="mt-1 block ml-auto w-28 px-1.5 py-0.5 text-[10px] border border-rose-200 rounded bg-rose-50/40 text-slate-700 focus:outline-none focus:border-rose-500"
                            />
                          )}
                        </td>
                        <td className="text-right font-bold text-slate-900 whitespace-nowrap">
                          {calc.salaryAtt}
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={calc.ent.ratePerDay ?? ""}
                            onChange={(e) =>
                              updateEntry(w, "ratePerDay", e.target.value)
                            }
                            placeholder={
                              w.salaryType === "PER_DAY" &&
                              Number(w.monthlyWages || 0) > 0
                                ? String(w.monthlyWages)
                                : "0"
                            }
                            className="w-20 px-2 py-1 text-xs font-bold text-right border border-emerald-400 rounded bg-white focus:outline-none focus:border-[#0b6e4f]"
                          />
                        </td>
                        <td className="text-right font-semibold whitespace-nowrap">
                          {formatCurrency(calc.thisMonthSalary)}
                        </td>
                        <td
                          className={`text-right font-bold whitespace-nowrap ${
                            calc.grossSalary < 0
                              ? "text-rose-700"
                              : "text-slate-900"
                          }`}
                        >
                          {formatCurrency(calc.grossSalary)}
                        </td>
                        <td className="text-right">
                          <input
                            type="number"
                            min="0"
                            step="any"
                            value={calc.ent.paid ?? ""}
                            onChange={(e) =>
                              updateEntry(w, "paid", e.target.value)
                            }
                            placeholder="0"
                            className="w-24 px-2 py-1 text-xs font-bold text-right border border-emerald-500 rounded bg-white focus:outline-none focus:border-[#0b6e4f]"
                          />
                        </td>
                        <td className="text-right font-bold text-amber-800 whitespace-nowrap">
                          {formatCurrency(calc.dueThisMonth)}
                        </td>
                        <td className="text-right font-bold text-indigo-700 whitespace-nowrap">
                          {formatCurrency(calc.advThisMonth)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        ) : (
          /* 3. SALARY NEFT SHEET TABLE */
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">1</th>
                    <th>Tender</th>
                    <th>11</th>
                    <th>10</th>
                    <th>9</th>
                    <th className="text-right">Net Payable</th>
                    <th>Narration</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">S.NO</th>
                    <th>Tender ID &amp; Dept</th>
                    <th>BENEFICIARY NAME</th>
                    <th>ACCOUNT NO.</th>
                    <th>IFSC CODE</th>
                    <th className="text-right">NEFT AMOUNT (₹)</th>
                    <th>NARRATION / REMARKS</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {currentWorkersForMonth.length} NEFT Transfer(s) •{" "}
                      {formatMonthLabel(effectiveMonth)}
                    </td>
                    <td className="text-right whitespace-nowrap text-[#065f46]">
                      {formatCurrency(salaryTotals.neft)}
                    </td>
                    <td>-</td>
                  </tr>
                  {currentWorkersForMonth.map((w, idx) => {
                    const calc = computeSalaryRow(w);
                    return (
                      <tr key={w.id}>
                        <td className="text-center font-bold text-slate-600">
                          {w.serialNumber || idx + 1}
                        </td>
                        <td className="whitespace-nowrap">
                          <Link
                            href={`/labour-records/work?tenderId=${w.tenderId}&month=${effectiveMonth}&tab=current`}
                            className="font-mono font-bold text-[#0b6e4f] hover:underline"
                          >
                            {w.tenderUniqueId || "-"}
                          </Link>
                          <div className="text-[11px] text-slate-600 max-w-[180px] truncate">
                            {w.departmentName || "-"}
                          </div>
                        </td>
                        <td className="font-bold text-slate-900 whitespace-nowrap">
                          {w.labourName || "-"}
                        </td>
                        <td className="font-mono font-semibold text-slate-900 whitespace-nowrap">
                          {w.bankAccountNo || (
                            <span className="text-amber-700 text-[11px]">
                              Account Pending
                            </span>
                          )}
                        </td>
                        <td className="font-mono font-semibold text-slate-800 whitespace-nowrap">
                          {w.ifscCode || (
                            <span className="text-amber-700 text-[11px]">
                              IFSC Pending
                            </span>
                          )}
                        </td>
                        <td className="text-right font-bold text-[#065f46] whitespace-nowrap">
                          {formatCurrency(calc.neftAmount)}
                        </td>
                        <td>
                          <input
                            type="text"
                            value={calc.ent.narration ?? ""}
                            onChange={(e) =>
                              updateEntry(w, "narration", e.target.value)
                            }
                            placeholder={`Salary ${formatMonthLabel(effectiveMonth)}`}
                            className="w-full min-w-[170px] px-2 py-1 text-xs border border-slate-300 rounded bg-white focus:outline-none focus:border-[#0b6e4f]"
                          />
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}

export default function LabourAttendancePage() {
  return (
    <Suspense
      fallback={<LoadingSpinner label="Loading labour attendence module..." />}
    >
      <LabourAttendanceContent />
    </Suspense>
  );
}
