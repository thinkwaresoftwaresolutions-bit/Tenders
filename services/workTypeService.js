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
  writeBatch,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { DEFAULT_WORK_TYPES } from "@/constants/tenderConstants";
import {
  deleteLocalDoc,
  insertLocalDoc,
  readCollection,
  updateLocalDoc,
} from "@/lib/localDb";
import { syncMasterRenameToLinkedCollections } from "@/services/cascadeSyncService";

const COLLECTION = "workTypes";

export async function getWorkTypes({ activeOnly = false } = {}) {
  if (!isFirebaseConfigured || !db) {
    const items = readCollection(COLLECTION)
      .slice()
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    return activeOnly ? items.filter((w) => w.active !== false) : items;
  }
  const q = query(collection(db, COLLECTION), orderBy("name", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return activeOnly ? items.filter((w) => w.active !== false) : items;
}

export async function createWorkType(data, user) {
  const payload = {
    name: data.name.trim(),
    description: (data.description || "").trim(),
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

export async function updateWorkType(id, data) {
  if (!id) throw new Error("Invalid work type ID.");
  const payload = {
    name: data.name.trim(),
    description: (data.description || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, payload);
  } else {
    await updateDoc(doc(db, COLLECTION, id), {
      ...payload,
      updatedAt: serverTimestamp(),
    });
  }

  await syncMasterRenameToLinkedCollections("workType", id, {
    workTypeName: payload.name,
  });
}

export async function toggleWorkTypeStatus(id, active) {
  if (!id) throw new Error("Invalid work type ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteWorkType(id) {
  if (!id) throw new Error("Invalid work type ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
    return;
  }
  await deleteDoc(doc(db, COLLECTION, id));
}

export async function seedDefaultWorkTypes(user) {
  const existing = await getWorkTypes();
  const existingNames = new Set(existing.map((w) => w.name.toLowerCase()));
  const toCreate = DEFAULT_WORK_TYPES.filter((name) => !existingNames.has(name.toLowerCase()));
  if (toCreate.length === 0) return 0;

  if (!isFirebaseConfigured || !db) {
    toCreate.forEach((name) => {
      insertLocalDoc(COLLECTION, {
        name,
        description: `${name} category`,
        active: true,
        createdBy: user?.uid || "",
      });
    });
    return toCreate.length;
  }

  const batch = writeBatch(db);
  toCreate.forEach((name) => {
    const ref = doc(collection(db, COLLECTION));
    batch.set(ref, {
      name,
      description: `${name} category`,
      active: true,
      createdBy: user?.uid || "",
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return toCreate.length;
}
