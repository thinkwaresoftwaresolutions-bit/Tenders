"use client";

import { useState, useEffect, useCallback } from "react";
import { UserCog, Plus, Pencil, Power, Shield } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { Modal } from "@/components/common/Modal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES } from "@/constants/tenderConstants";
import { sanitizePhoneInput, isValidOptionalPhone } from "@/utils/formatters";
import {
  getAllUsers,
  createManagedUser,
  updateManagedUser,
  toggleUserActive,
} from "@/services/userService";

const initialForm = {
  name: "",
  email: "",
  password: "",
  mobile: "",
  role: USER_ROLES.EMPLOYEE,
  active: true,
};

export default function UsersPage() {
  const { userProfile, refreshProfile } = useAuth();
  const toast = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(initialForm);
  const [saving, setSaving] = useState(false);

  const loadUsers = useCallback(async () => {
    try {
      const data = await getAllUsers();
      setUsers(data);
    } catch (err) {
      toast.error(err?.message || "Failed to load users.");
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    getAllUsers()
      .then(setUsers)
      .catch((err) => toast.error(err?.message || "Failed to load users."))
      .finally(() => setLoading(false));
  }, [toast]);

  const openAdd = () => {
    setEditingUser(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditingUser(u);
    setForm({
      name: u.name || "",
      email: u.email || "",
      password: "",
      mobile: u.mobile || "",
      role: u.role || USER_ROLES.EMPLOYEE,
      active: u.active !== false,
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Name is required.");
      return;
    }
    if (!editingUser && (!form.email.trim() || form.password.length < 6)) {
      toast.error("Valid email and password (min 6 chars) are required.");
      return;
    }
    if (!isValidOptionalPhone(form.mobile)) {
      toast.error("Mobile Number must be exactly 10 digits.");
      return;
    }

    setSaving(true);
    try {
      if (editingUser) {
        await updateManagedUser(editingUser.id, form);
        if (editingUser.id === (userProfile?.uid || userProfile?.id)) {
          await refreshProfile();
        }
        toast.success("User updated successfully.");
      } else {
        await createManagedUser(form, userProfile);
        toast.success("User account created and registered.");
      }
      setModalOpen(false);
      loadUsers();
    } catch (err) {
      toast.error(err?.message || "Failed to save user.");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (u) => {
    if (u.id === userProfile?.uid) {
      toast.error("You cannot deactivate your own active Admin account.");
      return;
    }
    try {
      const next = u.active === false;
      await toggleUserActive(u.id, next);
      toast.success(`User ${next ? "activated" : "deactivated"}.`);
      loadUsers();
    } catch (err) {
      toast.error(err?.message || "Failed to update user status.");
    }
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN]}>
      <div className="space-y-5">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs"
          >
            <Plus className="h-4 w-4" />
            Add Staff
          </button>
        </div>

        <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-4 text-xs text-emerald-950 flex items-start gap-2.5">
          <Shield className="h-4 w-4 text-[#0b6e4f] shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Role-Based Staff Management</p>
            <p className="text-emerald-800 mt-0.5">
              Staff roles and accounts are stored directly in Firestore. Create Admin, Manager, or Employee accounts here so multiple team members can log in and work simultaneously.
            </p>
          </div>
        </div>

        {loading ? (
          <LoadingSpinner label="Loading staff..." />
        ) : users.length === 0 ? (
          <EmptyState icon={UserCog} title="No staff found" />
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
                    <th>Name</th>
                    <th>Email</th>
                    <th>Mobile</th>
                    <th>Role</th>
                    <th>Access Scope</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={7}>{users.length} Registered Staff</td>
                  </tr>
                  {users.map((u, idx) => (
                    <tr key={u.id}>
                      <td className="py-3 px-4 text-slate-500">{users.length - idx}</td>
                      <td className="py-3 px-4 font-semibold text-slate-900">{u.name}</td>
                      <td className="py-3 px-4 text-slate-600">{u.email}</td>
                      <td className="py-3 px-4 text-slate-600">{u.mobile || "-"}</td>
                      <td className="py-3 px-4">
                        <StatusBadge status={u.role} type="role" />
                      </td>
                      <td className="py-3 px-4 text-slate-600">
                        {u.role === USER_ROLES.EMPLOYEE
                          ? "Operations Access"
                          : "Full Visibility"}
                      </td>
                      <td className="py-3 px-4">
                        <StatusBadge status={u.active !== false} type="active" />
                      </td>
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEdit(u)}
                            className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                            title="Edit Staff"
                          >
                            <Pencil className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(u)}
                            className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md"
                            title={u.active !== false ? "Deactivate" : "Activate"}
                          >
                            <Power className="h-4 w-4" />
                          </button>
                        </div>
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
        title={editingUser ? "Edit Staff Role & Access" : "Create New Staff"}
        size="lg"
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
              form="user-form"
              disabled={saving}
              className="px-4 py-2 text-xs font-medium text-white bg-[#063b2b] hover:bg-[#0b5a41] rounded-lg disabled:opacity-50"
            >
              {saving ? "Saving..." : editingUser ? "Update Staff" : "Create Staff"}
            </button>
          </>
        }
      >
        <form id="user-form" onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Mobile Number
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                pattern="[0-9]{10}"
                placeholder="10-digit mobile number"
                value={form.mobile}
                onChange={(e) =>
                  setForm({ ...form, mobile: sanitizePhoneInput(e.target.value) })
                }
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Email <span className="text-rose-500">*</span>
              </label>
              <input
                type="email"
                required
                disabled={Boolean(editingUser)}
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg disabled:bg-slate-100 focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>
            {!editingUser && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Initial Password <span className="text-rose-500">*</span>
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Min 6 characters"
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
            )}
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Role <span className="text-rose-500">*</span>
              </label>
              <select
                value={form.role}
                onChange={(e) => setForm({ ...form, role: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value={USER_ROLES.ADMIN}>Admin (Full Access)</option>
                <option value={USER_ROLES.MANAGER}>Manager (Operations & Reports)</option>
                <option value={USER_ROLES.EMPLOYEE}>Employee (Operations)</option>
              </select>
            </div>
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}
