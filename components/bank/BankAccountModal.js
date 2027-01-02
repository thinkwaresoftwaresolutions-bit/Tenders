"use client";

import { useState } from "react";
import { Modal } from "@/components/common/Modal";
import { useToast } from "@/contexts/ToastContext";
import {
  createBankAccount,
  updateBankAccount,
} from "@/services/bankService";

export const ACCOUNT_TYPE_OPTIONS = [
  "Current",
  "Saving",
  "CC / OD",
  "Joint",
  "Other",
];

function buildInitialForm(editingAccount, defaultFirm) {
  if (editingAccount) {
    return {
      firmId: editingAccount.firmId || "",
      firmName: editingAccount.firmName || "",
      bankName: editingAccount.bankName || "",
      accountNumber: editingAccount.accountNumber || "",
      accountType: editingAccount.accountType || "Current",
      openingBalance: String(editingAccount.openingBalance ?? 0),
      ifscCode: editingAccount.ifscCode || "",
      branchName: editingAccount.branchName || "",
      remarks: editingAccount.remarks || "",
    };
  }
  return {
    firmId: defaultFirm?.id || "",
    firmName: defaultFirm?.firmName || "",
    bankName: "",
    accountNumber: "",
    accountType: "Current",
    openingBalance: "",
    ifscCode: "",
    branchName: "",
    remarks: "",
  };
}

function BankAccountModalBody({
  onClose,
  editingAccount,
  firms,
  branches,
  defaultFirm,
  hubContext,
  userProfile,
}) {
  const toast = useToast();
  const [form, setForm] = useState(() =>
    buildInitialForm(editingAccount, defaultFirm)
  );
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        ...form,
        partnerId: editingAccount
          ? editingAccount.partnerId || ""
          : hubContext?.partnerId && hubContext.partnerId !== "ALL"
            ? hubContext.partnerId
            : "",
        partnerName: editingAccount
          ? editingAccount.partnerName || ""
          : hubContext?.partnerName || "",
      };
      if (editingAccount) {
        await updateBankAccount(editingAccount.id, payload, userProfile);
        toast.success("Bank account updated.");
      } else {
        await createBankAccount(payload, userProfile);
        toast.success("Bank account added.");
      }
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to save bank account.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3 text-xs">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="sm:col-span-2">
          <label className="block font-semibold text-slate-700 mb-1">
            1. Firm *
          </label>
          <div className="space-y-1.5">
            {firms.length > 0 && (
              <select
                value={form.firmId}
                onChange={(e) => {
                  const fid = e.target.value;
                  const matched = firms.find((f) => f.id === fid);
                  setForm((p) => ({
                    ...p,
                    firmId: fid,
                    firmName: matched ? matched.firmName : p.firmName,
                  }));
                }}
                className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="">
                  -- Select Firm or Type Manually Below --
                </option>
                {firms.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.firmName}
                  </option>
                ))}
              </select>
            )}
            <input
              type="text"
              required
              value={form.firmName}
              onChange={(e) =>
                setForm((p) => ({
                  ...p,
                  firmName: e.target.value,
                }))
              }
              placeholder="Firm Name (e.g. Yes Security & Services)"
              className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            2. Bank *
          </label>
          <input
            type="text"
            required
            value={form.bankName}
            onChange={(e) =>
              setForm((p) => ({ ...p, bankName: e.target.value }))
            }
            placeholder="e.g. PNB, SBI, HDFC"
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            3. Account No. *
          </label>
          <input
            type="text"
            required
            value={form.accountNumber}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                accountNumber: e.target.value,
              }))
            }
            placeholder="Bank Account Number"
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            4. Type of Account *
          </label>
          <select
            value={form.accountType}
            onChange={(e) =>
              setForm((p) => ({ ...p, accountType: e.target.value }))
            }
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          >
            {ACCOUNT_TYPE_OPTIONS.map((t) => (
              <option key={t} value={t}>
                {t}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            5. Opening Balance (₹)
          </label>
          <input
            type="number"
            step="any"
            value={form.openingBalance}
            onChange={(e) =>
              setForm((p) => ({
                ...p,
                openingBalance: e.target.value,
              }))
            }
            placeholder="0.00"
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            IFSC Code (Optional)
          </label>
          <input
            type="text"
            value={form.ifscCode}
            onChange={(e) =>
              setForm((p) => ({ ...p, ifscCode: e.target.value }))
            }
            placeholder="e.g. PUNB0123400"
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
        </div>

        <div>
          <label className="block font-semibold text-slate-700 mb-1">
            Branch (Optional)
          </label>
          <input
            type="text"
            list="bank-branch-options"
            value={form.branchName}
            onChange={(e) =>
              setForm((p) => ({ ...p, branchName: e.target.value }))
            }
            placeholder="Branch Name"
            className="w-full px-2.5 py-2 border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
          />
          {branches.length > 0 && (
            <datalist id="bank-branch-options">
              {branches.map((br) => (
                <option key={br.id} value={br.branchName} />
              ))}
            </datalist>
          )}
        </div>
      </div>

      <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
        <button
          type="button"
          onClick={onClose}
          className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving}
          className="px-4 py-2 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg disabled:opacity-50"
        >
          {saving
            ? "Saving..."
            : editingAccount
              ? "Update Account"
              : "Save Bank Account"}
        </button>
      </div>
    </form>
  );
}

export function BankAccountModal({
  isOpen,
  onClose,
  editingAccount = null,
  firms = [],
  branches = [],
  defaultFirm = null,
  hubContext = null,
  userProfile = null,
}) {
  const formKey = isOpen
    ? editingAccount?.id || `new-${defaultFirm?.id || "none"}`
    : "closed";

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={editingAccount ? "Edit Bank Account" : "Add Bank Account"}
      subtitle="Firm, Bank, Account No., Type of account aur Opening balance fill karein"
      size="md"
    >
      {isOpen && (
        <BankAccountModalBody
          key={formKey}
          onClose={onClose}
          editingAccount={editingAccount}
          firms={firms}
          branches={branches}
          defaultFirm={defaultFirm}
          hubContext={hubContext}
          userProfile={userProfile}
        />
      )}
    </Modal>
  );
}
