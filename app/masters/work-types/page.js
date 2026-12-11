"use client";

import { useState, useEffect, useCallback } from "react";
import { Briefcase, Plus, Pencil, Power, Trash2, Sparkles } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/common/Modal";
import { ConfirmDialog } from "@/components/common/ConfirmDialog";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  getWorkTypes,
  createWorkType,
  updateWorkType,
  toggleWorkTypeStatus,
  deleteWorkType,
  seedDefaultWorkTypes,
} from "@/services/workTypeService";

export default function WorkTypesPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState({ name: "" });
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getWorkTypes();
      setItems(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load work types.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    getWorkTypes()
      .then(setItems)
      .catch((err) => toast.error(err?.message || "Failed to load work types."))
      .finally(() => setLoading(false));
  }, [toast]);

  const handleSeedDefaults = async () => {
    setSaving(true);
    try {
      const count = await seedDefaultWorkTypes(userProfile);
      toast.success(
        count > 0
          ? `Added ${count} default work categories.`
          : "All default categories already exist."
      );
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to seed categories.");
    } finally {
      setSaving(false);
    }
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Work Type Name is required.");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateWorkType(editing.id, {
          ...editing,
          name: form.name,
        });
        toast.success("Work type updated.");
      } else {
        await createWorkType({ name: form.name }, userProfile);
        toast.success("Work type added.");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to save work type.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (wt) => {
    try {
      const next = wt.active === false;
      await toggleWorkTypeStatus(wt.id, next);
      toast.success(`Work type ${next ? "activated" : "deactivated"}.`);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to update status.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteWorkType(deleteTarget.id);
      toast.success("Work type deleted.");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Could not delete work type.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        {isAdmin && (
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={handleSeedDefaults}
              disabled={saving}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-sm font-medium rounded-lg"
            >
              <Sparkles className="h-4 w-4 text-[#0b6e4f]" />
              Load Defaults
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(null);
                setForm({ name: "" });
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs"
            >
              <Plus className="h-4 w-4" />
              Add Work Type
            </button>
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Loading work types..." />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Briefcase}
            title="No work types configured"
            description="Add work categories or load standard categories to use them in tenders."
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Work Type</th>
                    <th>Description</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={4}>{items.length} Work Category(ies)</td>
                  </tr>
                  {items.map((wt, idx) => (
                    <tr key={wt.id}>
                    <td className="py-3 px-4 text-slate-500">{items.length - idx}</td>
                    <td className="py-3 px-4 font-semibold text-slate-900">{wt.name}</td>
                    <td className="py-3 px-4 text-slate-600">{wt.description || "-"}</td>
                    <td className="py-3 px-4">
                      <StatusBadge status={wt.active !== false} type="active" />
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isAdmin && (
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(wt);
                              setForm({ name: wt.name || "" });
                              setModalOpen(true);
                            }}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="Edit"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggle(wt)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md"
                            title={wt.active !== false ? "Deactivate" : "Activate"}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(wt)}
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
          </div>
        )}
      </div>

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? "Edit Work Type" : "Add Work Type"}
        size="sm"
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
              form="wt-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save"}
            </button>
          </>
        }
      >
        <form id="wt-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Work Type Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="e.g. Civil Work"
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
        title="Delete Work Type"
        message={`Are you sure you want to delete "${deleteTarget?.name}"?`}
        confirmText="Delete"
      />
    </DashboardShell>
  );
}
