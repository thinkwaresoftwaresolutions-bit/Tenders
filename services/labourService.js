import {
  collection,
  doc,
  addDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { buildRecordPartnerFields } from "@/services/partnerService";
import { uploadFileToStorage, deleteFileFromStorage } from "@/services/storageService";
import {
  deleteLocalDoc,
  getLocalDoc,
  insertLocalDoc,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "labourRecords";
const ATTENDANCE_COLLECTION = "labourAttendance";
const POSTS_COLLECTION = "labourPosts";

export const LABOUR_STAGE = {
  ACTIVE: "CURRENT",
  DUE: "DUE",
  CURRENT: "CURRENT",
  LEFT: "LEFT",
};

export const LABOUR_JOINING_POINT_KEYS = [
  { key: "photoUrl", label: "2. PHOTO" },
  { key: "uanNumber", label: "3. UAN" },
  { key: "pfNumber", label: "4. PF NO." },
  { key: "esicNumber", label: "5. ESIC" },
  { key: "aadharNumber", label: "6. ADHAR NO." },
  { key: "dob", label: "7. DOB" },
  { key: "mobile", label: "8. MOBILE NO." },
  { key: "ifscCode", label: "9. IFSC" },
  { key: "bankAccountNo", label: "10. ACCOUNT NO." },
  { key: "labourName", label: "11. NAME" },
  { key: "fatherName", label: "12. FATHER NAME" },
  { key: "designation", label: "13. POST" },
];

const PF_POINT_KEYS = new Set(["uanNumber", "pfNumber", "esicNumber"]);

export function hasAnyLabourJoiningInput(data = {}) {
  return (
    LABOUR_JOINING_POINT_KEYS.some(
      ({ key }) => String(data?.[key] || "").trim() !== ""
    ) ||
    String(data?.aadharDocUrl || "").trim() !== "" ||
    String(data?.bankDocUrl || "").trim() !== ""
  );
}

export function getMissingJoiningFields(data = {}) {
  const isPfNo = data?.pfApplicable === "NO";
  return LABOUR_JOINING_POINT_KEYS.filter(({ key }) => {
    if (isPfNo && PF_POINT_KEYS.has(key)) return false;
    return String(data?.[key] || "").trim() === "";
  }).map((item) => item.label);
}

export function isLabourFormComplete(data = {}) {
  return getMissingJoiningFields(data).length === 0;
}

export function isLabourPfApplicable(record) {
  return record?.pfApplicable !== "NO";
}

export function getLabourStage(rec) {
  if (rec?.stage === LABOUR_STAGE.LEFT || rec?.status === "INACTIVE") {
    return LABOUR_STAGE.LEFT;
  }
  return LABOUR_STAGE.CURRENT;
}

function buildPayload(data = {}) {
  const partnerFields = buildRecordPartnerFields(data);
  const wagesNum = Number(data.monthlyWages || 0);
  const snNum = Number(data.serialNumber || 0);
  const isLeft = data.stage === LABOUR_STAGE.LEFT || data.status === "INACTIVE";
  const complete = isLabourFormComplete(data);

  const isPfNo = data.pfApplicable === "NO";
  const pfApplicable = isPfNo ? "NO" : "YES";

  return {
    serialNumber: Number.isFinite(snNum) && snNum > 0 ? snNum : 0,
    tenderId: data.tenderId || "",
    tenderUniqueId: (data.tenderUniqueId || "").trim(),
    tenderNumber: (data.tenderNumber || "").trim(),
    firmId: data.firmId || "",
    firmName: (data.firmName || "").trim(),
    ...partnerFields,
    departmentId: data.departmentId || "",
    departmentName: (data.departmentName || "").trim(),
    workTypeName: (data.workTypeName || "").trim(),
    location: (data.location || "").trim(),
    photoUrl: (data.photoUrl || "").trim(),
    pfApplicable,
    uanNumber: isPfNo ? "" : (data.uanNumber || "").trim(),
    pfNumber: isPfNo ? "" : (data.pfNumber || "").trim(),
    esicNumber: isPfNo ? "" : (data.esicNumber || "").trim(),
    aadharNumber: (data.aadharNumber || "").trim(),
    aadharDocUrl: (data.aadharDocUrl || "").trim(),
    aadharDocPath: (data.aadharDocPath || "").trim(),
    aadharDocName: (data.aadharDocName || "").trim(),
    dob: (data.dob || "").trim(),
    mobile: (data.mobile || "").trim(),
    ifscCode: (data.ifscCode || "").trim().toUpperCase(),
    bankAccountNo: (data.bankAccountNo || "").trim(),
    bankDocUrl: (data.bankDocUrl || "").trim(),
    bankDocPath: (data.bankDocPath || "").trim(),
    bankDocName: (data.bankDocName || "").trim(),
    labourName: (data.labourName || "").trim(),
    fatherName: (data.fatherName || "").trim(),
    designation: (data.designation || "").trim(),
    address: (data.address || "").trim(),
    monthlyWages: Number.isFinite(wagesNum) && wagesNum >= 0 ? wagesNum : 0,
    salaryType: data.salaryType === "PER_DAY" ? "PER_DAY" : "MONTHLY",
    joiningDate: (data.joiningDate || "").trim(),
    leftDate: (data.leftDate || "").trim(),
    leftReason: (data.leftReason || "").trim(),
    isFormComplete: complete,
    stage: isLeft ? LABOUR_STAGE.LEFT : LABOUR_STAGE.CURRENT,
    status: isLeft ? "INACTIVE" : "ACTIVE",
    remarks: (data.remarks || "").trim(),
  };
}

export function subscribeToLabourRecords(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, callback);
  }
  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      console.warn("Labour records listener error:", err?.message || err);
      callback([]);
    }
  );
}

export function subscribeToTenderLabourRecords(tenderId, callback) {
  if (!tenderId) {
    callback([]);
    return () => {};
  }
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (items) => {
      const list = items.filter((r) => r.tenderId === tenderId);
      list.sort(
        (a, b) => Number(a.serialNumber || 0) - Number(b.serialNumber || 0)
      );
      callback(list);
    });
  }
  const q = query(
    collection(db, COLLECTION),
    where("tenderId", "==", tenderId)
  );
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      list.sort(
        (a, b) => Number(a.serialNumber || 0) - Number(b.serialNumber || 0)
      );
      callback(list);
    },
    (err) => {
      console.warn("Tender labour listener error:", err?.message || err);
      callback([]);
    }
  );
}

async function resolveDocUploads(data, { aadharFile, bankFile } = {}) {
  const folderBase = `labour/${data.tenderUniqueId || data.tenderId || "general"}`;
  const docUpdates = {};

  if (aadharFile) {
    if (data.aadharDocPath) {
      await deleteFileFromStorage(data.aadharDocPath).catch(() => {});
    }
    const up = await uploadFileToStorage(aadharFile, `${folderBase}/aadhar`);
    docUpdates.aadharDocUrl = up.url;
    docUpdates.aadharDocPath = up.path;
    docUpdates.aadharDocName = up.name;
  }

  if (bankFile) {
    if (data.bankDocPath) {
      await deleteFileFromStorage(data.bankDocPath).catch(() => {});
    }
    const up = await uploadFileToStorage(bankFile, `${folderBase}/bank`);
    docUpdates.bankDocUrl = up.url;
    docUpdates.bankDocPath = up.path;
    docUpdates.bankDocName = up.name;
  }

  return docUpdates;
}

export async function createLabourRecord(data, user, files = {}) {
  if (!hasAnyLabourJoiningInput(data) && !files?.aadharFile && !files?.bankFile) {
    throw new Error("Kam se kam ek field (jaise Name, Mobile ya UAN) fill karein.");
  }

  const uploadedDocs = await resolveDocUploads(data, files);
  const base = buildPayload({ ...data, ...uploadedDocs });
  const record = {
    ...base,
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    return insertLocalDoc(COLLECTION, record);
  }

  const ref = await addDoc(collection(db, COLLECTION), {
    ...record,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return { id: ref.id, ...record };
}

export async function updateLabourRecord(id, data, user, files = {}) {
  if (!id) throw new Error("Invalid labour record ID.");
  if (!hasAnyLabourJoiningInput(data) && !files?.aadharFile && !files?.bankFile) {
    throw new Error("Kam se kam ek field (jaise Name, Mobile ya UAN) fill karein.");
  }

  const uploadedDocs = await resolveDocUploads(data, files);
  const base = buildPayload({ ...data, ...uploadedDocs });
  const updates = {
    ...base,
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    return updateLocalDoc(COLLECTION, id, updates);
  }

  await updateDoc(doc(db, COLLECTION, id), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
  return { id, ...updates };
}

export async function moveLabourStage(id, nextStage, extra = {}, user) {
  if (!id) throw new Error("Invalid labour record ID.");
  const updates = {
    stage: nextStage,
    status: nextStage === LABOUR_STAGE.LEFT ? "INACTIVE" : "ACTIVE",
    ...(extra.leftDate !== undefined ? { leftDate: extra.leftDate } : {}),
    ...(extra.leftReason !== undefined ? { leftReason: extra.leftReason } : {}),
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    return updateLocalDoc(COLLECTION, id, updates);
  }

  await updateDoc(doc(db, COLLECTION, id), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

export async function deleteLabourRecord(id) {
  if (!id) throw new Error("Invalid labour record ID.");
  if (!isFirebaseConfigured || !db) {
    return deleteLocalDoc(COLLECTION, id);
  }
  await deleteDoc(doc(db, COLLECTION, id));
}

export function subscribeToAllLabourAttendance(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(ATTENDANCE_COLLECTION, callback);
  }
  return onSnapshot(
    collection(db, ATTENDANCE_COLLECTION),
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      console.warn("All labour attendance listener error:", err?.message || err);
      callback([]);
    }
  );
}

export function subscribeToTenderAttendance(tenderId, callback) {
  if (!tenderId) {
    callback([]);
    return () => {};
  }
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(ATTENDANCE_COLLECTION, (items) => {
      callback(items.filter((x) => x.tenderId === tenderId));
    });
  }
  const q = query(
    collection(db, ATTENDANCE_COLLECTION),
    where("tenderId", "==", tenderId)
  );
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      console.warn("Labour attendance listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function saveTenderMonthlyAttendance(
  { tenderId, monthKey, entries },
  user
) {
  if (!tenderId || !monthKey) {
    throw new Error("Tender and Month are required.");
  }
  const docId = `${tenderId}_${monthKey}`;
  const payload = {
    tenderId,
    monthKey,
    entries: entries || {},
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(ATTENDANCE_COLLECTION, docId);
    if (existing) {
      updateLocalDoc(ATTENDANCE_COLLECTION, docId, payload);
    } else {
      insertLocalDoc(ATTENDANCE_COLLECTION, payload, docId);
    }
    return { id: docId, ...payload };
  }

  await setDoc(
    doc(db, ATTENDANCE_COLLECTION, docId),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return { id: docId, ...payload };
}

export async function uploadTenderAttendancePhotos(
  { tenderId, tenderUniqueId, monthKey, files = [], existingPhotos = [] },
  user
) {
  if (!tenderId || !monthKey) {
    throw new Error("Tender and Month are required.");
  }
  const fileList = Array.from(files || []).filter(Boolean);
  if (fileList.length === 0) {
    throw new Error("Please select at least one attendance photo.");
  }

  const docId = `${tenderId}_${monthKey}`;
  const folderPath = `labour/${tenderUniqueId || tenderId || "general"}/attendance/${monthKey}`;
  const uploaded = [];
  for (const file of fileList) {
    const res = await uploadFileToStorage(file, folderPath);
    uploaded.push({
      id: `att_photo_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      name: res.name,
      url: res.url,
      path: res.path,
      size: res.size,
      contentType: res.contentType,
      uploadedAt: res.uploadedAt || new Date().toISOString(),
      uploadedBy: user?.uid || "",
      uploadedByName: user?.name || user?.email || "User",
    });
  }

  const nextPhotos = [...(existingPhotos || []), ...uploaded];
  const payload = {
    tenderId,
    monthKey,
    attendancePhotos: nextPhotos,
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(ATTENDANCE_COLLECTION, docId);
    if (existing) {
      updateLocalDoc(ATTENDANCE_COLLECTION, docId, payload);
    } else {
      insertLocalDoc(ATTENDANCE_COLLECTION, { entries: {}, ...payload }, docId);
    }
    return nextPhotos;
  }

  await setDoc(
    doc(db, ATTENDANCE_COLLECTION, docId),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return nextPhotos;
}

export async function deleteTenderAttendancePhoto(
  { tenderId, monthKey, photo, existingPhotos = [] },
  user
) {
  if (!tenderId || !monthKey || !photo) {
    throw new Error("Invalid attendance photo.");
  }
  if (photo.path) {
    await deleteFileFromStorage(photo.path).catch(() => {});
  }
  const nextPhotos = (existingPhotos || []).filter((p) =>
    photo.id ? p.id !== photo.id : p.url !== photo.url
  );
  const docId = `${tenderId}_${monthKey}`;
  const payload = {
    tenderId,
    monthKey,
    attendancePhotos: nextPhotos,
    updatedBy: user?.uid || "",
    updatedByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(ATTENDANCE_COLLECTION, docId);
    if (existing) {
      updateLocalDoc(ATTENDANCE_COLLECTION, docId, payload);
    }
    return nextPhotos;
  }

  await setDoc(
    doc(db, ATTENDANCE_COLLECTION, docId),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return nextPhotos;
}

export function subscribeToLabourPosts(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(POSTS_COLLECTION, (items) => {
      const names = items
        .map((x) => String(x.name || "").trim())
        .filter(Boolean);
      callback(names);
    });
  }
  const q = query(collection(db, POSTS_COLLECTION), orderBy("name", "asc"));
  return onSnapshot(
    q,
    (snap) => {
      const names = snap.docs
        .map((d) => String(d.data()?.name || "").trim())
        .filter(Boolean);
      callback(names);
    },
    (err) => {
      console.warn("Labour posts listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function addLabourPost(postName, user) {
  const cleanName = String(postName || "").trim();
  if (!cleanName) throw new Error("Post name cannot be empty.");

  const docId = cleanName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  const payload = {
    name: cleanName,
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
  };

  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(POSTS_COLLECTION, docId);
    if (!existing) {
      insertLocalDoc(POSTS_COLLECTION, payload, docId);
    }
    return cleanName;
  }

  await setDoc(
    doc(db, POSTS_COLLECTION, docId || `post_${Date.now()}`),
    {
      ...payload,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
  return cleanName;
}
