"use client";

import { useState, useEffect, useCallback } from "react";
import {
  UserCog,
  Plus,
  Pencil,
  Power,
  Shield,
  CheckCircle2,
  FileText,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { StaffJoiningModal } from "@/components/users/StaffJoiningModal";
import { StatusBadge } from "@/components/common/StatusBadge";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { useMasters } from "@/hooks/useMasters";
import { USER_ROLES } from "@/constants/tenderConstants";
import { formatCurrency, formatDate } from "@/utils/formatters";
import {
  getAllUsers,
  toggleUserActive,
  updateManagedUser,
} from "@/services/userService";

function getJoiningBadge(u) {
  const st = u.joiningStatus || "VERIFIED";
  if (st === "DRAFT") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
        Draft
      </span>
    );
  }
  if (st === "PENDING_VERIFY") {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-100 text-indigo-800 border border-indigo-300">
        Pending Verify
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-800 border border-emerald-300">
      Verified
    </span>
  );
}

export default function UsersPage() {
  const { userProfile, refreshProfile } = useAuth();
  const toast = useToast();
  const { branches } = useMasters({ activeOnly: true });

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);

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
    setModalOpen(true);
  };

  const openEdit = (u) => {
    setEditingUser(u);
    setModalOpen(true);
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

  const handleVerifyStaff = async (u) => {
    try {
      await updateManagedUser(u.id, {
        ...u,
        joiningStatus: "VERIFIED",
        active: true,
      });
      toast.success(`${u.name || "Staff"} verified & activated.`);
      loadUsers();
    } catch (err) {
      toast.error(err?.message || "Failed to verify staff.");
    }
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN]}>
      <div className="space-y-5">
        <div className="flex justify-end">
          <button
            type="button"
            onClick={openAdd}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg shadow-xs cursor-pointer"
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
              Staff roles, joining details, salary, and documents are stored directly in Firestore. Create Admin, Manager, or Employee accounts here so multiple team members can log in and work simultaneously.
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
                    <th className="text-right">6</th>
                    <th>7</th>
                    <th className="text-right">8</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th>SN</th>
                    <th>Name &amp; Relative</th>
                    <th>Post, Branch &amp; Role</th>
                    <th>Email &amp; Mobile</th>
                    <th>Aadhaar &amp; Joining</th>
                    <th>Docs</th>
                    <th className="text-right">Monthly Salary</th>
                    <th>Status</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td>TOTAL</td>
                    <td colSpan={8}>{users.length} Registered Staff</td>
                  </tr>
                  {users.map((u, idx) => {
                    const docCount = [
                      u.photoUrl,
                      u.aadhaarDocUrl,
                      u.bankPassbookUrl,
                      u.policeVerificationUrl,
                    ].filter(Boolean).length;
                    return (
                      <tr key={u.id}>
                        <td className="py-3 px-4 text-slate-500">
                          {users.length - idx}
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">
                            {u.name || "-"}
                          </div>
                          {u.relativeName && (
                            <div className="text-[11px] text-slate-500">
                              {u.relativeType ? `${u.relativeType}: ` : ""}
                              {u.relativeName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {u.post && (
                              <span className="text-xs font-semibold text-slate-800">
                                {u.post}
                              </span>
                            )}
                            <StatusBadge status={u.role} type="role" />
                          </div>
                          {u.branchName && (
                            <div className="text-[11px] text-[#0b6e4f] font-medium mt-0.5">
                              Branch: {u.branchName}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div>{u.email || "-"}</div>
                          <div className="text-[11px] text-slate-500">
                            {u.mobile || "-"}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-xs text-slate-600">
                          <div className="font-mono">
                            {u.aadhaarNumber || "-"}
                          </div>
                          {u.joiningDate && (
                            <div className="text-[11px] text-slate-500">
                              Joined: {formatDate(u.joiningDate)}
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-4 text-xs">
                          {docCount > 0 ? (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-50 text-[#063b2b] border border-emerald-200 font-semibold text-[11px]">
                              <FileText className="h-3 w-3 text-[#0b6e4f]" />
                              {docCount}/4
                            </span>
                          ) : (
                            <span className="text-slate-400">-</span>
                          )}
                        </td>
                        <td className="py-3 px-4 text-right font-semibold text-slate-900 tabular-nums">
                          {Number(u.monthlySalary) > 0
                            ? formatCurrency(u.monthlySalary)
                            : "-"}
                        </td>
                        <td className="py-3 px-4">
                          <div className="flex flex-col items-start gap-1">
                            <StatusBadge
                              status={u.active !== false}
                              type="active"
                            />
                            {getJoiningBadge(u)}
                          </div>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1">
                            {u.joiningStatus === "PENDING_VERIFY" && (
                              <button
                                type="button"
                                onClick={() => handleVerifyStaff(u)}
                                className="p-1.5 text-emerald-600 hover:text-emerald-800 hover:bg-emerald-50 rounded-md cursor-pointer"
                                title="Mark Verified"
                              >
                                <CheckCircle2 className="h-4 w-4" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => openEdit(u)}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md cursor-pointer"
                              title="Edit Staff Joining"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleToggleActive(u)}
                              className="p-1.5 text-slate-500 hover:text-amber-600 hover:bg-amber-50 rounded-md cursor-pointer"
                              title={
                                u.active !== false ? "Deactivate" : "Activate"
                              }
                            >
                              <Power className="h-4 w-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      <StaffJoiningModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={loadUsers}
        editingUser={editingUser}
        branches={branches}
        userProfile={userProfile}
        refreshProfile={refreshProfile}
      />
    </DashboardShell>
  );
}
