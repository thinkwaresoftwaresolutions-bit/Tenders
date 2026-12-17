"use client";

import { useState, useEffect } from "react";
import { Save, Building, RotateCcw, UploadCloud, Download, Database, FileSpreadsheet, FileJson } from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES, DEFAULT_COMPANY_SETTINGS } from "@/constants/tenderConstants";
import { getCompanySettings, saveCompanySettings } from "@/services/settingsService";
import {
  getLocalSyncCounts,
  syncLocalDataToFirestore,
  getLiveBackupCounts,
  exportFullBackupExcel,
  exportFullBackupJson,
} from "@/services/syncService";
import { resetLocalDatabase } from "@/lib/localDb";
import { sanitizePhoneInput, isValidOptionalPhone } from "@/utils/formatters";

export default function SettingsPage() {
  const { userProfile, isLocalMode } = useAuth();
  const toast = useToast();

  const [form, setForm] = useState(DEFAULT_COMPANY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [localCounts, setLocalCounts] = useState({});
  const [backupCounts, setBackupCounts] = useState({});
  const [backupMode, setBackupMode] = useState("local");
  const [downloadingExcel, setDownloadingExcel] = useState(false);
  const [downloadingJson, setDownloadingJson] = useState(false);

  useEffect(() => {
    Promise.all([
      getCompanySettings().then((data) => setForm(data)).catch(() => {}),
      getLiveBackupCounts()
        .then((res) => {
          setBackupCounts(res.counts || {});
          setBackupMode(res.mode || "local");
        })
        .catch(() => {}),
    ]).finally(() => {
      setLocalCounts(getLocalSyncCounts());
      setLoading(false);
    });
  }, []);

  const handleDownloadExcelBackup = async () => {
    setDownloadingExcel(true);
    try {
      const res = await exportFullBackupExcel();
      toast.success(
        `Excel backup (${res.totalRecords} records) downloaded: ${res.filename}`
      );
    } catch (err) {
      toast.error(err?.message || "Excel backup download nahi ho paya.");
    } finally {
      setDownloadingExcel(false);
    }
  };

  const handleDownloadJsonBackup = async () => {
    setDownloadingJson(true);
    try {
      const res = await exportFullBackupJson();
      toast.success(
        `JSON backup (${res.totalRecords} records) downloaded: ${res.filename}`
      );
    } catch (err) {
      toast.error(err?.message || "JSON backup download nahi ho paya.");
    } finally {
      setDownloadingJson(false);
    }
  };

  const handleSyncToFirestore = async () => {
    setSyncing(true);
    try {
      const { totalUploaded } = await syncLocalDataToFirestore();
      toast.success(`${totalUploaded} record(s) Firestore me upload ho gaye!`);
    } catch (err) {
      toast.error(err?.message || "Local data Firestore me upload nahi ho paya.");
    } finally {
      setSyncing(false);
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.companyName.trim()) {
      toast.error("Company Name is required.");
      return;
    }
    if (!isValidOptionalPhone(form.phone)) {
      toast.error("Phone Number must be exactly 10 digits.");
      return;
    }
    setSaving(true);
    try {
      await saveCompanySettings(form, userProfile);
      toast.success("Settings saved to Firestore.");
    } catch (err) {
      toast.error(err?.message || "Failed to save settings.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardShell allowedRoles={[USER_ROLES.ADMIN]}>
      <div className="max-w-3xl space-y-6">
        {loading ? (
          <LoadingSpinner label="Loading settings..." />
        ) : (
          <form
            onSubmit={handleSubmit}
            className="bg-white rounded-xl border border-slate-200 p-6 shadow-xs space-y-5"
          >
            <div className="flex items-center gap-2 pb-3 border-b border-slate-200">
              <Building className="h-5 w-5 text-[#0b6e4f]" />
              <h2 className="text-sm font-semibold text-slate-900">
                Company Profile & Alert Preferences
              </h2>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Company Name <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={form.companyName}
                  onChange={(e) => setForm({ ...form, companyName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Short Brand Name
                </label>
                <input
                  type="text"
                  value={form.shortName}
                  onChange={(e) => setForm({ ...form, shortName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Contact Email
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  inputMode="numeric"
                  maxLength={10}
                  pattern="[0-9]{10}"
                  placeholder="10-digit phone number"
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  GST Number
                </label>
                <input
                  type="text"
                  value={form.gstNumber}
                  onChange={(e) => setForm({ ...form, gstNumber: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Closing Alert Window (Days Before End Date)
                </label>
                <input
                  type="number"
                  min={1}
                  max={60}
                  value={form.closingAlertDays}
                  onChange={(e) => setForm({ ...form, closingAlertDays: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Office Address
                </label>
                <textarea
                  rows={2}
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
            </div>

            <div className="pt-2 flex flex-wrap items-center justify-between gap-3">
              {isLocalMode ? (
                <button
                  type="button"
                  onClick={() => {
                    resetLocalDatabase();
                    toast.success("Local test database reset to initial sample data.");
                  }}
                  className="inline-flex items-center gap-2 px-3.5 py-2 bg-white border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-medium rounded-lg"
                >
                  <RotateCcw className="h-4 w-4" />
                  Reset Local Demo Data
                </button>
              ) : (
                <span />
              )}
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-sm font-medium rounded-lg disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Saving..." : "Save Settings"}
              </button>
            </div>
          </form>
        )}

        {/* Full Data Backup Download Card */}
        <div className="bg-white rounded-xl border border-emerald-200 p-6 shadow-xs space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
            <div className="flex items-center gap-2.5">
              <Database className="h-5 w-5 text-[#0b6e4f]" />
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Full Data Backup Download
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Saare Tenders, 26 Report Bills, A–E Bill Sheets, EMD, Staff Phones, Masters aur Rules ka complete backup download karein ({backupMode === "firebase" ? "Live Firestore" : "Local Browser DB"}).
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
            {[
              { key: "tenders", label: "Tenders" },
              { key: "billingRecords", label: "26 Report Bills" },
              { key: "billReportSheets", label: "A–E Bill Sheets" },
              { key: "emdRecords", label: "EMD Records" },
              { key: "firms", label: "Firms" },
              { key: "departments", label: "Departments" },
              { key: "partners", label: "Partners" },
              { key: "tenderRules", label: "Tender Rules" },
            ].map((item) => (
              <div
                key={item.key}
                className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
              >
                <span className="text-slate-600">{item.label}</span>
                <span className="font-bold text-[#063b2b]">
                  {backupCounts[item.key] ?? 0}
                </span>
              </div>
            ))}
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
            <button
              type="button"
              disabled={downloadingJson || downloadingExcel}
              onClick={handleDownloadJsonBackup}
              className="inline-flex items-center gap-2 px-4 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-300 text-xs font-semibold rounded-lg disabled:opacity-50"
            >
              <FileJson className="h-4 w-4 text-amber-600" />
              {downloadingJson ? "Preparing JSON..." : "Download Full JSON Backup (.json)"}
            </button>
            <button
              type="button"
              disabled={downloadingExcel || downloadingJson}
              onClick={handleDownloadExcelBackup}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold uppercase tracking-wide rounded-lg disabled:opacity-50"
            >
              <Download className="h-4 w-4" />
              <FileSpreadsheet className="h-4 w-4" />
              {downloadingExcel ? "Generating Excel..." : "Download Excel Backup (.xlsx)"}
            </button>
          </div>
        </div>

        {!isLocalMode && (
          <div className="bg-white rounded-xl border border-emerald-200 p-6 shadow-xs space-y-4">
            <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <UploadCloud className="h-5 w-5 text-[#0b6e4f]" />
                <div>
                  <h2 className="text-sm font-semibold text-slate-900">
                    Sync Local Browser Data to Firebase Firestore
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Agar aapne pehle Local Mode me tenders, bills, masters ya rules add kiye the, toh 1 click me unhe live Firestore me upload karein.
                  </p>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                { key: "tenders", label: "Tenders" },
                { key: "billingRecords", label: "Billing Records" },
                { key: "billReportSheets", label: "A–E Report Sheets" },
                { key: "tenderRules", label: "Tender Rules" },
                { key: "firms", label: "Firms" },
                { key: "departments", label: "Departments" },
                { key: "partners", label: "Partners" },
                { key: "emdRecords", label: "EMD Records" },
              ].map((item) => (
                <div
                  key={item.key}
                  className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 flex items-center justify-between"
                >
                  <span className="text-slate-600">{item.label}</span>
                  <span className="font-bold text-[#063b2b]">
                    {localCounts[item.key] || 0}
                  </span>
                </div>
              ))}
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                disabled={syncing}
                onClick={handleSyncToFirestore}
                className="inline-flex items-center gap-2 px-4 py-2 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold uppercase tracking-wide rounded-lg disabled:opacity-50"
              >
                <UploadCloud className="h-4 w-4" />
                {syncing ? "Uploading to Firestore..." : "Upload Local Data to Firestore"}
              </button>
            </div>
          </div>
        )}
      </div>
    </DashboardShell>
  );
}
