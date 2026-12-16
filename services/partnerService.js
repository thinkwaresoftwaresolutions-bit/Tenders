import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  deleteLocalDoc,
  insertLocalDoc,
  readCollection,
  updateLocalDoc,
} from "@/lib/localDb";
import { syncMasterRenameToLinkedCollections } from "@/services/cascadeSyncService";

const COLLECTION = "partners";

function normalizePairFields(data = {}, { idKey, idsKey, nameKey, namesKey }) {
  const ids = Array.isArray(data[idsKey])
    ? Array.from(new Set(data[idsKey].filter(Boolean)))
    : data[idKey]
      ? [data[idKey]]
      : [];
  const names = Array.isArray(data[namesKey])
    ? data[namesKey].filter(Boolean)
    : data[nameKey]
      ? String(data[nameKey])
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  return {
    [idsKey]: ids,
    [namesKey]: names,
    [idKey]: ids[0] || "",
    [nameKey]: names.join(", "),
  };
}

function getIdsFromPair(record, idKey, idsKey) {
  if (!record) return [];
  if (Array.isArray(record[idsKey]) && record[idsKey].length > 0) {
    return Array.from(new Set(record[idsKey].filter(Boolean)));
  }
  return record[idKey] ? [record[idKey]] : [];
}

function buildFirmFields(data = {}) {
  return normalizePairFields(data, {
    idKey: "associatedFirmId",
    idsKey: "associatedFirmIds",
    nameKey: "associatedFirmName",
    namesKey: "associatedFirmNames",
  });
}

export function getPartnerFirmIds(partner) {
  return getIdsFromPair(partner, "associatedFirmId", "associatedFirmIds");
}

export function buildRecordPartnerFields(data = {}) {
  return normalizePairFields(data, {
    idKey: "partnerId",
    idsKey: "partnerIds",
    nameKey: "partnerName",
    namesKey: "partnerNames",
  });
}

export function getRecordPartnerIds(record) {
  return getIdsFromPair(record, "partnerId", "partnerIds");
}

export function recordMatchesPartner(record, partnerId) {
  if (!partnerId || partnerId === "ALL") return true;
  return getRecordPartnerIds(record).includes(partnerId);
}

export async function getPartners({ activeOnly = false } = {}) {
  if (!isFirebaseConfigured || !db) {
    const items = readCollection(COLLECTION)
      .slice()
      .sort((a, b) => (a.partnerName || "").localeCompare(b.partnerName || ""))
      .map((p) => ({ ...p, ...buildFirmFields(p) }));
    return activeOnly ? items.filter((p) => p.active !== false) : items;
  }
  const q = query(collection(db, COLLECTION), orderBy("partnerName", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => {
    const data = d.data();
    return { id: d.id, ...data, ...buildFirmFields(data) };
  });
  return activeOnly ? items.filter((p) => p.active !== false) : items;
}

export async function createPartner(data, user) {
  const payload = {
    partnerName: data.partnerName.trim(),
    mobileNumber: (data.mobileNumber || "").trim(),
    email: (data.email || "").trim().toLowerCase(),
    address: (data.address || "").trim(),
    ...buildFirmFields(data),
    remarks: (data.remarks || "").trim(),
    active: true,
    createdBy: user?.uid || "",
  };

  if (!isFirebaseConfigured || !db) {
    return insertLocalDoc(COLLECTION, payload);
  }

  const ref = await addDoc(collection(db, COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, ...payload };
}

export async function updatePartner(id, data) {
  if (!id) throw new Error("Invalid partner ID.");
  const payload = {
    partnerName: data.partnerName.trim(),
    mobileNumber: (data.mobileNumber || "").trim(),
    email: (data.email || "").trim().toLowerCase(),
    address: (data.address || "").trim(),
    ...buildFirmFields(data),
    remarks: (data.remarks || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, payload);
  } else {
    await updateDoc(doc(db, COLLECTION, id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  }

  await syncMasterRenameToLinkedCollections("partner", id, {
    partnerName: payload.partnerName,
  });
}

export async function togglePartnerStatus(id, active) {
  if (!id) throw new Error("Invalid partner ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}

export async function deletePartner(id) {
  if (!id) throw new Error("Invalid partner ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
    return;
  }
  await deleteDoc(doc(db, COLLECTION, id));
}
