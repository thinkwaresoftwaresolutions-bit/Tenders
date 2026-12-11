import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { getLocalSingleton, readCollection } from "@/lib/localDb";

const SYNC_COLLECTIONS = [
  "firms",
  "partners",
  "departments",
  "workTypes",
  "locations",
  "tenders",
  "billingRecords",
  "emdRecords",
  "billReportSheets",
  "tenderRules",
  "activityLogs",
  "notifications",
];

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
