"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useSearchParams, useRouter } from "next/navigation";
import {
  HardHat,
  UserPlus,
  Clock,
  Users,
  UserMinus,
  ArrowLeft,
  Search,
  Download,
  Pencil,
  Trash2,
  Save,
  RotateCcw,
  Upload,
  X,
  CheckCircle2,
  AlertCircle,
  Plus,
  BookOpen,
  ExternalLink,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import { EmptyState } from "@/components/common/EmptyState";
import { Modal } from "@/components/common/Modal";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { getTenderById } from "@/services/tenderService";
import {
  LABOUR_STAGE,
  getLabourStage,
  isLabourPfApplicable,
  getMissingJoiningFields,
  hasAnyLabourJoiningInput,
  isLabourFormComplete,
  subscribeToTenderLabourRecords,
  createLabourRecord,
  updateLabourRecord,
  moveLabourStage,
  deleteLabourRecord,
  subscribeToLabourPosts,
  addLabourPost,
  subscribeToTenderAttendance,
} from "@/services/labourService";
import { exportRowsToExcel } from "@/utils/excelExport";
import {
  formatCurrency,
  formatDate,
  formatMonthLabel,
  getTodayISO,
  isValidOptionalPhone,
  sanitizePhoneInput,
} from "@/utils/formatters";

function toNum(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : 0;
}

function formatShortMonthKey(monthKey) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) return monthKey || "-";
  const [y, m] = monthKey.split("-").map(Number);
  const d = new Date(y, m - 1, 1);
  const mon = d.toLocaleDateString("en-US", { month: "short" });
  return `${mon}-${String(y).slice(-2)}`;
}

function formatDMY(val) {
  if (!val) return "";
  try {
    const d =
      typeof val?.toDate === "function"
        ? val.toDate()
        : new Date(String(val).includes("T") ? val : `${val}T00:00:00`);
    if (Number.isNaN(d.getTime())) return String(val);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    return `${dd}-${mm}-${yyyy}`;
  } catch {
    return String(val);
  }
}

function computeWorkerLedger(worker, attendanceDocs) {
  if (!worker) {
    return {
      rows: [],
      salaryEntries: [],
      paymentEntries: [],
      totalEarned: 0,
      totalGross: 0,
      totalPaid: 0,
      closingDue: 0,
      closingAdv: 0,
    };
  }
  const sortedDocs = (attendanceDocs || [])
    .filter((d) => d.monthKey && d.entries && d.entries[worker.id])
    .slice()
    .sort((a, b) => String(a.monthKey).localeCompare(String(b.monthKey)));

  let carriedDue = 0;
  let carriedAdv = 0;
  let totalGross = 0;
  const salaryEntries = [];
  const paymentEntries = [];

  const baseSalary = toNum(worker.monthlyWages);
  const isPerDay = worker.salaryType === "PER_DAY";

  const rows = sortedDocs.map((doc, docIdx) => {
    const ent = doc.entries[worker.id] || {};
    const hasDueLast =
      ent.dueLastMonth !== undefined &&
      ent.dueLastMonth !== null &&
      String(ent.dueLastMonth).trim() !== "";
    const hasAdvLast =
      ent.advLastMonth !== undefined &&
      ent.advLastMonth !== null &&
      String(ent.advLastMonth).trim() !== "";

    const dueLastMonth =
      ent.dueLastMonth === undefined
        ? carriedDue
        : hasDueLast
        ? toNum(ent.dueLastMonth)
        : 0;
    const advLastMonth =
      ent.advLastMonth === undefined
        ? carriedAdv
        : hasAdvLast
        ? toNum(ent.advLastMonth)
        : 0;

    if (docIdx === 0 && ent.dueLastMonth !== undefined && dueLastMonth > 0) {
      salaryEntries.push({
        date: worker.joiningDate
          ? formatDate(worker.joiningDate)
          : doc.updatedAt
          ? formatDate(doc.updatedAt)
          : "-",
        label: "Prev Due",
        amount: dueLastMonth,
      });
    }
    if (docIdx === 0 && ent.advLastMonth !== undefined && advLastMonth > 0) {
      const prevAdvDateStr = ent.prevAdvDate
        ? formatDMY(ent.prevAdvDate)
        : doc.updatedAt
        ? formatDMY(doc.updatedAt)
        : worker.joiningDate
        ? formatDMY(worker.joiningDate)
        : "";
      paymentEntries.push({
        label: prevAdvDateStr ? `Prev Adv (${prevAdvDateStr})` : "Prev Adv",
        amount: advLastMonth,
      });
    }

    const salaryAtt = toNum(ent.salaryAtt);
    const pfAtt = toNum(ent.pfAtt);
    const hasCustomRate =
      ent.ratePerDay !== undefined &&
      ent.ratePerDay !== null &&
      String(ent.ratePerDay).trim() !== "";
    const rate = hasCustomRate
      ? toNum(ent.ratePerDay)
      : isPerDay
      ? baseSalary
      : 0;
    const thisMonthSalary =
      hasCustomRate || isPerDay ? salaryAtt * rate : baseSalary;
    const grossSalary = thisMonthSalary + dueLastMonth - advLastMonth;

    const hasPaid =
      ent.paid !== undefined &&
      ent.paid !== null &&
      String(ent.paid).trim() !== "";
    const paid = hasPaid ? toNum(ent.paid) : 0;
    const balance = grossSalary - paid;
    const dueThisMonth = balance > 0 ? balance : 0;
    const advThisMonth = balance < 0 ? Math.abs(balance) : 0;

    const shortMonth = formatShortMonthKey(doc.monthKey);
    if (thisMonthSalary > 0 || salaryAtt > 0) {
      salaryEntries.push({
        date:
          salaryEntries.length === 0
            ? worker.joiningDate
              ? formatDate(worker.joiningDate)
              : doc.updatedAt
              ? formatDate(doc.updatedAt)
              : "-"
            : "",
        label: shortMonth,
        amount: thisMonthSalary,
      });
    }
    if (paid > 0) {
      const sendDateLabel = ent.paymentDate
        ? formatDMY(ent.paymentDate)
        : doc.updatedAt
        ? formatDMY(doc.updatedAt)
        : shortMonth;
      paymentEntries.push({
        label: sendDateLabel || shortMonth,
        amount: paid,
      });
    }

    carriedDue = dueThisMonth;
    carriedAdv = advThisMonth;
    totalGross += grossSalary;

    return {
      monthKey: doc.monthKey,
      monthLabel: shortMonth,
      dueLastMonth,
      advLastMonth,
      salaryAtt,
      pfAtt,
      rate,
      isRateApplied: hasCustomRate || isPerDay,
      thisMonthSalary,
      grossSalary,
      paid,
      dueThisMonth,
      advThisMonth,
      narration: ent.narration || "",
    };
  });

  const totalEarned = salaryEntries.reduce((s, r) => s + r.amount, 0);
  const totalPaid = paymentEntries.reduce((s, r) => s + r.amount, 0);
  const netDiff = totalEarned - totalPaid;

  return {
    rows,
    salaryEntries,
    paymentEntries,
    totalEarned,
    totalGross,
    totalPaid,
    closingDue: netDiff > 0 ? netDiff : 0,
    closingAdv: netDiff < 0 ? Math.abs(netDiff) : 0,
  };
}

const POST_SUGGESTIONS = [
  "Security Guard",
  "Sweeper / Safai Karamchari",
  "Supervisor",
  "Helper",
  "Computer Operator",
  "Driver",
  "Electrician",
  "Plumber",
  "Mali / Gardener",
  "Peon / MTS",
];

function buildEmptyJoiningForm(nextSerial = 1) {
  return {
    serialNumber: String(nextSerial),
    photoUrl: "",
    pfApplicable: "NO",
    uanNumber: "",
    pfNumber: "",
    esicNumber: "",
    aadharNumber: "",
    aadharDocUrl: "",
    aadharDocPath: "",
    aadharDocName: "",
    dob: "",
    mobile: "",
    ifscCode: "",
    bankAccountNo: "",
    bankDocUrl: "",
    bankDocPath: "",
    bankDocName: "",
    labourName: "",
    fatherName: "",
    designation: "",
    joiningDate: getTodayISO(),
    monthlyWages: "",
    salaryType: "MONTHLY",
  };
}

function compressPhotoToDataUrl(file, maxDim = 260, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = () => reject(new Error("Invalid image file."));
      img.src = String(reader.result || "");
    };
    reader.onerror = () => reject(new Error("Failed to read photo file."));
    reader.readAsDataURL(file);
  });
}

function LabourWorkContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { userProfile, isAdmin } = useAuth();
  const toast = useToast();

  const tenderId = searchParams?.get("tenderId") || "";
  const monthParam = searchParams?.get("month") || "";
  const rawTab = searchParams?.get("tab") || "joining";
  const activeTab = ["joining", "due", "current", "left", "ledger"].includes(
    rawTab
  )
    ? rawTab
    : "joining";

  const [tenderState, setTenderState] = useState({ id: "", data: null });
  const [labourState, setLabourState] = useState({ id: "", list: [] });
  const [attendanceState, setAttendanceState] = useState({ id: "", docs: [] });

  const loadingTender = Boolean(tenderId) && tenderState.id !== tenderId;
  const loadingLabour = Boolean(tenderId) && labourState.id !== tenderId;
  const tender = tenderState.id === tenderId ? tenderState.data : null;
  const labourList = useMemo(
    () => (labourState.id === tenderId ? labourState.list : []),
    [labourState, tenderId]
  );
  const attendanceDocs = useMemo(
    () => (attendanceState.id === tenderId ? attendanceState.docs : []),
    [attendanceState, tenderId]
  );

  const nextSerialNumber = useMemo(() => {
    const maxSn = labourList.reduce(
      (max, item) => Math.max(max, Number(item.serialNumber || 0)),
      0
    );
    return Math.max(maxSn + 1, labourList.length + 1);
  }, [labourList]);

  const [joiningForm, setJoiningForm] = useState(() => buildEmptyJoiningForm(1));
  const [aadharFile, setAadharFile] = useState(null);
  const [bankFile, setBankFile] = useState(null);
  const [joiningModalOpen, setJoiningModalOpen] = useState(false);
  const [editingRecord, setEditingRecord] = useState(null);
  const [savingForm, setSavingForm] = useState(false);

  const [search, setSearch] = useState("");
  const [pfFilter, setPfFilter] = useState("ALL");

  const [leftModalWorkers, setLeftModalWorkers] = useState([]);
  const [selectedCurrentIds, setSelectedCurrentIds] = useState([]);
  const [leftDate, setLeftDate] = useState(() => getTodayISO());
  const [leftReason, setLeftReason] = useState("");
  const [submittingAction, setSubmittingAction] = useState(false);

  const [customPosts, setCustomPosts] = useState([]);
  const [addingNewPost, setAddingNewPost] = useState(false);
  const [newPostInput, setNewPostInput] = useState("");
  const [savingPost, setSavingPost] = useState(false);
  const [ledgerWorker, setLedgerWorker] = useState(null);

  useEffect(() => {
    let active = true;
    if (!tenderId) return;

    getTenderById(tenderId)
      .then((t) => {
        if (active) setTenderState({ id: tenderId, data: t });
      })
      .catch(() => {
        if (active) setTenderState({ id: tenderId, data: null });
      });

    const unsubL = subscribeToTenderLabourRecords(tenderId, (list) => {
      if (active) {
        setLabourState({ id: tenderId, list });
      }
    });
    const unsubA = subscribeToTenderAttendance(tenderId, (docs) => {
      if (active) {
        setAttendanceState({ id: tenderId, docs });
      }
    });
    const unsubP = subscribeToLabourPosts((names) => {
      if (active) setCustomPosts(names);
    });

    return () => {
      active = false;
      unsubL();
      unsubA();
      unsubP();
    };
  }, [tenderId]);

  const allPostOptions = useMemo(() => {
    const seen = new Map();
    [
      ...POST_SUGGESTIONS,
      ...customPosts,
      ...labourList.map((r) => r.designation),
      joiningForm.designation,
    ]
      .map((s) => String(s || "").trim())
      .filter(Boolean)
      .forEach((name) => {
        const key = name.toLowerCase();
        if (!seen.has(key)) seen.set(key, name);
      });
    return Array.from(seen.values());
  }, [customPosts, labourList, joiningForm.designation]);

  const handleSaveNewPost = async () => {
    const clean = newPostInput.trim();
    if (!clean) {
      toast.error("Please enter a post name.");
      return;
    }
    setSavingPost(true);
    try {
      const savedName = await addLabourPost(clean, userProfile);
      setJoiningForm((p) => ({ ...p, designation: savedName }));
      setNewPostInput("");
      setAddingNewPost(false);
      toast.success(`New post "${savedName}" added.`);
    } catch (err) {
      toast.error(err?.message || "Failed to add post.");
    } finally {
      setSavingPost(false);
    }
  };

  const currentLabour = useMemo(
    () =>
      labourList.filter((r) => getLabourStage(r) !== LABOUR_STAGE.LEFT),
    [labourList]
  );

  const dueLabour = useMemo(
    () =>
      labourList.filter(
        (r) =>
          getLabourStage(r) !== LABOUR_STAGE.LEFT && !isLabourFormComplete(r)
      ),
    [labourList]
  );

  const leftLabour = useMemo(
    () => labourList.filter((r) => getLabourStage(r) === LABOUR_STAGE.LEFT),
    [labourList]
  );

  const displaySerialNumber = editingRecord
    ? editingRecord.serialNumber || joiningForm.serialNumber || 1
    : nextSerialNumber;

  const missingInForm = useMemo(
    () => getMissingJoiningFields(joiningForm),
    [joiningForm]
  );
  const anyInputInForm = useMemo(
    () =>
      hasAnyLabourJoiningInput(joiningForm) ||
      Boolean(aadharFile) ||
      Boolean(bankFile),
    [joiningForm, aadharFile, bankFile]
  );

  const menus = [
    {
      key: "joining",
      label: "1. Labour Joining Form",
      count: labourList.length,
      icon: UserPlus,
      activeClass: "bg-[#063b2b] text-white border-[#063b2b]",
      inactiveClass:
        "bg-emerald-50 text-[#063b2b] border-emerald-200 hover:bg-emerald-100",
    },
    {
      key: "due",
      label: "2. Due Labour Data",
      count: dueLabour.length,
      icon: Clock,
      activeClass: "bg-amber-600 text-white border-amber-700",
      inactiveClass:
        "bg-amber-50 text-amber-900 border-amber-200 hover:bg-amber-100",
    },
    {
      key: "current",
      label: "3. Current Labour Data",
      count: currentLabour.length,
      icon: Users,
      activeClass: "bg-[#0b6e4f] text-white border-[#063b2b]",
      inactiveClass:
        "bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100",
    },
    {
      key: "left",
      label: "4. Left Labour",
      count: leftLabour.length,
      icon: UserMinus,
      activeClass: "bg-rose-700 text-white border-rose-800",
      inactiveClass:
        "bg-rose-50 text-rose-900 border-rose-200 hover:bg-rose-100",
    },
    {
      key: "ledger",
      label: "5. Labour Ledger",
      count: labourList.length,
      icon: BookOpen,
      activeClass: "bg-indigo-700 text-white border-indigo-800",
      inactiveClass:
        "bg-indigo-50 text-indigo-900 border-indigo-200 hover:bg-indigo-100",
    },
  ];

  const workerLedgerMap = useMemo(() => {
    const map = {};
    labourList.forEach((w) => {
      map[w.id] = computeWorkerLedger(w, attendanceDocs);
    });
    return map;
  }, [labourList, attendanceDocs]);

  const activeLedgerTotals = useMemo(() => {
    return labourList.reduce(
      (acc, w) => {
        const lg = workerLedgerMap[w.id];
        if (!lg) return acc;
        acc.earned += lg.totalEarned;
        acc.paid += lg.totalPaid;
        acc.due += lg.closingDue;
        acc.adv += lg.closingAdv;
        return acc;
      },
      { earned: 0, paid: 0, due: 0, adv: 0 }
    );
  }, [labourList, workerLedgerMap]);

  const switchTab = (tabKey) => {
    setSearch("");
    setPfFilter("ALL");
    setSelectedCurrentIds([]);
    const mQuery = monthParam ? `&month=${monthParam}` : "";
    router.push(`/labour-records/work?tenderId=${tenderId}${mQuery}&tab=${tabKey}`);
  };

  const tabBaseRows = useMemo(
    () =>
      activeTab === "joining" || activeTab === "ledger"
        ? labourList
        : activeTab === "due"
        ? dueLabour
        : activeTab === "current"
        ? currentLabour
        : activeTab === "left"
        ? leftLabour
        : [],
    [activeTab, labourList, dueLabour, currentLabour, leftLabour]
  );

  const tabPfCounts = useMemo(() => {
    const pf = tabBaseRows.filter((r) => isLabourPfApplicable(r)).length;
    return {
      total: tabBaseRows.length,
      pf,
      nonPf: tabBaseRows.length - pf,
    };
  }, [tabBaseRows]);

  const activeStageRows = useMemo(() => {
    const pfScoped =
      pfFilter === "PF"
        ? tabBaseRows.filter((r) => isLabourPfApplicable(r))
        : pfFilter === "NON_PF"
        ? tabBaseRows.filter((r) => !isLabourPfApplicable(r))
        : tabBaseRows;
    const q = search.trim().toLowerCase();
    if (!q) return pfScoped;
    return pfScoped.filter(
      (r) =>
        String(r.serialNumber || "").includes(q) ||
        (r.labourName || "").toLowerCase().includes(q) ||
        (r.fatherName || "").toLowerCase().includes(q) ||
        (r.mobile || "").toLowerCase().includes(q) ||
        (r.designation || "").toLowerCase().includes(q) ||
        (r.aadharNumber || "").toLowerCase().includes(q) ||
        (r.uanNumber || "").toLowerCase().includes(q) ||
        (r.pfNumber || "").toLowerCase().includes(q) ||
        (r.esicNumber || "").toLowerCase().includes(q) ||
        (r.bankAccountNo || "").toLowerCase().includes(q) ||
        (r.ifscCode || "").toLowerCase().includes(q)
    );
  }, [tabBaseRows, pfFilter, search]);

  const activeFilteredPfCounts = useMemo(() => {
    const pf = activeStageRows.filter((r) => isLabourPfApplicable(r)).length;
    return {
      pf,
      nonPf: activeStageRows.length - pf,
    };
  }, [activeStageRows]);

  const handlePhotoChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please select an image file for Photo.");
      return;
    }
    try {
      const dataUrl = await compressPhotoToDataUrl(file);
      setJoiningForm((p) => ({ ...p, photoUrl: dataUrl }));
    } catch (err) {
      toast.error(err?.message || "Failed to load photo.");
    } finally {
      e.target.value = "";
    }
  };

  const handleSaveJoining = async (e) => {
    e.preventDefault();
    if (!tender) {
      toast.error("Valid tender not loaded.");
      return;
    }
    if (!hasAnyLabourJoiningInput(joiningForm) && !aadharFile && !bankFile) {
      toast.error("Kam se kam ek field (jaise Name, Mobile ya UAN) fill karein.");
      return;
    }
    if (joiningForm.mobile && !isValidOptionalPhone(joiningForm.mobile)) {
      toast.error("Mobile Number must be exactly 10 digits.");
      return;
    }

    const complete = isLabourFormComplete(joiningForm);
    setSavingForm(true);
    try {
      const payload = {
        ...joiningForm,
        serialNumber: Number(displaySerialNumber || nextSerialNumber),
        stage:
          editingRecord && getLabourStage(editingRecord) === LABOUR_STAGE.LEFT
            ? LABOUR_STAGE.LEFT
            : LABOUR_STAGE.CURRENT,
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId || "",
        tenderNumber: tender.tenderNumber || "",
        firmId: tender.firmId || "",
        firmName: tender.firmName || "",
        partnerId: tender.partnerId || "",
        partnerName: tender.partnerName || "",
        partnerIds:
          tender.partnerIds || (tender.partnerId ? [tender.partnerId] : []),
        partnerNames:
          tender.partnerNames ||
          (tender.partnerName ? [tender.partnerName] : []),
        departmentId: tender.departmentId || "",
        departmentName: tender.departmentName || "",
        workTypeName: tender.workTypeName || "",
        location: tender.location || "",
      };

      const files = { aadharFile, bankFile };
      if (editingRecord) {
        await updateLabourRecord(editingRecord.id, payload, userProfile, files);
        toast.success(
          complete
            ? `Form complete! ${
                joiningForm.labourName || `S.No ${displaySerialNumber}`
              } updated in Current Labour Data (Due se removed).`
            : `Updated! ${
                joiningForm.labourName || `S.No ${displaySerialNumber}`
              } Due Labour Data + Current Labour Data dono me update ho gaya.`
        );
        setEditingRecord(null);
      } else {
        await createLabourRecord(payload, userProfile, files);
        toast.success(
          complete
            ? `Complete form saved! Current Labour Data me add ho gaya.`
            : `Incomplete form auto-saved in Due Labour Data & Current Labour Data!`
        );
      }
      setJoiningForm(buildEmptyJoiningForm(nextSerialNumber + 1));
      setAadharFile(null);
      setBankFile(null);
      setJoiningModalOpen(false);
    } catch (err) {
      toast.error(err?.message || "Failed to save labour joining form.");
    } finally {
      setSavingForm(false);
    }
  };

  const openAddLabourModal = () => {
    setEditingRecord(null);
    setJoiningForm(buildEmptyJoiningForm(nextSerialNumber));
    setAadharFile(null);
    setBankFile(null);
    setJoiningModalOpen(true);
  };

  const handleEditWorker = (worker) => {
    setEditingRecord(worker);
    setAadharFile(null);
    setBankFile(null);
    setJoiningForm({
      serialNumber: String(worker.serialNumber || ""),
      photoUrl: worker.photoUrl || "",
      pfApplicable: worker.pfApplicable === "NO" ? "NO" : "YES",
      uanNumber: worker.uanNumber || "",
      pfNumber: worker.pfNumber || "",
      esicNumber: worker.esicNumber || "",
      aadharNumber: worker.aadharNumber || "",
      aadharDocUrl: worker.aadharDocUrl || "",
      aadharDocPath: worker.aadharDocPath || "",
      aadharDocName: worker.aadharDocName || "",
      dob: worker.dob || "",
      mobile: worker.mobile || "",
      ifscCode: worker.ifscCode || "",
      bankAccountNo: worker.bankAccountNo || "",
      bankDocUrl: worker.bankDocUrl || "",
      bankDocPath: worker.bankDocPath || "",
      bankDocName: worker.bankDocName || "",
      labourName: worker.labourName || "",
      fatherName: worker.fatherName || "",
      designation: worker.designation || "",
      joiningDate: worker.joiningDate || getTodayISO(),
      monthlyWages:
        Number(worker.monthlyWages || 0) > 0 ? String(worker.monthlyWages) : "",
      salaryType: worker.salaryType === "PER_DAY" ? "PER_DAY" : "MONTHLY",
    });
    setJoiningModalOpen(true);
  };

  const handleMoveToCurrent = async (worker) => {
    setSubmittingAction(true);
    try {
      await moveLabourStage(
        worker.id,
        LABOUR_STAGE.CURRENT,
        { leftDate: "", leftReason: "" },
        userProfile
      );
      toast.success(
        `${worker.labourName || `S.No ${worker.serialNumber}`} re-joined to Current Labour Data.`
      );
    } catch (err) {
      toast.error(err?.message || "Failed to re-join worker.");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleOpenLeftModal = (workersList) => {
    if (!workersList || workersList.length === 0) {
      toast.error("Please select at least one labour checkbox first.");
      return;
    }
    setLeftModalWorkers(workersList);
    setLeftDate(getTodayISO());
    setLeftReason("");
  };

  const handleConfirmLeft = async (e) => {
    e.preventDefault();
    if (leftModalWorkers.length === 0) return;
    const cleanEndDate = (leftDate || "").trim();
    if (!cleanEndDate) {
      toast.error("Please enter Labour End Date.");
      return;
    }
    setSubmittingAction(true);
    try {
      for (const worker of leftModalWorkers) {
        await moveLabourStage(
          worker.id,
          LABOUR_STAGE.LEFT,
          { leftDate: cleanEndDate, leftReason },
          userProfile
        );
      }
      toast.success(
        `${leftModalWorkers.length} labour record(s) moved to Left Labour (End Date: ${cleanEndDate}).`
      );
      setLeftModalWorkers([]);
      setSelectedCurrentIds([]);
      setLeftReason("");
    } catch (err) {
      toast.error(err?.message || "Failed to mark left labour.");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleDeleteWorker = async (worker) => {
    if (
      typeof window !== "undefined" &&
      !window.confirm(
        `Delete "${worker.labourName || `S.No ${worker.serialNumber}`}" permanently?`
      )
    ) {
      return;
    }
    setSubmittingAction(true);
    try {
      await deleteLabourRecord(worker.id);
      toast.success(`Deleted ${worker.labourName || "labour record"}.`);
    } catch (err) {
      toast.error(err?.message || "Failed to delete labour record.");
    } finally {
      setSubmittingAction(false);
    }
  };

  const handleExportLedgerSummaryExcel = () => {
    if (activeStageRows.length === 0) {
      toast.error("No labour ledger data to export.");
      return;
    }
    const rows = activeStageRows.map((r, idx) => {
      const lg = workerLedgerMap[r.id] || {
        rows: [],
        totalEarned: 0,
        totalPaid: 0,
        closingDue: 0,
        closingAdv: 0,
      };
      return {
        "S.NO": r.serialNumber || idx + 1,
        "NAME": r.labourName || "-",
        "FATHER NAME": r.fatherName || "-",
        "POST": r.designation || "-",
        "ACCOUNT NO.": r.bankAccountNo || "-",
        "IFSC": r.ifscCode || "-",
        "MONTHS RECORDED": lg.rows.length,
        "TOTAL SALARY": lg.totalEarned,
        "PAID SALARY": lg.totalPaid,
        "DUE": lg.closingDue,
        "ADV": lg.closingAdv,
        "STATUS":
          getLabourStage(r) === LABOUR_STAGE.LEFT ? "Left" : "Current",
      };
    });
    exportRowsToExcel(
      rows,
      `${tender?.uniqueId || "tender"}-labour-ledger-summary-${getTodayISO()}.xlsx`,
      "Labour Ledger"
    );
    toast.success(`Exported ${rows.length} labour ledger summary row(s).`);
  };

  const handleExportWorkerLedgerExcel = (worker) => {
    if (!worker) return;
    const lg = workerLedgerMap[worker.id] || computeWorkerLedger(worker, attendanceDocs);
    if (lg.salaryEntries.length === 0 && lg.paymentEntries.length === 0) {
      toast.error("Is labour ka koi monthly entry abhi saved nahi hai.");
      return;
    }
    const maxLen = Math.max(
      lg.salaryEntries.length,
      lg.paymentEntries.length,
      1
    );
    const rows = Array.from({ length: maxLen }, (_, idx) => {
      const left = lg.salaryEntries[idx];
      const right = lg.paymentEntries[idx];
      return {
        "Make salary - 1. Date": left?.date || "",
        "Make salary - 2. This Month salary": left?.label || "",
        "Make salary - 3. Amount": left ? left.amount : "",
        " ": "",
        "Send salary - 4. Payment send month": right?.label || "",
        "Send salary - 5. Amount": right ? right.amount : "",
        "Status": "",
      };
    });
    rows.push({
      "Make salary - 1. Date": "",
      "Make salary - 2. This Month salary": "TOTAL",
      "Make salary - 3. Amount": lg.totalEarned,
      " ": "",
      "Send salary - 4. Payment send month": "TOTAL",
      "Send salary - 5. Amount": lg.totalPaid,
      "Status": "",
    });
    rows.push({
      "Make salary - 1. Date": "",
      "Make salary - 2. This Month salary": "",
      "Make salary - 3. Amount": "",
      " ": "",
      "Send salary - 4. Payment send month": "",
      "Send salary - 5. Amount": lg.closingDue,
      "Status": "due",
    });
    rows.push({
      "Make salary - 1. Date": "",
      "Make salary - 2. This Month salary": "",
      "Make salary - 3. Amount": "",
      " ": "",
      "Send salary - 4. Payment send month": "",
      "Send salary - 5. Amount": lg.closingAdv,
      "Status": "adv",
    });
    exportRowsToExcel(
      rows,
      `${(worker.labourName || "labour").replace(/[^a-zA-Z0-9_-]/g, "_")}-ledger-${getTodayISO()}.xlsx`,
      "Worker Ledger"
    );
    toast.success(`Exported ${worker.labourName || "worker"} ledger.`);
  };

  const handleExportStageExcel = () => {
    if (activeStageRows.length === 0) {
      toast.error("No labour data to export.");
      return;
    }
    const rows = activeStageRows.map((r, idx) => {
      const lg = workerLedgerMap[r.id] || {
        totalEarned: 0,
        totalPaid: 0,
        closingDue: 0,
        closingAdv: 0,
      };
      return {
        "1. S.NO": r.serialNumber || idx + 1,
        "2. PHOTO": r.photoUrl ? "Uploaded" : "Pending",
        "3. UAN": r.uanNumber || "-",
        "4. PF NO.": r.pfNumber || "-",
        "5. ESIC": r.esicNumber || "-",
        "6. ADHAR NO.": r.aadharNumber || "-",
        "7. DOB": r.dob || "-",
        "8. MOBILE NO.": r.mobile || "-",
        "9. IFSC": r.ifscCode || "-",
        "10. ACCOUNT NO.": r.bankAccountNo || "-",
        "11. NAME": r.labourName || "-",
        "12. FATHER NAME": r.fatherName || "-",
        "13. POST": r.designation || "-",
        "14. JOINING DATE": r.joiningDate || "-",
        "15. SALARY": Number(r.monthlyWages || 0),
        "16. TOTAL SALARY": lg.totalEarned,
        "17. PAID SALARY": lg.totalPaid,
        "18. DUE": lg.closingDue,
        "19. ADV": lg.closingAdv,
        "AADHAR DOC": r.aadharDocUrl || "-",
        "BANK DETAIL DOC": r.bankDocUrl || "-",
        "SALARY TYPE": r.salaryType === "PER_DAY" ? "Per Day" : "Monthly",
        ...(activeTab === "left"
          ? {
              "END DATE (LEFT)": r.leftDate || "-",
              "LEFT REASON": r.leftReason || "-",
            }
          : {}),
      };
    });
    exportRowsToExcel(
      rows,
      `${tender?.uniqueId || "tender"}-${activeTab}-labour-${getTodayISO()}.xlsx`,
      "Labour Data"
    );
    toast.success(`Exported ${rows.length} record(s).`);
  };

  if (!tenderId) {
    return (
      <DashboardShell>
        <EmptyState
          icon={HardHat}
          title="No Tender Selected"
          description="Please go to Labour Record and click 'Labour Work Start' on a tender."
          action={
            <Link
              href="/labour-records"
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#063b2b] text-white text-xs font-semibold rounded-lg"
            >
              <ArrowLeft className="h-4 w-4" />
              Go to Labour Record Tenders
            </Link>
          }
        />
      </DashboardShell>
    );
  }

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Tender Header + 5 Dropdown Selector Card */}
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
            {loadingTender ? (
              <span className="text-xs text-slate-500">
                Loading tender details...
              </span>
            ) : tender ? (
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-[#063b2b] text-white border border-[#063b2b] font-mono font-extrabold tracking-wide shadow-2xs">
                  {tender.uniqueId}
                </span>
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-indigo-50 text-indigo-950 border border-indigo-200 font-bold shadow-2xs">
                  {tender.firmName}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-950 border border-amber-200 shadow-2xs">
                  <span className="text-amber-700 font-semibold">Partner:</span>
                  <strong className="font-bold">
                    {tender.partnerName || "Direct"}
                  </strong>
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 text-sky-950 border border-sky-200 shadow-2xs">
                  <span className="text-sky-700 font-semibold">Dept:</span>
                  <strong className="font-bold">
                    {tender.departmentName || "-"}
                  </strong>
                </span>
                <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-teal-50 text-teal-900 border border-teal-300 font-bold shadow-2xs">
                  {tender.workTypeName || "-"}
                </span>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-950 border border-purple-200 shadow-2xs">
                  <span className="text-purple-700 font-semibold">Loc:</span>
                  <strong className="font-bold">
                    {tender.location || "-"}
                  </strong>
                </span>
                {monthParam && (
                  <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-100 text-[#063b2b] border border-emerald-400 font-extrabold shadow-2xs">
                    Month: {formatMonthLabel(monthParam)}
                  </span>
                )}
              </div>
            ) : (
              <span className="text-xs text-rose-600 font-semibold">
                Tender not found.
              </span>
            )}
          </div>

          {/* 5 Quick Menu Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {menus.map((m) => {
              const Icon = m.icon;
              const isActive = activeTab === m.key;
              return (
                <button
                  key={m.key}
                  type="button"
                  onClick={() => switchTab(m.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                    isActive ? m.activeClass : m.inactiveClass
                  }`}
                >
                  <Icon className="h-3.5 w-3.5 shrink-0" />
                  <span>{m.label}</span>
                  {m.key !== "joining" && (
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold tabular-nums ${
                        isActive
                          ? "bg-white text-slate-900"
                          : "bg-slate-800 text-white"
                      }`}
                    >
                      {m.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* 1. LABOUR JOINING FORM, 2. DUE LABOUR DATA, 3. CURRENT LABOUR DATA, 5. LEFT LABOUR */}
        {(activeTab === "joining" ||
          activeTab === "due" ||
          activeTab === "current" ||
          activeTab === "left") && (
          <div className="space-y-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search S.No, Name, UAN, PF, ESIC, Adhar, Mobile, Account, Post..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPfFilter("ALL")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "ALL"
                        ? "bg-[#063b2b] text-white border-[#063b2b]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    All ({tabPfCounts.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPfFilter("PF")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "PF"
                        ? "bg-[#0b6e4f] text-white border-[#063b2b]"
                        : "bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100"
                    }`}
                  >
                    PF ({tabPfCounts.pf})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPfFilter("NON_PF")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "NON_PF"
                        ? "bg-slate-700 text-white border-slate-800"
                        : "bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200"
                    }`}
                  >
                    Non PF ({tabPfCounts.nonPf})
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleExportStageExcel}
                  disabled={activeStageRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1b5e20] hover:bg-[#144718] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Excel ({activeStageRows.length})</span>
                </button>
                <button
                  type="button"
                  onClick={openAddLabourModal}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg shadow-xs cursor-pointer"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  <span>Add Labour</span>
                </button>
              </div>
            </div>

            {loadingLabour ? (
              <LoadingSpinner label="Loading labour data..." />
            ) : activeStageRows.length === 0 ? (
              <EmptyState
                icon={HardHat}
                title={`No records in ${
                  activeTab === "joining"
                    ? "Labour Joining Form"
                    : activeTab === "due"
                    ? "Due Labour Data"
                    : activeTab === "current"
                    ? "Current Labour Data"
                    : "Left Labour"
                }`}
                description={
                  activeTab === "due"
                    ? "Jab koi form incomplete hoga (1–13 points me se koi field baaki hogi) toh wo yahan auto show hoga."
                    : "Naya worker add karne ke liye 'Add Labour' button par click karein."
                }
                action={
                  activeTab === "joining" || activeTab === "current" ? (
                    <button
                      type="button"
                      onClick={openAddLabourModal}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg cursor-pointer"
                    >
                      <UserPlus className="h-4 w-4" />
                      <span>Add Labour</span>
                    </button>
                  ) : null
                }
              />
            ) : (
              <div className="ledger-table-wrap">
                <div className="overflow-x-auto">
                  <table className="ledger-table">
                    <thead>
                      <tr className="ledger-num-row">
                        {activeTab === "current" && (
                          <th className="w-10 text-center">
                            <input
                              type="checkbox"
                              checked={
                                activeStageRows.length > 0 &&
                                activeStageRows.every((r) =>
                                  selectedCurrentIds.includes(r.id)
                                )
                              }
                              onChange={() => {
                                if (
                                  activeStageRows.length > 0 &&
                                  activeStageRows.every((r) =>
                                    selectedCurrentIds.includes(r.id)
                                  )
                                ) {
                                  setSelectedCurrentIds([]);
                                } else {
                                  setSelectedCurrentIds(
                                    activeStageRows.map((r) => r.id)
                                  );
                                }
                              }}
                              className="rounded border-slate-500 text-[#0b6e4f]"
                              title="Select All"
                            />
                          </th>
                        )}
                        <th className="w-12 text-center">1</th>
                        <th>2</th>
                        <th>3</th>
                        <th>4</th>
                        <th>5</th>
                        <th>6</th>
                        <th>7</th>
                        <th>8</th>
                        <th>9</th>
                        <th>10</th>
                        <th>11</th>
                        <th>12</th>
                        <th>13</th>
                        <th>14</th>
                        <th>15</th>
                        <th className="text-right">16</th>
                        <th className="text-right">17</th>
                        <th className="text-right">18</th>
                        <th className="text-right">19</th>
                        {(activeTab === "joining" || activeTab === "due") && (
                          <th>20</th>
                        )}
                        {activeTab === "left" && <th>20</th>}
                        <th className="text-right">
                          {activeTab === "current" ? "20" : "21"}
                        </th>
                      </tr>
                      <tr className="ledger-head-row">
                        {activeTab === "current" && (
                          <th className="w-10 text-center">Sel</th>
                        )}
                        <th className="text-center">S.NO</th>
                        <th>PHOTO</th>
                        <th>UAN</th>
                        <th>PF NO.</th>
                        <th>ESIC</th>
                        <th>ADHAR NO.</th>
                        <th>DOB</th>
                        <th>MOBILE NO.</th>
                        <th>IFSC</th>
                        <th>ACCOUNT NO.</th>
                        <th>NAME</th>
                        <th>FATHER NAME</th>
                        <th>POST</th>
                        <th>JOINING DATE</th>
                        <th className="text-right">SALARY (₹)</th>
                        <th className="text-right">TOTAL SALARY</th>
                        <th className="text-right">PAID SALARY</th>
                        <th className="text-right">DUE</th>
                        <th className="text-right">ADV</th>
                        {(activeTab === "joining" || activeTab === "due") && (
                          <th>Status</th>
                        )}
                        {activeTab === "left" && <th>End Date &amp; Reason</th>}
                        <th className="text-right">Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(() => {
                        const stageTotals = activeStageRows.reduce(
                          (acc, row) => {
                            const lg = workerLedgerMap[row.id];
                            if (!lg) return acc;
                            acc.earned += lg.totalEarned;
                            acc.paid += lg.totalPaid;
                            acc.due += lg.closingDue;
                            acc.adv += lg.closingAdv;
                            return acc;
                          },
                          { earned: 0, paid: 0, due: 0, adv: 0 }
                        );
                        return (
                          <tr className="ledger-total-row">
                            {activeTab === "current" && <td />}
                            <td>TOTAL</td>
                            <td colSpan={14}>
                              {activeStageRows.length} Labour(s) • PF:{" "}
                              {activeFilteredPfCounts.pf} • Non PF:{" "}
                              {activeFilteredPfCounts.nonPf}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              {formatCurrency(stageTotals.earned)}
                            </td>
                            <td className="text-right whitespace-nowrap text-[#065f46]">
                              {formatCurrency(stageTotals.paid)}
                            </td>
                            <td className="text-right whitespace-nowrap text-amber-800">
                              {formatCurrency(stageTotals.due)}
                            </td>
                            <td className="text-right whitespace-nowrap text-indigo-700">
                              {formatCurrency(stageTotals.adv)}
                            </td>
                            {(activeTab === "joining" ||
                              activeTab === "due" ||
                              activeTab === "left") && <td />}
                            <td />
                          </tr>
                        );
                      })()}
                      {activeStageRows.map((r, idx) => {
                        const missing = getMissingJoiningFields(r);
                        const isLeftWorker =
                          getLabourStage(r) === LABOUR_STAGE.LEFT;
                        const lg = workerLedgerMap[r.id] || {
                          totalEarned: 0,
                          totalPaid: 0,
                          closingDue: 0,
                          closingAdv: 0,
                        };
                        const renderVal = (val, mono = false) =>
                          String(val || "").trim() ? (
                            <span className={mono ? "font-mono" : ""}>{val}</span>
                          ) : (
                            <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                              Due
                            </span>
                          );
                        return (
                          <tr key={r.id}>
                            {activeTab === "current" && (
                              <td className="text-center">
                                <input
                                  type="checkbox"
                                  checked={selectedCurrentIds.includes(r.id)}
                                  onChange={() => {
                                    setSelectedCurrentIds((prev) =>
                                      prev.includes(r.id)
                                        ? prev.filter((x) => x !== r.id)
                                        : [...prev, r.id]
                                    );
                                  }}
                                  className="rounded border-slate-300 text-[#0b6e4f]"
                                  title="Select labour to send to Left Labour"
                                />
                              </td>
                            )}
                            <td className="text-center font-bold text-slate-700">
                              {r.serialNumber || idx + 1}
                            </td>
                            <td>
                              {r.photoUrl ? (
                                /* eslint-disable-next-line @next/next/no-img-element */
                                <img
                                  src={r.photoUrl}
                                  alt={r.labourName || "Photo"}
                                  className="h-9 w-9 rounded object-cover border border-slate-300"
                                />
                              ) : (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Due
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.pfApplicable === "NO" ? (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  No PF
                                </span>
                              ) : (
                                renderVal(r.uanNumber, true)
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.pfApplicable === "NO" ? (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  No PF
                                </span>
                              ) : (
                                renderVal(r.pfNumber, true)
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.pfApplicable === "NO" ? (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-semibold">
                                  No PF
                                </span>
                              ) : (
                                renderVal(r.esicNumber, true)
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {renderVal(r.aadharNumber, true)}
                              {r.aadharDocUrl && (
                                <div className="mt-0.5">
                                  <a
                                    href={r.aadharDocUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] font-bold text-[#0b6e4f] hover:underline"
                                  >
                                    View Aadhar
                                  </a>
                                </div>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.dob ? (
                                formatDate(r.dob)
                              ) : (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Due
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap font-semibold text-[#0b6e4f]">
                              {renderVal(r.mobile, true)}
                            </td>
                            <td className="whitespace-nowrap">
                              {renderVal(r.ifscCode, true)}
                            </td>
                            <td className="whitespace-nowrap">
                              {renderVal(r.bankAccountNo, true)}
                              {r.bankDocUrl && (
                                <div className="mt-0.5">
                                  <a
                                    href={r.bankDocUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-[10px] font-bold text-[#0b6e4f] hover:underline"
                                  >
                                    View Bank Doc
                                  </a>
                                </div>
                              )}
                            </td>
                            <td className="font-bold text-slate-900 whitespace-nowrap">
                              {String(r.labourName || "").trim() ? (
                                <button
                                  type="button"
                                  onClick={() => setLedgerWorker(r)}
                                  className="text-left font-bold text-[#0b6e4f] hover:underline cursor-pointer"
                                  title="Click to view Labour Ledger"
                                >
                                  {r.labourName}
                                </button>
                              ) : (
                                renderVal(r.labourName)
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {renderVal(r.fatherName)}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.designation ? (
                                <span className="inline-flex px-2 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 text-[11px] font-semibold">
                                  {r.designation}
                                </span>
                              ) : (
                                <span className="inline-flex px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-bold">
                                  Due
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap font-medium text-slate-700">
                              {r.joiningDate ? formatDate(r.joiningDate) : "-"}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-slate-900">
                              {Number(r.monthlyWages || 0) > 0 ? (
                                <span>
                                  {formatCurrency(r.monthlyWages)}{" "}
                                  <span className="text-[10px] font-semibold text-slate-500">
                                    {r.salaryType === "PER_DAY"
                                      ? "/ Day"
                                      : "/ Month"}
                                  </span>
                                </span>
                              ) : (
                                "-"
                              )}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-slate-900">
                              {formatCurrency(lg.totalEarned)}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-[#065f46]">
                              {formatCurrency(lg.totalPaid)}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-amber-800">
                              {formatCurrency(lg.closingDue)}
                            </td>
                            <td className="text-right whitespace-nowrap font-bold text-indigo-700">
                              {formatCurrency(lg.closingAdv)}
                            </td>
                            {(activeTab === "joining" || activeTab === "due") && (
                              <td className="whitespace-nowrap">
                                {isLeftWorker ? (
                                  <span className="inline-flex px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[10.5px] font-bold">
                                    Left
                                  </span>
                                ) : missing.length === 0 ? (
                                  <span className="inline-flex px-2 py-0.5 rounded-full bg-emerald-100 text-[#065f46] text-[10.5px] font-bold">
                                    Complete
                                  </span>
                                ) : (
                                  <span className="inline-flex px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 text-[10.5px] font-bold">
                                    {missing.length} pending
                                  </span>
                                )}
                              </td>
                            )}
                            {activeTab === "left" && (
                              <td className="text-[11px]">
                                <div className="font-semibold text-rose-700">
                                  {r.leftDate ? formatDate(r.leftDate) : "-"}
                                </div>
                                <div className="text-slate-600">
                                  {r.leftReason || "-"}
                                </div>
                              </td>
                            )}
                            <td className="text-right whitespace-nowrap">
                              <div className="inline-flex items-center justify-end gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setLedgerWorker(r)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-indigo-800 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-md text-[11px] font-bold cursor-pointer"
                                  title="View Labour Ledger"
                                >
                                  <BookOpen className="h-3.5 w-3.5" />
                                  <span>Ledger</span>
                                </button>
                                {activeTab === "current" && (
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() => handleOpenLeftModal([r])}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[11px] font-bold rounded-md cursor-pointer"
                                  >
                                    <UserMinus className="h-3 w-3" />
                                    <span>Mark Left</span>
                                  </button>
                                )}
                                {activeTab === "left" && (
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() => handleMoveToCurrent(r)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold rounded-md cursor-pointer"
                                  >
                                    <RotateCcw className="h-3 w-3" />
                                    <span>Re-Join Current</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleEditWorker(r)}
                                  className="inline-flex items-center gap-1 px-2 py-1 text-[#0b6e4f] bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 rounded-md text-[11px] font-bold cursor-pointer"
                                  title="Edit / Complete Joining Form"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                  {activeTab === "due" && <span>Fill / Edit</span>}
                                </button>
                                {(isAdmin || r.createdBy === userProfile?.uid) && (
                                  <button
                                    type="button"
                                    disabled={submittingAction}
                                    onClick={() => handleDeleteWorker(r)}
                                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md cursor-pointer"
                                    title="Delete"
                                  >
                                    <Trash2 className="h-4 w-4" />
                                  </button>
                                )}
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
        )}

        {/* 5. LABOUR LEDGER SUMMARY TAB */}
        {activeTab === "ledger" && (
          <div className="space-y-3">
            <div className="bg-white p-3.5 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[260px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search S.No, Name, Post, Account, Mobile..."
                    className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
                <div className="inline-flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => setPfFilter("ALL")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "ALL"
                        ? "bg-[#063b2b] text-white border-[#063b2b]"
                        : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
                    }`}
                  >
                    All ({tabPfCounts.total})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPfFilter("PF")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "PF"
                        ? "bg-[#0b6e4f] text-white border-[#063b2b]"
                        : "bg-teal-50 text-teal-900 border-teal-200 hover:bg-teal-100"
                    }`}
                  >
                    PF ({tabPfCounts.pf})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPfFilter("NON_PF")}
                    className={`px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                      pfFilter === "NON_PF"
                        ? "bg-slate-700 text-white border-slate-800"
                        : "bg-slate-100 text-slate-700 border-slate-300 hover:bg-slate-200"
                    }`}
                  >
                    Non PF ({tabPfCounts.nonPf})
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className="text-slate-600">
                  Total Salary:{" "}
                  <strong className="text-slate-900">
                    {formatCurrency(activeLedgerTotals.earned)}
                  </strong>{" "}
                  • Paid Salary:{" "}
                  <strong className="text-emerald-700">
                    {formatCurrency(activeLedgerTotals.paid)}
                  </strong>{" "}
                  • Due:{" "}
                  <strong className="text-amber-700">
                    {formatCurrency(activeLedgerTotals.due)}
                  </strong>{" "}
                  • Adv:{" "}
                  <strong className="text-indigo-700">
                    {formatCurrency(activeLedgerTotals.adv)}
                  </strong>
                </span>
                <button
                  type="button"
                  onClick={handleExportLedgerSummaryExcel}
                  disabled={activeStageRows.length === 0}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#1b5e20] hover:bg-[#144718] text-white text-xs font-semibold rounded-lg disabled:opacity-50"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export Ledger ({activeStageRows.length})</span>
                </button>
              </div>
            </div>

            {loadingLabour ? (
              <LoadingSpinner label="Loading labour ledger..." />
            ) : activeStageRows.length === 0 ? (
              <EmptyState
                icon={BookOpen}
                title="No Labour Found"
                description="Pehle '1. Labour Joining Form' me labour add karein."
              />
            ) : (
              <div className="ledger-table-wrap">
                <div className="overflow-x-auto">
                  <table className="ledger-table">
                    <thead>
                      <tr className="ledger-num-row">
                        <th className="w-12 text-center">1</th>
                        <th className="text-center">2</th>
                        <th className="text-center">3</th>
                        <th className="text-center">4</th>
                        <th className="text-center">5</th>
                        <th className="text-center">6</th>
                        <th className="text-center">7</th>
                        <th className="text-center">8</th>
                        <th className="text-center">9</th>
                        <th className="text-center">10</th>
                        <th className="text-center">11</th>
                        <th className="text-center">12</th>
                      </tr>
                      <tr className="ledger-head-row">
                        <th className="text-center">S.NO</th>
                        <th>NAME</th>
                        <th>FATHER NAME</th>
                        <th>POST</th>
                        <th>MOBILE / ACCOUNT</th>
                        <th className="text-right">SALARY RATE</th>
                        <th className="text-center">MONTHS</th>
                        <th className="text-right">TOTAL SALARY</th>
                        <th className="text-right">PAID SALARY</th>
                        <th className="text-right">DUE</th>
                        <th className="text-right">ADV</th>
                        <th className="text-right">LEDGER</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="ledger-total-row">
                        <td>TOTAL</td>
                        <td colSpan={6}>{activeStageRows.length} Labour(s)</td>
                        <td className="text-right whitespace-nowrap">
                          {formatCurrency(activeLedgerTotals.earned)}
                        </td>
                        <td className="text-right whitespace-nowrap text-[#065f46]">
                          {formatCurrency(activeLedgerTotals.paid)}
                        </td>
                        <td className="text-right whitespace-nowrap text-amber-800">
                          {formatCurrency(activeLedgerTotals.due)}
                        </td>
                        <td className="text-right whitespace-nowrap text-indigo-700">
                          {formatCurrency(activeLedgerTotals.adv)}
                        </td>
                        <td>-</td>
                      </tr>
                      {activeStageRows.map((r, idx) => {
                        const lg = workerLedgerMap[r.id] || {
                          rows: [],
                          totalEarned: 0,
                          totalPaid: 0,
                          closingDue: 0,
                          closingAdv: 0,
                        };
                        const isLeft =
                          getLabourStage(r) === LABOUR_STAGE.LEFT;
                        return (
                          <tr key={r.id}>
                            <td className="text-center font-bold text-slate-700">
                              {r.serialNumber || idx + 1}
                            </td>
                            <td className="whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setLedgerWorker(r)}
                                className="font-bold text-[#0b6e4f] hover:underline cursor-pointer text-left"
                              >
                                {r.labourName || `S.No ${r.serialNumber || idx + 1}`}
                              </button>
                              {isLeft && (
                                <span className="ml-1.5 inline-flex px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Left
                                </span>
                              )}
                            </td>
                            <td className="whitespace-nowrap">
                              {r.fatherName || "-"}
                            </td>
                            <td className="whitespace-nowrap text-xs font-medium text-indigo-800">
                              {r.designation || "-"}
                            </td>
                            <td className="text-[11px] font-mono whitespace-nowrap">
                              <div>Mob: {r.mobile || "-"}</div>
                              <div>A/C: {r.bankAccountNo || "-"}</div>
                            </td>
                            <td className="text-right whitespace-nowrap font-semibold">
                              {Number(r.monthlyWages || 0) > 0 ? (
                                <>
                                  {formatCurrency(r.monthlyWages)}{" "}
                                  <span className="text-[10px] text-slate-500">
                                    {r.salaryType === "PER_DAY"
                                      ? "/ Day"
                                      : "/ Mo"}
                                  </span>
                                </>
                              ) : (
                                "-"
                              )}
                            </td>
                            <td className="text-center font-bold text-slate-700">
                              {lg.rows.length}
                            </td>
                            <td className="text-right font-semibold whitespace-nowrap">
                              {formatCurrency(lg.totalEarned)}
                            </td>
                            <td className="text-right font-bold text-[#065f46] whitespace-nowrap">
                              {formatCurrency(lg.totalPaid)}
                            </td>
                            <td className="text-right font-bold text-amber-800 whitespace-nowrap">
                              {formatCurrency(lg.closingDue)}
                            </td>
                            <td className="text-right font-bold text-indigo-700 whitespace-nowrap">
                              {formatCurrency(lg.closingAdv)}
                            </td>
                            <td className="text-right whitespace-nowrap">
                              <button
                                type="button"
                                onClick={() => setLedgerWorker(r)}
                                className="inline-flex items-center gap-1 px-2.5 py-1 bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-bold rounded-md cursor-pointer"
                              >
                                <BookOpen className="h-3 w-3" />
                                <span>View Ledger</span>
                              </button>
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
        )}
      </div>

      {/* Individual Labour Ledger Modal */}
      <Modal
        isOpen={Boolean(ledgerWorker)}
        onClose={() => setLedgerWorker(null)}
        title={`Labour Ledger — ${
          ledgerWorker?.labourName || `S.No ${ledgerWorker?.serialNumber || ""}`
        }`}
        subtitle={`${tender?.uniqueId || ""} • ${tender?.firmName || ""} • ${
          ledgerWorker?.designation || "Worker"
        }`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              onClick={() => handleExportWorkerLedgerExcel(ledgerWorker)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#1b5e20] hover:bg-[#144718] text-white text-xs font-semibold rounded-lg cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Export Worker Ledger</span>
            </button>
            <Link
              href={
                monthParam
                  ? `/labour-attendance/work?tenderId=${tenderId}&month=${monthParam}&tab=salary`
                  : `/labour-attendance/work?tenderId=${tenderId}&tab=salary`
              }
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold rounded-lg"
            >
              <ExternalLink className="h-3.5 w-3.5" />
              <span>Open Salary Sheet</span>
            </Link>
            <button
              type="button"
              onClick={() => setLedgerWorker(null)}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              Close
            </button>
          </>
        }
      >
        {ledgerWorker && (() => {
          const lg =
            workerLedgerMap[ledgerWorker.id] ||
            computeWorkerLedger(ledgerWorker, attendanceDocs);
          const isLeft =
            getLabourStage(ledgerWorker) === LABOUR_STAGE.LEFT;
          return (
            <div className="space-y-4 text-xs">
              {/* Worker Info Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200">
                <div className="flex items-center gap-3">
                  {ledgerWorker.photoUrl ? (
                    /* eslint-disable-next-line @next/next/no-img-element */
                    <img
                      src={ledgerWorker.photoUrl}
                      alt={ledgerWorker.labourName || "Worker"}
                      className="h-12 w-12 rounded-lg object-cover border border-slate-300"
                    />
                  ) : (
                    <div className="h-12 w-12 rounded-lg bg-emerald-100 text-[#063b2b] flex items-center justify-center font-bold text-sm">
                      #{ledgerWorker.serialNumber || "-"}
                    </div>
                  )}
                  <div>
                    <div className="font-bold text-sm text-slate-900">
                      {ledgerWorker.labourName || "-"}{" "}
                      <span className="text-[11px] font-semibold text-slate-500">
                        (S.No {ledgerWorker.serialNumber || "-"})
                      </span>
                    </div>
                    <div className="text-slate-600">
                      S/O: <strong>{ledgerWorker.fatherName || "-"}</strong> •
                      Post:{" "}
                      <strong className="text-indigo-800">
                        {ledgerWorker.designation || "-"}
                      </strong>{" "}
                      • Mob:{" "}
                      <strong className="font-mono">
                        {ledgerWorker.mobile || "-"}
                      </strong>
                    </div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      A/C: {ledgerWorker.bankAccountNo || "-"} • IFSC:{" "}
                      {ledgerWorker.ifscCode || "-"} • UAN:{" "}
                      {ledgerWorker.uanNumber || "-"}
                    </div>
                  </div>
                </div>
                <div className="text-right space-y-1">
                  <div className="font-bold text-slate-900">
                    Salary:{" "}
                    {Number(ledgerWorker.monthlyWages || 0) > 0
                      ? `${formatCurrency(ledgerWorker.monthlyWages)} / ${
                          ledgerWorker.salaryType === "PER_DAY"
                            ? "Day"
                            : "Month"
                        }`
                      : "-"}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Joining:{" "}
                    {ledgerWorker.joiningDate
                      ? formatDate(ledgerWorker.joiningDate)
                      : "-"}
                    {isLeft && ledgerWorker.leftDate
                      ? ` • Left: ${formatDate(ledgerWorker.leftDate)}`
                      : ""}
                  </div>
                </div>
              </div>

              {/* Ledger KPI Summary */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="text-[10.5px] font-semibold text-slate-500 uppercase">
                    Total Salary
                  </div>
                  <div className="text-sm font-extrabold text-slate-900 mt-0.5">
                    {formatCurrency(lg.totalEarned)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200">
                  <div className="text-[10.5px] font-semibold text-emerald-700 uppercase">
                    Paid Salary
                  </div>
                  <div className="text-sm font-extrabold text-emerald-800 mt-0.5">
                    {formatCurrency(lg.totalPaid)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200">
                  <div className="text-[10.5px] font-semibold text-amber-800 uppercase">
                    Due
                  </div>
                  <div className="text-sm font-extrabold text-amber-900 mt-0.5">
                    {formatCurrency(lg.closingDue)}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-indigo-50 border border-indigo-200">
                  <div className="text-[10.5px] font-semibold text-indigo-700 uppercase">
                    Adv
                  </div>
                  <div className="text-sm font-extrabold text-indigo-800 mt-0.5">
                    {formatCurrency(lg.closingAdv)}
                  </div>
                </div>
              </div>

              {/* T-Account Ledger Table (1: Date, 2: This Month salary, 3: Amount | 4: Payment send month, 5: Amount) */}
              {lg.salaryEntries.length === 0 && lg.paymentEntries.length === 0 ? (
                <div className="p-6 text-center rounded-xl border border-dashed border-slate-300 bg-slate-50">
                  <p className="font-bold text-slate-700">
                    Abhi is labour ki kisi bhi month ki Attendence / Salary entry saved nahi hai.
                  </p>
                  <p className="text-[11px] text-slate-500 mt-1">
                    &ldquo;10. LABOUR ATTENDENCE&rdquo; me attendence &amp; salary save karte hi yahan ledger auto show hoga.
                  </p>
                </div>
              ) : (() => {
                const maxLen = Math.max(
                  lg.salaryEntries.length,
                  lg.paymentEntries.length,
                  1
                );
                return (
                  <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white p-2">
                    <table className="w-full border-collapse text-xs">
                      <thead>
                        <tr>
                          <th
                            colSpan={3}
                            className="border border-slate-800 bg-violet-300 text-slate-950 font-bold text-center px-3 py-1.5"
                          >
                            Make salary
                          </th>
                          <th className="border border-slate-800 bg-orange-200 w-5 px-1 py-1.5" />
                          <th
                            colSpan={2}
                            className="border border-slate-800 bg-yellow-300 text-slate-950 font-bold text-center px-3 py-1.5"
                          >
                            Send salary
                          </th>
                          <th className="w-20" />
                        </tr>
                        <tr>
                          <th className="border border-slate-800 bg-sky-400 text-slate-950 font-extrabold text-center px-3 py-1.5 w-28">
                            1
                          </th>
                          <th className="border border-slate-800 bg-sky-400 text-slate-950 font-extrabold text-center px-3 py-1.5">
                            2
                          </th>
                          <th className="border border-slate-800 bg-sky-400 text-slate-950 font-extrabold text-center px-3 py-1.5 w-28">
                            3
                          </th>
                          <th className="border border-slate-800 bg-orange-200 w-5 px-1 py-1.5" />
                          <th className="border border-slate-800 bg-sky-400 text-slate-950 font-extrabold text-center px-3 py-1.5">
                            4
                          </th>
                          <th className="border border-slate-800 bg-sky-400 text-slate-950 font-extrabold text-center px-3 py-1.5 w-28">
                            5
                          </th>
                          <th className="w-20" />
                        </tr>
                        <tr>
                          <th className="border border-slate-800 bg-orange-300 text-slate-950 font-bold text-left px-3 py-1.5">
                            Date
                          </th>
                          <th className="border border-slate-800 bg-orange-300 text-slate-950 font-bold text-center px-3 py-1.5">
                            This Month salary
                          </th>
                          <th className="border border-slate-800 bg-orange-300 text-slate-950 font-bold text-center px-3 py-1.5">
                            Amount
                          </th>
                          <th className="border border-slate-800 bg-orange-200" />
                          <th className="border border-slate-800 bg-orange-300 text-slate-950 font-bold text-center px-3 py-1.5">
                            Payment send month
                          </th>
                          <th className="border border-slate-800 bg-orange-300 text-slate-950 font-bold text-center px-3 py-1.5">
                            Amount
                          </th>
                          <th />
                        </tr>
                      </thead>
                      <tbody>
                        {Array.from({ length: maxLen }, (_, rIdx) => {
                          const left = lg.salaryEntries[rIdx];
                          const right = lg.paymentEntries[rIdx];
                          return (
                            <tr key={rIdx}>
                              <td className="border border-slate-800 px-3 py-1.5 text-slate-900 font-medium whitespace-nowrap">
                                {left?.date || ""}
                              </td>
                              <td className="border border-slate-800 px-3 py-1.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                                {left?.label || ""}
                              </td>
                              <td className="border border-slate-800 px-3 py-1.5 text-center font-semibold text-slate-900 whitespace-nowrap">
                                {left ? formatCurrency(left.amount) : ""}
                              </td>
                              <td className="border border-slate-800 bg-orange-200" />
                              <td className="border border-slate-800 px-3 py-1.5 text-right font-semibold text-slate-900 whitespace-nowrap">
                                {right?.label || ""}
                              </td>
                              <td className="border border-slate-800 px-3 py-1.5 text-center font-semibold text-slate-900 whitespace-nowrap">
                                {right ? formatCurrency(right.amount) : ""}
                              </td>
                              <td />
                            </tr>
                          );
                        })}
                        <tr>
                          <td className="border border-slate-800 px-3 py-1.5" />
                          <td className="border border-slate-800 px-3 py-1.5" />
                          <td className="border border-slate-800 bg-blue-500 text-white font-extrabold text-center px-3 py-1.5 whitespace-nowrap">
                            {formatCurrency(lg.totalEarned)}
                          </td>
                          <td className="border border-slate-800 bg-orange-200" />
                          <td className="border border-slate-800 px-3 py-1.5" />
                          <td className="border border-slate-800 bg-lime-500 text-slate-950 font-extrabold text-center px-3 py-1.5 whitespace-nowrap">
                            {formatCurrency(lg.totalPaid)}
                          </td>
                          <td />
                        </tr>
                        <tr>
                          <td colSpan={5} />
                          <td className="border border-slate-800 bg-rose-200 text-rose-950 font-extrabold text-center px-3 py-1.5 whitespace-nowrap">
                            {formatCurrency(lg.closingDue)}
                          </td>
                          <td className="border border-slate-800 bg-rose-200 text-rose-950 font-bold text-left px-3 py-1.5 whitespace-nowrap">
                            due
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={5} />
                          <td className="border border-slate-800 bg-indigo-200 text-indigo-950 font-extrabold text-center px-3 py-1.5 whitespace-nowrap">
                            {formatCurrency(lg.closingAdv)}
                          </td>
                          <td className="border border-slate-800 bg-indigo-200 text-indigo-950 font-bold text-left px-3 py-1.5 whitespace-nowrap">
                            adv
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                );
              })()}
            </div>
          );
        })()}
      </Modal>

      {/* Add / Edit Labour Joining Form Modal (Points 1 – 13) */}
      <Modal
        isOpen={joiningModalOpen}
        onClose={() => {
          if (savingForm) return;
          setJoiningModalOpen(false);
          setEditingRecord(null);
        }}
        title={
          editingRecord
            ? `Edit Labour Record (S.NO ${displaySerialNumber})`
            : "1. Labour Joining Form (Points 1 – 13)"
        }
        subtitle={`${tender?.uniqueId || ""} • ${tender?.firmName || ""} • Auto-routes to Due & Current Labour Data`}
        size="xl"
        footer={
          <>
            <button
              type="button"
              disabled={savingForm}
              onClick={() => {
                setJoiningModalOpen(false);
                setEditingRecord(null);
              }}
              className="px-4 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="labour-joining-modal-form"
              disabled={savingForm}
              className="inline-flex items-center gap-2 px-5 py-2 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg shadow-xs disabled:opacity-50 cursor-pointer"
            >
              <Save className="h-4 w-4" />
              <span>
                {savingForm
                  ? "Saving..."
                  : editingRecord
                  ? "Update Labour Form"
                  : "Save Labour Joining Form"}
              </span>
            </button>
          </>
        }
      >
        <form
          id="labour-joining-modal-form"
          onSubmit={handleSaveJoining}
          className="space-y-4 text-xs"
        >
          {anyInputInForm && (
            <div
              className={`p-3 rounded-lg border flex flex-wrap items-center gap-2 text-xs ${
                missingInForm.length === 0
                  ? "bg-emerald-50 border-emerald-300 text-[#065f46]"
                  : "bg-amber-50 border-amber-300 text-amber-900"
              }`}
            >
              {missingInForm.length === 0 ? (
                <>
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-700" />
                  <span className="font-bold">
                    All Required Points Filled — Auto Route: Only Current Labour
                    Data
                  </span>
                </>
              ) : (
                <>
                  <AlertCircle className="h-4 w-4 shrink-0 text-amber-700" />
                  <div>
                    <span className="font-bold">
                      Partial Form (
                      {(joiningForm.pfApplicable === "NO" ? 9 : 12) -
                        missingInForm.length}
                      /{joiningForm.pfApplicable === "NO" ? 9 : 12} filled) — Auto
                      Route: Due Labour Data + Current Labour Data dono me
                      jayega.
                    </span>{" "}
                    <span className="text-[11px] text-amber-800">
                      Pending: {missingInForm.join(", ")}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div>
              <label className="block font-bold text-slate-700 mb-1">
                1. S.NO
              </label>
              <input
                type="number"
                readOnly
                value={displaySerialNumber}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-slate-100 font-bold text-slate-700"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                2. PHOTO
              </label>
              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                  <Upload className="h-3.5 w-3.5 text-[#0b6e4f]" />
                  <span>
                    {joiningForm.photoUrl ? "Change Photo" : "Upload Photo"}
                  </span>
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handlePhotoChange}
                    className="hidden"
                  />
                </label>
                {joiningForm.photoUrl && (
                  <div className="flex items-center gap-1.5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={joiningForm.photoUrl}
                      alt="Labour"
                      className="h-9 w-9 rounded object-cover border border-slate-300"
                    />
                    <button
                      type="button"
                      onClick={() =>
                        setJoiningForm((p) => ({ ...p, photoUrl: "" }))
                      }
                      className="p-1 text-rose-600 hover:bg-rose-50 rounded"
                      title="Remove Photo"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                PF (YES / NO)
              </label>
              <div className="inline-flex rounded-lg border border-slate-300 bg-slate-50 p-0.5 gap-1">
                <button
                  type="button"
                  onClick={() =>
                    setJoiningForm((p) => ({
                      ...p,
                      pfApplicable: "NO",
                      uanNumber: "",
                      pfNumber: "",
                      esicNumber: "",
                    }))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    joiningForm.pfApplicable === "NO"
                      ? "bg-slate-700 text-white shadow-2xs"
                      : "text-slate-600 hover:bg-white"
                  }`}
                >
                  NO
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setJoiningForm((p) => ({ ...p, pfApplicable: "YES" }))
                  }
                  className={`px-3 py-1.5 rounded-md text-xs font-bold transition-colors cursor-pointer ${
                    joiningForm.pfApplicable === "YES"
                      ? "bg-[#063b2b] text-white shadow-2xs"
                      : "text-slate-600 hover:bg-white"
                  }`}
                >
                  YES
                </button>
              </div>
            </div>

            {joiningForm.pfApplicable === "YES" && (
              <>
                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    3. UAN
                  </label>
                  <input
                    type="text"
                    value={joiningForm.uanNumber}
                    onChange={(e) =>
                      setJoiningForm((p) => ({ ...p, uanNumber: e.target.value }))
                    }
                    placeholder="UAN No."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    4. PF NO.
                  </label>
                  <input
                    type="text"
                    value={joiningForm.pfNumber}
                    onChange={(e) =>
                      setJoiningForm((p) => ({ ...p, pfNumber: e.target.value }))
                    }
                    placeholder="PF No."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>

                <div>
                  <label className="block font-bold text-slate-700 mb-1">
                    5. ESIC
                  </label>
                  <input
                    type="text"
                    value={joiningForm.esicNumber}
                    onChange={(e) =>
                      setJoiningForm((p) => ({
                        ...p,
                        esicNumber: e.target.value,
                      }))
                    }
                    placeholder="ESIC No."
                    className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
                  />
                </div>
              </>
            )}

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                6. ADHAR NO.
              </label>
              <input
                type="text"
                maxLength={16}
                value={joiningForm.aadharNumber}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    aadharNumber: e.target.value,
                  }))
                }
                placeholder="12-digit Adhar No."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                7. DOB
              </label>
              <input
                type="date"
                value={joiningForm.dob}
                onChange={(e) =>
                  setJoiningForm((p) => ({ ...p, dob: e.target.value }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                8. MOBILE NO.
              </label>
              <input
                type="tel"
                inputMode="numeric"
                maxLength={10}
                value={joiningForm.mobile}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    mobile: sanitizePhoneInput(e.target.value),
                  }))
                }
                placeholder="10-digit Mobile No."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                9. IFSC
              </label>
              <input
                type="text"
                value={joiningForm.ifscCode}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    ifscCode: e.target.value.toUpperCase(),
                  }))
                }
                placeholder="Bank IFSC Code"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg uppercase focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                10. ACCOUNT NO.
              </label>
              <input
                type="text"
                value={joiningForm.bankAccountNo}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    bankAccountNo: e.target.value,
                  }))
                }
                placeholder="Bank Account No."
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                11. NAME
              </label>
              <input
                type="text"
                value={joiningForm.labourName}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    labourName: e.target.value,
                  }))
                }
                placeholder="Labour Name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg font-semibold focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                12. FATHER NAME
              </label>
              <input
                type="text"
                value={joiningForm.fatherName}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    fatherName: e.target.value,
                  }))
                }
                placeholder="Father Name"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="block font-bold text-slate-700">
                  13. POST
                </label>
                {!addingNewPost && (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewPost(true);
                      setNewPostInput("");
                    }}
                    className="inline-flex items-center gap-1 px-2 py-0.5 text-[11px] font-bold text-[#0b6e4f] bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 rounded cursor-pointer"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Add New Post</span>
                  </button>
                )}
              </div>

              <select
                value={joiningForm.designation}
                onChange={(e) =>
                  setJoiningForm((p) => ({
                    ...p,
                    designation: e.target.value,
                  }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold focus:outline-none focus:border-[#0b6e4f]"
              >
                <option value="">-- Select Post --</option>
                {allPostOptions.map((post) => (
                  <option key={post} value={post}>
                    {post}
                  </option>
                ))}
              </select>

              {addingNewPost && (
                <div className="mt-2 flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newPostInput}
                    onChange={(e) => setNewPostInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSaveNewPost();
                      }
                    }}
                    placeholder="Enter new post name (e.g. Watchman)"
                    autoFocus
                    className="flex-1 px-2.5 py-1.5 text-xs border border-emerald-400 rounded-lg bg-white focus:outline-none focus:border-[#0b6e4f]"
                  />
                  <button
                    type="button"
                    disabled={savingPost}
                    onClick={handleSaveNewPost}
                    className="px-3 py-1.5 bg-[#0b6e4f] hover:bg-[#08523b] text-white text-xs font-bold rounded-lg disabled:opacity-50 cursor-pointer"
                  >
                    {savingPost ? "Adding..." : "Add"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNewPost(false);
                      setNewPostInput("");
                    }}
                    className="p-1.5 text-slate-500 hover:bg-slate-100 rounded-lg"
                    title="Cancel"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className="block font-bold text-slate-700 mb-1">
                14. JOINING DATE
              </label>
              <input
                type="date"
                value={joiningForm.joiningDate}
                onChange={(e) =>
                  setJoiningForm((p) => ({ ...p, joiningDate: e.target.value }))
                }
                className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                15. SALARY (₹)
              </label>
              <div className="flex items-center gap-2">
                <select
                  value={joiningForm.salaryType}
                  onChange={(e) =>
                    setJoiningForm((p) => ({
                      ...p,
                      salaryType: e.target.value,
                    }))
                  }
                  className="px-3 py-2 border border-slate-300 rounded-lg bg-white font-semibold text-slate-800 focus:outline-none focus:border-[#0b6e4f]"
                  aria-label="Salary Type"
                >
                  <option value="MONTHLY">Monthly</option>
                  <option value="PER_DAY">Per Day</option>
                </select>
                <input
                  type="number"
                  min="0"
                  step="any"
                  value={joiningForm.monthlyWages}
                  onChange={(e) =>
                    setJoiningForm((p) => ({
                      ...p,
                      monthlyWages: e.target.value,
                    }))
                  }
                  placeholder={
                    joiningForm.salaryType === "PER_DAY"
                      ? "e.g. 500 (Per Day)"
                      : "e.g. 12000 (Monthly)"
                  }
                  className="flex-1 px-3 py-2 border border-slate-300 rounded-lg font-semibold focus:outline-none focus:border-[#0b6e4f]"
                />
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                16. AADHAR UPLOAD
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                  <Upload className="h-3.5 w-3.5 text-[#0b6e4f]" />
                  <span>
                    {aadharFile
                      ? aadharFile.name
                      : joiningForm.aadharDocUrl
                      ? joiningForm.aadharDocName || "Change Aadhar"
                      : "Upload Aadhar"}
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setAadharFile(f);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
                {joiningForm.aadharDocUrl && !aadharFile && (
                  <a
                    href={joiningForm.aadharDocUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-[#0b6e4f] border border-emerald-200 font-bold hover:underline"
                  >
                    View
                  </a>
                )}
                {(aadharFile || joiningForm.aadharDocUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setAadharFile(null);
                      setJoiningForm((p) => ({
                        ...p,
                        aadharDocUrl: "",
                        aadharDocPath: "",
                        aadharDocName: "",
                      }));
                    }}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                    title="Remove Aadhar Document"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>

            <div className="sm:col-span-2 lg:col-span-2">
              <label className="block font-bold text-slate-700 mb-1">
                17. BANK DETAIL UPLOAD
              </label>
              <div className="flex flex-wrap items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-lg bg-slate-50 hover:bg-slate-100 cursor-pointer font-semibold text-slate-700">
                  <Upload className="h-3.5 w-3.5 text-[#0b6e4f]" />
                  <span>
                    {bankFile
                      ? bankFile.name
                      : joiningForm.bankDocUrl
                      ? joiningForm.bankDocName || "Change Bank Detail"
                      : "Upload Bank Detail"}
                  </span>
                  <input
                    type="file"
                    accept="image/*,.pdf"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) setBankFile(f);
                      e.target.value = "";
                    }}
                    className="hidden"
                  />
                </label>
                {joiningForm.bankDocUrl && !bankFile && (
                  <a
                    href={joiningForm.bankDocUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 text-[#0b6e4f] border border-emerald-200 font-bold hover:underline"
                  >
                    View
                  </a>
                )}
                {(bankFile || joiningForm.bankDocUrl) && (
                  <button
                    type="button"
                    onClick={() => {
                      setBankFile(null);
                      setJoiningForm((p) => ({
                        ...p,
                        bankDocUrl: "",
                        bankDocPath: "",
                        bankDocName: "",
                      }));
                    }}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded"
                    title="Remove Bank Detail Document"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        </form>
      </Modal>

      {/* Enter End Date -> Move to Left Labour Modal */}
      <Modal
        isOpen={leftModalWorkers.length > 0}
        onClose={() => {
          if (submittingAction) return;
          setLeftModalWorkers([]);
        }}
        title="Enter Labour End Date — Move to Left Labour"
        subtitle={
          leftModalWorkers.length === 1
            ? `${
                leftModalWorkers[0]?.labourName ||
                `S.No ${leftModalWorkers[0]?.serialNumber || ""}`
              } • Joining Date: ${
                leftModalWorkers[0]?.joiningDate
                  ? formatDate(leftModalWorkers[0].joiningDate)
                  : "-"
              }`
            : `${leftModalWorkers.length} Labour(s) Selected`
        }
        size="sm"
        footer={
          <>
            <button
              type="button"
              disabled={submittingAction}
              onClick={() => setLeftModalWorkers([])}
              className="px-3.5 py-2 text-xs font-medium text-slate-600 bg-slate-100 rounded-lg hover:bg-slate-200"
            >
              Cancel
            </button>
            <button
              type="submit"
              form="mark-left-form"
              disabled={submittingAction}
              className="px-4 py-2 text-xs font-semibold text-white bg-rose-600 hover:bg-rose-700 rounded-lg disabled:opacity-50"
            >
              {submittingAction ? "Saving..." : "Confirm End Date & Move to Left"}
            </button>
          </>
        }
      >
        <form
          id="mark-left-form"
          onSubmit={handleConfirmLeft}
          className="space-y-3 text-xs"
        >
          <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-rose-900">
            <p className="font-semibold">
              Selected Labour(s):{" "}
              {leftModalWorkers
                .map((w) => w.labourName || `S.No ${w.serialNumber}`)
                .slice(0, 4)
                .join(", ")}
              {leftModalWorkers.length > 4
                ? ` +${leftModalWorkers.length - 4} more`
                : ""}
            </p>
            <p className="text-[11px] text-rose-700 mt-0.5">
              End Date fill karke confirm karte hi labour Left Labour me move ho jayega.
            </p>
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Labour End Date <span className="text-rose-500">*</span>
            </label>
            <input
              type="date"
              required
              value={leftDate}
              onChange={(e) => setLeftDate(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1">
              Reason (Optional)
            </label>
            <input
              type="text"
              value={leftReason}
              onChange={(e) => setLeftReason(e.target.value)}
              placeholder="e.g. Resigned / Site closed"
              className="w-full px-3 py-2 border border-slate-300 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
            />
          </div>
        </form>
      </Modal>
    </DashboardShell>
  );
}

export default function LabourWorkPage() {
  return (
    <Suspense fallback={<LoadingSpinner label="Loading labour work module..." />}>
      <LabourWorkContent />
    </Suspense>
  );
}
