"use client";

import { useState, useEffect, useMemo } from "react";
import Link from "next/link";
import { Phone, Search, Eye, Pencil, Users, Download } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { TENDER_STATUS_LABELS } from "@/constants/tenderConstants";
import {
  subscribeToTenders,
  filterTendersForUser,
  updateTenderStaffContacts,
} from "@/services/tenderService";
import { exportRowsToExcel } from "@/utils/excelExport";
import {
  getTodayISO,
  isValidOptionalPhone,
  sanitizePhoneInput,
} from "@/utils/formatters";

const CONTACT_HEAD_FIELDS = [
  {
    label: "Department Head",
    nameKey: "deptHeadName",
    mobKey: "deptHeadMobile",
    cardClass: "border-emerald-200 bg-emerald-50/40",
    headerClass: "border-emerald-200 text-[#065f46]",
    dotClass: "bg-emerald-600",
  },
  {
    label: "Tender Head",
    nameKey: "tenderHeadName",
    mobKey: "tenderHeadMobile",
    cardClass: "border-indigo-200 bg-indigo-50/40",
    headerClass: "border-indigo-200 text-indigo-900",
    dotClass: "bg-indigo-600",
  },
  {
    label: "Bill Head",
    nameKey: "companySupervisorName",
    mobKey: "companySupervisorMobile",
    cardClass: "border-rose-200 bg-rose-50/40",
    headerClass: "border-rose-200 text-rose-900",
    dotClass: "bg-rose-600",
  },
  {
    label: "Field Work Head",
    nameKey: "fieldWorkHeadName",
    mobKey: "fieldWorkHeadMobile",
    cardClass: "border-amber-200 bg-amber-50/40",
    headerClass: "border-amber-200 text-amber-900",
    dotClass: "bg-amber-600",
  },
];

function hasAnyStaffContact(t) {
  return CONTACT_HEAD_FIELDS.some(
    (f) => Boolean(t?.[f.nameKey]) || Boolean(t?.[f.mobKey])
  );
}

export default function StaffPhonesPage() {
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const [tenders, setTenders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [contactFilter, setContactFilter] = useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [editingTender, setEditingTender] = useState(null);
  const [contactForm, setContactForm] = useState({});
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!userProfile) return;
    const unsub = subscribeToTenders((list) => {
      setTenders(filterTendersForUser(list, userProfile));
      setLoading(false);
    });
    return () => unsub();
  }, [userProfile]);

  const scopedTenders = useMemo(
    () => tenders.filter((t) => matchesHubContext(t, hubContext)),
    [tenders, hubContext]
  );

  const stats = useMemo(() => {
    const withContacts = scopedTenders.filter(hasAnyStaffContact).length;
    return {
      total: scopedTenders.length,
      withContacts,
      missing: scopedTenders.length - withContacts,
    };
  }, [scopedTenders]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return scopedTenders.filter((t) => {
      if (contactFilter === "WITH_CONTACTS" && !hasAnyStaffContact(t)) {
        return false;
      }
      if (contactFilter === "MISSING" && hasAnyStaffContact(t)) {
        return false;
      }
      if (!q) return true;
      return (
        (t.uniqueId || "").toLowerCase().includes(q) ||
        (t.tenderNumber || "").toLowerCase().includes(q) ||
        (t.firmName || "").toLowerCase().includes(q) ||
        (t.partnerName || "").toLowerCase().includes(q) ||
        (t.departmentName || "").toLowerCase().includes(q) ||
        (t.workTypeName || "").toLowerCase().includes(q) ||
        (t.location || "").toLowerCase().includes(q) ||
        CONTACT_HEAD_FIELDS.some(
          (f) =>
            (t[f.nameKey] || "").toLowerCase().includes(q) ||
            (t[f.mobKey] || "").toLowerCase().includes(q)
        )
      );
    });
  }, [scopedTenders, contactFilter, search]);

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const openEditModal = (t) => {
    setEditingTender(t);
    setContactForm({
      deptHeadName: t.deptHeadName || "",
      deptHeadMobile: t.deptHeadMobile || "",
      tenderHeadName: t.tenderHeadName || "",
      tenderHeadMobile: t.tenderHeadMobile || "",
      fieldWorkHeadName: t.fieldWorkHeadName || "",
      fieldWorkHeadMobile: t.fieldWorkHeadMobile || "",
      companySupervisorName: t.companySupervisorName || "",
      companySupervisorMobile: t.companySupervisorMobile || "",
    });
  };

  const handleSaveContacts = async (e) => {
    e.preventDefault();
    if (!editingTender) return;
    for (const f of CONTACT_HEAD_FIELDS) {
      if (!isValidOptionalPhone(contactForm[f.mobKey])) {
        toast.error(`${f.label} Mobile Number must be exactly 10 digits.`);
        return;
      }
    }
    setSaving(true);
    try {
      await updateTenderStaffContacts(editingTender, contactForm, userProfile);
      toast.success(
        `Staff phone numbers updated for ${editingTender.uniqueId}.`
      );
      setEditingTender(null);
    } catch (err) {
      toast.error(err?.message || "Failed to update staff phone numbers.");
    } finally {
      setSaving(false);
    }
  };

  const handleExportExcel = () => {
    if (filtered.length === 0) {
      toast.error("No data available to export.");
      return;
    }
    try {
      const rows = filtered.map((t, i) => ({
        "S.No": filtered.length - i,
        "Unique ID": t.uniqueId || "-",
        "Tender No.": t.tenderNumber || "-",
        "Firm Name": t.firmName || "-",
        "Partner": t.partnerName || "Direct",
        "Department": t.departmentName || "-",
        "Work Type": t.workTypeName || "-",
        "Location": t.location || "-",
        "Department Head Name": t.deptHeadName || "-",
        "Department Head Mobile": t.deptHeadMobile || "-",
        "Tender Head Name": t.tenderHeadName || "-",
        "Tender Head Mobile": t.tenderHeadMobile || "-",
        "Bill Head Name": t.companySupervisorName || "-",
        "Bill Head Mobile": t.companySupervisorMobile || "-",
        "Field Work Head Name": t.fieldWorkHeadName || "-",
        "Field Work Head Mobile": t.fieldWorkHeadMobile || "-",
        "Stage": TENDER_STATUS_LABELS[t.status] || t.status || "-",
      }));
      exportRowsToExcel(
        rows,
        `staffs-phone-numbers-${getTodayISO()}.xlsx`,
        "Staffs Phone Numbers"
      );
      toast.success(`Exported ${rows.length} record(s) to Excel.`);
    } catch (err) {
      toast.error(err?.message || "Failed to export Excel sheet.");
    }
  };

  const renderContactCell = (name, mobile) => {
    if (!name && !mobile) {
      return <span className="text-slate-400 text-[11px]">-</span>;
    }
    return (
      <div className="space-y-0.5 min-w-[130px]">
        <div className="font-semibold text-slate-900 text-xs">
          {name || "-"}
        </div>
        {mobile ? (
          <a
            href={`tel:${mobile}`}
            className="inline-flex items-center gap-1 text-[11px] font-mono font-bold text-[#0b6e4f] hover:underline"
            title={`Call ${mobile}`}
          >
            <Phone className="h-3 w-3 shrink-0" />
            <span>{mobile}</span>
          </a>
        ) : (
          <span className="text-[11px] text-slate-400">No mobile</span>
        )}
      </div>
    );
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Filter Tabs & Search */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { key: "ALL", label: "All Tenders", count: stats.total },
                {
                  key: "WITH_CONTACTS",
                  label: "Contacts Added",
                  count: stats.withContacts,
                },
                { key: "MISSING", label: "Pending Numbers", count: stats.missing },
              ].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => {
                    setContactFilter(item.key);
                    setPage(1);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                    contactFilter === item.key
                      ? "bg-[#063b2b] text-white border-[#063b2b]"
                      : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                  }`}
                >
                  {item.label} ({item.count})
                </button>
              ))}
            </div>

            <button
              type="button"
              disabled={loading || filtered.length === 0}
              onClick={handleExportExcel}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-[#0b6e4f] hover:bg-[#08523b] text-white shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
              title="Download Staffs Phone Numbers Excel Sheet"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Excel ({filtered.length})</span>
            </button>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="relative max-w-md flex-1">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Unique ID, Staff Name, Mobile No, Dept, Location..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            <PageSizeSelect
              value={pageSize}
              onChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
              label="Show Tenders:"
              suffix=""
            />
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading staff phone directory..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={Phone}
            title="No tender contacts found"
            description="Select another filter or add staff phone numbers via Edit."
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
                    <th>8</th>
                    <th>9</th>
                    <th>10</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Unique ID</th>
                    <th>Tender No.</th>
                    <th>Firm &amp; Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th>Department Head</th>
                    <th>Tender Head</th>
                    <th>Bill Head</th>
                    <th>Field Work Head</th>
                    <th>Stage</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={10}>
                      {filtered.length} Tender(s) •{" "}
                      {filtered.filter(hasAnyStaffContact).length} with Staff Phone Numbers
                    </td>
                  </tr>
                  {paginated.map((t, idx) => (
                    <tr key={t.id}>
                      <td className="text-slate-500 font-semibold text-center">
                        {filtered.length - ((page - 1) * effectivePageSize + idx)}
                      </td>
                      <td className="font-mono font-semibold text-[#0b6e4f] whitespace-nowrap">
                        <Link
                          href={`/tenders?id=${t.id}`}
                          className="hover:underline"
                        >
                          {t.uniqueId}
                        </Link>
                      </td>
                      <td className="font-medium text-slate-900 whitespace-nowrap">
                        {t.tenderNumber}
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {t.firmName}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {t.partnerName || "Direct"}
                        </div>
                      </td>
                      <td>
                        <div className="font-semibold text-slate-900">
                          {t.departmentName}
                        </div>
                        <div className="text-[11px] text-[#0b6e4f] font-medium">
                          {t.workTypeName || "-"}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          Loc: {t.location || "-"}
                        </div>
                      </td>
                      <td>
                        {renderContactCell(t.deptHeadName, t.deptHeadMobile)}
                      </td>
                      <td>
                        {renderContactCell(t.tenderHeadName, t.tenderHeadMobile)}
                      </td>
                      <td>
                        {renderContactCell(
                          t.companySupervisorName,
                          t.companySupervisorMobile
                        )}
                      </td>
                      <td>
                        {renderContactCell(
                          t.fieldWorkHeadName,
                          t.fieldWorkHeadMobile
                        )}
                      </td>
                      <td className="whitespace-nowrap">
                        <StatusBadge status={t.status} type="tender" />
                      </td>
                      <td className="text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(t)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold bg-emerald-50 text-[#0b6e4f] border border-emerald-200 hover:bg-emerald-100"
                            title="Edit Staff Phone Numbers"
                          >
                            <Pencil className="h-3 w-3" />
                            <span>Edit</span>
                          </button>
                          <Link
                            href={`/tenders?id=${t.id}`}
                            className="inline-flex p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="View Details"
                          >
                            <Eye className="h-4 w-4" />
                          </Link>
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
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Edit Staff Phone Numbers Modal */}
      <Modal
        isOpen={Boolean(editingTender)}
        onClose={() => {
          if (saving) return;
          setEditingTender(null);
        }}
        title="Department Staff Mobile Number"
        subtitle={
          editingTender
            ? `${editingTender.uniqueId} (${editingTender.tenderNumber}) • ${editingTender.departmentName}`
            : ""
        }
        size="lg"
        footer={
          <>
            <button
              type="button"
              disabled={saving}
              onClick={() => setEditingTender(null)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="staff-contacts-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save Phone Numbers"}
            </button>
          </>
        }
      >
        <form
          id="staff-contacts-form"
          onSubmit={handleSaveContacts}
          className="space-y-3"
        >
          <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
            <Users className="h-3.5 w-3.5 text-[#0b6e4f]" />
            <span>Department Staff Mobile Number</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {CONTACT_HEAD_FIELDS.map((field) => (
              <div
                key={field.nameKey}
                className={`p-3 rounded-xl border ${field.cardClass} space-y-2 shadow-2xs`}
              >
                <div
                  className={`flex items-center gap-1.5 pb-1.5 border-b ${field.headerClass}`}
                >
                  <span className={`h-2 w-2 rounded-full ${field.dotClass}`} />
                  <p className="text-[11px] font-bold uppercase tracking-wide">
                    {field.label}
                  </p>
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                    Name
                  </label>
                  <input
                    type="text"
                    value={contactForm[field.nameKey] || ""}
                    onChange={(e) =>
                      setContactForm((p) => ({
                        ...p,
                        [field.nameKey]: e.target.value,
                      }))
                    }
                    placeholder={`Enter ${field.label} name`}
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-medium text-slate-600 mb-0.5">
                    Mobile No.
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="\d{10}"
                    title="Enter exact 10-digit mobile number"
                    value={contactForm[field.mobKey] || ""}
                    onChange={(e) =>
                      setContactForm((p) => ({
                        ...p,
                        [field.mobKey]: sanitizePhoneInput(e.target.value),
                      }))
                    }
                    placeholder="Enter 10-digit mobile number"
                    className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-md bg-white focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
              </div>
            ))}
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
