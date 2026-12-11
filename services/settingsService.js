import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { DEFAULT_COMPANY_SETTINGS } from "@/constants/tenderConstants";
import { getLocalSingleton, setLocalSingleton } from "@/lib/localDb";

export async function getCompanySettings() {
  if (!isFirebaseConfigured || !db) {
    return getLocalSingleton("settings", DEFAULT_COMPANY_SETTINGS);
  }
  try {
    const snap = await getDoc(doc(db, "settings", "company"));
    if (!snap.exists()) return DEFAULT_COMPANY_SETTINGS;
    return { ...DEFAULT_COMPANY_SETTINGS, ...snap.data() };
  } catch {
    return DEFAULT_COMPANY_SETTINGS;
  }
}

export async function saveCompanySettings(data, user) {
  const payload = {
    ...DEFAULT_COMPANY_SETTINGS,
    ...data,
    closingAlertDays: Number(data.closingAlertDays || 5),
    updatedBy: user?.uid || "",
  };

  if (!isFirebaseConfigured || !db) {
    setLocalSingleton("settings", { ...payload, updatedAt: new Date().toISOString() });
    return;
  }

  await setDoc(
    doc(db, "settings", "company"),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}
