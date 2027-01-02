import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  serverTimestamp,
} from "firebase/firestore";
import * as XLSX from "xlsx";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { getLocalSingleton, readCollection } from "@/lib/localDb";
import { getTodayISO } from "@/utils/formatters";

const SYNC_COLLECTIONS = [
  "firms",
  "partners",
  "departments",
  "workTypes",
  "branches",
  "locations",
  "tenders",
  "billingRecords",
  "emdRecords",
  "billReportSheets",
  "tenderRules",
  "labourRecords",
  "labourAttendance",
  "labourPosts",
  "activityLogs",
  "notifications",
];

const BACKUP_SHEET_CONFIG = [
  { key: "tenders", sheetName: "Tenders" },
  { key: "billingRecords", sheetName: "26_Report_Billing" },
  { key: "billReportSheets", sheetName: "Bill_Sheets_A_E" },
  { key: "emdRecords", sheetName: "EMD_Records" },
  { key: "firms", sheetName: "Firms" },
  { key: "partners", sheetName: "Partners" },
  { key: "departments", sheetName: "Departments" },
  { key: "workTypes", sheetName: "Work_Types" },
  { key: "branches", sheetName: "Branches" },
  { key: "locations", sheetName: "Locations" },
  { key: "tenderRules", sheetName: "Tender_Rules" },
  { key: "labourRecords", sheetName: "Labour_Records" },
  { key: "labourAttendance", sheetName: "Labour_Attendance" },
  { key: "labourPosts", sheetName: "Labour_Posts" },
  { key: "users", sheetName: "Users" },
  { key: "activityLogs", sheetName: "Activity_Logs" },
  { key: "notifications", sheetName: "Notifications" },
  { key: "counters", sheetName: "Counters" },
];

const OPTIONAL_BACKUP_COLLECTIONS = new Set(["users", "activityLogs", "notifications", "counters"]);

function serializeBackupValue(val) {
  if (val === null || val === undefined) return val;
  if (typeof val?.toDate === "function") {
    return val.toDate().toISOString();
  }
  if (val instanceof Date) {
    return val.toISOString();
  }
  if (Array.isArray(val)) {
    return val.map((item) => serializeBackupValue(item));
  }
  if (typeof val === "object") {
    const out = {};
    Object.entries(val).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = serializeBackupValue(v);
      }
    });
    return out;
  }
  return val;
}

function toExcelSafeCell(val) {
  if (val === null || val === undefined) return "";
  let strVal = val;
  if (typeof val === "object") {
    strVal = JSON.stringify(val);
  }
  if (typeof strVal === "string" && strVal.length > 32000) {
    return `${strVal.slice(0, 32000)}...`;
  }
  return strVal;
}

function flattenRecordForExcel(record) {
  const flat = {};
  Object.entries(record || {}).forEach(([k, v]) => {
    flat[k] = toExcelSafeCell(v);
  });
  return flat;
}

function stripUndefined(obj) {
  const out = {};
  Object.entries(obj || {}).forEach(([k, v]) => {
    if (v !== undefined) out[k] = v;
  });
  return out;
}

export function getLocalSyncCounts() {
  if (typeof window === "undefined") return {};
  const counts = {};
  SYNC_COLLECTIONS.forEach((col) => {
    counts[col] = readCollection(col).length;
  });
  return counts;
}

export async function syncLocalDataToFirestore() {
  if (!isFirebaseConfigured || !db) {
    throw new Error("Firebase is not configured yet.");
  }

  let totalUploaded = 0;
  const breakdown = {};

  for (const colName of SYNC_COLLECTIONS) {
    const items = readCollection(colName);
    breakdown[colName] = items.length;
    for (const item of items) {
      if (!item?.id) continue;
      const clean = stripUndefined(item);
      await setDoc(
        doc(db, colName, String(item.id)),
        {
          ...clean,
          syncedFromLocalAt: serverTimestamp(),
        },
        { merge: true }
      );
      totalUploaded += 1;
    }
  }

  const localCounters = getLocalSingleton("counters", {});
  const counterEntries = Object.entries(localCounters || {});
  for (const [key, value] of counterEntries) {
    if (key.startsWith("tenders_")) {
      await setDoc(
        doc(db, "counters", key),
        {
          lastSeq: Number(value || 0),
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
    }
  }

  const localSettings = getLocalSingleton("settings", null);
  if (localSettings && Object.keys(localSettings).length > 0) {
    await setDoc(
      doc(db, "settings", "company"),
      {
        ...stripUndefined(localSettings),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
  }

  return { totalUploaded, breakdown };
}

export async function collectFullBackupData() {
  const backupCols = [...SYNC_COLLECTIONS, "users"];
  const collections = {};
  let settings = {};
  let counters = [];
  const mode = isFirebaseConfigured && db ? "firebase" : "local";

  if (mode === "firebase") {
    for (const colName of backupCols) {
      try {
        const snap = await getDocs(collection(db, colName));
        collections[colName] = snap.docs.map((d) =>
          serializeBackupValue({ id: d.id, ...d.data() })
        );
      } catch (err) {
        if (OPTIONAL_BACKUP_COLLECTIONS.has(colName)) {
          collections[colName] = [];
        } else {
          throw err;
        }
      }
    }

    try {
      const counterSnap = await getDocs(collection(db, "counters"));
      counters = counterSnap.docs.map((d) =>
        serializeBackupValue({ id: d.id, ...d.data() })
      );
    } catch {
      counters = [];
    }

    try {
      const settingsSnap = await getDoc(doc(db, "settings", "company"));
      settings = settingsSnap.exists()
        ? serializeBackupValue({ id: settingsSnap.id, ...settingsSnap.data() })
        : {};
    } catch {
      settings = {};
    }
  } else {
    for (const colName of backupCols) {
      collections[colName] = readCollection(colName).map((item) =>
        serializeBackupValue(item)
      );
    }
    const localCounters = getLocalSingleton("counters", {});
    counters = Object.entries(localCounters || {}).map(([id, value]) => ({
      id,
      value,
    }));
    settings = serializeBackupValue(getLocalSingleton("settings", {}) || {});
  }

  const allCollections = {
    ...collections,
    counters,
  };

  const counts = {};
  let totalRecords = 0;
  Object.entries(allCollections).forEach(([key, rows]) => {
    const len = Array.isArray(rows) ? rows.length : 0;
    counts[key] = len;
    totalRecords += len;
  });

  return {
    exportedAt: new Date().toISOString(),
    mode,
    totalRecords,
    counts,
    settings,
    collections: allCollections,
  };
}

export async function getLiveBackupCounts() {
  const data = await collectFullBackupData();
  return {
    counts: data.counts,
    totalRecords: data.totalRecords,
    mode: data.mode,
  };
}

export async function exportFullBackupExcel() {
  const backup = await collectFullBackupData();
  const wb = XLSX.utils.book_new();

  const summaryRows = [
    {
      Metric: "Exported At",
      Value: backup.exportedAt,
    },
    {
      Metric: "Data Source",
      Value: backup.mode === "firebase" ? "Firebase Firestore" : "Local Browser DB",
    },
    {
      Metric: "Total Records",
      Value: backup.totalRecords,
    },
    ...BACKUP_SHEET_CONFIG.map((cfg) => ({
      Metric: `${cfg.sheetName} (${cfg.key})`,
      Value: backup.counts[cfg.key] || 0,
    })),
  ];

  const summarySheet = XLSX.utils.json_to_sheet(summaryRows);
  XLSX.utils.book_append_sheet(wb, summarySheet, "Backup_Summary");

  BACKUP_SHEET_CONFIG.forEach(({ key, sheetName }) => {
    const rawRows = backup.collections[key] || [];
    const sheetRows =
      rawRows.length > 0
        ? rawRows.map((row) => flattenRecordForExcel(row))
        : [{ Note: `No records in ${key}` }];
    const ws = XLSX.utils.json_to_sheet(sheetRows);
    XLSX.utils.book_append_sheet(wb, ws, sheetName.slice(0, 31));
  });

  const settingsFlat =
    backup.settings && Object.keys(backup.settings).length > 0
      ? [flattenRecordForExcel(backup.settings)]
      : [{ Note: "No settings saved" }];
  XLSX.utils.book_append_sheet(
    wb,
    XLSX.utils.json_to_sheet(settingsFlat),
    "Settings"
  );

  const filename = `tenderflow-backup-${getTodayISO()}.xlsx`;
  XLSX.writeFile(wb, filename);
  return {
    filename,
    totalRecords: backup.totalRecords,
    mode: backup.mode,
  };
}

export async function exportFullBackupJson() {
  const backup = await collectFullBackupData();
  const jsonText = JSON.stringify(backup, null, 2);
  const blob = new Blob([jsonText], { type: "application/json;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const filename = `tenderflow-backup-${getTodayISO()}.json`;

  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);

  return {
    filename,
    totalRecords: backup.totalRecords,
    mode: backup.mode,
  };
}
