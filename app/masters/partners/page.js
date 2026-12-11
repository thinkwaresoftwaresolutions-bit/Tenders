"use client";

import { useState, useEffect, useCallback } from "react";
import { Users, Plus, Search, Eye, Pencil, Power, Trash2 } from "lucide-react";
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
import { getFirms } from "@/services/firmService";
import {
  getPartners,
  createPartner,
  updatePartner,
  togglePartnerStatus,
  deletePartner,
  getPartnerFirmIds,
} from "@/services/partnerService";

const initialForm = {
  partnerName: "",
  associatedFirmIds: [],
};

export default function PartnersPage() {
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const [partners, setPartners] = useState([]);
  const [firms, setFirms] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [firmFilter, setFirmFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const pageSize = 10;

  const [modalOpen, setModalOpen] = useState(false);
  const [viewPartner, setViewPartner] = useState(null);
  const [editingPartner, setEditingPartner] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [pData, fData] = await Promise.all([getPartners(), getFirms()]);
      setPartners(pData);
      setFirms(fData);
    } catch (err) {
      toast.error(err?.message || "Failed to load partners.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    Promise.all([getPartners(), getFirms()])
      .then(([pData, fData]) => {
        setPartners(pData);
        setFirms(fData);
      })
      .catch((err) => toast.error(err?.message || "Failed to load partners."))
      .finally(() => setLoading(false));
  }, [toast]);

  const openAdd = () => {
    setEditingPartner(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEdit = (partner) => {
    setEditingPartner(partner);
    setForm({
      partnerName: partner.partnerName || "",
      associatedFirmIds: getPartnerFirmIds(partner),
    });
    setModalOpen(true);
  };

  const toggleFirmSelection = (firmId) => {
    setForm((prev) => {
      const current = prev.associatedFirmIds || [];
      const exists = current.includes(firmId);
      return {
        ...prev,
        associatedFirmIds: exists
          ? current.filter((id) => id !== firmId)
          : [...current, firmId],
      };
    });
  };

  const getPartnerFirmNames = (partner) => {
    const ids = getPartnerFirmIds(partner);
    if (ids.length > 0 && firms.length > 0) {
      const resolved = ids
        .map((id) => firms.find((f) => f.id === id)?.firmName)
        .filter(Boolean);
      if (resolved.length > 0) return resolved;
    }
    if (Array.isArray(partner.associatedFirmNames) && partner.associatedFirmNames.length > 0) {
      return partner.associatedFirmNames;
    }
    return partner.associatedFirmName ? [partner.associatedFirmName] : [];
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.partnerName.trim()) {
      toast.error("Partner Name is required.");
      return;
    }
    const selectedFirms = firms.filter((f) =>
      (form.associatedFirmIds || []).includes(f.id)
    );
    const payload = {
      ...(editingPartner || {}),
      partnerName: form.partnerName,
      associatedFirmIds: selectedFirms.map((f) => f.id),
      associatedFirmNames: selectedFirms.map((f) => f.firmName),
      associatedFirmId: selectedFirms[0]?.id || "",
      associatedFirmName: selectedFirms.map((f) => f.firmName).join(", "),
    };

    setSaving(true);
    try {
      if (editingPartner) {
        await updatePartner(editingPartner.id, payload);
        toast.success("Partner updated successfully.");
      } else {
        await createPartner(payload, userProfile);
        toast.success("Partner created successfully.");
      }
      setModalOpen(false);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to save partner.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggle = async (partner) => {
    try {
      const next = partner.active === false;
      await togglePartnerStatus(partner.id, next);
      toast.success(`Partner ${next ? "activated" : "deactivated"}.`);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Failed to update partner status.");
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      await deletePartner(deleteTarget.id);
      toast.success("Partner deleted.");
      setDeleteTarget(null);
      loadData();
    } catch (err) {
      toast.error(err?.message || "Could not delete partner.");
    } finally {
      setSaving(false);
    }
  };

  const filtered = partners.filter((p) => {
    const q = search.trim().toLowerCase();
    const firmNamesText = getPartnerFirmNames(p).join(", ").toLowerCase();
    const matchesSearch =
      !q ||
      (p.partnerName || "").toLowerCase().includes(q) ||
      (p.mobileNumber || "").toLowerCase().includes(q) ||
      (p.email || "").toLowerCase().includes(q) ||
      firmNamesText.includes(q);
    const matchesFirm =
      firmFilter === "ALL" || getPartnerFirmIds(p).includes(firmFilter);
    return matchesSearch && matchesFirm;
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
              Add Partner
            </button>
          </div>
        )}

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
              placeholder="Search partner name, mobile, email, firm..."
              className="w-full pl-9 pr-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <select
            value={firmFilter}
            onChange={(e) => {
              setFirmFilter(e.target.value);
              setPage(1);
            }}
            className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="ALL">All Firms</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.firmName}
              </option>
            ))}
          </select>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading partners..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No partners found"
            description="Create partner records to assign them during tender creation."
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
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Partner Name</th>
                    <th>Associated Firms</th>
                    <th>Mobile Number</th>
                    <th>Email</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={6}>{filtered.length} Partner(s)</td>
                  </tr>
                  {paginated.map((partner, idx) => (
                    <tr key={partner.id}>
                      <td className="py-3 px-4 text-slate-500">
                        {filtered.length - ((page - 1) * pageSize + idx)}
                      </td>
                      <td className="py-3 px-4 font-semibold text-slate-900">
                        {partner.partnerName}
                      </td>
                      <td className="py-3 px-4 text-slate-700">
                        {getPartnerFirmNames(partner).length === 0 ? (
                          "-"
                        ) : (
                          <div className="flex flex-wrap gap-1">
                            {getPartnerFirmNames(partner).map((name) => (
                              <span
                                key={name}
                                className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-[#063b2b] border border-emerald-200"
                              >
                                {name}
                              </span>
                            ))}
                          </div>
                        )}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {partner.mobileNumber || "-"}
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {partner.email || "-"}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={partner.active !== false} type="active" />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setViewPartner(partner)}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View"
                          >
                            <Eye className="h-4 w-4" />
                          </button>
                          {isAdmin && (
                            <>
                              <button
                                type="button"
                                onClick={() => openEdit(partner)}
                                className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                                title="Edit"
                              >
                                <Pencil className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleToggle(partner)}
                                className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md"
                                title={partner.active !== false ? "Deactivate" : "Activate"}
                              >
                                <Power className="h-4 w-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteTarget(partner)}
                                className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                                title="Delete"
                              >
                                <Trash2 className="h-4 w-4" />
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

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingPartner ? "Edit Partner" : "Add New Partner"}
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
              form="partner-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingPartner ? "Update Partner" : "Create Partner"}
            </button>
          </>
        }
      >
        <form id="partner-form" onSubmit={handleSave} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Partner Name <span className="text-rose-500">*</span>
            </label>
            <input
              type="text"
              required
              autoFocus
              placeholder="Enter partner name"
              value={form.partnerName}
              onChange={(e) => setForm({ ...form, partnerName: e.target.value })}
              className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="block text-xs font-medium text-slate-700">
                Associated Firms{" "}
                <span className="text-[11px] font-normal text-slate-500">
                  ({(form.associatedFirmIds || []).length} selected)
                </span>
              </label>
              {firms.length > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    setForm((prev) => ({
                      ...prev,
                      associatedFirmIds:
                        (prev.associatedFirmIds || []).length === firms.length
                          ? []
                          : firms.map((f) => f.id),
                    }))
                  }
                  className="text-[11px] font-medium text-[#0b6e4f] hover:underline"
                >
                  {(form.associatedFirmIds || []).length === firms.length
                    ? "Clear All"
                    : "Select All"}
                </button>
              )}
            </div>
            <div className="max-h-48 overflow-y-auto border border-slate-300 rounded-lg p-2.5 space-y-1.5 bg-slate-50">
              {firms.length === 0 ? (
                <p className="text-xs text-slate-400">No firms available.</p>
              ) : (
                firms.map((f) => {
                  const checked = (form.associatedFirmIds || []).includes(f.id);
                  return (
                    <label
                      key={f.id}
                      className={`flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                        checked
                          ? "bg-emerald-50 text-[#063b2b] font-semibold border border-emerald-200"
                          : "text-slate-700 hover:bg-white border border-transparent"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleFirmSelection(f.id)}
                        className="rounded border-slate-300 text-[#0b6e4f] focus:ring-[#0b6e4f]"
                      />
                      <span className="truncate">{f.firmName}</span>
                    </label>
                  );
                })
              )}
            </div>
            <p className="text-[11px] text-slate-500 mt-1">
              Ek partner ke liye ek ya multiple firms select kar sakte hain.
            </p>
          </div>
        </form>
      </Modal>

      <Modal
        isOpen={Boolean(viewPartner)}
        onClose={() => setViewPartner(null)}
        title={viewPartner?.partnerName || "Partner Details"}
        size="md"
      >
        {viewPartner && (
          <dl className="grid grid-cols-2 gap-3 text-xs">
            <div className="col-span-2">
              <dt className="text-slate-500">Associated Firms</dt>
              <dd className="font-medium text-slate-900 mt-1">
                {getPartnerFirmNames(viewPartner).length === 0 ? (
                  "-"
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {getPartnerFirmNames(viewPartner).map((name) => (
                      <span
                        key={name}
                        className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-[#063b2b] border border-emerald-200"
                      >
                        {name}
                      </span>
                    ))}
                  </div>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-slate-500">Status</dt>
              <dd className="mt-0.5"><StatusBadge status={viewPartner.active !== false} type="active" /></dd>
            </div>
            <div>
              <dt className="text-slate-500">Mobile Number</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewPartner.mobileNumber || "-"}</dd>
            </div>
            <div>
              <dt className="text-slate-500">Email</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewPartner.email || "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Address</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewPartner.address || "-"}</dd>
            </div>
            <div className="col-span-2">
              <dt className="text-slate-500">Remarks</dt>
              <dd className="font-medium text-slate-900 mt-0.5">{viewPartner.remarks || "-"}</dd>
            </div>
          </dl>
        )}
      </Modal>

      <ConfirmDialog
        isOpen={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        loading={saving}
        title="Delete Partner"
        message={`Are you sure you want to delete partner "${deleteTarget?.partnerName}"?`}
        confirmText="Delete"
      />
    </DashboardShell>
  );
}
