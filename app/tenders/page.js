"use client";

import { useState, useEffect, Suspense } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  ExternalLink,
  Clock,
  Receipt,
  ShieldCheck,
  CheckCircle2,
  Pencil,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { StatusBadge } from "@/components/common/StatusBadge";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { AdminTenderEditModal } from "@/components/forms/AdminTenderEditModal";
import {
  TenderBillReportButton,
  TenderBillReportModal,
} from "@/components/common/TenderBillReportModal";
import {
  TenderLedgerButton,
  TenderLedgerModal,
} from "@/components/common/TenderLedgerModal";
import { useAuth } from "@/contexts/AuthContext";
import { useMasters } from "@/hooks/useMasters";
import {
  getTenderById,
  getEffectiveTenderStatus,
} from "@/services/tenderService";
import { getTenderActivityLogs } from "@/services/activityService";
import { getBillingRecordsForTender } from "@/services/billingService";
import { openDocumentUrl } from "@/services/storageService";
import { getEmdRecordsForTender } from "@/services/emdService";
import { formatCurrency, formatDate, formatDateTime } from "@/utils/formatters";

function TenderDetailContent() {
  const searchParams = useSearchParams();
  const tenderId = searchParams?.get("id") || "";
  const { isAdmin } = useAuth();
  const { firms, partners, departments, workTypes } = useMasters({
    activeOnly: false,
  });

  const [detailState, setDetailState] = useState({
    loadedId: "",
    tender: null,
    logs: [],
    bills: [],
    emds: [],
  });
  const [reportOpen, setReportOpen] = useState(false);
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    if (!tenderId) return;
    let active = true;
    Promise.all([
      getTenderById(tenderId),
      getTenderActivityLogs(tenderId),
      getBillingRecordsForTender(tenderId),
      getEmdRecordsForTender(tenderId),
    ])
      .then(([t, l, b, e]) => {
        if (!active) return;
        setDetailState({
          loadedId: tenderId,
          tender: t,
          logs: l || [],
          bills: b || [],
          emds: e || [],
        });
      })
      .catch((err) => {
        console.error(err);
        if (!active) return;
        setDetailState({
          loadedId: tenderId,
          tender: null,
          logs: [],
          bills: [],
          emds: [],
        });
      });

    return () => {
      active = false;
    };
  }, [tenderId, refreshTick]);

  const loading = Boolean(tenderId && detailState.loadedId !== tenderId);
  const tender = detailState.loadedId === tenderId ? detailState.tender : null;
  const logs = detailState.loadedId === tenderId ? detailState.logs : [];
  const bills = detailState.loadedId === tenderId ? detailState.bills : [];
  const emds = detailState.loadedId === tenderId ? detailState.emds : [];

  return (
    <DashboardShell>
      {loading ? (
        <LoadingSpinner label="Loading tender details..." />
      ) : !tender ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center">
          <p className="text-sm font-semibold text-slate-900">Tender not found</p>
          <Link
            href="/tender-search"
            className="inline-flex items-center gap-1.5 text-xs text-[#0b6e4f] hover:underline mt-2"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Tender Search
          </Link>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <Link
                href="/dashboard"
                className="p-2 rounded-lg bg-white border border-slate-200 text-slate-600 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" />
              </Link>
              <div>
                <div className="flex items-center gap-2.5 flex-wrap">
                  <h1 className="text-xl font-bold text-slate-900 font-mono">
                    {tender.uniqueId}
                  </h1>
                  <StatusBadge
                    status={getEffectiveTenderStatus(tender)}
                    type="tender"
                  />
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tender No: {tender.tenderNumber} • {tender.firmName}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setEditOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-semibold rounded-lg shadow-2xs transition-colors"
                >
                  <Pencil className="h-3.5 w-3.5" />
                  <span>Edit Tender (Admin)</span>
                </button>
              )}
              <TenderBillReportButton
                tenderId={tender?.id}
                onSelectReport={(sheetId) => setReportOpen({ sheetId })}
              />
              <TenderLedgerButton
                label="Money Flow Ledger"
                onClick={() => setLedgerOpen(true)}
              />
            </div>
          </div>

          {/* Core Info + Documents */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-4">
              <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
                Tender Overview
              </h2>
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500">Firm Name</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{tender.firmName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Partner Name</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{tender.partnerName || "-"}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Department</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{tender.departmentName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Work Type</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{tender.workTypeName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Location</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{tender.location}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Tender Value</dt>
                  <dd className="font-bold text-slate-900 mt-0.5">{formatCurrency(tender.tenderValue)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">EMD Amount</dt>
                  <dd className="font-bold text-[#0b6e4f] mt-0.5">{formatCurrency(tender.emdAmount)}</dd>
                </div>
                {(Number(tender.securityDepositAmount || 0) > 0 ||
                  (tender.securityDepositMode &&
                    tender.securityDepositMode !== "NONE")) && (
                  <div>
                    <dt className="text-slate-500">Security Deposit</dt>
                    <dd className="font-bold text-indigo-700 mt-0.5">
                      {formatCurrency(tender.securityDepositAmount || 0)}
                      {tender.securityDepositMode &&
                      tender.securityDepositMode !== "NONE"
                        ? ` (${tender.securityDepositMode})`
                        : ""}
                      {Number(tender.securityDepositPercent || 0) > 0
                        ? ` • ${tender.securityDepositPercent}%`
                        : ""}
                    </dd>
                    {tender.securityDepositRemarks && (
                      <p className="text-[11px] text-slate-500 mt-0.5">
                        {tender.securityDepositRemarks}
                      </p>
                    )}
                  </div>
                )}
                {tender.tenderDate && (
                  <div>
                    <dt className="text-slate-500">Bill Send</dt>
                    <dd className="font-semibold text-indigo-700 mt-0.5">{tender.tenderDate}</dd>
                  </div>
                )}
                {tender.billReceiveDate && (
                  <div>
                    <dt className="text-slate-500">Cheque Receive Date</dt>
                    <dd className="font-semibold text-purple-700 mt-0.5">{tender.billReceiveDate}</dd>
                  </div>
                )}
                <div>
                  <dt className="text-slate-500">Start Date</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.tenderStartDate)}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Tender End Date</dt>
                  <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.tenderEndDate)}</dd>
                </div>
                {(tender.holdEndDate || tender.holdDays) && (
                  <div>
                    <dt className="text-slate-500">Hold Time</dt>
                    <dd className="font-semibold text-amber-700 mt-0.5">
                      {tender.holdDays ? `${tender.holdDays} day(s)` : ""}
                      {tender.holdDays && tender.holdEndDate ? " • " : ""}
                      {tender.holdEndDate ? formatDate(tender.holdEndDate) : ""}
                    </dd>
                  </div>
                )}
                {tender.readyDate && (
                  <div>
                    <dt className="text-slate-500">Ready Date</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.readyDate)}</dd>
                  </div>
                )}
                {tender.fillingDate && (
                  <div>
                    <dt className="text-slate-500">Filling Date</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.fillingDate)}</dd>
                  </div>
                )}
                {tender.submissionDate && (
                  <div>
                    <dt className="text-slate-500">Submission Date</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.submissionDate)}</dd>
                  </div>
                )}
                {tender.filledBy && (
                  <div>
                    <dt className="text-slate-500">Filled By</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{tender.filledBy}</dd>
                  </div>
                )}
                {tender.resultDate && (
                  <div>
                    <dt className="text-slate-500">Result Date</dt>
                    <dd className="font-medium text-slate-900 mt-0.5">{formatDate(tender.resultDate)}</dd>
                  </div>
                )}
              </dl>

              {(tender.remarks || tender.submissionRemarks || tender.resultRemarks) && (
                <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                  {tender.remarks && (
                    <p><span className="font-semibold text-slate-700">Initial Remarks:</span> {tender.remarks}</p>
                  )}
                  {tender.submissionRemarks && (
                    <p><span className="font-semibold text-slate-700">Submission Remarks:</span> {tender.submissionRemarks}</p>
                  )}
                  {tender.resultRemarks && (
                    <p><span className="font-semibold text-slate-700">Result Remarks:</span> {tender.resultRemarks}</p>
                  )}
                </div>
              )}

              {(tender.tntInformation ||
                tender.tntXyz ||
                tender.deptHeadName ||
                tender.tenderHeadName ||
                tender.fieldWorkHeadName ||
                tender.companySupervisorName) && (
                <div className="pt-3 border-t border-slate-100 space-y-2 text-xs">
                  <h3 className="font-semibold text-slate-800">
                    T&amp;T &amp; Execution Team Details
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {(tender.tntInformation ||
                      tender.tntXyz ||
                      tender.tntFirmPercent !== undefined) && (
                      <div className="sm:col-span-2 p-2.5 rounded-lg bg-emerald-50/70 border border-emerald-200 flex flex-wrap gap-x-6 gap-y-1">
                        {tender.tntInformation && (
                          <div>
                            <span className="text-slate-500">T&amp;T Firm (Auto):</span>{" "}
                            <span className="font-bold text-[#063b2b]">
                              {tender.tntInformation}
                            </span>
                            {tender.tntFirmPercent !== undefined && (
                              <span className="ml-1.5 text-[#0b6e4f] font-semibold">
                                ({tender.tntFirmPercent}% •{" "}
                                {formatCurrency(
                                  tender.tntFirmAmount ??
                                    (Number(tender.tenderValue || 0) *
                                      Number(tender.tntFirmPercent || 0)) /
                                      100
                                )}
                                )
                              </span>
                            )}
                          </div>
                        )}
                        {(tender.tntXyz || tender.tntXyzPercent !== undefined) && (
                          <div>
                            <span className="text-slate-500">XYZ:</span>{" "}
                            <span className="font-bold text-[#063b2b]">
                              {tender.tntXyz || "-"}
                            </span>
                            {tender.tntXyzPercent !== undefined && (
                              <span className="ml-1.5 text-amber-800 font-semibold">
                                ({tender.tntXyzPercent}% •{" "}
                                {formatCurrency(
                                  tender.tntXyzAmount ??
                                    (Number(tender.tenderValue || 0) *
                                      Number(tender.tntXyzPercent || 0)) /
                                      100
                                )}
                                )
                              </span>
                            )}
                          </div>
                        )}
                      </div>
                    )}
                    {[
                      { label: "Department Head", name: tender.deptHeadName, mob: tender.deptHeadMobile },
                      { label: "Tender Head", name: tender.tenderHeadName, mob: tender.tenderHeadMobile },
                      { label: "Bill Head", name: tender.companySupervisorName, mob: tender.companySupervisorMobile },
                      { label: "Field Work Head", name: tender.fieldWorkHeadName, mob: tender.fieldWorkHeadMobile },
                    ]
                      .filter((h) => h.name || h.mob)
                      .map((h) => (
                        <div
                          key={h.label}
                          className="p-2.5 rounded-lg bg-slate-50 border border-slate-200"
                        >
                          <p className="text-[11px] font-semibold text-slate-500">
                            {h.label}
                          </p>
                          <p className="font-semibold text-slate-900 mt-0.5">
                            {h.name || "-"}
                          </p>
                          <p className="text-slate-600">{h.mob || "-"}</p>
                        </div>
                      ))}
                  </div>
                </div>
              )}
            </div>

            {/* Documents */}
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2 flex items-center gap-2">
                <FileText className="h-4 w-4 text-[#0b6e4f]" />
                Documents &amp; Receipts
              </h2>
              <div className="space-y-2 text-xs">
                {tender.documentUrl ? (
                  <button
                    type="button"
                    onClick={() => openDocumentUrl(tender.documentUrl)}
                    className="w-full flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0b6e4f] text-left"
                  >
                    <span className="truncate font-medium">
                      Notice: {tender.documentName || "Tender Photo / PDF"}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </button>
                ) : (
                  <p className="text-slate-400">No tender notice uploaded.</p>
                )}

                {tender.runDocumentUrl && (
                  <a
                    href={tender.runDocumentUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg border border-teal-200 bg-teal-50/40 hover:bg-teal-50 text-[#0b6e4f]"
                  >
                    <span className="truncate font-medium">
                      Tender Run Doc: {tender.runDocumentName || "Tender Document"}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                )}

                {tender.submissionReceiptUrl && (
                  <a
                    href={tender.submissionReceiptUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0b6e4f]"
                  >
                    <span className="truncate font-medium">
                      Receipt: {tender.submissionReceiptName || "Submission Receipt"}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                )}

                {(tender.supportingDocs || []).map((docItem, idx) => (
                  <a
                    key={idx}
                    href={docItem.url}
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between p-2.5 rounded-lg border border-slate-200 hover:bg-slate-50 text-[#0b6e4f]"
                  >
                    <span className="truncate font-medium">
                      Support: {docItem.name}
                    </span>
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                  </a>
                ))}
              </div>
            </div>
          </div>

          {/* Linked Bills & EMD */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <Receipt className="h-4 w-4 text-[#0b6e4f]" />
                  Billing Cycles ({bills.length})
                </h2>
                <Link href="/bills" className="text-xs text-[#0b6e4f] hover:underline">
                  Manage Bills
                </Link>
              </div>
              {bills.length === 0 ? (
                <p className="text-xs text-slate-400">No billing records yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {bills.map((b) => (
                    <div key={b.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          {b.billingMonthLabel} • {b.billNumber || `WO: ${b.workOrderNumber || "-"}`}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          Billed: {formatCurrency(b.billAmount)} | Received: {formatCurrency(b.receivedAmount)} | Balance: {formatCurrency(b.remainingAmount)}
                        </p>
                      </div>
                      <StatusBadge status={b.status} type="bill" />
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-slate-100 pb-2">
                <h2 className="text-sm font-semibold text-slate-900 flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-[#0b6e4f]" />
                  EMD Tracking ({emds.length})
                </h2>
                <Link href="/emd?tab=send" className="text-xs text-[#0b6e4f] hover:underline">
                  Manage EMD
                </Link>
              </div>
              {emds.length === 0 ? (
                <p className="text-xs text-slate-400">No EMD tracking record created.</p>
              ) : (
                <div className="space-y-2.5">
                  {emds.map((e) => (
                    <div key={e.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">
                          EMD: {formatCurrency(e.emdAmount)}
                        </p>
                        <p className="text-slate-600 mt-0.5">
                          App Ref: {e.applicationRefNumber || "-"} | Received: {formatCurrency(e.receivedAmount)}
                        </p>
                      </div>
                      <StatusBadge status={e.status} type="emd" />
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Workflow Timeline */}
          <div className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs">
            <h2 className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-3 mb-4 flex items-center gap-2">
              <Clock className="h-4 w-4 text-[#0b6e4f]" />
              Tender Workflow &amp; Activity Timeline
            </h2>
            {logs.length === 0 ? (
              <p className="text-xs text-slate-400">No activity recorded yet.</p>
            ) : (
              <div className="relative pl-6 space-y-5 before:content-[''] before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200">
                {logs.map((log) => (
                  <div key={log.id} className="relative">
                    <span className="absolute -left-6 top-0.5 h-5 w-5 rounded-full bg-emerald-50 border border-emerald-300 flex items-center justify-center">
                      <CheckCircle2 className="h-3 w-3 text-[#0b6e4f]" />
                    </span>
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                      <p className="text-xs font-semibold text-slate-900">
                        {log.actionName}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {log.actionDate ? `Action Date: ${formatDate(log.actionDate)} • ` : ""}
                        Logged: {formatDateTime(log.createdAt)}
                      </span>
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Performed by <span className="font-medium text-slate-800">{log.performedByName}</span>
                      {log.previousStatus && log.newStatus && log.previousStatus !== log.newStatus
                        ? ` (${log.previousStatus} → ${log.newStatus})`
                        : ""}
                    </p>
                    {log.remarks && (
                      <p className="text-xs text-slate-500 mt-1 bg-slate-50 px-2.5 py-1.5 rounded border border-slate-100">
                        {log.remarks}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      <TenderBillReportModal
        isOpen={Boolean(reportOpen)}
        onClose={() => setReportOpen(false)}
        tenderId={tender?.id}
        initialSheet={reportOpen?.sheetId || "A"}
        tenderInfo={tender}
        bills={bills}
      />

      <TenderLedgerModal
        isOpen={ledgerOpen}
        onClose={() => setLedgerOpen(false)}
        tenderId={tender?.id}
        tenderInfo={tender}
        bills={bills}
      />

      <AdminTenderEditModal
        isOpen={editOpen}
        tender={tender}
        firms={firms}
        partners={partners}
        departments={departments}
        workTypes={workTypes}
        onClose={() => setEditOpen(false)}
        onSaved={() => setRefreshTick((k) => k + 1)}
      />
    </DashboardShell>
  );
}

export default function TenderDetailPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading tender details..." />}>
      <TenderDetailContent />
    </Suspense>
  );
}
