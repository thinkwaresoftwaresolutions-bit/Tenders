"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Clock,
  Search,
  Eye,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import {
  TENDER_STATUS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import {
  subscribeToBillingRecords,
  isBillRecordOverdue,
} from "@/services/billingService";
import {
  formatCurrency,
  formatDate,
  getDaysRemaining,
  getTodayISO,
} from "@/utils/formatters";

export default function OverdueTendersPage() {
  const { userProfile } = useAuth();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [bills, setBills] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [reportItem, setReportItem] = useState(null);
  const pageSize = 10;

  useEffect(() => {
    if (!userProfile) return;
    let tendersLoaded = false;
    let billsLoaded = false;

    const unsubT = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      tendersLoaded = true;
      if (billsLoaded) setLoading(false);
    });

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
      billsLoaded = true;
      if (tendersLoaded) setLoading(false);
    });

    return () => {
      unsubT();
      unsubB();
    };
  }, [userProfile]);

  const overdueEntries = useMemo(() => {
    const today = getTodayISO();
    const tenderById = new Map();
    tenders.forEach((t) => tenderById.set(t.id, t));

    const billedTenderIds = new Set();
    const entries = [];

    bills.forEach((b) => {
      billedTenderIds.add(b.tenderId);
      const t = tenderById.get(b.tenderId);
      const endDate = t?.tenderEndDate || b.tenderEndDate || "";
      const startDate = t?.tenderStartDate || b.tenderStartDate || "";
      const isOverdueBill = isBillRecordOverdue(b, endDate, today);

      if (isOverdueBill) {
        const daysDiff = getDaysRemaining(endDate);
        entries.push({
          rowKey: `bill_${b.id}`,
          sourceType: "BILL",
          bill: b,
          tender: t || null,
          tenderId: b.tenderId,
          uniqueId: b.tenderUniqueId,
          tenderNumber: b.tenderNumber,
          firmName: b.firmName,
          partnerName: b.partnerName || t?.partnerName || "",
          departmentName: b.departmentName,
          location: t?.location || "",
          amount: Number(b.billAmount || b.tenderValue || 0),
          startDate,
          endDate,
          overdueDays: daysDiff !== null && daysDiff < 0 ? Math.abs(daysDiff) : 0,
          status: b.status,
          statusType: "bill",
        });
      }
    });

    tenders.forEach((t) => {
      const isFinalEnded = t.status === TENDER_STATUS.TENDER_FINAL_END;
      const isOverdueUnbilled =
        t.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
        !billedTenderIds.has(t.id) &&
        t.tenderEndDate &&
        t.tenderEndDate < today;
      if (isFinalEnded || isOverdueUnbilled) {
        const daysDiff = getDaysRemaining(t.tenderEndDate);
        entries.push({
          rowKey: `tender_${t.id}`,
          sourceType: "TENDER",
          bill: null,
          tender: t,
          tenderId: t.id,
          uniqueId: t.uniqueId,
          tenderNumber: t.tenderNumber,
          firmName: t.firmName,
          partnerName: t.partnerName || "",
          departmentName: t.departmentName,
          location: t.location || "",
          amount: Number(t.tenderValue || 0),
          startDate: t.tenderStartDate || "",
          endDate: t.tenderEndDate || "",
          overdueDays: daysDiff !== null && daysDiff < 0 ? Math.abs(daysDiff) : 0,
          status: t.status,
          statusType: "tender",
        });
      }
    });

    return entries.sort((a, b) => (b.overdueDays || 0) - (a.overdueDays || 0));
  }, [bills, tenders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return overdueEntries.filter((item) => {
      const target = item.tender || item.bill;
      if (!matchesHubContext(target, hubContext)) return false;
      return (
        !q ||
        (item.uniqueId || "").toLowerCase().includes(q) ||
        (item.tenderNumber || "").toLowerCase().includes(q) ||
        (item.firmName || "").toLowerCase().includes(q) ||
        (item.departmentName || "").toLowerCase().includes(q)
      );
    });
  }, [overdueEntries, search, hubContext]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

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
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Checking overdue tenders & bills..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Clock}
            title="No 100% End Tenders"
            description="Tenders or bills whose Tender End Date has passed will automatically appear here."
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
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
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Department &amp; Location</th>
                    <th className="text-right">Amount</th>
                    <th>Start &amp; End Date (Overdue)</th>
                    <th>Stage / Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} 100% End Tender(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.amount || 0), 0))}
                    </td>
                    <td colSpan={3} className="text-center">-</td>
                  </tr>
                  {paginated.map((item, idx) => (
                    <tr key={item.rowKey}>
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link href={`/tenders?id=${item.tenderId}`} className="hover:underline">
                          {item.uniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {item.tenderNumber}
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">{item.firmName}</div>
                        <div className="text-[11px] text-slate-500">
                          {item.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {item.departmentName}
                        </div>
                        {item.location && (
                          <div className="text-[11px] text-slate-500">
                            Loc: {item.location}
                          </div>
                        )}
                      </td>
                      <td className="text-right font-semibold whitespace-nowrap">
                        {formatCurrency(item.amount)}
                      </td>
                      <td className="whitespace-nowrap">
                        <div className="text-[11px] text-slate-600">
                          START: {formatDate(item.startDate)}
                        </div>
                        <div className="text-[11px] font-semibold text-rose-700 mt-0.5">
                          END: {formatDate(item.endDate)}
                        </div>
                        {item.overdueDays > 0 && (
                          <span className="inline-flex mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-800 border border-rose-200">
                            {item.overdueDays} day(s) overdue
                          </span>
                        )}
                      </td>
                      <td>
                        <StatusBadge status={item.status} type={item.statusType} />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <TenderBillReportButton
                            tenderId={item.tenderId}
                            billingMonth={item.bill?.billingMonth || ""}
                            onSelectReport={(sheetId) =>
                              setReportItem({ item, sheetId })
                            }
                          />
                          <Link
                            href={`/tenders?id=${item.tenderId}`}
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

      </div>

      <TenderBillReportModal
        isOpen={Boolean(reportItem)}
        onClose={() => setReportItem(null)}
        tenderId={reportItem?.item?.tenderId}
        initialSheet={reportItem?.sheetId || "A"}
        defaultMonth={reportItem?.item?.bill?.billingMonth || ""}
        tenderInfo={
          reportItem?.item?.tender ||
          (reportItem?.item
            ? {
                uniqueId: reportItem.item.uniqueId,
                tenderNumber: reportItem.item.tenderNumber,
                firmName: reportItem.item.firmName,
                partnerName: reportItem.item.partnerName,
                departmentName: reportItem.item.departmentName,
                tenderValue: reportItem.item.amount,
                tenderEndDate: reportItem.item.endDate,
              }
            : null)
        }
        bills={bills}
      />
    </DashboardShell>
  );
}
