import {
  collection,
  addDoc,
  getDocs,
  query,
  orderBy,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { insertLocalDoc, readCollection, writeCollection } from "@/lib/localDb";

const COLLECTION = "locations";

const FALLBACK_LOCATIONS = ["Pune District", "Nagpur Urban", "Mumbai Metro"];

export async function getLocations({ activeOnly = true } = {}) {
  if (!isFirebaseConfigured || !db) {
    let items = readCollection(COLLECTION);
    if (items.length === 0) {
      const fromTenders = readCollection("tenders")
        .map((t) => (t.location || "").trim())
        .filter(Boolean);
      const uniqueNames = Array.from(
        new Set([...FALLBACK_LOCATIONS, ...fromTenders])
      );
      const now = new Date().toISOString();
      items = uniqueNames.map((name, idx) => ({
        id: `loc_${idx + 1}`,
        name,
        active: true,
        createdAt: now,
        updatedAt: now,
      }));
      writeCollection(COLLECTION, items);
    }
    const sorted = items
      .slice()
      .sort((a, b) => (a.name || "").localeCompare(b.name || ""));
    return activeOnly ? sorted.filter((l) => l.active !== false) : sorted;
  }

  const q = query(collection(db, COLLECTION), orderBy("name", "asc"));
  const snap = await getDocs(q);
  const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  return activeOnly ? items.filter((l) => l.active !== false) : items;
}

export async function createLocation(name, user) {
  const cleanName = (name || "").trim();
  if (!cleanName) {
    throw new Error("Location name is required.");
  }

  const existingList = await getLocations({ activeOnly: false });
  const existing = existingList.find(
    (item) => (item.name || "").trim().toLowerCase() === cleanName.toLowerCase()
  );
  if (existing) {
    return existing;
  }

  const payload = {
    name: cleanName,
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
