"use client";

import { useState, useEffect } from "react";
import {
  UserPlus,
  Briefcase,
  GitBranch,
  User,
  Users,
  Phone,
  Mail,
  Lock,
  Eye,
  EyeOff,
  CreditCard,
  Calendar,
  IndianRupee,
  FileText,
  Image as ImageIcon,
  ScanLine,
  BookOpen,
  ShieldCheck,
  Save,
  X,
  AlertCircle,
  ExternalLink,
  Shield,
} from "lucide-react";
import { useToast } from "@/contexts/ToastContext";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  sanitizePhoneInput,
  getTodayISO,
} from "@/utils/formatters";
import {
  createManagedUser,
  updateManagedUser,
} from "@/services/userService";

const POST_OPTIONS = [
  "Employee",
  "Manager",
  "Admin",
  "Supervisor",
  "Accountant",
  "Computer Operator",
  "Field Officer",
  "HR Executive",
  "Office Assistant",
  "Driver",
  "Other",
];

const RELATIVE_TYPE_OPTIONS = [
  "Father (S/o / D/o)",
  "Husband (W/o)",
  "Mother",
  "Guardian (C/o)",
];

function inferRoleFromPost(post) {
  const lower = String(post || "").toLowerCase();
  if (lower === "admin") return USER_ROLES.ADMIN;
  if (lower === "manager") return USER_ROLES.MANAGER;
  return USER_ROLES.EMPLOYEE;
}

function sanitizeAadhaar(val) {
  return String(val || "").replace(/\D/g, "").slice(0, 12);
}

function buildInitialState(editingUser) {
  if (editingUser) {
    return {
      post: editingUser.post || (editingUser.role === USER_ROLES.ADMIN ? "Admin" : editingUser.role === USER_ROLES.MANAGER ? "Manager" : "Employee"),
      role: editingUser.role || USER_ROLES.EMPLOYEE,
      branchId: editingUser.branchId || "",
      branchName: editingUser.branchName || "",
      name: editingUser.name || "",
      relativeName: editingUser.relativeName || "",
      relativeType: editingUser.relativeType || "",
      mobile: editingUser.mobile || "",
      email: editingUser.email || "",
      password: "",
      aadhaarNumber: editingUser.aadhaarNumber || "",
      joiningDate: editingUser.joiningDate || getTodayISO(),
      monthlySalary:
        editingUser.monthlySalary === undefined ||
        editingUser.monthlySalary === null ||
        editingUser.monthlySalary === 0
          ? ""
          : String(editingUser.monthlySalary),
      active: editingUser.active !== false,
      assignedFirmIds: editingUser.assignedFirmIds || [],
      assignedDepartmentIds: editingUser.assignedDepartmentIds || [],
      photoUrl: editingUser.photoUrl || "",
      photoPath: editingUser.photoPath || "",
      photoName: editingUser.photoName || "",
      aadhaarDocUrl: editingUser.aadhaarDocUrl || "",
      aadhaarDocPath: editingUser.aadhaarDocPath || "",
      aadhaarDocName: editingUser.aadhaarDocName || "",
      bankPassbookUrl: editingUser.bankPassbookUrl || "",
      bankPassbookPath: editingUser.bankPassbookPath || "",
      bankPassbookName: editingUser.bankPassbookName || "",
      policeVerificationUrl: editingUser.policeVerificationUrl || "",
      policeVerificationPath: editingUser.policeVerificationPath || "",
      policeVerificationName: editingUser.policeVerificationName || "",
    };
  }
  return {
    post: "",
    role: USER_ROLES.EMPLOYEE,
    branchId: "",
    branchName: "",
    name: "",
    relativeName: "",
    relativeType: "",
    mobile: "",
    email: "",
    password: "",
    aadhaarNumber: "",
    joiningDate: getTodayISO(),
    monthlySalary: "",
    active: true,
    assignedFirmIds: [],
    assignedDepartmentIds: [],
    photoUrl: "",
    photoPath: "",
    photoName: "",
    aadhaarDocUrl: "",
    aadhaarDocPath: "",
    aadhaarDocName: "",
    bankPassbookUrl: "",
    bankPassbookPath: "",
    bankPassbookName: "",
    policeVerificationUrl: "",
    policeVerificationPath: "",
    policeVerificationName: "",
  };
}

function InputField({
  label,
  required = false,
  icon: Icon,
  error = "",
  children,
}) {
  return (
    <div>
      <label className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700 mb-1.5">
        {Icon && <Icon className="h-3.5 w-3.5 text-[#0b6e4f] shrink-0" />}
        <span>{label}</span>
        {required && <span className="text-rose-500">*</span>}
      </label>
      {children}
      {error && (
        <p className="mt-1 flex items-center gap-1 text-[11px] font-medium text-rose-600">
          <AlertCircle className="h-3 w-3 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

function DocUploadCard({
  label,
  icon: Icon,
  accept,
  selectedFile,
  existingUrl,
  existingName,
  onSelectFile,
  onClearFile,
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 hover:border-emerald-300 transition-colors p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-700">
          <Icon className="h-3.5 w-3.5 text-[#0b6e4f]" />
          <span>{label}</span>
        </span>
        {existingUrl && !selectedFile && (
          <a
            href={existingUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#0b6e4f] hover:underline"
          >
            <span>View</span>
            <ExternalLink className="h-3 w-3" />
          </a>
        )}
      </div>

      <label className="flex items-center justify-between gap-2 px-2.5 py-2 bg-white border border-slate-200 rounded-lg cursor-pointer hover:bg-emerald-50/40 text-xs">
        <span className="px-2.5 py-1 rounded bg-slate-100 border border-slate-200 font-semibold text-slate-700 shrink-0">
          Choose File
        </span>
        <span className="truncate text-slate-500 flex-1 text-left">
          {selectedFile
            ? selectedFile.name
            : existingName
              ? `Uploaded: ${existingName}`
              : "No file chosen"}
        </span>
        <input
          type="file"
          accept={accept}
          onChange={(e) => {
            const file = e.target.files?.[0] || null;
            if (file) onSelectFile(file);
          }}
          className="hidden"
        />
      </label>

      {selectedFile && (
        <div className="flex items-center justify-between text-[11px] text-[#063b2b] font-medium px-0.5">
          <span className="truncate">Selected: {selectedFile.name}</span>
          <button
            type="button"
            onClick={onClearFile}
            className="text-rose-600 hover:underline shrink-0 ml-2 cursor-pointer"
          >
            Clear
          </button>
        </div>
      )}
    </div>
  );
}

function StaffJoiningModalBody({
  onClose,
  onSaved,
  editingUser,
  branches,
  userProfile,
  refreshProfile,
}) {
  const toast = useToast();
  const [form, setForm] = useState(() => buildInitialState(editingUser));
  const [files, setFiles] = useState({
    photoFile: null,
    aadhaarFile: null,
    passbookFile: null,
    policeFile: null,
  });
  const [errors, setErrors] = useState({});
  const [showPassword, setShowPassword] = useState(false);
  const [saving, setSaving] = useState(false);

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }));
    if (errors[key]) {
      setErrors((prev) => ({ ...prev, [key]: "" }));
    }
  };

  const validateForm = () => {
    const nextErrors = {};

    if (!form.post.trim()) nextErrors.post = "Post is required.";
    if (!form.name.trim()) nextErrors.name = "Name is required.";
    if (!form.relativeName.trim()) {
      nextErrors.relativeName = "Relative name is required.";
    }
    if (!form.relativeType.trim()) {
      nextErrors.relativeType = "Relative type is required.";
    }
    if (!form.mobile.trim() || form.mobile.length !== 10) {
      nextErrors.mobile = "Valid 10-digit mobile number is required.";
    }
    if (!editingUser && !form.email.trim()) {
      nextErrors.email = "Email is required for staff login.";
    }
    if (!editingUser && form.password.length < 6) {
      nextErrors.password = "Minimum 6-character password is required.";
    }
    if (editingUser && form.password && form.password.length < 6) {
      nextErrors.password = "Password must be at least 6 characters.";
    }
    if (!form.aadhaarNumber || form.aadhaarNumber.length !== 12) {
      nextErrors.aadhaarNumber = "Aadhaar number (12 digits) is required.";
    }
    if (!form.joiningDate) {
      nextErrors.joiningDate = "Joining date is required.";
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const handleSubmit = async () => {
    if (!validateForm()) {
      toast.error("Please fill all required (*) staff joining fields.");
      return;
    }

    setSaving(true);
    try {
      const payload = {
        ...form,
        joiningStatus: editingUser?.joiningStatus || "VERIFIED",
        active: form.active !== false,
      };

      if (editingUser) {
        await updateManagedUser(editingUser.id, payload, files);
        if (editingUser.id === (userProfile?.uid || userProfile?.id)) {
          await refreshProfile?.();
        }
        toast.success("Staff joining updated successfully.");
      } else {
        await createManagedUser(payload, userProfile, files);
        toast.success("Staff joining saved successfully.");
      }
      onSaved?.();
      onClose();
    } catch (err) {
      toast.error(err?.message || "Failed to save staff joining.");
    } finally {
      setSaving(false);
    }
  };

  const inputClass = (fieldKey) =>
    `w-full pl-9 pr-3 py-2 text-xs sm:text-sm bg-white border rounded-lg transition-colors focus:outline-none ${
      errors[fieldKey]
        ? "border-rose-500 focus:border-rose-600 ring-1 ring-rose-200"
        : "border-slate-300 focus:border-[#0b6e4f] focus:ring-2 focus:ring-emerald-100"
    }`;

  return (
    <div className="w-full max-w-3xl bg-white rounded-2xl border border-slate-200 shadow-2xl my-auto max-h-[94vh] flex flex-col overflow-hidden">
      {/* Mint-Emerald Top Banner Header */}
      <div className="bg-gradient-to-r from-[#cdebd7] via-[#daf1e2] to-[#e9f7ee] px-4 sm:px-6 py-4 border-b border-emerald-200/80 flex items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3.5 min-w-0">
          <div className="h-11 w-11 rounded-full bg-[#b4dec2] border border-emerald-400/40 flex items-center justify-center text-[#063b2b] shrink-0 shadow-2xs">
            <UserPlus className="h-5 w-5" />
          </div>
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-extrabold text-[#063b2b] tracking-tight truncate">
              {editingUser ? "Edit Staff Joining Form" : "Add New Joining"}
            </h3>
            <p className="text-xs text-emerald-900/80 truncate">
              Enter staff details, portal credentials &amp; documents to create joining
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="p-1.5 rounded-lg text-[#063b2b]/70 hover:text-[#063b2b] hover:bg-white/60 transition-colors shrink-0 cursor-pointer"
          aria-label="Close modal"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Form Body */}
      <div className="px-4 sm:px-6 py-5 overflow-y-auto flex-1 space-y-5">
        {/* Section 1: Post, Portal Role & Branch */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <InputField label="POST" required icon={Briefcase} error={errors.post}>
            <div className="relative">
              <Briefcase className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={form.post}
                onChange={(e) => {
                  const nextPost = e.target.value;
                  setField("post", nextPost);
                  if (nextPost) {
                    setField("role", inferRoleFromPost(nextPost));
                  }
                }}
                className={inputClass("post")}
              >
                <option value="">Select Post</option>
                {POST_OPTIONS.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
          </InputField>

          <InputField label="PORTAL ACCESS ROLE" required icon={Shield}>
            <div className="relative">
              <Shield className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={form.role}
                onChange={(e) => setField("role", e.target.value)}
                className={inputClass("role")}
              >
                <option value={USER_ROLES.EMPLOYEE}>Employee (Operations)</option>
                <option value={USER_ROLES.MANAGER}>Manager (Ops &amp; Reports)</option>
                <option value={USER_ROLES.ADMIN}>Admin (Full Access)</option>
              </select>
            </div>
          </InputField>

          <InputField label="BRANCH" icon={GitBranch}>
            <div className="relative">
              <GitBranch className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={form.branchId}
                onChange={(e) => {
                  const bid = e.target.value;
                  const matched = branches.find((b) => b.id === bid);
                  setForm((prev) => ({
                    ...prev,
                    branchId: bid,
                    branchName: matched ? matched.branchName : "",
                  }));
                }}
                className={inputClass("branchId")}
              >
                <option value="">Select Branch</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.branchName}
                  </option>
                ))}
              </select>
            </div>
          </InputField>
        </div>

        {/* Section 2: Personal & Relative Details */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InputField label="NAME" required icon={User} error={errors.name}>
            <div className="relative">
              <User className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={form.name}
                onChange={(e) => setField("name", e.target.value)}
                placeholder="Enter full name"
                className={inputClass("name")}
              />
            </div>
          </InputField>

          <InputField
            label="RELATIVE NAME"
            required
            icon={Users}
            error={errors.relativeName}
          >
            <div className="relative">
              <Users className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={form.relativeName}
                onChange={(e) => setField("relativeName", e.target.value)}
                placeholder="Enter relative name"
                className={inputClass("relativeName")}
              />
            </div>
          </InputField>

          <InputField
            label="RELATIVE TYPE"
            required
            icon={Users}
            error={errors.relativeType}
          >
            <div className="relative">
              <Users className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                value={form.relativeType}
                onChange={(e) => setField("relativeType", e.target.value)}
                className={inputClass("relativeType")}
              >
                <option value="">Select</option>
                {RELATIVE_TYPE_OPTIONS.map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </div>
          </InputField>

          <InputField
            label="MOBILE NO."
            required
            icon={Phone}
            error={errors.mobile}
          >
            <div className="relative">
              <Phone className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={form.mobile}
                onChange={(e) =>
                  setField("mobile", sanitizePhoneInput(e.target.value))
                }
                placeholder="10-digit mobile number"
                className={inputClass("mobile")}
              />
            </div>
          </InputField>
        </div>

        {/* Section 3: Credentials, Aadhaar, Joining Date & Salary */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <InputField
            label="EMAIL (FOR LOGIN)"
            required={!editingUser}
            icon={Mail}
            error={errors.email}
          >
            <div className="relative">
              <Mail className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="email"
                disabled={Boolean(editingUser && editingUser.email)}
                value={form.email}
                onChange={(e) => setField("email", e.target.value)}
                placeholder="Enter staff email address"
                className={`${inputClass("email")} disabled:bg-slate-100 disabled:text-slate-500`}
              />
            </div>
          </InputField>

          <InputField
            label="PASSWORD (6 DIGIT)"
            required={!editingUser}
            icon={Lock}
            error={errors.password}
          >
            <div className="relative">
              <Lock className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type={showPassword ? "text" : "password"}
                value={form.password}
                onChange={(e) => setField("password", e.target.value)}
                placeholder={
                  editingUser
                    ? "Leave blank to keep existing"
                    : "Min 6 digits / characters"
                }
                className={`${inputClass("password")} pr-9`}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 cursor-pointer"
                tabIndex={-1}
              >
                {showPassword ? (
                  <EyeOff className="h-4 w-4" />
                ) : (
                  <Eye className="h-4 w-4" />
                )}
              </button>
            </div>
          </InputField>

          <InputField
            label="AADHAAR NO."
            required
            icon={CreditCard}
            error={errors.aadhaarNumber}
          >
            <div className="relative">
              <CreditCard className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                inputMode="numeric"
                maxLength={12}
                value={form.aadhaarNumber}
                onChange={(e) =>
                  setField("aadhaarNumber", sanitizeAadhaar(e.target.value))
                }
                placeholder="Enter Aadhaar number (12 digits)"
                className={inputClass("aadhaarNumber")}
              />
            </div>
          </InputField>

          <InputField
            label="JOINING DATE"
            required
            icon={Calendar}
            error={errors.joiningDate}
          >
            <div className="relative">
              <Calendar className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="date"
                value={form.joiningDate}
                onChange={(e) => setField("joiningDate", e.target.value)}
                className={inputClass("joiningDate")}
              />
            </div>
          </InputField>

          <div className="sm:col-span-2">
            <InputField
              label="MONTHLY SALARY (₹)"
              icon={IndianRupee}
              error={errors.monthlySalary}
            >
              <div className="relative max-w-sm">
                <IndianRupee className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={form.monthlySalary}
                  onChange={(e) => setField("monthlySalary", e.target.value)}
                  placeholder="Enter monthly salary (e.g. 25000)"
                  className={inputClass("monthlySalary")}
                />
              </div>
            </InputField>
          </div>
        </div>

        {/* Section 4: Document Uploads (Optional) */}
        <div className="pt-2 border-t border-slate-200 space-y-3">
          <div className="flex items-center gap-2 text-xs font-extrabold text-slate-800">
            <FileText className="h-4 w-4 text-[#0b6e4f]" />
            <span>Document Uploads (Optional)</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <DocUploadCard
              label="PHOTO"
              icon={ImageIcon}
              accept="image/*"
              selectedFile={files.photoFile}
              existingUrl={form.photoUrl}
              existingName={form.photoName}
              onSelectFile={(f) => setFiles((p) => ({ ...p, photoFile: f }))}
              onClearFile={() => setFiles((p) => ({ ...p, photoFile: null }))}
            />
            <DocUploadCard
              label="AADHAAR SCAN"
              icon={ScanLine}
              accept="image/*,.pdf"
              selectedFile={files.aadhaarFile}
              existingUrl={form.aadhaarDocUrl}
              existingName={form.aadhaarDocName}
              onSelectFile={(f) => setFiles((p) => ({ ...p, aadhaarFile: f }))}
              onClearFile={() => setFiles((p) => ({ ...p, aadhaarFile: null }))}
            />
            <DocUploadCard
              label="BANK PASSBOOK"
              icon={BookOpen}
              accept="image/*,.pdf"
              selectedFile={files.passbookFile}
              existingUrl={form.bankPassbookUrl}
              existingName={form.bankPassbookName}
              onSelectFile={(f) => setFiles((p) => ({ ...p, passbookFile: f }))}
              onClearFile={() =>
                setFiles((p) => ({ ...p, passbookFile: null }))
              }
            />
            <DocUploadCard
              label="POLICE VERIFICATION"
              icon={ShieldCheck}
              accept="image/*,.pdf"
              selectedFile={files.policeFile}
              existingUrl={form.policeVerificationUrl}
              existingName={form.policeVerificationName}
              onSelectFile={(f) => setFiles((p) => ({ ...p, policeFile: f }))}
              onClearFile={() => setFiles((p) => ({ ...p, policeFile: null }))}
            />
          </div>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="px-4 sm:px-6 py-3.5 border-t border-slate-200 bg-slate-50/90 flex items-center justify-end shrink-0">
        <button
          type="button"
          disabled={saving}
          onClick={handleSubmit}
          className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
        >
          <Save className="h-3.5 w-3.5" />
          <span>{saving ? "Saving..." : "Save"}</span>
        </button>
      </div>
    </div>
  );
}

export function StaffJoiningModal({
  isOpen,
  onClose,
  onSaved,
  editingUser = null,
  branches = [],
  userProfile = null,
  refreshProfile = null,
}) {
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e) => {
      if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const modalKey = editingUser?.id || "new-staff-joining";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 backdrop-blur-[1px] p-2 sm:p-4 overflow-y-auto">
      <StaffJoiningModalBody
        key={modalKey}
        onClose={onClose}
        onSaved={onSaved}
        editingUser={editingUser}
        branches={branches}
        userProfile={userProfile}
        refreshProfile={refreshProfile}
      />
    </div>
  );
}
