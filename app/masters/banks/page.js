"use client";

import { useState, useEffect, useMemo } from "react";
import { Landmark, Plus, Search, Pencil, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { BankAccountModal } from "@/components/bank/BankAccountModal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  subscribeToBankAccounts,
  deleteBankAccount,
} from "@/services/bankService";
import { formatCurrency } from "@/utils/formatters";

export default function BanksMasterPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();
  const { firms, branches } = useMasters({ activeOnly: true });

  const [accounts, setAccounts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToBankAccounts((list) => {
      setAccounts(list);
      setLoading(false);
    });
    return () => unsub();
  }, [userProfile]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter((acc) => {
      if (!q) return true;
      return (
        (acc.firmName || "").toLowerCase().includes(q) ||
        (acc.bankName || "").toLowerCase().includes(q) ||
        (acc.accountNumber || "").toLowerCase().includes(q) ||
        (acc.accountType || "").toLowerCase().includes(q) ||
        (acc.ifscCode || "").toLowerCase().includes(q) ||
        (acc.branchName || "").toLowerCase().includes(q)
      );
    });
  }, [accounts, search]);

  const totalOpeningBalance = useMemo(
    () =>
      filtered.reduce((sum, acc) => sum + (Number(acc.openingBalance) || 0), 0),
    [filtered]
  );

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteBankAccount(deleteTarget.id, userProfile);
      toast.success("Bank account deleted.");
      setDeleteTarget(null);
    } catch (err) {
      toast.error(err?.message || "Could not delete bank account.");
    } finally {
      setDeleting(false);
    }
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => {
                setEditingAccount(null);
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Bank Account
            </button>
          </div>
        )}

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
              placeholder="Search Firm, Bank, Account No., Type, IFSC, Branch..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading bank accounts..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No bank accounts found"
            description="Add firm bank accounts with Bank Name, Account No., Type, IFSC and Branch."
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
                    <th className="text-right">5</th>
                    <th>6</th>
                    <th className="text-right">7</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Firm</th>
                    <th>Bank Name</th>
                    <th>Account No.</th>
                    <th>Type</th>
                    <th className="text-right">Opening Balance</th>
                    <th>IFSC / Branch</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={4}>{filtered.length} Bank Account(s)</td>
                    <td className="text-right tabular-nums">
                      {formatCurrency(totalOpeningBalance)}
                    </td>
                    <td colSpan={2} />
                  </tr>
                  {paginated.map((acc, idx) => (
                    <tr key={acc.id}>
                      <td className="py-3 px-4 text-slate-500">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {acc.firmName || "-"}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-800">
                        {acc.bankName || "-"}
                      </td>
                      <td className="py-3 px-4 font-mono text-xs text-slate-700">
                        {acc.accountNumber || "-"}
                      </td>
                      <td className="py-3 px-4 text-xs font-medium text-slate-700">
                        {acc.accountType || "Current"}
                      </td>
                      <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                        {formatCurrency(acc.openingBalance || 0)}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600">
                        <div>{acc.ifscCode || "-"}</div>
                        {acc.branchName && (
                          <div className="text-[11px] text-slate-400">
                            {acc.branchName}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingAccount(acc);
                                setModalOpen(true);
                              }}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="Edit Bank Account"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(acc)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              title="Delete Bank Account"
                            >
                              <Trash2 className="h-4 w-4" />
                            </button>
                          </div>
                        )}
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

      <BankAccountModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        editingAccount={editingAccount}
        firms={firms}
        branches={branches}
        userProfile={userProfile}
      />

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={deleting}
        title="Delete Bank Account"
        message={`Are you sure you want to delete "${deleteTarget?.bankName} - ${deleteTarget?.accountNumber}"?`}
        confirmText="Delete"
      />
    </DashboardShell>
  );
}
