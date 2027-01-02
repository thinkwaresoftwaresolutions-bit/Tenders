"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Plus, ChevronDown, X, Upload, Image as ImageIcon, FileText } from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  generateNextTenderUniqueId,
  createTender,
  updateTender,
} from "@/services/tenderService";
import { openDocumentUrl } from "@/services/storageService";
import { getLocations, createLocation } from "@/services/locationService";
import { getRecordPartnerIds } from "@/services/partnerService";

function TenderFormModalInner({
  onClose,
  editingTender,
  firms,
  partners,
  departments,
  workTypes,
  onSaved,
}) {
  const { userProfile } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState(() =>
    editingTender
      ? {
          uniqueId: editingTender.uniqueId || "",
          tenderNumber: editingTender.tenderNumber || "",
          firmId: editingTender.firmId || "",
          partnerIds: getRecordPartnerIds(editingTender),
          location: editingTender.location || "",
          departmentId: editingTender.departmentId || "",
          workTypeId: editingTender.workTypeId || "",
          emdAmount: editingTender.emdAmount ?? "",
          tenderValue: editingTender.tenderValue ?? "",
          tenderStartDate: editingTender.tenderStartDate || "",
          tenderEndDate: editingTender.tenderEndDate || "",
          remarks: editingTender.remarks || "",
        }
      : {
          uniqueId: "",
          tenderNumber: "",
          firmId: "",
          partnerIds: [],
          location: "",
          departmentId: "",
          workTypeId: "",
          emdAmount: "",
          tenderValue: "",
          tenderStartDate: "",
          tenderEndDate: "",
          remarks: "",
        }
  );
  const [loadingId, setLoadingId] = useState(!editingTender);
  const [saving, setSaving] = useState(false);
  const [tenderPhotoFile, setTenderPhotoFile] = useState(null);
  const [tenderPhotoPreview, setTenderPhotoPreview] = useState("");
  const [partnerMenuOpen, setPartnerMenuOpen] = useState(false);
  const partnerMenuRef = useRef(null);

  useEffect(() => {
    return () => {
      if (tenderPhotoPreview) {
        URL.revokeObjectURL(tenderPhotoPreview);
      }
    };
  }, [tenderPhotoPreview]);

  useEffect(() => {
    if (!partnerMenuOpen) return;
    const handleOutside = (event) => {
      if (partnerMenuRef.current && !partnerMenuRef.current.contains(event.target)) {
        setPartnerMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [partnerMenuOpen]);

  const togglePartner = (partnerId) => {
    setForm((prev) => {
      const current = prev.partnerIds || [];
      const exists = current.includes(partnerId);
      return {
        ...prev,
        partnerIds: exists
          ? current.filter((id) => id !== partnerId)
          : [...current, partnerId],
      };
    });
  };

  const selectedPartnerItems = useMemo(() => {
    const ids = form.partnerIds || [];
    const fallbackNames = Array.isArray(editingTender?.partnerNames)
      ? editingTender.partnerNames
      : editingTender?.partnerName
        ? String(editingTender.partnerName)
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean)
        : [];
    const oldIds = getRecordPartnerIds(editingTender);
    return ids.map((id) => {
      const match = partners.find((p) => p.id === id);
      if (match) return { id, partnerName: match.partnerName };
      const oldIdx = oldIds.indexOf(id);
      return { id, partnerName: (oldIdx >= 0 && fallbackNames[oldIdx]) || id };
    });
  }, [form.partnerIds, partners, editingTender]);

  const [locations, setLocations] = useState([]);
  const [addingLocation, setAddingLocation] = useState(false);
  const [newLocationName, setNewLocationName] = useState("");
  const [savingLocation, setSavingLocation] = useState(false);

  useEffect(() => {
    let active = true;
    getLocations({ activeOnly: true })
      .then((list) => {
        if (active) setLocations(list);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const locationOptions = useMemo(() => {
    const names = locations.map((l) => (l.name || "").trim()).filter(Boolean);
    const editLoc = (editingTender?.location || "").trim();
    if (editLoc && !names.some((n) => n.toLowerCase() === editLoc.toLowerCase())) {
      names.push(editLoc);
    }
    return names.sort((a, b) => a.localeCompare(b));
  }, [locations, editingTender]);

  const handleAddNewLocation = async () => {
    const clean = newLocationName.trim();
    if (!clean) {
      toast.error("Please enter a location name.");
      return;
    }
    setSavingLocation(true);
    try {
      const created = await createLocation(clean, userProfile);
      setLocations((prev) => {
        const exists = prev.some(
          (l) => (l.name || "").trim().toLowerCase() === created.name.toLowerCase()
        );
        return exists ? prev : [...prev, created];
      });
      setForm((prev) => ({ ...prev, location: created.name }));
      setNewLocationName("");
      setAddingLocation(false);
      toast.success(`Location "${created.name}" added.`);
    } catch (err) {
      toast.error(err?.message || "Failed to add location.");
    } finally {
      setSavingLocation(false);
    }
  };

  useEffect(() => {
    if (editingTender) return;
    let active = true;
    generateNextTenderUniqueId()
      .then((id) => {
        if (active) setForm((prev) => ({ ...prev, uniqueId: id }));
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoadingId(false);
      });
    return () => {
      active = false;
    };
  }, [editingTender]);

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!form.tenderNumber.trim()) {
      toast.error("Tender Number is required.");
      return;
    }
    if (!form.firmId || !form.departmentId || !form.workTypeId) {
      toast.error("Please select Firm, Department, and Work Type.");
      return;
    }
    if (!form.location.trim()) {
      toast.error("Location is required.");
      return;
    }
    if (Number(form.emdAmount || 0) < 0 || Number(form.tenderValue || 0) < 0) {
      toast.error("Amounts cannot be negative.");
      return;
    }

    const firmObj = firms.find((f) => f.id === form.firmId);
    const deptObj = departments.find((d) => d.id === form.departmentId);
    const wtObj = workTypes.find((w) => w.id === form.workTypeId);

    const payload = {
      ...form,
      firmName: firmObj?.firmName || editingTender?.firmName || "",
      partnerIds: selectedPartnerItems.map((p) => p.id),
      partnerNames: selectedPartnerItems.map((p) => p.partnerName),
      partnerId: selectedPartnerItems[0]?.id || "",
      partnerName: selectedPartnerItems.map((p) => p.partnerName).join(", "),
      departmentName: deptObj?.departmentName || editingTender?.departmentName || "",
      workTypeName: wtObj?.name || editingTender?.workTypeName || "",
    };

    setSaving(true);
    try {
      if (editingTender) {
        await updateTender(editingTender, payload, tenderPhotoFile, userProfile);
        toast.success(`Tender ${editingTender.uniqueId} updated.`);
      } else {
        const created = await createTender(payload, tenderPhotoFile, userProfile);
        toast.success(`Tender ${created.uniqueId} created.`);
      }
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to save tender.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      isOpen={true}
      onClose={onClose}
      title={editingTender ? `Edit Tender (${editingTender.uniqueId})` : "Add New Tender"}
      subtitle="Enter tender details below."
      size="xl"
      footer={
        <>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            form="tender-form"
            disabled={saving || loadingId}
            className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
          >
            {saving ? "Saving..." : editingTender ? "Update Tender" : "Save Tender"}
          </button>
        </>
      }
    >
      <form id="tender-form" onSubmit={handleSubmit} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Unique ID (Auto-Generated)
          </label>
          <input
            type="text"
            readOnly
            value={loadingId ? "Generating..." : form.uniqueId}
            className="w-full px-3 py-2 text-sm font-mono bg-slate-100 border border-slate-300 rounded-lg text-slate-700"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tender Number <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            required
            value={form.tenderNumber}
            onChange={(e) => setForm({ ...form, tenderNumber: e.target.value })}
            placeholder="e.g. NIT/PWD/2026/45"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Firm Name <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={form.firmId}
            onChange={(e) => setForm({ ...form, firmId: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">-- Select Firm --</option>
            {firms.map((f) => (
              <option key={f.id} value={f.id}>
                {f.firmName}
              </option>
            ))}
          </select>
        </div>

        <div ref={partnerMenuRef} className="relative">
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="block text-xs font-medium text-slate-700">
              Partner Name
            </label>
            {selectedPartnerItems.length > 0 && (
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, partnerIds: [] }))}
                className="text-[11px] font-medium text-slate-500 hover:text-rose-600"
              >
                Clear ({selectedPartnerItems.length})
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPartnerMenuOpen((prev) => !prev)}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-left flex items-center justify-between gap-2 focus:outline-none focus:border-[#0b6e4f]"
          >
            <span
              className={`truncate ${
                selectedPartnerItems.length === 0 ? "text-slate-700" : "text-slate-900 font-medium"
              }`}
            >
              {selectedPartnerItems.length === 0
                ? "-- None / Direct --"
                : selectedPartnerItems.map((p) => p.partnerName).join(", ")}
            </span>
            <ChevronDown
              className={`h-4 w-4 text-slate-500 shrink-0 transition-transform ${
                partnerMenuOpen ? "rotate-180" : ""
              }`}
            />
          </button>

          {partnerMenuOpen && (
            <div className="absolute left-0 right-0 z-30 mt-1 bg-white border border-slate-300 rounded-lg shadow-lg p-1.5 max-h-52 overflow-y-auto space-y-1">
              <button
                type="button"
                onClick={() => {
                  setForm((prev) => ({ ...prev, partnerIds: [] }));
                  setPartnerMenuOpen(false);
                }}
                className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs transition-colors ${
                  selectedPartnerItems.length === 0
                    ? "bg-emerald-50 text-[#063b2b] font-semibold"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                -- None / Direct --
              </button>
              {partners.length === 0 ? (
                <p className="px-2.5 py-2 text-xs text-slate-400">No partners available.</p>
              ) : (
                partners.map((p) => {
                  const checked = (form.partnerIds || []).includes(p.id);
                  return (
                    <label
                      key={p.id}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md text-xs cursor-pointer transition-colors ${
                        checked
                          ? "bg-emerald-50 text-[#063b2b] font-semibold"
                          : "text-slate-700 hover:bg-slate-50"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePartner(p.id)}
                        className="rounded border-slate-300 text-[#0b6e4f] focus:ring-[#0b6e4f]"
                      />
                      <span className="truncate">{p.partnerName}</span>
                    </label>
                  );
                })
              )}
            </div>
          )}

          {selectedPartnerItems.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1.5">
              {selectedPartnerItems.map((p) => (
                <span
                  key={p.id}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium bg-emerald-50 text-[#063b2b] border border-emerald-200"
                >
                  <span>{p.partnerName}</span>
                  <button
                    type="button"
                    onClick={() => togglePartner(p.id)}
                    className="text-[#063b2b]/70 hover:text-rose-600"
                    title="Remove partner"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Department <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={form.departmentId}
            onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">-- Select Department --</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>
                {d.departmentName}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Work Type <span className="text-rose-500">*</span>
          </label>
          <select
            required
            value={form.workTypeId}
            onChange={(e) => setForm({ ...form, workTypeId: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">-- Select Work Type --</option>
            {workTypes.map((w) => (
              <option key={w.id} value={w.id}>
                {w.name}
              </option>
            ))}
          </select>
        </div>

        <div>
          <div className="flex items-center justify-between gap-2 mb-1">
            <label className="block text-xs font-medium text-slate-700">
              Location <span className="text-rose-500">*</span>
            </label>
            <button
              type="button"
              onClick={() => {
                setAddingLocation((prev) => !prev);
                setNewLocationName("");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[#0b6e4f] hover:bg-[#08523b] text-white text-[11px] font-semibold shadow-2xs transition-colors cursor-pointer"
            >
              <Plus className="h-3 w-3" />
              Add New Location
            </button>
          </div>
          <select
            required
            value={form.location}
            onChange={(e) => setForm({ ...form, location: e.target.value })}
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
          >
            <option value="">-- Select Location --</option>
            {locationOptions.map((locName) => (
              <option key={locName} value={locName}>
                {locName}
              </option>
            ))}
          </select>

          {addingLocation && (
            <div className="mt-2 flex items-center gap-1.5">
              <input
                type="text"
                autoFocus
                value={newLocationName}
                onChange={(e) => setNewLocationName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    handleAddNewLocation();
                  }
                }}
                placeholder="Enter new location..."
                className="flex-1 min-w-0 px-2.5 py-1.5 text-xs border border-[#0b6e4f] rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]/15"
              />
              <button
                type="button"
                disabled={savingLocation}
                onClick={handleAddNewLocation}
                className="px-2.5 py-1.5 text-xs font-semibold text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50 shrink-0"
              >
                {savingLocation ? "..." : "Add"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setAddingLocation(false);
                  setNewLocationName("");
                }}
                className="px-2 py-1.5 text-xs font-medium text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg shrink-0"
              >
                Cancel
              </button>
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            Tender Value (₹) <span className="text-rose-500">*</span>
          </label>
          <input
            type="number"
            required
            min="0"
            step="0.01"
            value={form.tenderValue}
            onChange={(e) => setForm({ ...form, tenderValue: e.target.value })}
            placeholder="0.00"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-700 mb-1">
            EMD Amount (₹) <span className="text-rose-500">*</span>
          </label>
          <input
            type="number"
            required
            min="0"
            step="0.01"
            value={form.emdAmount}
            onChange={(e) => setForm({ ...form, emdAmount: e.target.value })}
            placeholder="0.00"
            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div className="sm:col-span-2 lg:col-span-3 pt-1">
          <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700 mb-1.5">
            <ImageIcon className="h-3.5 w-3.5 text-[#0b6e4f]" />
            <span>Upload Tender Photo / Document (Optional)</span>
          </label>
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 p-3 rounded-xl border border-dashed border-emerald-300 bg-emerald-50/40">
            <label className="inline-flex items-center gap-2 px-3.5 py-2 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold rounded-lg shadow-2xs cursor-pointer shrink-0">
              <Upload className="h-3.5 w-3.5" />
              <span>{tenderPhotoFile ? "Change Photo" : "Choose Tender Photo"}</span>
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={(e) => {
                  const file = e.target.files?.[0] || null;
                  e.target.value = "";
                  if (!file) return;
                  if (tenderPhotoPreview) URL.revokeObjectURL(tenderPhotoPreview);
                  setTenderPhotoFile(file);
                  if ((file.type || "").startsWith("image/")) {
                    setTenderPhotoPreview(URL.createObjectURL(file));
                  } else {
                    setTenderPhotoPreview("");
                  }
                }}
                className="hidden"
              />
            </label>

            {tenderPhotoFile ? (
              <div className="flex items-center gap-3 flex-1 min-w-0">
                {tenderPhotoPreview ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={tenderPhotoPreview}
                    alt="Tender preview"
                    className="h-12 w-12 rounded-lg object-cover border border-emerald-200 shrink-0"
                  />
                ) : (
                  <div className="h-10 w-10 rounded-lg bg-white border border-slate-200 flex items-center justify-center shrink-0">
                    <FileText className="h-5 w-5 text-[#0b6e4f]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-semibold text-slate-900 truncate">
                    {tenderPhotoFile.name}
                  </p>
                  <p className="text-[11px] text-slate-500">
                    {(tenderPhotoFile.size / 1024).toFixed(1)} KB
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    if (tenderPhotoPreview) URL.revokeObjectURL(tenderPhotoPreview);
                    setTenderPhotoFile(null);
                    setTenderPhotoPreview("");
                  }}
                  className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                  title="Remove selected photo"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            ) : editingTender?.documentUrl ? (
              <div className="flex items-center gap-2.5 flex-1 min-w-0">
                <span className="text-xs text-slate-600 truncate">
                  Current: {editingTender.documentName || "Tender Photo"}
                </span>
                <button
                  type="button"
                  onClick={() => openDocumentUrl(editingTender.documentUrl)}
                  className="px-2.5 py-1 text-[11px] font-bold text-[#0b6e4f] bg-white border border-emerald-300 rounded-md hover:bg-emerald-50 shrink-0 cursor-pointer"
                >
                  View
                </button>
              </div>
            ) : (
              <span className="text-xs text-slate-500">
                Supports JPG, PNG, WEBP, PDF
              </span>
            )}
          </div>
        </div>
      </form>
    </Modal>
  );
}

export function TenderFormModal({
  isOpen,
  onClose,
  editingTender = null,
  firms = [],
  partners = [],
  departments = [],
  workTypes = [],
  onSaved,
}) {
  if (!isOpen) return null;
  return (
    <TenderFormModalInner
      key={editingTender?.id || "new-tender"}
      onClose={onClose}
      editingTender={editingTender}
      firms={firms}
      partners={partners}
      departments={departments}
      workTypes={workTypes}
      onSaved={onSaved}
    />
  );
}
