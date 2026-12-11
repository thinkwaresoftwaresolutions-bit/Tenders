"use client";

import { useState, useEffect } from "react";
import { ScrollText, Plus, Pencil, Trash2, Check, X, Eye } from "lucide-react";
import { Modal } from "@/components/common/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import {
  addTenderRule,
  deleteTenderRule,
  subscribeToRulesForTender,
  updateTenderRule,
} from "@/services/tenderRuleService";

function TenderRuleModalBody({
  isOpen,
  onClose,
  tender,
  initialMode,
  initialRules,
}) {
  const { userProfile } = useAuth();
  const toast = useToast();

  const [mode, setMode] = useState(() => initialMode || "add");
  const [rules, setRules] = useState(() => initialRules || []);
  const [subject, setSubject] = useState("");
  const [description, setDescription] = useState("");
  const [editingRuleId, setEditingRuleId] = useState(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);

  useEffect(() => {
    if (!isOpen || !tender?.id) return;
    const unsub = subscribeToRulesForTender(tender.id, setRules);
    return () => unsub();
  }, [isOpen, tender?.id]);

  const handleResetForm = () => {
    setSubject("");
    setDescription("");
    setEditingRuleId(null);
  };

  const handleStartEdit = (rule) => {
    setEditingRuleId(rule.id);
    setSubject(rule.subject || "");
    setDescription(rule.description || "");
    setConfirmDeleteId(null);
    setMode("add");
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!subject.trim()) {
      toast.error("Please enter Sub (Subject).");
      return;
    }
    if (!description.trim()) {
      toast.error("Please enter Description.");
      return;
    }

    setSaving(true);
    try {
      const wasEditing = Boolean(editingRuleId);
      if (editingRuleId) {
        await updateTenderRule(
          editingRuleId,
          { subject, description },
          userProfile
        );
        toast.success("Rule updated successfully.");
      } else {
        await addTenderRule({ tender, subject, description }, userProfile);
        toast.success("Rule added successfully.");
      }
      handleResetForm();
      if (wasEditing) {
        setMode("view");
      }
    } catch (err) {
      toast.error(err?.message || "Failed to save rule.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (ruleId) => {
    setDeletingId(ruleId);
    try {
      await deleteTenderRule(ruleId);
      if (editingRuleId === ruleId) {
        handleResetForm();
      }
      setConfirmDeleteId(null);
      toast.success("Rule deleted.");
    } catch (err) {
      toast.error(err?.message || "Failed to delete rule.");
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      size={mode === "view" ? "xl" : "lg"}
      title={
        mode === "add"
          ? editingRuleId
            ? "Edit Rule"
            : "Add Rules"
          : `View Rules (${rules.length})`
      }
      subtitle={`${tender?.uniqueId || ""} • ${tender?.tenderNumber || ""}${
        tender?.firmName ? ` — ${tender.firmName}` : ""
      }`}
    >
      <div className="space-y-4">
        {/* Top quick switch between Add Rules & View Rules */}
        <div className="flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={() => {
              handleResetForm();
              setMode("add");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              mode === "add"
                ? "bg-[#0b6e4f] text-white border-[#0b6e4f]"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add Rules</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirmDeleteId(null);
              setMode("view");
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
              mode === "view"
                ? "bg-[#0b6e4f] text-white border-[#0b6e4f]"
                : "bg-white text-slate-700 border-slate-300 hover:bg-slate-50"
            }`}
          >
            <Eye className="h-3.5 w-3.5" />
            <span>View Rules ({rules.length})</span>
          </button>
        </div>

        {mode === "add" ? (
          <form
            onSubmit={handleSubmit}
            className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-3"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[#063b2b]">
                <ScrollText className="h-4 w-4 text-[#0b6e4f]" />
                <span>{editingRuleId ? "Edit Rule" : "Add Rules"}</span>
              </div>
              {editingRuleId && (
                <button
                  type="button"
                  onClick={() => {
                    handleResetForm();
                    setMode("view");
                  }}
                  className="text-xs font-semibold text-slate-600 hover:text-slate-900 underline"
                >
                  Cancel Edit
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Sub <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Enter rule subject (Sub)..."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]/20 focus:border-[#0b6e4f]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Description <span className="text-rose-600">*</span>
                </label>
                <textarea
                  rows={4}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Enter rule description..."
                  required
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0b6e4f]/20 focus:border-[#0b6e4f]"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold uppercase tracking-wide rounded-lg shadow-xs transition-colors disabled:opacity-50"
              >
                <Plus className="h-4 w-4" />
                <span>
                  {saving
                    ? "Saving..."
                    : editingRuleId
                    ? "Update Rule"
                    : "Save Rule"}
                </span>
              </button>
            </div>
          </form>
        ) : rules.length === 0 ? (
          <div className="border border-dashed border-slate-300 rounded-xl p-8 text-center text-xs text-slate-500 bg-slate-50">
            Abhi koi rule add nahi hua hai. <strong>Add Rules</strong> button par
            click karke <strong>Sub</strong> aur <strong>Description</strong>{" "}
            add karein.
          </div>
        ) : (
          <div className="table-scroll-container border border-slate-200 rounded-xl overflow-hidden">
            <table className="ledger-table">
              <thead>
                <tr className="ledger-num-row">
                  <th className="w-16 text-center">SN No</th>
                  <th>1</th>
                  <th>2</th>
                  <th className="w-24 text-right">3</th>
                </tr>
                <tr className="ledger-head-row">
                  <th className="text-center">SN No</th>
                  <th>Sub</th>
                  <th>Description</th>
                  <th className="text-right">Action</th>
                </tr>
              </thead>
              <tbody>
                {rules.map((rule, idx) => (
                  <tr key={rule.id}>
                    <td className="text-center font-semibold text-slate-500">
                      {idx + 1}
                    </td>
                    <td className="font-semibold text-slate-900 align-top min-w-[180px]">
                      {rule.subject}
                    </td>
                    <td className="text-slate-700 whitespace-pre-wrap align-top min-w-[280px]">
                      {rule.description}
                    </td>
                    <td className="text-right whitespace-nowrap align-top">
                      <div className="inline-flex items-center justify-end gap-1">
                        <button
                          type="button"
                          onClick={() => handleStartEdit(rule)}
                          className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                          title="Edit Rule"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>

                        {confirmDeleteId === rule.id ? (
                          <div className="inline-flex items-center gap-1 bg-rose-50 border border-rose-200 rounded-md px-1 py-0.5">
                            <button
                              type="button"
                              disabled={deletingId === rule.id}
                              onClick={() => handleDelete(rule.id)}
                              className="p-1 text-rose-700 hover:bg-rose-100 rounded disabled:opacity-50"
                              title="Confirm Delete"
                            >
                              <Check className="h-3.5 w-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(null)}
                              className="p-1 text-slate-500 hover:bg-slate-200 rounded"
                              title="Cancel"
                            >
                              <X className="h-3.5 w-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(rule.id)}
                            className="p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 rounded-md"
                            title="Delete Rule"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </Modal>
  );
}

export function TenderRuleModal({
  isOpen,
  onClose,
  tender,
  initialMode = "add",
  rules = [],
}) {
  if (!isOpen || !tender) return null;
  return (
    <TenderRuleModalBody
      key={`${tender.id}_${initialMode}_open`}
      isOpen={isOpen}
      onClose={onClose}
      tender={tender}
      initialMode={initialMode}
      initialRules={rules}
    />
  );
}
