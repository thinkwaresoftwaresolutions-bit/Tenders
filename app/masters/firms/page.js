"use client";

import { useState, useEffect, useCallback } from "react";
import { Building2, Plus, Search, Eye, Pencil, Power } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/common/Modal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { Pagination } from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  getFirms,
  createFirm,
  updateFirm,
  toggleFirmStatus,
} from "@/services/firmService";

const initialForm = {
  firmName: "",
};

export default function FirmsPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [firms, setFirms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [viewFirm, setViewFirm] = useState(null);
  const [editingFirm, setEditingFirm] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getFirms();
      setFirms(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load firms.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    getFirms()
      .then(setFirms)
      .catch((err) => toast.error(err?.message || "Failed to load firms."))
      .finally(() => setLoading(false));
  }, [toast]);

  const openAdd = () => {
    setEditingFirm(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEdit = (firm) => {
    setEditingFirm(firm);
    setForm({
      firmName: firm.firmName || "",
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.firmName.trim()) {
      toast.error("Firm Name is required.");
      return;
    }
    setSaving(true);
    try {
      if (editingFirm) {
        await updateFirm(editingFirm.id, { ...editingFirm, firmName: form.firmName });
        toast.success("Firm updated successfully.");
      } else {
        await createFirm({ firmName: form.firmName }, userProfile);
        toast.success("Firm created successfully.");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to save firm.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (firm) => {
    try {
      const next = firm.active === false;
      await toggleFirmStatus(firm.id, next);
      toast.success(`Firm ${next ? "activated" : "deactivated"}.`);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Could not update firm status.");
    }
  };

  const filtered = firms.filter((f) => {
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      (f.firmName || "").toLowerCase().includes(q) ||
      (f.registrationNumber || "").toLowerCase().includes(q) ||
      (f.gstNumber || "").toLowerCase().includes(q) ||
      (f.contactPerson || "").toLowerCase().includes(q);
    const matchesStatus =
      statusFilter === "ALL" ||
      (statusFilter === "ACTIVE" && f.active !== false) ||
      (statusFilter === "INACTIVE" && f.active === false);
    return matchesSearch && matchesStatus;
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
              Add Firm
            </button>
          </div>
        )}

        {/* Filters */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row gap-3">
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by firm name, registration no, GST, contact..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="ALL">All Status</option>
            <option value="ACTIVE">Active Only</option>
            <option value="INACTIVE">Inactive Only</option>
          </select>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading firms..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Building2}
            title="No firms found"
            description="Add your company firms to link them with tenders and partners."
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
                    <th>Firm Name</th>
                    <th>Registration No.</th>
                    <th>GST / PAN</th>
                    <th>Contact Person</th>
                    <th>Mobile / Email</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={7}>{filtered.length} Firm(s) Registered</td>
                  </tr>
                  {paginated.map((firm, idx) => (
                    <tr key={firm.id}>
                      <td className="py-3 px-4 text-slate-500">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {firm.firmName}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {firm.registrationNumber || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{firm.gstNumber || "-"}</div>
                        <div className="text-[11px] text-slate-400">{firm.panNumber || "-"}</div>
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {firm.contactPerson || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        <div>{firm.mobileNumber || "-"}</div>
                        <div className="text-[11px] text-slate-400">{firm.email || "-"}</div>
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={firm.active !== false} type="active" />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewFirm(firm)}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(firm)}
                                className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                                title="Edit"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggleStatus(firm)}
                                className={`p-1.5 rounded-md ${
                                  firm.active !== false
                                    ? "text-slate-500 hover:text-rose-600 hover:bg-rose-50"
                                    : "text-slate-500 hover:text-emerald-600 hover:bg-emerald-50"
                                }`}
                                title={firm.active !== false ? "Deactivate" : "Activate"}
                              >
                                <Power className="h-4 w-4" />
                              </button>
                            </>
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
            />
          </div>
        )}
      </div>

      {/* Add/Edit Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingFirm ? "Edit Firm" : "Add New Firm"}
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
              form="firm-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingFirm ? "Update Firm" : "Create Firm"}
            </button>
          </>
        }
      >
        <form id="firm-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Firm Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="Enter firm name"
              value={form.firmName}
              onChange={(e) => setForm({ ...form, firmName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </form>
      </Modal>

      {/* View Modal */}
      <Modal
        isOpen={Boolean(viewFirm)}
        onClose={() => setViewFirm(null)}
        title={viewFirm?.firmName || "Firm Details"}
        size="md"
      >
        {viewFirm && (
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div>
              <dt className="text-slate-500">Registration Number</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.registrationNumber || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="mt-0.5"><StatusBadge status={viewFirm.active !== false} type="active" /></dd>
            </div>
            <div>
              <dt className="text-slate-500">GST Number</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.gstNumber || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">PAN Number</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.panNumber || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Contact Person</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.contactPerson || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Mobile Number</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.mobileNumber || "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.email || "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Address</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.address || "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Remarks</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewFirm.remarks || "-"}</dd>
            </div>
          </dl>
        )}
      </Modal>
    </DashboardShell>
  );
}
