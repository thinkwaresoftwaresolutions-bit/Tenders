"use client";

import { useState, useEffect, useCallback, useMemo } from "react";
import { GitBranch, Plus, Search, Pencil, Power, Trash2 } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/common/Modal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  getBranches,
  createBranch,
  updateBranch,
  toggleBranchStatus,
  deleteBranch,
} from "@/services/branchService";

const initialForm = {
  branchName: "",
};

export default function BranchesPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [branches, setBranches] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBranch, setEditingBranch] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getBranches();
      setBranches(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load branches.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    getBranches()
      .then(setBranches)
      .catch((err) => toast.error(err?.message || "Failed to load branches."))
      .finally(() => setLoading(false));
  }, [toast]);

  const openAdd = () => {
    setEditingBranch(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEdit = (branch) => {
    setEditingBranch(branch);
    setForm({
      branchName: branch.branchName || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.branchName.trim()) {
      toast.error("Branch Name is required.");
      return;
    }
    setSaving(true);
    try {
      if (editingBranch) {
        await updateBranch(editingBranch.id, {
          ...editingBranch,
          branchName: form.branchName,
        });
        toast.success("Branch updated successfully.");
      } else {
        await createBranch({ branchName: form.branchName }, userProfile);
        toast.success("Branch created successfully.");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to save branch.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (branch) => {
    try {
      const next = branch.active === false;
      await toggleBranchStatus(branch.id, next);
      toast.success(`Branch ${next ? "activated" : "deactivated"}.`);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to update status.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteBranch(deleteTarget.id);
      toast.success("Branch deleted.");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Could not delete branch.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return branches.filter(
      (b) => !q || (b.branchName || "").toLowerCase().includes(q)
    );
  }, [branches, search]);

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add Branch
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
              placeholder="Search by branch name..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading branches..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={GitBranch}
            title="No branches found"
            description="Add branches using the Add Branch button."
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
                    <th className="text-right">3</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Branch Name</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={3}>{filtered.length} Branch(es)</td>
                  </tr>
                  {paginated.map((branch, idx) => (
                    <tr key={branch.id}>
                      <td className="py-3 px-4 text-slate-500">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {branch.branchName}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge
                          status={branch.active !== false}
                          type="active"
                        />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(branch)}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggle(branch)}
                              className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md"
                              title={
                                branch.active !== false
                                  ? "Deactivate"
                                  : "Activate"
                              }
                            >
                              <Power className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(branch)}
                              className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                              title="Delete"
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

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingBranch ? "Edit Branch" : "Add Branch"}
        size="md"
        footer={
          <>
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="branch-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingBranch ? "Update" : "Create"}
            </button>
          </>
        }
      >
        <form id="branch-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Branch Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="Enter branch name"
              value={form.branchName}
              onChange={(e) => setForm({ ...form, branchName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Branch"
        message={`Are you sure you want to delete branch "${deleteTarget?.branchName}"?`}
        confirmText="Delete"
      />
    </DashboardShell>
  );
}
