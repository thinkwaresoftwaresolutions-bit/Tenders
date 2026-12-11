import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { EMD_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { uploadFileToStorage } from "@/services/storageService";
import { logActivity } from "@/services/activityService";
import { createNotification } from "@/services/notificationService";
import { buildRecordPartnerFields } from "@/services/partnerService";
import {
  insertLocalDoc,
  readCollection,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "emdRecords";

export function subscribeToEmdRecords(callback) {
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
      console.warn("EMD listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function getAllEmdRecords() {
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION);
  }
  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getEmdRecordsForTender(tenderId) {
  if (!tenderId) return [];
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION).filter((e) => e.tenderId === tenderId);
  }
  const q = query(collection(db, COLLECTION), where("tenderId", "==", tenderId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function createEmdRecordForTender(tender, user) {
  if (!tender?.id) throw new Error("Invalid tender.");

  const existing = await getEmdRecordsForTender(tender.id);
  if (existing.length > 0) {
    throw new Error("An EMD tracking record already exists for this tender.");
  }

  const payload = {
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    firmId: tender.firmId,
    firmName: tender.firmName,
    ...buildRecordPartnerFields(tender),
    departmentId: tender.departmentId,
    departmentName: tender.departmentName,
    tenderStatus: tender.status,
    emdAmount: Number(tender.emdAmount || 0),
    status: EMD_STATUS.EMD_PENDING,
    applicationDate: "",
    applicationRefNumber: "",
    applicationDocUrl: "",
    applicationDocPath: "",
    applicationDocName: "",
    applicationRemarks: "",
    receivedDate: "",
    receivedAmount: 0,
    remainingAmount: Number(tender.emdAmount || 0),
    paymentRefNumber: "",
    receiptUrl: "",
    receiptPath: "",
    receiptName: "",
    receiveRemarks: "",
    assignedUserIds: tender.assignedUserIds || [],
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
  };

  let createdId = "";
  if (!isFirebaseConfigured || !db) {
    const created = insertLocalDoc(COLLECTION, payload);
    createdId = created.id;
  } else {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    createdId = ref.id;
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: tender.status,
    newStatus: EMD_STATUS.EMD_PENDING,
    actionName: "EMD Tracking Record Created",
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `EMD Amount: ${payload.emdAmount}`,
    entityType: "EMD",
    entityId: createdId,
  });

  return { id: createdId, ...payload };
}

export async function markEmdAsSent(
  emd,
  { applicationDate, applicationRefNumber, remarks } = {},
  docFile,
  user
) {
  if (!emd?.id) throw new Error("Invalid EMD record.");
  const finalDate = applicationDate || new Date().toISOString().slice(0, 10);
  const finalRef = (
    applicationRefNumber ||
    emd.applicationRefNumber ||
    emd.tenderNumber ||
    emd.tenderUniqueId ||
    ""
  ).trim();

  let docMeta = {
    applicationDocUrl: emd.applicationDocUrl || "",
    applicationDocPath: emd.applicationDocPath || "",
    applicationDocName: emd.applicationDocName || "",
  };

  if (docFile) {
    const uploaded = await uploadFileToStorage(docFile, `emd/${emd.tenderUniqueId}/${emd.id}/application`);
    docMeta = {
      applicationDocUrl: uploaded.url,
      applicationDocPath: uploaded.path,
      applicationDocName: uploaded.name,
    };
  }

  const updates = {
    status: EMD_STATUS.EMD_SENT,
    applicationDate: finalDate,
    applicationRefNumber: finalRef,
    applicationRemarks: (remarks || "").trim(),
    ...docMeta,
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, emd.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, emd.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: emd.tenderId,
    tenderUniqueId: emd.tenderUniqueId,
    tenderNumber: emd.tenderNumber,
    previousStatus: emd.status,
    newStatus: EMD_STATUS.EMD_SENT,
    actionName: "EMD Application Sent to Department",
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Ref: ${finalRef}${remarks ? ` — ${remarks}` : ""}`,
    entityType: "EMD",
    entityId: emd.id,
  });

  await createNotification({
    type: "EMD_SENT",
    title: "EMD Application Sent",
    message: `EMD refund application (${finalRef}) sent for ${emd.tenderUniqueId}.`,
    tenderId: emd.tenderId,
    tenderUniqueId: emd.tenderUniqueId,
    link: "/emd",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: emd.assignedUserIds || [],
    firmId: emd.firmId,
    departmentId: emd.departmentId,
    createdBy: user?.uid || "",
  });
}

export async function markEmdAsReceived(
  emd,
  { receivedDate, receivedAmount, paymentRefNumber, remarks } = {},
  receiptFile,
  user
) {
  if (!emd?.id) throw new Error("Invalid EMD record.");
  const recNum = Number(
    receivedAmount ?? emd.remainingAmount ?? emd.emdAmount ?? 0
  );
  if (recNum < 0) throw new Error("Received amount cannot be negative.");
  const finalDate = receivedDate || new Date().toISOString().slice(0, 10);
  const finalRef = (paymentRefNumber || "").trim() || "Direct Receive";

  let receiptMeta = {
    receiptUrl: emd.receiptUrl || "",
    receiptPath: emd.receiptPath || "",
    receiptName: emd.receiptName || "",
  };

  if (receiptFile) {
    const uploaded = await uploadFileToStorage(receiptFile, `emd/${emd.tenderUniqueId}/${emd.id}/receipt`);
    receiptMeta = {
      receiptUrl: uploaded.url,
      receiptPath: uploaded.path,
      receiptName: uploaded.name,
    };
  }

  const remaining = Math.max(0, Number(emd.emdAmount || 0) - recNum);
  const updates = {
    status: EMD_STATUS.EMD_RECEIVED,
    receivedDate: finalDate,
    receivedAmount: recNum,
    remainingAmount: remaining,
    paymentRefNumber: finalRef,
    receiveRemarks: (remarks || "").trim(),
    ...receiptMeta,
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, emd.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, emd.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: emd.tenderId,
    tenderUniqueId: emd.tenderUniqueId,
    tenderNumber: emd.tenderNumber,
    previousStatus: emd.status,
    newStatus: EMD_STATUS.EMD_RECEIVED,
    actionName: "EMD Refund Received",
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Received: ${recNum}, Ref: ${finalRef}${remarks ? ` — ${remarks}` : ""}`,
    entityType: "EMD",
    entityId: emd.id,
  });

  await createNotification({
    type: "EMD_RECEIVED",
    title: "EMD Refund Received",
    message: `EMD of ₹${recNum.toLocaleString("en-IN")} received for ${emd.tenderUniqueId}.`,
    tenderId: emd.tenderId,
    tenderUniqueId: emd.tenderUniqueId,
    link: "/emd",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: emd.assignedUserIds || [],
    firmId: emd.firmId,
    departmentId: emd.departmentId,
    createdBy: user?.uid || "",
  });
}
