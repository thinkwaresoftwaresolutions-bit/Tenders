"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import {
  Search,
  Plus,
  Eye,
  Pencil,
  Trash2,
  FilterX,
  FileText,
  ArrowRight,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { TenderFormModal } from "@/components/forms/TenderFormModal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import { TENDER_STATUS, TENDER_STATUS_LABELS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  deleteTender,
  bulkMoveToReady,
} from "@/services/tenderService";
import { recordMatchesPartner } from "@/services/partnerService";
import { formatCurrency, getTodayISO } from "@/utils/formatters";

export default function TenderSearchPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();
  const { firms, partners, departments, workTypes } = useMasters({ activeOnly: true });

  const [allTenders, setAllTenders] = useState([]);
  const [loading, setLoading] = useState(true);

  // Filters
  const [search, setSearch] = useState("");
  const [firmFilter, setFirmFilter] = useState("");
  const [partnerFilter, setPartnerFilter] = useState("");
  const [deptFilter, setDeptFilter] = useState("");
  const [workTypeFilter, setWorkTypeFilter] = useState("");
  const [locationFilter, setLocationFilter] = useState("");
  const [endDateFilter, setEndDateFilter] = useState("");
  const [stageFilter, setStageFilter] = useState("ALL");

  const [page, setPage] = useState(1);
  const [allPage, setAllPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [allPageSize, setAllPageSize] = useState(10);

  // Selection & Modals
  const [selectedIds, setSelectedIds] = useState([]);
  const [formOpen, setFormOpen] = useState(false);
  const [editingTender, setEditingTender] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
  const [reportTender, setReportTender] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setAllTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    });

    return () => unsub();
  }, [userProfile]);

  const tenders = useMemo(
    () => allTenders.filter((t) => t.status === TENDER_STATUS.TENDER_SEARCH),
    [allTenders]
  );

  const filterPredicate = useMemo(() => {
    const q = search.trim().toLowerCase();
    const loc = locationFilter.trim().toLowerCase();
    return (t) => {
      if (!matchesHubContext(t, hubContext)) return false;
      if (
        q &&
        !(t.uniqueId || "").toLowerCase().includes(q) &&
        !(t.tenderNumber || "").toLowerCase().includes(q) &&
        !(t.location || "").toLowerCase().includes(q) &&
        !(t.firmName || "").toLowerCase().includes(q) &&
        !(t.departmentName || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      if (firmFilter && t.firmId !== firmFilter) return false;
      if (partnerFilter && !recordMatchesPartner(t, partnerFilter)) return false;
      if (deptFilter && t.departmentId !== deptFilter) return false;
      if (workTypeFilter && t.workTypeId !== workTypeFilter) return false;
      if (loc && !(t.location || "").toLowerCase().includes(loc)) return false;
      if (endDateFilter && t.tenderEndDate !== endDateFilter) return false;
      return true;
    };
  }, [
    hubContext,
    search,
    firmFilter,
    partnerFilter,
    deptFilter,
    workTypeFilter,
    locationFilter,
    endDateFilter,
  ]);

  const filtered = useMemo(
    () => tenders.filter(filterPredicate),
    [tenders, filterPredicate]
  );

  const allFiltered = useMemo(
    () =>
      allTenders.filter(
        (t) =>
          filterPredicate(t) &&
          (stageFilter === "ALL" || t.status === stageFilter)
      ),
    [allTenders, filterPredicate, stageFilter]
  );

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const effectiveAllPageSize = resolvePageSize(allPageSize, allFiltered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );
  const allPaginated = allFiltered.slice(
    (allPage - 1) * effectiveAllPageSize,
    allPage * effectiveAllPageSize
  );

  const allVisibleSelected =
    paginated.length > 0 && paginated.every((t) => selectedIds.includes(t.id));

  const toggleSelectAll = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(paginated.map((t) => t.id));
      setSelectedIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      const merged = new Set([...selectedIds, ...paginated.map((t) => t.id)]);
      setSelectedIds(Array.from(merged));
    }
  };

  const toggleRow = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const clearFilters = () => {
    setSearch("");
    setFirmFilter("");
    setPartnerFilter("");
    setDeptFilter("");
    setWorkTypeFilter("");
    setLocationFilter("");
    setEndDateFilter("");
    setStageFilter("ALL");
    setPage(1);
    setAllPage(1);
  };

  const handleDirectMoveToReady = async () => {
    const selectedTenders = tenders.filter((t) => selectedIds.includes(t.id));
    if (selectedTenders.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }

    setSubmitting(true);
    try {
      const count = await bulkMoveToReady(
        selectedTenders,
        { readyDate: getTodayISO(), remarks: "" },
        userProfile
      );
      toast.success(`${count} tender(s) moved to Tender Ready.`);
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move tenders.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSubmitting(true);
    try {
      await deleteTender(deleteTarget, userProfile);
      toast.success(`Tender ${deleteTarget.uniqueId} deleted.`);
      setSelectedIds((prev) => prev.filter((id) => id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || "Could not delete tender.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleBulkDelete = async () => {
    const selectedTenders = tenders.filter(
      (t) =>
        selectedIds.includes(t.id) &&
        (isAdmin || t.createdBy === userProfile?.uid)
    );
    if (selectedTenders.length === 0) {
      toast.error("You do not have permission to delete the selected tenders.");
      setBulkDeleteOpen(false);
      return;
    }
    setSubmitting(true);
    try {
      for (const t of selectedTenders) {
        await deleteTender(t, userProfile);
      }
      toast.success(`${selectedTenders.length} tender(s) deleted.`);
      setSelectedIds([]);
      setBulkDeleteOpen(false);
    } catch (err) {
      toast.error(err?.message || "Could not delete selected tenders.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <DashboardShell>
      <div className="space-y-5">
        <div className="flex items-center justify-end gap-2 flex-wrap">
          <button
            type="button"
            onClick={() => {
              setEditingTender(null);
              setFormOpen(true);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Add Tender
          </button>
        </div>

        {/* Filters */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="relative">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Unique ID or Tender No..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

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

            <select
              value={deptFilter}
              onChange={(e) => {
                setDeptFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.departmentName}
                </option>
              ))}
            </select>

            <select
              value={workTypeFilter}
              onChange={(e) => {
                setWorkTypeFilter(e.target.value);
                setPage(1);
              }}
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
            >
              <option value="">All Work Types</option>
              {workTypes.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.name}
                </option>
              ))}
            </select>

            <input
              type="text"
              value={locationFilter}
              onChange={(e) => {
                setLocationFilter(e.target.value);
                setPage(1);
              }}
              placeholder="Filter by Location..."
              className="px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />

            <div className="flex items-center gap-2">
              <span className="text-[11px] text-slate-500 shrink-0">End Date:</span>
              <input
                type="date"
                value={endDateFilter}
                onChange={(e) => {
                  setEndDateFilter(e.target.value);
                  setPage(1);
                }}
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-600 bg-slate-50 hover:bg-slate-100 border border-slate-200 rounded-lg"
            >
              <FilterX className="h-3.5 w-3.5" />
              Reset Filters
            </button>
          </div>
        </div>

        {/* Table */}
        {loading ? (
          <LoadingSpinner label="Loading tenders..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Search}
            title="No tenders in Tender Fight (Bid Award)"
            description="Click 'Add Tender' to register a new tender opportunity."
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
                        checked={allVisibleSelected}
                        onChange={toggleSelectAll}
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th></th>
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-right">EMD</th>
                    <th className="text-right">Tender Value</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td></td>
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} Tender(s) in Search
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.tenderValue || 0), 0))}
                    </td>
                    <td className="text-center">-</td>
                  </tr>
                  {paginated.map((t, idx) => (
                    <tr key={t.id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(t.id)}
                          onChange={() => toggleRow(t.id)}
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
                        <div className="flex items-center gap-1.5">
                          <span>{t.tenderNumber}</span>
                          {t.documentUrl && (
                            <a
                              href={t.documentUrl}
                              target="_blank"
                              rel="noreferrer"
                              title="Open Tender PDF"
                              className="text-[#0b6e4f] hover:text-[#063b2b]"
                            >
                              <FileText className="h-3.5 w-3.5" />
                            </a>
                          )}
                        </div>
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
                          {t.workTypeName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Loc: {t.location}
                        </div>
                      </td>
                      <td className="text-right font-medium text-slate-800 whitespace-nowrap">
                        {formatCurrency(t.emdAmount)}
                      </td>
                      <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                        {formatCurrency(t.tenderValue)}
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
                            title="View Details & Timeline"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingTender(t);
                              setFormOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="Edit Tender"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          {(isAdmin || t.createdBy === userProfile?.uid) && (
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(t)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              title="Delete Tender"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          )}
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
        <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDirectMoveToReady}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
            >
              <span>
                {submitting
                  ? "SENDING..."
                  : `SEND TO TENDER READY FOR ACTION ${
                      selectedIds.length > 0 ? `(${selectedIds.length})` : ""
                    }`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => {
                if (selectedIds.length === 0) {
                  toast.error("Please select at least one tender checkbox to delete.");
                  return;
                }
                setBulkDeleteOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-red-600 hover:bg-red-700 text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors"
            >
              <span>
                SEND TO TENDER DELETE{" "}
                {selectedIds.length > 0 ? `(${selectedIds.length})` : ""}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* All Added Tenders Working Overview Table */}
        <div className="space-y-3 pt-2">
          <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                All Added Tenders (Currently Working Overview)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ab tak add kiye gaye sabhi tenders aur unka current stage yahan dikh raha hai.
              </p>
            </div>
            <div className="flex items-center gap-2.5">
              <span className="inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-[#063b2b] border border-emerald-200 whitespace-nowrap">
                Total: {allFiltered.length} Tender(s)
              </span>
              <select
                value={stageFilter}
                onChange={(e) => {
                  setStageFilter(e.target.value);
                  setAllPage(1);
                }}
                className="px-3 py-1.5 text-xs border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="ALL">All Stages ({allTenders.filter(filterPredicate).length})</option>
                {Object.entries(TENDER_STATUS_LABELS).map(([key, label]) => (
                  <option key={key} value={key}>
                    {label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {!loading && allFiltered.length === 0 ? (
            <EmptyState
              icon={FileText}
              title="No added tenders found"
              description="Abhi tak koi tender add nahi hua hai ya current filter match nahi karta."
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
                      <th>Location, Dept &amp; Work Type</th>
                      <th className="text-right">EMD</th>
                      <th className="text-right">Tender Value</th>
                      <th>Current Stage</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="ledger-total-row">
                      <td>TOTAL</td>
                      <td colSpan={4}>
                        {allFiltered.length} Added Tender(s)
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(
                          allFiltered.reduce((s, x) => s + Number(x.emdAmount || 0), 0)
                        )}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(
                          allFiltered.reduce((s, x) => s + Number(x.tenderValue || 0), 0)
                        )}
                      </td>
                      <td colSpan={2} className="text-center">
                        -
                      </td>
                    </tr>
                    {allPaginated.map((t, idx) => (
                      <tr key={t.id}>
                        <td className="text-slate-500 font-semibold text-center">
                          {allFiltered.length -
                            ((allPage - 1) * effectiveAllPageSize + idx)}
                        </td>
                        <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                          <Link href={`/tenders?id=${t.id}`} className="hover:underline">
                            {t.uniqueId}
                          </Link>
                        </td>
                        <td className="font-medium text-slate-900 whitespace-nowrap">
                          <div className="flex items-center gap-1.5">
                            <span>{t.tenderNumber}</span>
                            {t.documentUrl && (
                              <a
                                href={t.documentUrl}
                                target="_blank"
                                rel="noreferrer"
                                title="Open Tender PDF"
                                className="text-[#0b6e4f] hover:text-[#063b2b]"
                              >
                                <FileText className="h-3.5 w-3.5" />
                              </a>
                            )}
                          </div>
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
                            {t.workTypeName}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Loc: {t.location}
                          </div>
                        </td>
                        <td className="text-right font-medium text-slate-800 whitespace-nowrap">
                          {formatCurrency(t.emdAmount)}
                        </td>
                        <td className="text-right font-semibold text-slate-900 whitespace-nowrap">
                          {formatCurrency(t.tenderValue)}
                        </td>
                        <td>
                          <StatusBadge status={t.status} type="tender" />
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
                              title="View Details & Timeline"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingTender(t);
                                setFormOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="Edit Tender"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            {(isAdmin ||
                              (t.status === TENDER_STATUS.TENDER_SEARCH &&
                                t.createdBy === userProfile?.uid)) && (
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(t)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                                title="Delete Tender"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <Pagination
                currentPage={allPage}
                totalItems={allFiltered.length}
                pageSize={allPageSize}
                onPageChange={setAllPage}
                onPageSizeChange={(nextSize) => {
                  setAllPageSize(nextSize);
                  setAllPage(1);
                }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Add / Edit Modal */}
      <TenderFormModal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        editingTender={editingTender}
        firms={firms}
        partners={partners}
        departments={departments}
        workTypes={workTypes}
      />

      {/* Delete Confirm */}
      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={submitting}
        title="Delete Tender"
        message={`Are you sure you want to delete tender ${deleteTarget?.uniqueId} (${deleteTarget?.tenderNumber})? Linked billing/EMD/rule records for this tender will also be removed.`}
        confirmText="Delete"
      />

      {/* Bulk Delete Confirm */}
      <ConfirmDialog
        isOpen={bulkDeleteOpen}
        onClose={() => setBulkDeleteOpen(false)}
        onConfirm={handleBulkDelete}
        loading={submitting}
        title="Delete Selected Tenders"
        message={`Are you sure you want to delete ${selectedIds.length} selected tender(s) from Tender Fight (Bid Award)?`}
        confirmText="Delete Selected"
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
