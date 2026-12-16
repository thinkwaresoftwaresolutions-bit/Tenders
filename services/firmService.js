import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDocs,
  query,
  where,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { normalizeKey } from "@/utils/formatters";
import { insertLocalDoc, readCollection, updateLocalDoc } from "@/lib/localDb";
import { syncMasterRenameToLinkedCollections } from "@/services/cascadeSyncService";

const COLLECTION = "firms";

export async function getFirms({ activeOnly = false } = {}) {
  if (!isFirebaseConfigured || !db) {
    const items = readCollection(COLLECTION)
      .slice()
      .sort((a, b) => (a.firmName || "").localeCompare(b.firmName || ""));
    return activeOnly ? items.filter((f) => f.active !== false) : items;
  }
  const q = query(collection(db, COLLECTION), orderBy("firmName", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return activeOnly ? items.filter((f) => f.active !== false) : items;
}

async function checkDuplicateRegistration(registrationNumber, excludeId = null) {
  const regKey = normalizeKey(registrationNumber);
  if (!regKey) return;

  if (!isFirebaseConfigured || !db) {
    const conflict = readCollection(COLLECTION).find(
      (f) => f.registrationKey === regKey && f.id !== excludeId
    );
    if (conflict) {
      throw new Error(`A firm with registration number "${registrationNumber}" already exists.`);
    }
    return;
  }

  const q = query(collection(db, COLLECTION), where("registrationKey", "==", regKey));
  const snap = await getDocs(q);
  const conflict = snap.docs.find((d) => d.id !== excludeId);
  if (conflict) {
    throw new Error(`A firm with registration number "${registrationNumber}" already exists.`);
  }
}

export async function createFirm(data, user) {
  await checkDuplicateRegistration(data.registrationNumber);

  const payload = {
    firmName: data.firmName.trim(),
    registrationNumber: (data.registrationNumber || "").trim(),
    registrationKey: normalizeKey(data.registrationNumber),
    gstNumber: (data.gstNumber || "").trim().toUpperCase(),
    panNumber: (data.panNumber || "").trim().toUpperCase(),
    address: (data.address || "").trim(),
    contactPerson: (data.contactPerson || "").trim(),
    mobileNumber: (data.mobileNumber || "").trim(),
    email: (data.email || "").trim().toLowerCase(),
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

export async function updateFirm(id, data) {
  if (!id) throw new Error("Invalid firm ID.");
  await checkDuplicateRegistration(data.registrationNumber, id);

  const payload = {
    firmName: data.firmName.trim(),
    registrationNumber: (data.registrationNumber || "").trim(),
    registrationKey: normalizeKey(data.registrationNumber),
    gstNumber: (data.gstNumber || "").trim().toUpperCase(),
    panNumber: (data.panNumber || "").trim().toUpperCase(),
    address: (data.address || "").trim(),
    contactPerson: (data.contactPerson || "").trim(),
    mobileNumber: (data.mobileNumber || "").trim(),
    email: (data.email || "").trim().toLowerCase(),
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

  await syncMasterRenameToLinkedCollections("firm", id, {
    firmName: payload.firmName,
  });
}

export async function toggleFirmStatus(id, active) {
  if (!id) throw new Error("Invalid firm ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}
