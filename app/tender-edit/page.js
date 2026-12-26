"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Search, Pencil, Eye, FileSpreadsheet, ShieldCheck } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { AdminTenderEditModal } from "@/components/forms/AdminTenderEditModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useMasters } from "@/hooks/useMasters";
import { TENDER_STATUS_LABELS, USER_ROLES } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  getEffectiveTenderStatus,
} from "@/services/tenderService";
import { recordMatchesPartner } from "@/services/partnerService";
import { formatCurrency, formatDate } from "@/utils/formatters";

export default function AdminTenderEditPage() {
  const { userProfile, isAdmin } = useAuth();
  const hubContext = useHubContext();
  const { firms, partners, departments, workTypes } = useMasters({
    activeOnly: false,
  });

  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");
  const [firmFilter, setFirmFilter] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("");
  const [page, setPage] = useState(1);
  const [editingTender, setEditingTender] = useState(null);
  const [pageSize, setPageSize] = useState(15);

  useEffect(() => {
    if (!userProfile || !isAdmin) return;
    const unsub = subscribeToTenders((list) => {
      setTenders(list);
      setLoading(false);
    });
    return () => unsub();
  }, [userProfile, isAdmin]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return tenders.filter((t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      const effectiveStatus = getEffectiveTenderStatus(t);
      if (stageFilter !== "ALL" && effectiveStatus !== stageFilter) return false;
      if (firmFilter && t.firmId !== firmFilter) return false;
      if (partnerFilter && !recordMatchesPartner(t, partnerFilter)) return false;
      if (!q) return true;
      return (
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.partnerName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q) ||
        (t.workTypeName || "").toLowerCase().includes(q) ||
        (t.location || "").toLowerCase().includes(q)
      );
    });
  }, [tenders, hubContext, stageFilter, firmFilter, partnerFilter, search]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN]}>
      <div className="space-y-4">
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold text-[#063b2b]">
            <ShieldCheck className="h-4 w-4 text-[#0b6e4f] shrink-0" />
            <span>
              Admin-Only Tender Editor — Yahan se aap kisi bhi stage ke tender me Add Form aur Tender Run Form ke sabhi fields edit kar sakte hain.
            </span>
          </div>
          <span className="inline-flex items-center gap-2">
            <PageSizeSelect
              value={pageSize}
              onChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              label="Show:"
              suffix=""
            />
            <span className="px-2.5 py-0.5 rounded-full text-[11px] font-bold bg-white border border-emerald-300 text-[#065f46]">
              Total: {filtered.length} Tender(s)
            </span>
          </span>
        </div>

        {/* Search & Filters */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Unique ID, Tender No, Dept, Loc..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>

          <select
            value={stageFilter}
            onChange={(e) => {
              setStageFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="ALL">All Stages</option>
            {Object.entries(TENDER_STATUS_LABELS).map(([k, label]) => (
              <option key={k} value={k}>
                {label}
              </option>
            ))}
          </select>

          <select
            value={firmFilter}
            onChange={(e) => {
              setFirmFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">All Firms</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.firmName}
              </option>
            ))}
          </select>

          <select
            value={partnerFilter}
            onChange={(e) => {
              setPartnerFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">All Partners</option>
            {partners.map((p) => (
              <option key={p.id} value={p.id}>
                {p.partnerName}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading all tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={FileSpreadsheet}
            title="No tenders found"
            description="Try adjusting your search or stage filters."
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
                    <th>9</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Stage</th>
                    <th>Firm &amp; Partner</th>
                    <th>Dept, Work &amp; Location</th>
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">EMD / SD</th>
                    <th>Start, End &amp; Hold</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={5}>{filtered.length} Tender(s)</td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0)
                      )}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(
                        filtered.reduce(
                          (s, x) =>
                            s +
                            Number(x.emdAmount || 0) +
                            Number(x.securityDepositAmount || 0),
                          0
                        )
                      )}
                    </td>
                    <td colSpan={2} className="text-center">
                      -
                    </td>
                  </tr>
                  {paginated.map((t, idx) => (
                    <tr
                      key={t.id}
                      className={
                        Boolean(t?.parentTenderId) ||
                        Number(t?.billSplitIndex || 0) > 1
                          ? "ledger-row-split-yellow"
                          : undefined
                      }
                    >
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
                      <td className="whitespace-nowrap">
                        <StatusBadge
                          status={getEffectiveTenderStatus(t)}
                          type="tender"
                        />
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">{t.firmName}</div>
                        <div className="text-[11px] text-slate-500">
                          {t.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {t.departmentName}
                        </div>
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
                        <div className="text-xs text-slate-800">
                          EMD: {formatCurrency(t.emdAmount || 0)}
                        </div>
                        {Number(t.securityDepositAmount || 0) > 0 && (
                          <div className="text-[11px] text-indigo-700 font-semibold">
                            SD: {formatCurrency(t.securityDepositAmount)}
                          </div>
                        )}
                      </td>
                      <td className="whitespace-nowrap text-[11px]">
                        <div>START: {formatDate(t.tenderStartDate)}</div>
                        <div>Tender End Date: {formatDate(t.tenderEndDate)}</div>
                        {t.holdEndDate && (
                          <div className="text-amber-700 font-semibold">
                            HOLD: {formatDate(t.holdEndDate)} ({t.holdDays}d)
                          </div>
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setEditingTender(t)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-[11px] font-semibold rounded-md shadow-2xs transition-colors"
                            title="Admin Edit Tender"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                            <span>Edit</span>
                          </button>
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
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      <AdminTenderEditModal
        isOpen={Boolean(editingTender)}
        tender={editingTender}
        firms={firms}
        partners={partners}
        departments={departments}
        workTypes={workTypes}
        onClose={() => setEditingTender(null)}
      />
    </DashboardShell>
  );
}
