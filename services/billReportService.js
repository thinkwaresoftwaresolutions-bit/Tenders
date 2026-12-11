import {
  collection,
  doc,
  getDocs,
  query,
  where,
  onSnapshot,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  getLocalDoc,
  insertLocalDoc,
  readCollection,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "billReportSheets";

export const BILL_REPORT_MENU_ITEMS = [
  {
    id: "A",
    menuLabel: "(A File) Attendence And Salary Sheet (Month)",
    sheetTitle: "(A FILE) ATTENDENCE AND SALARY SHEET (MONTH)",
  },
  {
    id: "B",
    menuLabel: "(B File) Bill And Cheque Receive Details (Month)",
    sheetTitle: "(B FILE) BILL AND CHEQUE RECEIVE DETAILS (MONTH)",
  },
  {
    id: "C",
    menuLabel: "(C File) PF And ESIC Attendence (Month)",
    sheetTitle: "(C FILE) PF AND ESIC ATTENDENCE (MONTH)",
  },
  {
    id: "D",
    menuLabel: "(D File) T & T File (Month)",
    sheetTitle: "(D FILE) T & T FILE (MONTH)",
  },
  {
    id: "E",
    menuLabel: "(E File) GSTR 1",
    sheetTitle: "(E FILE) GSTR 1",
  },
];

export const EMPTY_SHEET_FIELDS = {
  // (A) Attendance and Salary Sheet
  aDueLastMonth: "",
  aAdvanceLastMonth: "",
  aPfAttendance: "",
  aTotalAttendance: "",
  aThisMonthSalary: "",
  aTotalSalary: "",
  aPaidSalary: "",
  aThisMonthDueSalary: "",
  aThisMonthAdvanceSalary: "",
  // (B) Bill and Cheque Receive Details
  bBillNo: "",
  bBillDate: "",
  bBillAmountWithoutTax: "",
  bGst18: "",
  bGrandTotal: "",
  bBillAttendance: "",
  bReceiveCheque: "",
  bChequeDate: "",
  bTds: "",
  bGstDeduction: "",
  bDifference: "",
  bDueAmount: "",
  // (C) PF and ESIC Attendance
  cPfAmount: "",
  cEsicAmount: "",
  // (D) T & T File
  dOther: "",
  dOtherItems: [],
  // (E) GSTR 1
  eGstNo: "",
  eB2bB2c: "",
  eWTaxAmt: "",
  eCess: "",
  eIgst: "",
  eCgst9: "",
  eSgst9: "",
  eGst18: "",
  eGrandTotal: "",
};

export function sanitizeOtherItems(items) {
  if (!Array.isArray(items)) return [];
  return items
    .map((item, idx) => {
      const name = String(item?.name ?? "").trim();
      const amount = Number(item?.amount ?? 0);
      if (!name && (!Number.isFinite(amount) || amount <= 0)) return null;
      return {
        id: String(item?.id || `other_${idx}_${Date.now()}`),
        name: name || "Other",
        amount: Number.isFinite(amount) && amount >= 0 ? amount : 0,
      };
    })
    .filter(Boolean);
}

export function makeBillReportDocId(tenderId, monthKey) {
  return `${tenderId}__${monthKey || "DEFAULT"}`;
}

export function isPositiveFilled(sheetOrFields, key) {
  if (!sheetOrFields) return false;
  const raw = sheetOrFields[key];
  if (raw === "" || raw === null || raw === undefined) return false;
  const num = Number(raw);
  return Number.isFinite(num) && num > 0;
}

export function isAttendanceSheetCompleted(sheetOrFields) {
  return isPositiveFilled(sheetOrFields, "aThisMonthSalary");
}

export function isBillSheetCompleted(sheetOrFields) {
  return isPositiveFilled(sheetOrFields, "bReceiveCheque");
}

export function isPfEsicSheetCompleted(sheetOrFields) {
  return (
    isPositiveFilled(sheetOrFields, "cPfAmount") &&
    isPositiveFilled(sheetOrFields, "cEsicAmount")
  );
}

function hasFilledValue(val) {
  return val !== "" && val !== null && val !== undefined && String(val).trim() !== "";
}

/**
 * Computes completion progress { filled, total, percent, completed } for all 5 sheets (A..E).
 */
export function getBillReportProgressMap(sheetOrFields) {
  const f = sheetOrFields || {};

  const aFields = [
    "aDueLastMonth",
    "aAdvanceLastMonth",
    "aPfAttendance",
    "aTotalAttendance",
    "aThisMonthSalary",
    "aPaidSalary",
  ];
  const aFilled = aFields.filter((k) => hasFilledValue(f[k])).length;
  const aCompleted = isAttendanceSheetCompleted(f);
  const aPercent = aCompleted ? 100 : Math.round((aFilled / aFields.length) * 100);

  const bFields = [
    "bBillNo",
    "bBillDate",
    "bBillAmountWithoutTax",
    "bGst18",
    "bBillAttendance",
    "bReceiveCheque",
    "bChequeDate",
  ];
  const bFilled = bFields.filter((k) => hasFilledValue(f[k])).length;
  const bCompleted = isBillSheetCompleted(f);
  const bPercent = bCompleted
    ? 100
    : Math.min(90, Math.round((bFilled / bFields.length) * 100));

  const cFields = ["cPfAmount", "cEsicAmount"];
  const cFilled = cFields.filter((k) => isPositiveFilled(f, k)).length;
  const cPercent = Math.round((cFilled / cFields.length) * 100);
  const cCompleted = isPfEsicSheetCompleted(f);

  const dFields = [
    "bBillNo",
    "bBillAmountWithoutTax",
    "bGst18",
    "bBillAttendance",
    "bReceiveCheque",
    "aThisMonthSalary",
    "cPfAmount",
    "cEsicAmount",
    "aTotalAttendance",
  ];
  const dFilled = dFields.filter((k) => hasFilledValue(f[k])).length;
  const dPercent = Math.round((dFilled / dFields.length) * 100);

  const eCoreFields = [
    "bBillDate",
    "bBillNo",
    "eGstNo",
    "eB2bB2c",
    "eGst18",
    "eGrandTotal",
  ];
  const eHasTaxSplit =
    hasFilledValue(f.eCgst9) || hasFilledValue(f.eSgst9) || hasFilledValue(f.eIgst);
  const eFilled =
    eCoreFields.filter((k) => hasFilledValue(f[k])).length + (eHasTaxSplit ? 1 : 0);
  const eTotal = eCoreFields.length + 1;
  const ePercent = Math.round((eFilled / eTotal) * 100);

  return {
    A: {
      filled: aCompleted ? aFields.length : aFilled,
      total: aFields.length,
      percent: aPercent,
      completed: aCompleted,
    },
    B: {
      filled: bCompleted ? bFields.length : bFilled,
      total: bFields.length,
      percent: bPercent,
      completed: bCompleted,
    },
    C: {
      filled: cFilled,
      total: cFields.length,
      percent: cPercent,
      completed: cCompleted,
    },
    D: {
      filled: dFilled,
      total: dFields.length,
      percent: dPercent,
      completed: dPercent === 100,
    },
    E: {
      filled: eFilled,
      total: eTotal,
      percent: ePercent,
      completed: ePercent === 100,
    },
  };
}

export function subscribeToBillReportSheets(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, callback);
  }
  return onSnapshot(
    collection(db, COLLECTION),
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      console.warn("Bill report listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function getBillReportsForTender(tenderId) {
  if (!tenderId) return [];
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION).filter((r) => r.tenderId === tenderId);
  }
  const q = query(collection(db, COLLECTION), where("tenderId", "==", tenderId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function saveBillReportSheetRow({ tenderId, billingMonth, fields }, user) {
  if (!tenderId) throw new Error("Invalid tender ID.");
  const monthKey = billingMonth || "DEFAULT";
  const docId = makeBillReportDocId(tenderId, monthKey);

  const sanitized = { ...EMPTY_SHEET_FIELDS };
  Object.keys(EMPTY_SHEET_FIELDS).forEach((k) => {
    if (k === "dOtherItems") {
      sanitized.dOtherItems = sanitizeOtherItems(fields?.dOtherItems);
    } else {
      sanitized[k] = fields?.[k] ?? "";
    }
  });
  if (sanitized.dOtherItems.length > 0) {
    const sum = sanitized.dOtherItems.reduce(
      (acc, item) => acc + Number(item.amount || 0),
      0
    );
    sanitized.dOther = String(sum);
  }

  const payload = {
    tenderId,
    billingMonth: monthKey,
    ...sanitized,
    attendanceCompleted: isAttendanceSheetCompleted(sanitized),
    billSheetCompleted: isBillSheetCompleted(sanitized),
    pfEsicCompleted: isPfEsicSheetCompleted(sanitized),
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(COLLECTION, docId);
    if (existing) {
      return updateLocalDoc(COLLECTION, docId, payload);
    }
    return insertLocalDoc(COLLECTION, payload, docId);
  }

  await setDoc(
    doc(db, COLLECTION, docId),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return { id: docId, ...payload };
}
