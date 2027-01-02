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

const COLLECTION = "branches";

export async function getBranches({ activeOnly = false } = {}) {
  if (!isFirebaseConfigured || !db) {
    const items = readCollection(COLLECTION)
      .slice()
      .sort((a, b) => (a.branchName || "").localeCompare(b.branchName || ""));
    return activeOnly ? items.filter((b) => b.active !== false) : items;
  }
  const q = query(collection(db, COLLECTION), orderBy("branchName", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return activeOnly ? items.filter((b) => b.active !== false) : items;
}

export async function createBranch(data, user) {
  const payload = {
    branchName: (data.branchName || "").trim(),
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

export async function updateBranch(id, data) {
  if (!id) throw new Error("Invalid branch ID.");
  const payload = {
    branchName: (data.branchName || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, payload);
    return;
  }

  await updateDoc(doc(db, COLLECTION, id), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleBranchStatus(id, active) {
  if (!id) throw new Error("Invalid branch ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, id), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}

export async function deleteBranch(id) {
  if (!id) throw new Error("Invalid branch ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
    return;
  }
  await deleteDoc(doc(db, COLLECTION, id));
}
