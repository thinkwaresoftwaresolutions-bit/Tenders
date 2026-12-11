"use client";

import { useState, useEffect, useCallback } from "react";
import { Landmark, Plus, Search, Pencil, Power, Trash2 } from "lucide-react";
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
  getDepartments,
  createDepartment,
  updateDepartment,
  toggleDepartmentStatus,
  deleteDepartment,
} from "@/services/departmentService";

const initialForm = {
  departmentName: "",
};

export default function DepartmentsPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [departments, setDepartments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [editingDept, setEditingDept] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getDepartments();
      setDepartments(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load departments.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    getDepartments()
      .then(setDepartments)
      .catch((err) => toast.error(err?.message || "Failed to load departments."))
      .finally(() => setLoading(false));
  }, [toast]);

  const openAdd = () => {
    setEditingDept(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEdit = (dept) => {
    setEditingDept(dept);
    setForm({
      departmentName: dept.departmentName || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.departmentName.trim()) {
      toast.error("Department Name is required.");
      return;
    }
    setSaving(true);
    try {
      if (editingDept) {
        await updateDepartment(editingDept.id, {
          ...editingDept,
          departmentName: form.departmentName,
        });
        toast.success("Department updated successfully.");
      } else {
        await createDepartment({ departmentName: form.departmentName }, userProfile);
        toast.success("Department created successfully.");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to save department.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (dept) => {
    try {
      const next = dept.active === false;
      await toggleDepartmentStatus(dept.id, next);
      toast.success(`Department ${next ? "activated" : "deactivated"}.`);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to update status.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deleteDepartment(deleteTarget.id);
      toast.success("Department deleted.");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Could not delete department.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = departments.filter((d) => {
    const q = search.trim().toLowerCase();
    return (
      !q ||
      (d.departmentName || "").toLowerCase().includes(q) ||
      (d.departmentCode || "").toLowerCase().includes(q) ||
      (d.contactPerson || "").toLowerCase().includes(q)
    );
  });

  const paginated = filtered.slice((page - 1) * pageSize, page * pageSize);

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN, USER_ROLES.MANAGER]}>
      <div className="space-y-5">
        {isAdmin && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={openAdd}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs"
            >
              <Plus className="h-4 w-4" />
              Add Department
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
              placeholder="Search department name, code, contact..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading departments..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Landmark}
            title="No departments found"
            description="Add tender issuing departments such as PWD, Municipal Corp, or private clients."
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Department Name</th>
                    <th>Code</th>
                    <th>Contact Person</th>
                    <th>Phone Number</th>
                    <th>Address</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={7}>{filtered.length} Department(s)</td>
                  </tr>
                  {paginated.map((dept, idx) => (
                    <tr key={dept.id}>
                      <td className="py-3 px-4 text-slate-500">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {dept.departmentName}
                      </td>
                      <td className="py-3 px-4 text-slate-600 font-mono">
                        {dept.departmentCode || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {dept.contactPerson || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {dept.phoneNumber || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600 max-w-xs truncate">
                        {dept.address || "-"}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={dept.active !== false} type="active" />
                      </td>
                      <td className="py-3 px-4 text-right">
                        {isAdmin && (
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEdit(dept)}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="Edit"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggle(dept)}
                              className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md"
                              title={dept.active !== false ? "Deactivate" : "Activate"}
                            >
                              <Power className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(dept)}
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
        title={editingDept ? "Edit Department" : "Add Department"}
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
              form="dept-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingDept ? "Update" : "Create"}
            </button>
          </>
        }
      >
        <form id="dept-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Department Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="Enter department name"
              value={form.departmentName}
              onChange={(e) => setForm({ ...form, departmentName: e.target.value })}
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
        title="Delete Department"
        message={`Are you sure you want to delete department "${deleteTarget?.departmentName}"?`}
        confirmText="Delete"
      />
    </DashboardShell>
  );
}
