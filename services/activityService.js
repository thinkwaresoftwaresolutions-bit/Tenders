import {
  collection,
  addDoc,
  query,
  where,
  orderBy,
  limit,
  getDocs,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { insertLocalDoc, readCollection } from "@/lib/localDb";

const COLLECTION = "activityLogs";

export async function logActivity({
  tenderId,
  tenderUniqueId = "",
  tenderNumber = "",
  previousStatus = "",
  newStatus = "",
  actionName,
  actionDate = "",
  performedBy = "",
  performedByName = "",
  remarks = "",
  entityType = "TENDER",
  entityId = "",
}) {
  const payload = {
    tenderId: tenderId || "",
    tenderUniqueId,
    tenderNumber,
    previousStatus,
    newStatus,
    actionName,
    actionDate: actionDate || new Date().toISOString().slice(0, 10),
    performedBy,
    performedByName: performedByName || "System User",
    remarks: remarks || "",
    entityType,
    entityId: entityId || tenderId || "",
  };

  if (!isFirebaseConfigured || !db) {
    const created = insertLocalDoc(COLLECTION, payload);
    return created.id;
  }

  const docRef = await addDoc(collection(db, COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
  });
  return docRef.id;
}

export async function getTenderActivityLogs(tenderId) {
  if (!tenderId) return [];
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION)
      .filter((a) => a.tenderId === tenderId)
      .sort((a, b) => String(a.createdAt || "").localeCompare(String(b.createdAt || "")));
  }
  const q = query(
    collection(db, COLLECTION),
    where("tenderId", "==", tenderId)
  );
  const snap = await getDocs(q);
  return snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .sort((a, b) => {
      const ta = a.createdAt?.toMillis?.() ?? new Date(a.createdAt || 0).getTime();
      const tb = b.createdAt?.toMillis?.() ?? new Date(b.createdAt || 0).getTime();
      return ta - tb;
    });
}

export async function getRecentActivities(maxItems = 15) {
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION)
      .slice()
      .sort((a, b) => String(b.createdAt || "").localeCompare(String(a.createdAt || "")))
      .slice(0, maxItems);
  }
  const q = query(
    collection(db, COLLECTION),
    orderBy("createdAt", "desc"),
    limit(maxItems)
  );
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}
