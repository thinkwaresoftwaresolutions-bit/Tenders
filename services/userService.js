import {
  collection,
  doc,
  getDoc,
  getDocs,
  setDoc,
  updateDoc,
  query,
  orderBy,
  serverTimestamp,
  limit,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { USER_ROLES } from "@/constants/tenderConstants";
import { seedDefaultWorkTypes } from "@/services/workTypeService";
import {
  uploadFileToStorage,
  deleteFileFromStorage,
} from "@/services/storageService";
import {
  getLocalDoc,
  insertLocalDoc,
  readCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "users";

export const DEFAULT_ADMIN_EMAIL = "kumarikhushbu35145@gmail.com";
export const DEFAULT_ADMIN_PASSWORD = "khushbu35145";

function sanitizeUserOutput(userDoc) {
  if (!userDoc) return null;
  const copy = { ...userDoc };
  delete copy.password;
  return {
    ...copy,
    id: copy.id || copy.uid,
    uid: copy.uid || copy.id,
  };
}

export async function getUserProfile(uid) {
  if (!uid) return null;
  if (!isFirebaseConfigured || !db) {
    return sanitizeUserOutput(getLocalDoc(COLLECTION, uid));
  }
  const snap = await getDoc(doc(db, COLLECTION, uid));
  if (!snap.exists()) return null;
  return sanitizeUserOutput({ id: snap.id, uid: snap.id, ...snap.data() });
}

/**
 * Mirrors the Office Management System pattern:
 * If Firestore 'users' collection is empty, automatically seeds the Admin user
 * and default Work Types directly into Firestore without needing Firebase Auth.
 */
export async function ensureFirstAdminInFirestore() {
  if (!isFirebaseConfigured || !db) return null;
  const snap = await getDocs(query(collection(db, COLLECTION), limit(1)));
  if (!snap.empty) {
    return null;
  }

  const adminUid = "user_admin_1";
  const adminProfile = {
    uid: adminUid,
    name: "Khushbu",
    email: DEFAULT_ADMIN_EMAIL,
    password: DEFAULT_ADMIN_PASSWORD,
    mobile: "",
    role: USER_ROLES.ADMIN,
    active: true,
    assignedFirmIds: [],
    assignedDepartmentIds: [],
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, COLLECTION, adminUid), adminProfile);
  await seedDefaultWorkTypes({ uid: adminUid }).catch(() => {});
  return sanitizeUserOutput({ id: adminUid, ...adminProfile });
}

export async function loginWithFirestoreUsers(email, password) {
  const normalizedEmail = String(email || "").trim().toLowerCase();
  const rawPassword = String(password || "");
  if (!normalizedEmail || !rawPassword) {
    throw new Error("Please enter both email and password.");
  }

  if (!isFirebaseConfigured || !db) {
    const users = readCollection(COLLECTION);
    const matched = users.find(
      (u) => (u.email || "").trim().toLowerCase() === normalizedEmail
    );
    if (!matched || matched.password !== rawPassword) {
      throw new Error("Invalid email or password.");
    }
    if (matched.active === false) {
      throw new Error("Your account has been deactivated.");
    }
    return sanitizeUserOutput(matched);
  }

  // Ensure default Admin exists if Firestore 'users' collection is brand new
  await ensureFirstAdminInFirestore();

  const snap = await getDocs(collection(db, COLLECTION));
  const users = snap.docs.map((d) => ({ id: d.id, uid: d.id, ...d.data() }));
  const matched = users.find(
    (u) => (u.email || "").trim().toLowerCase() === normalizedEmail
  );

  if (!matched) {
    throw new Error("Invalid email or password.");
  }
  if (matched.active === false) {
    throw new Error("Your account has been deactivated. Contact an Administrator.");
  }
  if (matched.password !== rawPassword) {
    throw new Error("Invalid email or password.");
  }

  return sanitizeUserOutput(matched);
}

export async function getAllUsers() {
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION).map(sanitizeUserOutput);
  }
  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) =>
    sanitizeUserOutput({ id: d.id, uid: d.id, ...d.data() })
  );
}

async function uploadStaffJoiningDocs(uid, existing = {}, files = {}) {
  const folderBase = `staff/${uid}`;
  const docSpecs = [
    {
      fileKey: "photoFile",
      subFolder: "photo",
      urlKey: "photoUrl",
      pathKey: "photoPath",
      nameKey: "photoName",
    },
    {
      fileKey: "aadhaarFile",
      subFolder: "aadhaar",
      urlKey: "aadhaarDocUrl",
      pathKey: "aadhaarDocPath",
      nameKey: "aadhaarDocName",
    },
    {
      fileKey: "passbookFile",
      subFolder: "passbook",
      urlKey: "bankPassbookUrl",
      pathKey: "bankPassbookPath",
      nameKey: "bankPassbookName",
    },
    {
      fileKey: "policeFile",
      subFolder: "police_verification",
      urlKey: "policeVerificationUrl",
      pathKey: "policeVerificationPath",
      nameKey: "policeVerificationName",
    },
  ];

  const uploaded = {};
  for (const spec of docSpecs) {
    const file = files?.[spec.fileKey];
    if (!file) continue;
    if (existing?.[spec.pathKey]) {
      await deleteFileFromStorage(existing[spec.pathKey]).catch(() => {});
    }
    const res = await uploadFileToStorage(file, `${folderBase}/${spec.subFolder}`);
    uploaded[spec.urlKey] = res.url;
    uploaded[spec.pathKey] = res.path;
    uploaded[spec.nameKey] = res.name;
  }
  return uploaded;
}

function buildStaffJoiningFields(formData = {}, uploadedDocs = {}) {
  const salaryNum = Number(formData.monthlySalary);
  return {
    name: String(formData.name || "").trim(),
    post: String(formData.post || "").trim(),
    branchId: String(formData.branchId || "").trim(),
    branchName: String(formData.branchName || "").trim(),
    relativeName: String(formData.relativeName || "").trim(),
    relativeType: String(formData.relativeType || "").trim(),
    mobile: String(formData.mobile || "").trim(),
    aadhaarNumber: String(formData.aadhaarNumber || "").trim(),
    joiningDate: String(formData.joiningDate || "").trim(),
    monthlySalary:
      String(formData.monthlySalary ?? "").trim() !== "" &&
      Number.isFinite(salaryNum) &&
      salaryNum >= 0
        ? salaryNum
        : 0,
    role: formData.role || USER_ROLES.EMPLOYEE,
    joiningStatus: formData.joiningStatus || "PENDING_VERIFY",
    active: formData.active !== false,
    assignedFirmIds: formData.assignedFirmIds || [],
    assignedDepartmentIds: formData.assignedDepartmentIds || [],
    photoUrl: uploadedDocs.photoUrl ?? (formData.photoUrl || ""),
    photoPath: uploadedDocs.photoPath ?? (formData.photoPath || ""),
    photoName: uploadedDocs.photoName ?? (formData.photoName || ""),
    aadhaarDocUrl:
      uploadedDocs.aadhaarDocUrl ?? (formData.aadhaarDocUrl || ""),
    aadhaarDocPath:
      uploadedDocs.aadhaarDocPath ?? (formData.aadhaarDocPath || ""),
    aadhaarDocName:
      uploadedDocs.aadhaarDocName ?? (formData.aadhaarDocName || ""),
    bankPassbookUrl:
      uploadedDocs.bankPassbookUrl ?? (formData.bankPassbookUrl || ""),
    bankPassbookPath:
      uploadedDocs.bankPassbookPath ?? (formData.bankPassbookPath || ""),
    bankPassbookName:
      uploadedDocs.bankPassbookName ?? (formData.bankPassbookName || ""),
    policeVerificationUrl:
      uploadedDocs.policeVerificationUrl ??
      (formData.policeVerificationUrl || ""),
    policeVerificationPath:
      uploadedDocs.policeVerificationPath ??
      (formData.policeVerificationPath || ""),
    policeVerificationName:
      uploadedDocs.policeVerificationName ??
      (formData.policeVerificationName || ""),
  };
}

export async function createManagedUser(formData, currentAdmin, files = {}) {
  const email = String(formData.email || "").trim().toLowerCase();

  if (!isFirebaseConfigured || !db) {
    if (email) {
      const existing = readCollection(COLLECTION).find(
        (u) => (u.email || "").toLowerCase() === email
      );
      if (existing) {
        throw new Error(`User with email ${email} already exists.`);
      }
    }
    const newUid = `user_${Date.now()}`;
    const uploadedDocs = await uploadStaffJoiningDocs(newUid, {}, files);
    const joiningFields = buildStaffJoiningFields(formData, uploadedDocs);
    return sanitizeUserOutput(
      insertLocalDoc(
        COLLECTION,
        {
          uid: newUid,
          email,
          password: formData.password || "",
          ...joiningFields,
          createdBy: currentAdmin?.uid || "",
        },
        newUid
      )
    );
  }

  if (email) {
    const allSnap = await getDocs(collection(db, COLLECTION));
    const exists = allSnap.docs.some(
      (d) => (d.data()?.email || "").trim().toLowerCase() === email
    );
    if (exists) {
      throw new Error(`User with email ${email} already exists.`);
    }
  }

  const newUid = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const uploadedDocs = await uploadStaffJoiningDocs(newUid, {}, files);
  const joiningFields = buildStaffJoiningFields(formData, uploadedDocs);
  const profileData = {
    uid: newUid,
    email,
    password: formData.password || "",
    ...joiningFields,
    createdBy: currentAdmin?.uid || "",
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  await setDoc(doc(db, COLLECTION, newUid), profileData);
  return sanitizeUserOutput({ id: newUid, ...profileData });
}

export async function updateManagedUser(uid, updates, files = {}) {
  if (!uid) throw new Error("Invalid user ID.");
  const uploadedDocs = await uploadStaffJoiningDocs(uid, updates, files);
  const joiningFields = buildStaffJoiningFields(updates, uploadedDocs);
  const payload = {
    ...joiningFields,
  };
  if (updates.email !== undefined) {
    const nextEmail = String(updates.email || "").trim().toLowerCase();
    if (nextEmail) payload.email = nextEmail;
  }
  if (updates.password && String(updates.password).length >= 6) {
    payload.password = String(updates.password);
  }

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, uid, payload);
    return;
  }

  await updateDoc(doc(db, COLLECTION, uid), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function toggleUserActive(uid, active) {
  if (!uid) throw new Error("Invalid user ID.");
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, uid, { active: Boolean(active) });
    return;
  }
  await updateDoc(doc(db, COLLECTION, uid), {
    active: Boolean(active),
    updatedAt: serverTimestamp(),
  });
}
