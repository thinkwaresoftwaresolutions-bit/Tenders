"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  ShieldCheck,
  Search,
  Send,
  Wallet,
  FileText,
  Plus,
  Eye,
  ArrowRight,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { EMD_STATUS, TENDER_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import {
  subscribeToEmdRecords,
  createEmdRecordForTender,
  markEmdAsSent,
  markEmdAsReceived,
} from "@/services/emdService";
import { subscribeToTenders, filterTendersForUser } from "@/services/tenderService";
import { formatCurrency, formatDate, getTodayISO } from "@/utils/formatters";

function EmdContent() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const hubContext = useHubContext();

  const activeTab = searchParams?.get("tab") === "receive" ? "receive" : "send";

  const [emdRecords, setEmdRecords] = useState([]);
  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedIds, setSelectedIds] = useState([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [addEmdModal, setAddEmdModal] = useState(false);
  const [selectedTenderId, setSelectedTenderId] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsubEmd = subscribeToEmdRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setEmdRecords(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        const firms = userProfile.assignedFirmIds || [];
        const depts = userProfile.assignedDepartmentIds || [];
        if (firms.length === 0 && depts.length === 0) {
          setEmdRecords(list);
        } else {
          setEmdRecords(
            list.filter(
              (e) =>
                e.createdBy === uid ||
                (e.assignedUserIds || []).includes(uid) ||
                firms.includes(e.firmId) ||
                depts.includes(e.departmentId)
            )
          );
        }
      }
      setLoading(false);
    });

    const unsubTenders = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
    });

    return () => {
      unsubEmd();
      unsubTenders();
    };
  }, [userProfile]);

  const trackedTenderIds = useMemo(
    () => new Set(emdRecords.map((e) => e.tenderId)),
    [emdRecords]
  );

  const eligibleNewEmdTenders = useMemo(
    () =>
      tenders.filter(
        (t) =>
          !trackedTenderIds.has(t.id) &&
          Number(t.emdAmount || 0) > 0 &&
          (t.status === TENDER_STATUS.TENDER_RECEIVE_RUN ||
            t.status === TENDER_STATUS.TENDER_NOT_RECEIVE)
      ),
    [tenders, trackedTenderIds]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const locMap = {};
    tenders.forEach((t) => {
      locMap[t.id] = t.location || "";
    });
    return emdRecords.filter((e) => {
      if (!matchesHubContext(e, hubContext)) return false;
      if (activeTab === "send") {
        if (e.status !== EMD_STATUS.EMD_SENT) return false;
      } else {
        if (e.status !== EMD_STATUS.EMD_RECEIVED) return false;
      }
      const loc = (e.location || locMap[e.tenderId] || "").toLowerCase();
      if (
        q &&
        !(e.tenderUniqueId || "").toLowerCase().includes(q) &&
        !(e.tenderNumber || "").toLowerCase().includes(q) &&
        !(e.firmName || "").toLowerCase().includes(q) &&
        !(e.departmentName || "").toLowerCase().includes(q) &&
        !loc.includes(q) &&
        !(e.applicationRefNumber || "").toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [emdRecords, tenders, activeTab, search, hubContext]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const selectedRecords = useMemo(
    () => filtered.filter((e) => selectedIds.includes(e.id)),
    [filtered, selectedIds]
  );

  const switchTab = (tab) => {
    setPage(1);
    setSelectedIds([]);
    router.push(`/emd?tab=${tab}`);
  };

  const handleCreateEmd = async (e) => {
    e.preventDefault();
    const tender = tenders.find((t) => t.id === selectedTenderId);
    if (!tender) {
      toast.error("Please select a tender.");
      return;
    }
    setSubmitting(true);
    try {
      const created = await createEmdRecordForTender(tender, userProfile);
      await markEmdAsSent(
        created,
        {
          applicationDate: getTodayISO(),
          applicationRefNumber: tender.tenderNumber || tender.uniqueId,
          remarks: "Added to EMD Application Send Department",
        },
        null,
        userProfile
      );
      toast.success(`EMD added to Application Send Department for ${tender.uniqueId}.`);
      setAddEmdModal(false);
      setSelectedTenderId("");
    } catch (err) {
      toast.error(err?.message || "Failed to create EMD record.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDirectMoveToReceive = async () => {
    if (selectedRecords.length === 0) {
      toast.error("Please select at least one tender checkbox first.");
      return;
    }
    setSubmitting(true);
    try {
      const today = getTodayISO();
      for (const emd of selectedRecords) {
        await markEmdAsReceived(
          emd,
          {
            receivedDate: today,
            receivedAmount: emd.remainingAmount ?? emd.emdAmount ?? 0,
            paymentRefNumber: emd.paymentRefNumber || "Direct Receive",
            remarks: "",
          },
          null,
          userProfile
        );
      }
      toast.success(
        `${selectedRecords.length} tender(s) moved to EMD Receive.`
      );
      setSelectedIds([]);
    } catch (err) {
      toast.error(err?.message || "Failed to move to EMD Receive.");
    } finally {
      setSubmitting(false);
    }
  };

  const sentCount = emdRecords.filter((e) => e.status === EMD_STATUS.EMD_SENT).length;
  const receivedCount = emdRecords.filter((e) => e.status === EMD_STATUS.EMD_RECEIVED).length;

  return (
    <DashboardShell>
      <div className="space-y-5">
        {eligibleNewEmdTenders.length > 0 && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setAddEmdModal(true)}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs"
            >
              <Plus className="h-4 w-4" />
              Track Tender EMD
            </button>
          </div>
        )}

        {/* Submodule Tabs & Search */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => switchTab("send")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                activeTab === "send"
                  ? "bg-emerald-50 text-[#0b6e4f] border-emerald-200"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Send className="h-3.5 w-3.5" />
              EMD Application Send Department ({sentCount})
            </button>
            <button
              type="button"
              onClick={() => switchTab("receive")}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border transition-colors ${
                activeTab === "receive"
                  ? "bg-emerald-50 text-[#0b6e4f] border-emerald-200"
                  : "bg-white text-slate-600 border-slate-200 hover:bg-slate-50"
              }`}
            >
              <Wallet className="h-3.5 w-3.5" />
              EMD Receive ({receivedCount})
            </button>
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
              placeholder="Search Tender ID, Tender No, Firm, Location, Ref No..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading EMD records..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={ShieldCheck}
            title={
              activeTab === "send"
                ? "No tenders in EMD Application Send Department"
                : "No tenders in EMD Receive"
            }
            description={
              activeTab === "send"
                ? "Select tenders from Tender Fight (Not Award) and click Send to EMD Application Send Dept."
                : "Select tenders in EMD Application Send Department and click Send to EMD Receive."
            }
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    {activeTab === "send" && (
                      <th className="w-10">
                        <input
                          type="checkbox"
                          checked={
                            paginated.length > 0 &&
                            paginated.every((e) => selectedIds.includes(e.id))
                          }
                          onChange={() => {
                            if (paginated.every((e) => selectedIds.includes(e.id))) {
                              setSelectedIds([]);
                            } else {
                              setSelectedIds(paginated.map((e) => e.id));
                            }
                          }}
                          className="rounded border-slate-500 text-[#0b6e4f]"
                        />
                      </th>
                    )}
                    <th>S.No</th>
                    <th>1</th>
                    <th>2</th>
                    <th>3</th>
                    <th>4</th>
                    <th>5</th>
                    {activeTab === "receive" && (
                      <>
                        <th>6</th>
                        <th>7</th>
                        <th>8</th>
                        <th>9</th>
                        <th>10</th>
                        <th>11</th>
                      </>
                    )}
                    {activeTab !== "receive" && (
                      <>
                        <th>6</th>
                        <th>7</th>
                        <th>8</th>
                      </>
                    )}
                  </tr>
                  <tr className="ledger-head-row">
                    {activeTab === "send" && <th></th>}
                    <th>SN</th>
                    <th>Tender Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm / Partner</th>
                    <th>Department</th>
                    <th className="text-right">EMD Amount</th>
                    {activeTab === "receive" && (
                      <>
                        <th>App Date / Ref</th>
                        <th className="text-right">Received Amount</th>
                        <th>Payment Ref / Date</th>
                      </>
                    )}
                    <th>Status</th>
                    <th>Documents</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    {activeTab === "send" && <td></td>}
                    <td>TOTAL</td>
                    <td colSpan={4}>
                      {filtered.length} EMD Record(s)
                    </td>
                    <td className="text-right whitespace-nowrap">
                      {formatCurrency(filtered.reduce((s, x) => s + Number(x.emdAmount || 0), 0))}
                    </td>
                    {activeTab === "receive" ? (
                      <>
                        <td className="text-center">-</td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(filtered.reduce((s, x) => s + Number(x.receivedAmount || 0), 0))}
                        </td>
                        <td colSpan={4} className="text-center">-</td>
                      </>
                    ) : (
                      <td colSpan={3} className="text-center">-</td>
                    )}
                  </tr>
                  {paginated.map((e, idx) => (
                    <tr key={e.id}>
                      {activeTab === "send" && (
                        <td>
                          <input
                            type="checkbox"
                            checked={selectedIds.includes(e.id)}
                            onChange={() =>
                              setSelectedIds((prev) =>
                                prev.includes(e.id)
                                  ? prev.filter((x) => x !== e.id)
                                  : [...prev, e.id]
                              )
                            }
                            className="rounded border-slate-300 text-[#0b6e4f]"
                          />
                        </td>
                      )}
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length - ((page - 1) * effectivePageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link href={`/tenders?id=${e.tenderId}`} className="hover:underline">
                          {e.tenderUniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {e.tenderNumber}
                      </td>
                      <td>
                        <div className="font-medium text-slate-800">{e.firmName}</div>
                        <div className="text-[11px] text-slate-500">
                          {e.partnerName || "Direct"}
                        </div>
                      </td>
                      <td className="text-slate-700">{e.departmentName}</td>
                      <td className="text-right font-semibold text-[#0b6e4f] whitespace-nowrap">
                        {formatCurrency(e.emdAmount)}
                      </td>

                      {activeTab === "receive" && (
                        <>
                          <td className="whitespace-nowrap">
                            <div>{formatDate(e.applicationDate)}</div>
                            <div className="text-[11px] text-slate-500">
                              {e.applicationRefNumber || "-"}
                            </div>
                          </td>
                          <td className="text-right font-semibold text-emerald-700 whitespace-nowrap">
                            {formatCurrency(e.receivedAmount)}
                          </td>
                          <td className="whitespace-nowrap">
                            <div>{e.paymentRefNumber || "-"}</div>
                            <div className="text-[11px] text-slate-500">
                              {formatDate(e.receivedDate)}
                            </div>
                          </td>
                        </>
                      )}

                      <td>
                        <StatusBadge status={e.status} type="emd" />
                      </td>
                      <td>
                        <div className="flex flex-col gap-1">
                          {e.applicationDocUrl && (
                            <a
                              href={e.applicationDocUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-[#0b6e4f] hover:underline"
                            >
                              <FileText className="h-3 w-3" />
                              App Doc
                            </a>
                          )}
                          {e.receiptUrl && (
                            <a
                              href={e.receiptUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] text-emerald-600 hover:underline"
                            >
                              <FileText className="h-3 w-3" />
                              Receipt
                            </a>
                          )}
                          {!e.applicationDocUrl && !e.receiptUrl && (
                            <span className="text-slate-400">-</span>
                          )}
                        </div>
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <Link
                          href={`/tenders?id=${e.tenderId}`}
                          className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                          title="View Tender"
                        >
                          <Eye className="h-4 w-4" />
                        </Link>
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

        {/* Action Card on Send Tab */}
        {activeTab === "send" && (
          <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-xs flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={submitting}
              onClick={handleDirectMoveToReceive}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#2e7d32] hover:bg-[#236127] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
            >
              <span>
                {submitting
                  ? "MOVING..."
                  : `SEND TO EMD RECEIVE ${
                      selectedRecords.length > 0 ? `(${selectedRecords.length})` : ""
                    }`}
              </span>
              <ArrowRight className="h-4 w-4" />
            </button>
          </div>
        )}
      </div>

      {/* Add EMD Modal */}
      <Modal
        isOpen={addEmdModal}
        onClose={() => setAddEmdModal(false)}
        title="Track Tender EMD Refund"
        subtitle="Select an awarded or not-received tender to initiate EMD refund tracking."
        size="sm"
        footer={
          <>
            <button
              type="button"
              onClick={() => setAddEmdModal(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="add-emd-form"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {submitting ? "Creating..." : "Create EMD Record"}
            </button>
          </>
        }
      >
        <form id="add-emd-form" onSubmit={handleCreateEmd} className="space-y-3">
          <label className="block text-xs font-medium text-slate-700">
            Select Tender <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={selectedTenderId}
            onChange={(e) => setSelectedTenderId(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
          >
            <option value="">-- Select Tender --</option>
            {eligibleNewEmdTenders.map((t) => (
              <option key={t.id} value={t.id}>
                {t.uniqueId} — {t.tenderNumber} ({formatCurrency(t.emdAmount)})
              </option>
            ))}
          </select>
        </form>
      </Modal>
    </DashboardShell>
  );
}

export default function EmdPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading EMD module..." />}>
      <EmdContent />
    </Suspense>
  );
}
