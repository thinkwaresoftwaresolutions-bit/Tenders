"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import * as XLSX from "xlsx";
import {
  Landmark,
  Plus,
  Search,
  Download,
  BookOpen,
  Pencil,
  Trash2,
  Scale,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { useHubContext } from "@/components/layout/PageContextBar";
import { BankBalanceSheet } from "@/components/bank/BankBalanceSheet";
import { Modal } from "@/components/common/Modal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination, resolvePageSize } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import {
  subscribeToBankAccounts,
  createBankAccount,
  updateBankAccount,
  deleteBankAccount,
  addBankLedgerEntry,
  updateBankLedgerEntry,
  toggleBankLedgerVerify,
  deleteBankLedgerEntry,
  computeBankBalances,
  normalizeLedgerEntry,
} from "@/services/bankService";
import {
  formatCurrency,
  formatDate,
  getTodayISO,
} from "@/utils/formatters";

const ACCOUNT_TYPE_OPTIONS = ["Current", "Saving", "CC / OD", "Joint", "Other"];

const INITIAL_ACCOUNT_FORM = {
  firmId: "",
  firmName: "",
  bankName: "",
  accountNumber: "",
  accountType: "Current",
  openingBalance: "",
  ifscCode: "",
  branchName: "",
  remarks: "",
};

function BankContent() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const searchParams = useSearchParams();
  const router = useRouter();
  const activeTab =
    searchParams?.get("tab") === "balance-sheet" ? "balance-sheet" : "bank";
  const hubContext = useHubContext();
  const { firms } = useMasters({ activeOnly: true });

  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [accountForm, setAccountForm] = useState(INITIAL_ACCOUNT_FORM);
  const [savingAccount, setSavingAccount] = useState(false);

  const [ledgerAccountId, setLedgerAccountId] = useState(null);
  const [entryPopupMode, setEntryPopupMode] = useState(null);
  const [entryDate, setEntryDate] = useState(() => getTodayISO());
  const [entryAmount, setEntryAmount] = useState("");
  const [entryRemark, setEntryRemark] = useState("");
  const [entryVerifyStatus, setEntryVerifyStatus] = useState("Not Verify");
  const [editingEntryId, setEditingEntryId] = useState(null);
  const [rowDrafts, setRowDrafts] = useState({});
  const [savingEntry, setSavingEntry] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToBankAccounts((list) => {
      setAccounts(list);
      setLoading(false);
    });
    return () => unsub();
  }, [userProfile]);

  const enrichedAccounts = useMemo(
    () =>
      accounts.map((acc) => ({
        ...acc,
        balances: computeBankBalances(acc),
      })),
    [accounts]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enrichedAccounts.filter((acc) => {
      if (hubContext?.firmId && hubContext.firmId !== "ALL") {
        const firmMatches = acc.firmId
          ? acc.firmId === hubContext.firmId
          : Boolean(
              hubContext.firmName &&
                acc.firmName &&
                acc.firmName.toLowerCase() === hubContext.firmName.toLowerCase()
            );
        if (!firmMatches) return false;
      }
      if (!q) return true;
      return (
        (acc.firmName || "").toLowerCase().includes(q) ||
        (acc.bankName || "").toLowerCase().includes(q) ||
        (acc.accountNumber || "").toLowerCase().includes(q) ||
        (acc.accountType || "").toLowerCase().includes(q)
      );
    });
  }, [enrichedAccounts, hubContext, search]);

  const totals = useMemo(() => {
    return filtered.reduce(
      (acc, item) => {
        const b = item.balances;
        acc.opening += b.openingBalance;
        acc.add += b.addBalance;
        acc.total += b.totalBalance;
        acc.less += b.lessBalance;
        acc.closing += b.closingBalance;
        acc.entries += b.entryCount;
        return acc;
      },
      { opening: 0, add: 0, total: 0, less: 0, closing: 0, entries: 0 }
    );
  }, [filtered]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const ledgerAccount = useMemo(
    () => enrichedAccounts.find((a) => a.id === ledgerAccountId) || null,
    [enrichedAccounts, ledgerAccountId]
  );

  const ledgerTimeline = useMemo(() => {
    if (!ledgerAccount) return [];
    const entries = Array.isArray(ledgerAccount.ledgerEntries)
      ? ledgerAccount.ledgerEntries.map(normalizeLedgerEntry)
      : [];
    const sorted = entries.slice().sort((a, b) => {
      const dateCmp = String(a.date || "").localeCompare(String(b.date || ""));
      if (dateCmp !== 0) return dateCmp;
      return String(a.createdAt || "").localeCompare(String(b.createdAt || ""));
    });

    let running = Number(ledgerAccount.openingBalance || 0);
    return sorted.map((item, idx) => {
      running += item.paymentReceived - item.paymentSend;
      return {
        ...item,
        sn: sorted.length - idx,
        runningBalance: Number(running.toFixed(2)),
      };
    });
  }, [ledgerAccount]);

  const openAddModal = () => {
    const defaultFirm =
      hubContext?.firmId && hubContext.firmId !== "ALL"
        ? firms.find((f) => f.id === hubContext.firmId)
        : null;
    setEditingAccount(null);
    setAccountForm({
      ...INITIAL_ACCOUNT_FORM,
      firmId: defaultFirm?.id || "",
      firmName: defaultFirm?.firmName || "",
    });
    setAccountModalOpen(true);
  };

  const openEditModal = (acc) => {
    setEditingAccount(acc);
    setAccountForm({
      firmId: acc.firmId || "",
      firmName: acc.firmName || "",
      bankName: acc.bankName || "",
      accountNumber: acc.accountNumber || "",
      accountType: acc.accountType || "Current",
      openingBalance: String(acc.openingBalance ?? 0),
      ifscCode: acc.ifscCode || "",
      branchName: acc.branchName || "",
      remarks: acc.remarks || "",
    });
    setAccountModalOpen(true);
  };

  const handleSaveAccount = async (e) => {
    e.preventDefault();
    setSavingAccount(true);
    try {
      const payload = {
        ...accountForm,
        partnerId:
          hubContext?.partnerId && hubContext.partnerId !== "ALL"
            ? hubContext.partnerId
            : "",
        partnerName: hubContext?.partnerName || "",
      };
      if (editingAccount) {
        await updateBankAccount(editingAccount.id, payload, userProfile);
        toast.success("Bank account updated.");
      } else {
        await createBankAccount(payload, userProfile);
        toast.success("Bank account added.");
      }
      setAccountModalOpen(false);
    } catch (err) {
      toast.error(err?.message || "Failed to save bank account.");
    } finally {
      setSavingAccount(false);
    }
  };

  const handleDeleteAccount = async (acc) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Delete bank account "${acc.bankName} - ${acc.accountNumber}"?`
      )
    ) {
      return;
    }
    try {
      await deleteBankAccount(acc.id, userProfile);
      if (ledgerAccountId === acc.id) setLedgerAccountId(null);
      toast.success("Bank account deleted.");
    } catch (err) {
      toast.error(err?.message || "Failed to delete bank account.");
    }
  };

  const openEntryPopup = (mode) => {
    setEditingEntryId(null);
    setEntryDate(getTodayISO());
    setEntryAmount("");
    setEntryRemark("");
    setEntryVerifyStatus("Not Verify");
    setEntryPopupMode(mode);
  };

  const openEditEntryPopup = (tx) => {
    const isSendRow =
      tx.paymentSend > 0 || (tx.paymentReceived <= 0 && tx.type === "LESS");
    setEditingEntryId(tx.id);
    setEntryDate(tx.date || getTodayISO());
    setEntryAmount(
      isSendRow
        ? tx.paymentSend > 0
          ? String(tx.paymentSend)
          : ""
        : tx.paymentReceived > 0
        ? String(tx.paymentReceived)
        : ""
    );
    setEntryRemark(
      isSendRow ? tx.paymentSendRemark || "" : tx.paymentReceivedRemark || ""
    );
    setEntryVerifyStatus(tx.verifyStatus === "Verify" ? "Verify" : "Not Verify");
    setEntryPopupMode(isSendRow ? "SEND" : "RECEIVED");
  };

  const handleSaveLedgerEntry = async (e) => {
    e.preventDefault();
    if (!ledgerAccount || !entryPopupMode) return;
    setSavingEntry(true);
    try {
      const amt = Number(entryAmount || 0);
      const entryPayload = {
        date: entryDate,
        paymentSend: entryPopupMode === "SEND" ? amt : 0,
        paymentSendRemark: entryPopupMode === "SEND" ? entryRemark : "",
        paymentReceived: entryPopupMode === "RECEIVED" ? amt : 0,
        paymentReceivedRemark: entryPopupMode === "RECEIVED" ? entryRemark : "",
        verifyStatus: entryVerifyStatus,
      };
      if (editingEntryId) {
        await updateBankLedgerEntry(
          ledgerAccount,
          editingEntryId,
          entryPayload,
          userProfile
        );
        setRowDrafts((prev) => {
          const next = { ...prev };
          delete next[editingEntryId];
          return next;
        });
        toast.success("Ledger entry updated.");
      } else {
        await addBankLedgerEntry(ledgerAccount, entryPayload, userProfile);
        toast.success(
          entryPopupMode === "SEND"
            ? "Payment Send entry saved."
            : "Payment Received entry saved."
        );
      }
      setEditingEntryId(null);
      setEntryPopupMode(null);
      setEntryAmount("");
      setEntryRemark("");
      setEntryVerifyStatus("Not Verify");
    } catch (err) {
      toast.error(err?.message || "Failed to save ledger entry.");
    } finally {
      setSavingEntry(false);
    }
  };

  const setRowDraftField = (entryId, field, value) => {
    setRowDrafts((prev) => ({
      ...prev,
      [entryId]: {
        ...(prev[entryId] || {}),
        [field]: value,
      },
    }));
  };

  const handleSaveRowDraft = async (tx) => {
    if (!ledgerAccount) return;
    const draft = rowDrafts[tx.id];
    if (!draft) return;
    try {
      await updateBankLedgerEntry(ledgerAccount, tx.id, draft, userProfile);
      setRowDrafts((prev) => {
        const next = { ...prev };
        delete next[tx.id];
        return next;
      });
    } catch (err) {
      toast.error(err?.message || "Failed to save entry changes.");
    }
  };

  const handleToggleVerify = async (entryId) => {
    if (!ledgerAccount) return;
    try {
      await toggleBankLedgerVerify(ledgerAccount, entryId, userProfile);
    } catch (err) {
      toast.error(err?.message || "Failed to update verify status.");
    }
  };

  const handleDeleteLedgerEntry = async (entryId) => {
    if (!ledgerAccount) return;
    try {
      await deleteBankLedgerEntry(ledgerAccount, entryId, userProfile);
      toast.success("Ledger entry removed.");
    } catch (err) {
      toast.error(err?.message || "Failed to remove entry.");
    }
  };

  const handleExportAllBankExcel = () => {
    if (filtered.length === 0) {
      toast.error("No bank details available to export.");
      return;
    }
    const pageLabel = `Page no ${String(page).padStart(2, "0")}`;
    const aoa = [
      ["", "", "", pageLabel, "", "", "", ""],
      ["All bank details", "", "", "", "", "", "", ""],
      [1, 2, 3, 4, 5, 6, 7, 8],
      [
        "firm",
        "Bank, Account No. & Type",
        "Opening balance",
        "Add balance",
        "total balance",
        "less balance",
        "closing balance",
        "Ledger",
      ],
      ...filtered.map((acc) => {
        const b = acc.balances;
        const bankDetails = [
          acc.bankName || "",
          acc.accountNumber ? `A/c: ${acc.accountNumber}` : "",
          acc.accountType ? `Type: ${acc.accountType}` : "",
          acc.ifscCode ? `IFSC: ${acc.ifscCode}` : "",
        ]
          .filter(Boolean)
          .join(" | ");
        return [
          acc.firmName || "",
          bankDetails,
          b.openingBalance,
          b.addBalance,
          b.totalBalance,
          b.lessBalance,
          b.closingBalance,
          `${b.entryCount} Entry(s)`,
        ];
      }),
      [
        "TOTAL",
        `${filtered.length} Account(s)`,
        Number(totals.opening.toFixed(2)),
        Number(totals.add.toFixed(2)),
        Number(totals.total.toFixed(2)),
        Number(totals.less.toFixed(2)),
        Number(totals.closing.toFixed(2)),
        `${totals.entries} Entry(s)`,
      ],
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 7 } }];
    ws["!cols"] = [
      { wch: 24 },
      { wch: 38 },
      { wch: 16 },
      { wch: 15 },
      { wch: 15 },
      { wch: 15 },
      { wch: 16 },
      { wch: 14 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "All bank details");
    XLSX.writeFile(wb, `all-bank-details-${getTodayISO()}.xlsx`);
  };

  const handleExportAccountLedger = () => {
    if (!ledgerAccount || ledgerTimeline.length === 0) {
      toast.error("No ledger entries to export.");
      return;
    }
    const aoa = [
      ["", "", "page 02", "", "", "", "", ""],
      ["Bank format", "", "", "", "", "", "", ""],
      [1, 2, 3, 4, 5, 6, 7, 8],
      [
        "S. NO.",
        "Date",
        "payment send",
        "Remark",
        "payment received",
        "Remark",
        "Balance",
        "Verify Status",
      ],
      ...ledgerTimeline.map((tx) => [
        tx.sn,
        tx.date ? formatDate(tx.date) : "-",
        tx.paymentSend > 0 ? tx.paymentSend : "",
        tx.paymentSendRemark || "",
        tx.paymentReceived > 0 ? tx.paymentReceived : "",
        tx.paymentReceivedRemark || "",
        tx.runningBalance,
        tx.verifyStatus,
      ]),
    ];

    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!merges"] = [{ s: { r: 1, c: 0 }, e: { r: 1, c: 7 } }];
    ws["!cols"] = [
      { wch: 10 },
      { wch: 14 },
      { wch: 16 },
      { wch: 26 },
      { wch: 18 },
      { wch: 28 },
      { wch: 16 },
      { wch: 15 },
    ];
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, "Bank format");
    XLSX.writeFile(
      wb,
      `bank-ledger-${ledgerAccount.bankName}-${ledgerAccount.accountNumber}.xlsx`
    );
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Module Sub-View Switcher (1. Bank / 2. Balance Sheet) */}
        <div className="bg-white rounded-xl border border-slate-200 px-4 py-2.5 shadow-xs flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => router.push("/bank")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
              activeTab === "bank"
                ? "bg-[#063b2b] text-white border-[#063b2b] shadow-xs"
                : "bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100"
            }`}
          >
            <Landmark className="h-3.5 w-3.5" />
            <span>1. Bank Details &amp; Ledger</span>
          </button>
          <button
            type="button"
            onClick={() => router.push("/bank?tab=balance-sheet")}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs font-bold cursor-pointer transition-colors ${
              activeTab === "balance-sheet"
                ? "bg-[#0b6e4f] text-white border-[#063b2b] shadow-xs"
                : "bg-emerald-50 text-[#065f46] border-emerald-300 hover:bg-emerald-100"
            }`}
          >
            <Scale className="h-3.5 w-3.5" />
            <span>2. Balance Sheet (Tally &amp; Match)</span>
          </button>
        </div>

        {activeTab === "balance-sheet" ? (
          <BankBalanceSheet
            accounts={enrichedAccounts}
            userProfile={userProfile}
            hubContext={hubContext}
          />
        ) : (
          <>
        {/* Top Action Bar */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-xs flex flex-wrap items-center justify-between gap-3">
          <div className="relative w-full sm:flex-1 sm:min-w-[220px] sm:max-w-md">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search Firm, Bank, Account No., Account Type..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleExportAllBankExcel}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold text-[#063b2b] bg-[#e8f5ee] hover:bg-[#d3eedb] border border-[#a3d8b5] rounded-lg transition-colors cursor-pointer"
            >
              <Download className="h-4 w-4" />
              <span>Export Excel</span>
            </button>
            <button
              type="button"
              onClick={openAddModal}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg shadow-xs transition-colors cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              <span>Add Bank Account</span>
            </button>
          </div>
        </div>

        {/* Page 01: All bank details */}
        {loading ? (
          <LoadingSpinner label="Loading bank details..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No Bank Accounts Found"
            description="Click 'Add Bank Account' to add a firm bank account and manage its opening, add, less, closing balance & ledger."
            action={
              <button
                type="button"
                onClick={openAddModal}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>Add Bank Account</span>
              </button>
            }
          />
        ) : (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                All bank details
              </span>
              <span className="text-xs font-bold text-slate-600">
                Page no {String(page).padStart(2, "0")}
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
                      <th className="text-right">3</th>
                      <th className="text-right">4</th>
                      <th className="text-right">5</th>
                      <th className="text-right">6</th>
                      <th className="text-right">7</th>
                      <th className="text-center">8</th>
                    </tr>
                    <tr className="ledger-head-row">
                      <th className="text-center">SN</th>
                      <th>firm</th>
                      <th>Bank, Account No. &amp; Type</th>
                      <th className="text-right">Opening balance</th>
                      <th className="text-right">Add balance</th>
                      <th className="text-right">total balance</th>
                      <th className="text-right">less balance</th>
                      <th className="text-right">closing balance</th>
                      <th className="text-center">Ledger</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr className="ledger-total-row">
                      <td className="text-center">TOTAL</td>
                      <td colSpan={2}>{filtered.length} Account(s)</td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(totals.opening)}
                      </td>
                      <td className="text-right whitespace-nowrap text-[#065f46]">
                        +{formatCurrency(totals.add)}
                      </td>
                      <td className="text-right whitespace-nowrap">
                        {formatCurrency(totals.total)}
                      </td>
                      <td className="text-right whitespace-nowrap text-rose-800">
                        -{formatCurrency(totals.less)}
                      </td>
                      <td className="text-right whitespace-nowrap text-[#065f46]">
                        {formatCurrency(totals.closing)}
                      </td>
                      <td className="text-center whitespace-nowrap">
                        {totals.entries} Entry(s)
                      </td>
                    </tr>
                    {paginated.map((acc, idx) => {
                      const b = acc.balances;
                      const sn =
                        filtered.length - ((page - 1) * effectivePageSize + idx);
                      return (
                        <tr key={acc.id}>
                          <td className="text-center font-semibold text-slate-500">
                            {sn}
                          </td>
                          <td className="font-semibold text-slate-900">
                            {acc.firmName}
                          </td>
                        <td className="min-w-[180px]">
                          <div className="font-bold text-slate-900">
                            {acc.bankName}
                          </div>
                          <div className="text-[11px] font-mono text-slate-700 mt-0.5">
                            A/c: {acc.accountNumber}
                          </div>
                          <div className="text-[11px] text-slate-600">
                            Type: <span className="font-semibold text-slate-800">{acc.accountType}</span>
                            {acc.ifscCode ? (
                              <span className="ml-1.5 font-mono text-[10px] text-slate-500">
                                ({acc.ifscCode})
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="text-right whitespace-nowrap font-medium text-slate-800">
                          {formatCurrency(b.openingBalance)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold text-[#065f46]">
                          +{formatCurrency(b.addBalance)}
                        </td>
                        <td className="text-right whitespace-nowrap font-bold text-slate-900">
                          {formatCurrency(b.totalBalance)}
                        </td>
                        <td className="text-right whitespace-nowrap font-semibold text-rose-700">
                          -{formatCurrency(b.lessBalance)}
                        </td>
                        <td
                          className={`text-right whitespace-nowrap font-bold ${
                            b.closingBalance >= 0
                              ? "text-[#065f46]"
                              : "text-rose-700"
                          }`}
                        >
                          {formatCurrency(b.closingBalance)}
                        </td>
                        <td className="text-center whitespace-nowrap">
                          <div className="inline-flex items-center justify-center gap-1">
                            <button
                              type="button"
                              onClick={() => setLedgerAccountId(acc.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#063b2b] hover:bg-[#0b5a41] text-white text-[11px] font-bold cursor-pointer"
                              title="Open Ledger"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              <span>Ledger ({b.entryCount})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openEditModal(acc)}
                              className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md cursor-pointer"
                              title="Edit Bank Account"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteAccount(acc)}
                              className="inline-flex p-1.5 text-slate-500 hover:text-rose-700 hover:bg-rose-50 rounded-md cursor-pointer"
                              title="Delete Bank Account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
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
          </div>
        )}
          </>
        )}
      </div>

      {/* Add / Edit Bank Account Modal */}
      <Modal
        isOpen={accountModalOpen}
        onClose={() => setAccountModalOpen(false)}
        title={editingAccount ? "Edit Bank Account" : "Add Bank Account"}
        subtitle="Firm, Bank, Account No., Type of account aur Opening balance fill karein"
        size="md"
      >
        <form onSubmit={handleSaveAccount} className="space-y-3 text-xs">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                1. Firm *
              </label>
              <div className="space-y-1.5">
                {firms.length > 0 && (
                  <select
                    value={accountForm.firmId}
                    onChange={(e) => {
                      const fid = e.target.value;
                      const matched = firms.find((f) => f.id === fid);
                      setAccountForm((p) => ({
                        ...p,
                        firmId: fid,
                        firmName: matched ? matched.firmName : p.firmName,
                      }));
                    }}
                    className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  >
                    <option value="">-- Select Firm or Type Manually Below --</option>
                    {firms.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.firmName}
                      </option>
                    ))}
                  </select>
                )}
                <input
                  type="text"
                  required
                  value={accountForm.firmName}
                  onChange={(e) =>
                    setAccountForm((p) => ({
                      ...p,
                      firmName: e.target.value,
                    }))
                  }
                  placeholder="Firm Name (e.g. Yes Security & Services)"
                  className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                2. Bank *
              </label>
              <input
                type="text"
                required
                value={accountForm.bankName}
                onChange={(e) =>
                  setAccountForm((p) => ({ ...p, bankName: e.target.value }))
                }
                placeholder="e.g. PNB, SBI, HDFC"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                3. Account No. *
              </label>
              <input
                type="text"
                required
                value={accountForm.accountNumber}
                onChange={(e) =>
                  setAccountForm((p) => ({
                    ...p,
                    accountNumber: e.target.value,
                  }))
                }
                placeholder="Bank Account Number"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                4. Type of Account *
              </label>
              <select
                value={accountForm.accountType}
                onChange={(e) =>
                  setAccountForm((p) => ({ ...p, accountType: e.target.value }))
                }
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              >
                {ACCOUNT_TYPE_OPTIONS.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                5. Opening Balance (₹)
              </label>
              <input
                type="number"
                step="any"
                value={accountForm.openingBalance}
                onChange={(e) =>
                  setAccountForm((p) => ({
                    ...p,
                    openingBalance: e.target.value,
                  }))
                }
                placeholder="0.00"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                IFSC Code (Optional)
              </label>
              <input
                type="text"
                value={accountForm.ifscCode}
                onChange={(e) =>
                  setAccountForm((p) => ({ ...p, ifscCode: e.target.value }))
                }
                placeholder="e.g. PUNB0123400"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Branch (Optional)
              </label>
              <input
                type="text"
                value={accountForm.branchName}
                onChange={(e) =>
                  setAccountForm((p) => ({ ...p, branchName: e.target.value }))
                }
                placeholder="Branch Name"
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => setAccountModalOpen(false)}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingAccount}
              className="px-4 py-2 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg disabled:opacity-50"
            >
              {savingAccount
                ? "Saving..."
                : editingAccount
                ? "Update Account"
                : "Save Bank Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Bank Ledger Modal (page 02 - Bank format) */}
      <Modal
        isOpen={Boolean(ledgerAccount)}
        onClose={() => setLedgerAccountId(null)}
        size="2xl"
        title={
          ledgerAccount
            ? `Bank Ledger — ${ledgerAccount.bankName} (${ledgerAccount.accountNumber})`
            : "Bank Ledger"
        }
        subtitle={
          ledgerAccount
            ? `Firm: ${ledgerAccount.firmName} • Type: ${ledgerAccount.accountType}`
            : ""
        }
        footer={
          <div className="flex items-center justify-between w-full">
            <button
              type="button"
              onClick={handleExportAccountLedger}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-[#063b2b] bg-[#e8f5ee] hover:bg-[#d3eedb] border border-[#a3d8b5] rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Ledger Excel</span>
            </button>
            <button
              type="button"
              onClick={() => setLedgerAccountId(null)}
              className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        }
      >
        {ledgerAccount && (
          <div className="space-y-4 text-xs">
            {/* Balance Summary Boxes */}
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5">
                <div className="text-[10px] font-semibold uppercase text-slate-500">
                  Opening Balance
                </div>
                <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                  {formatCurrency(ledgerAccount.balances.openingBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-200 bg-[#e8f5ee] p-2.5">
                <div className="text-[10px] font-semibold uppercase text-[#065f46]">
                  Payment Received (+)
                </div>
                <div className="text-sm font-extrabold text-[#065f46] mt-0.5">
                  +{formatCurrency(ledgerAccount.balances.addBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-indigo-200 bg-indigo-50 p-2.5">
                <div className="text-[10px] font-semibold uppercase text-indigo-800">
                  Total Balance
                </div>
                <div className="text-sm font-extrabold text-indigo-950 mt-0.5">
                  {formatCurrency(ledgerAccount.balances.totalBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5">
                <div className="text-[10px] font-semibold uppercase text-rose-700">
                  Payment Send (-)
                </div>
                <div className="text-sm font-extrabold text-rose-800 mt-0.5">
                  -{formatCurrency(ledgerAccount.balances.lessBalance)}
                </div>
              </div>
              <div className="rounded-lg border border-emerald-300 bg-emerald-100/70 p-2.5 col-span-2 sm:col-span-1">
                <div className="text-[10px] font-semibold uppercase text-[#063b2b]">
                  Closing Balance
                </div>
                <div className="text-sm font-extrabold text-[#063b2b] mt-0.5">
                  {formatCurrency(ledgerAccount.balances.closingBalance)}
                </div>
              </div>
            </div>

            {/* Entry Type Selector + Bank Format Ledger Table (page 02) */}
            <div className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-extrabold text-slate-900 uppercase tracking-wide">
                    Bank format
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5 pl-2 border-l border-slate-200">
                    <span className="text-[11px] font-bold text-slate-600">
                      Entry Type:
                    </span>
                    <button
                      type="button"
                      onClick={() => openEntryPopup("SEND")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors bg-rose-700 hover:bg-rose-800 text-white border-rose-800 shadow-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>1. Payment Send (-)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => openEntryPopup("RECEIVED")}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border text-[11px] font-bold cursor-pointer transition-colors bg-[#2e7d32] hover:bg-[#1b5e20] text-white border-[#1b5e20] shadow-xs"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>2. Payment Received (+)</span>
                    </button>
                  </div>
                </div>
                <span className="text-xs font-bold text-slate-600">page 02</span>
              </div>
              <div className="ledger-table-wrap">
                <div className="overflow-x-auto">
                  <table className="ledger-table">
                    <thead>
                      <tr className="ledger-num-row">
                        <th className="w-12 text-center">1</th>
                        <th>2</th>
                        <th className="text-right">3</th>
                        <th>4</th>
                        <th className="text-right">5</th>
                        <th>6</th>
                        <th className="text-right">7</th>
                        <th className="text-center">8</th>
                        <th className="w-14 text-center">Action</th>
                      </tr>
                      <tr className="ledger-head-row">
                        <th className="text-center">S. NO.</th>
                        <th>Date</th>
                        <th className="text-right">payment send</th>
                        <th>Remark</th>
                        <th className="text-right">payment received</th>
                        <th>Remark</th>
                        <th className="text-right">Balance</th>
                        <th className="text-center">Verify Status</th>
                        <th className="text-center"></th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="ledger-total-row">
                        <td className="text-center">TOTAL</td>
                        <td>—</td>
                        <td className="text-right whitespace-nowrap text-rose-800">
                          -{formatCurrency(ledgerAccount.balances.lessBalance)}
                        </td>
                        <td>Opening Balance: {formatCurrency(ledgerAccount.balances.openingBalance)}</td>
                        <td className="text-right whitespace-nowrap text-[#065f46]">
                          +{formatCurrency(ledgerAccount.balances.addBalance)}
                        </td>
                        <td>{ledgerTimeline.length} Entry(s)</td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(ledgerAccount.balances.closingBalance)}
                        </td>
                        <td className="text-center">—</td>
                        <td></td>
                      </tr>
                      {ledgerTimeline.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="p-6 text-center text-xs text-slate-500"
                          >
                            Abhi koi entry nahi hai. Upar <strong className="text-rose-700">1. Payment Send (-)</strong> ya <strong className="text-[#065f46]">2. Payment Received (+)</strong> par click karke entry add karein.
                          </td>
                        </tr>
                      ) : (
                        ledgerTimeline.map((tx) => {
                          const draft = rowDrafts[tx.id] || {};
                          const rowDate = draft.date !== undefined ? draft.date : tx.date || "";
                          const rowSend =
                            draft.paymentSend !== undefined
                              ? draft.paymentSend
                              : tx.paymentSend > 0
                              ? String(tx.paymentSend)
                              : "";
                          const rowSendRemark =
                            draft.paymentSendRemark !== undefined
                              ? draft.paymentSendRemark
                              : tx.paymentSendRemark || "";
                          const rowReceived =
                            draft.paymentReceived !== undefined
                              ? draft.paymentReceived
                              : tx.paymentReceived > 0
                              ? String(tx.paymentReceived)
                              : "";
                          const rowReceivedRemark =
                            draft.paymentReceivedRemark !== undefined
                              ? draft.paymentReceivedRemark
                              : tx.paymentReceivedRemark || "";
                          const isVerified = tx.verifyStatus === "Verify";
                          const isSendRow =
                            tx.paymentSend > 0 ||
                            (tx.paymentReceived <= 0 && tx.type === "LESS");

                          return (
                            <tr key={tx.id}>
                              <td className="text-center font-semibold text-slate-600">
                                {tx.sn}
                              </td>
                              <td className="p-1">
                                <input
                                  type="date"
                                  value={rowDate}
                                  onChange={(e) => setRowDraftField(tx.id, "date", e.target.value)}
                                  onBlur={() => handleSaveRowDraft(tx)}
                                  className="w-[118px] px-1 py-0.5 text-xs border border-transparent rounded bg-transparent text-slate-800 font-medium focus:outline-none focus:border-slate-400 focus:bg-white/60"
                                />
                              </td>
                              <td className="p-1 text-right">
                                {isSendRow ? (
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={rowSend}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setRowDraftField(tx.id, "paymentSend", e.target.value)
                                    }
                                    onBlur={() => handleSaveRowDraft(tx)}
                                    className="w-24 px-1 py-0.5 text-xs text-right border border-transparent rounded bg-transparent font-semibold text-rose-700 [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-slate-400 focus:bg-white/60"
                                  />
                                ) : (
                                  <span className="text-slate-300 px-2">—</span>
                                )}
                              </td>
                              <td className="p-1">
                                {isSendRow ? (
                                  <textarea
                                    rows={2}
                                    value={rowSendRemark}
                                    placeholder="Remark..."
                                    onChange={(e) =>
                                      setRowDraftField(tx.id, "paymentSendRemark", e.target.value)
                                    }
                                    onBlur={() => handleSaveRowDraft(tx)}
                                    className="w-40 px-1 py-0.5 text-xs border border-transparent rounded bg-transparent text-slate-800 resize-none focus:outline-none focus:border-slate-400 focus:bg-white/60"
                                  />
                                ) : (
                                  <span className="text-slate-300 px-2">—</span>
                                )}
                              </td>
                              <td className="p-1 text-right">
                                {!isSendRow ? (
                                  <input
                                    type="number"
                                    min="0"
                                    step="any"
                                    value={rowReceived}
                                    placeholder="0"
                                    onChange={(e) =>
                                      setRowDraftField(tx.id, "paymentReceived", e.target.value)
                                    }
                                    onBlur={() => handleSaveRowDraft(tx)}
                                    className="w-24 px-1 py-0.5 text-xs text-right border border-transparent rounded bg-transparent font-semibold text-[#065f46] [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none focus:outline-none focus:border-slate-400 focus:bg-white/60"
                                  />
                                ) : (
                                  <span className="text-slate-300 px-2">—</span>
                                )}
                              </td>
                              <td className="p-1">
                                {!isSendRow ? (
                                  <textarea
                                    rows={2}
                                    value={rowReceivedRemark}
                                    placeholder="Remark..."
                                    onChange={(e) =>
                                      setRowDraftField(
                                        tx.id,
                                        "paymentReceivedRemark",
                                        e.target.value
                                      )
                                    }
                                    onBlur={() => handleSaveRowDraft(tx)}
                                    className="w-44 px-1 py-0.5 text-xs border border-transparent rounded bg-transparent text-slate-800 resize-none focus:outline-none focus:border-slate-400 focus:bg-white/60"
                                  />
                                ) : (
                                  <span className="text-slate-300 px-2">—</span>
                                )}
                              </td>
                              <td className="text-right whitespace-nowrap font-bold text-slate-900">
                                {formatCurrency(tx.runningBalance)}
                              </td>
                              <td className="text-center p-0">
                                <button
                                  type="button"
                                  onClick={() => handleToggleVerify(tx.id)}
                                  className={`w-full px-2.5 py-2 text-xs font-bold cursor-pointer transition-colors ${
                                    isVerified
                                      ? "bg-[#8cc63f] hover:bg-[#7ab432] text-slate-950"
                                      : "bg-red-600 hover:bg-red-700 text-white"
                                  }`}
                                  title="Click to toggle Verify / Not Verify"
                                >
                                  {tx.verifyStatus}
                                </button>
                              </td>
                              <td className="text-center whitespace-nowrap">
                                <div className="inline-flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => openEditEntryPopup(tx)}
                                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-[#0b6e4f] bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded cursor-pointer"
                                    title="Edit Entry"
                                  >
                                    <Pencil className="h-3 w-3" />
                                    <span>Edit</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteLedgerEntry(tx.id)}
                                    className="inline-flex p-1 text-slate-400 hover:text-rose-700 rounded cursor-pointer"
                                    title="Delete Entry"
                                  >
                                    <Trash2 className="h-3.5 w-3.5" />
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* Popup Modal for Payment Send (-) / Payment Received (+) Entry */}
      <Modal
        isOpen={Boolean(entryPopupMode)}
        onClose={() => {
          setEditingEntryId(null);
          setEntryPopupMode(null);
        }}
        title={
          editingEntryId
            ? entryPopupMode === "SEND"
              ? "Edit Payment Send (-) Entry"
              : "Edit Payment Received (+) Entry"
            : entryPopupMode === "SEND"
            ? "Payment Send (-) Entry"
            : "Payment Received (+) Entry"
        }
        subtitle={
          ledgerAccount
            ? `${ledgerAccount.firmName} • ${ledgerAccount.bankName} (${ledgerAccount.accountNumber})`
            : ""
        }
        size="md"
      >
        <form onSubmit={handleSaveLedgerEntry} className="space-y-3 text-xs">
          {editingEntryId && (
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Entry Type
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setEntryPopupMode("SEND")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                    entryPopupMode === "SEND"
                      ? "bg-rose-700 text-white border-rose-800 ring-2 ring-rose-300"
                      : "bg-rose-50 text-rose-900 border-rose-200"
                  }`}
                >
                  1. Payment Send (-)
                </button>
                <button
                  type="button"
                  onClick={() => setEntryPopupMode("RECEIVED")}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                    entryPopupMode === "RECEIVED"
                      ? "bg-[#2e7d32] text-white border-[#1b5e20] ring-2 ring-emerald-300"
                      : "bg-emerald-50 text-emerald-900 border-emerald-200"
                  }`}
                >
                  2. Payment Received (+)
                </button>
              </div>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                Date *
              </label>
              <input
                type="date"
                required
                value={entryDate}
                onChange={(e) => setEntryDate(e.target.value)}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-semibold text-slate-700 mb-1">
                {entryPopupMode === "SEND"
                  ? "Payment Send Amount (₹) *"
                  : "Payment Received Amount (₹) *"}
              </label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={entryAmount}
                onChange={(e) => setEntryAmount(e.target.value)}
                placeholder="0.00"
                className={`w-full px-2.5 py-2 border border-slate-200 rounded-lg text-right font-bold focus:outline-none focus:border-[#0b6e4f] ${
                  entryPopupMode === "SEND" ? "text-rose-700" : "text-[#065f46]"
                }`}
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Remark
              </label>
              <textarea
                rows={3}
                value={entryRemark}
                onChange={(e) => setEntryRemark(e.target.value)}
                placeholder="Bill No. 321 / Date-26-12-2026 / Party / Status..."
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f] resize-y"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">
                Verify Status
              </label>
              <div className="flex items-center gap-2">
                {["Not Verify", "Verify"].map((st) => {
                  const selected = entryVerifyStatus === st;
                  return (
                    <button
                      key={st}
                      type="button"
                      onClick={() => setEntryVerifyStatus(st)}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold border cursor-pointer transition-colors ${
                        st === "Verify"
                          ? selected
                            ? "bg-[#8cc63f] text-slate-950 border-emerald-700 ring-2 ring-emerald-300"
                            : "bg-emerald-50 text-emerald-900 border-emerald-200"
                          : selected
                          ? "bg-red-600 text-white border-red-700 ring-2 ring-rose-300"
                          : "bg-rose-50 text-rose-900 border-rose-200"
                      }`}
                    >
                      {st}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
            <button
              type="button"
              onClick={() => {
                setEditingEntryId(null);
                setEntryPopupMode(null);
              }}
              className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingEntry}
              className={`px-4 py-2 text-xs font-bold text-white rounded-lg cursor-pointer disabled:opacity-50 ${
                entryPopupMode === "SEND"
                  ? "bg-rose-700 hover:bg-rose-800"
                  : "bg-[#2e7d32] hover:bg-[#1b5e20]"
              }`}
            >
              {savingEntry
                ? "Saving..."
                : editingEntryId
                ? "Update Entry"
                : entryPopupMode === "SEND"
                ? "Save Payment Send"
                : "Save Payment Received"}
            </button>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}

export default function BankPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading Bank..." />}>
      <BankContent />
    </Suspense>
  );
}
