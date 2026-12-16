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

const COLLECTION = "departments";

export async function getDepartments({ activeOnly = false } = {}) {
  if (!isFirebaseConfigured || !db) {
    const items = readCollection(COLLECTION)
      .slice()
      .sort((a, b) => (a.departmentName || "").localeCompare(b.departmentName || ""));
    return activeOnly ? items.filter((d) => d.active !== false) : items;
  }
  const q = query(collection(db, COLLECTION), orderBy("departmentName", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return activeOnly ? items.filter((d) => d.active !== false) : items;
}

export async function createDepartment(data, user) {
  const payload = {
    departmentName: data.departmentName.trim(),
    departmentCode: (data.departmentCode || "").trim().toUpperCase(),
    address: (data.address || "").trim(),
    contactPerson: (data.contactPerson || "").trim(),
    phoneNumber: (data.phoneNumber || "").trim(),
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

export async function updateDepartment(id, data) {
  if (!id) throw new Error("Invalid department ID.");
  const payload = {
    departmentName: data.departmentName.trim(),
    departmentCode: (data.departmentCode || "").trim().toUpperCase(),
    address: (data.address || "").trim(),
    contactPerson: (data.contactPerson || "").trim(),
    phoneNumber: (data.phoneNumber || "").trim(),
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

  await syncMasterRenameToLinkedCollections("department", id, {
    departmentName: payload.departmentName,
  });
}

export async function toggleDepartmentStatus(id, active) {
  if (!id) throw new Error("Invalid department ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteDepartment(id) {
  if (!id) throw new Error("Invalid department ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
    return;
  }
  await deleteDoc(doc(db, COLLECTION, id));
}
