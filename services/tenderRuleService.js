import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  where,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  deleteLocalDoc,
  insertLocalDoc,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "tenderRules";

function toMillis(val) {
  if (!val) return 0;
  if (typeof val?.toDate === "function") return val.toDate().getTime();
  if (typeof val?.seconds === "number") return val.seconds * 1000;
  const parsed = Date.parse(val);
  return Number.isNaN(parsed) ? 0 : parsed;
}

function sortRulesDesc(items) {
  return [...items].sort((a, b) => toMillis(b.createdAt) - toMillis(a.createdAt));
}

export function subscribeToTenderRules(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (items) => {
      callback(sortRulesDesc(items));
    });
  }
  return onSnapshot(
    collection(db, COLLECTION),
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(sortRulesDesc(items));
    },
    (err) => {
      console.warn("Tender rules listener error:", err?.message || err);
      callback([]);
    }
  );
}

export function subscribeToRulesForTender(tenderId, callback) {
  if (!tenderId) {
    callback([]);
    return () => {};
  }
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (items) => {
      callback(sortRulesDesc(items.filter((r) => r.tenderId === tenderId)));
    });
  }
  const q = query(collection(db, COLLECTION), where("tenderId", "==", tenderId));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(sortRulesDesc(items));
    },
    (err) => {
      console.warn("Tender rule listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function addTenderRule({ tender, subject, description }, user) {
  if (!tender?.id) throw new Error("Invalid tender selected.");
  const subTrimmed = String(subject || "").trim();
  const descTrimmed = String(description || "").trim();
  if (!subTrimmed) throw new Error("Subject (Sub) is required.");
  if (!descTrimmed) throw new Error("Description is required.");

  const payload = {
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId || "",
    tenderNumber: tender.tenderNumber || "",
    subject: subTrimmed,
    description: descTrimmed,
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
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

export async function updateTenderRule(id, { subject, description }, user) {
  if (!id) throw new Error("Invalid rule ID.");
  const subTrimmed = String(subject || "").trim();
  const descTrimmed = String(description || "").trim();
  if (!subTrimmed) throw new Error("Subject (Sub) is required.");
  if (!descTrimmed) throw new Error("Description is required.");

  const payload = {
    subject: subTrimmed,
    description: descTrimmed,
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    return updateLocalDoc(COLLECTION, id, payload);
  }

  await updateDoc(doc(db, COLLECTION, id), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
  return { id, ...payload };
}

export async function deleteTenderRule(id) {
  if (!id) throw new Error("Invalid rule ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
    return;
  }
  await deleteDoc(doc(db, COLLECTION, id));
}
