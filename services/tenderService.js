import {
  collection,
  doc,
  addDoc,
  updateDoc,
  getDoc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  runTransaction,
  writeBatch,
  serverTimestamp,
  arrayUnion,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { TENDER_STATUS, EMD_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { uploadFileToStorage, deleteFileFromStorage } from "@/services/storageService";
import { logActivity } from "@/services/activityService";
import { createNotification } from "@/services/notificationService";
import { buildRecordPartnerFields } from "@/services/partnerService";
import { syncTenderToLinkedCollections } from "@/services/cascadeSyncService";
import { addDaysISO, getTodayISO } from "@/utils/formatters";
import {
  deleteLocalDoc,
  getLocalDoc,
  insertLocalDoc,
  nextLocalTenderId,
  computeNextTenderUniqueId,
  readCollection,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "tenders";

export function filterTendersForUser(tenders, userProfile) {
  if (!userProfile) return [];
  if (userProfile.role === USER_ROLES.ADMIN || userProfile.role === USER_ROLES.MANAGER) {
    return tenders;
  }
  const uid = userProfile.uid || userProfile.id;
  const assignedFirms = userProfile.assignedFirmIds || [];
  const assignedDepts = userProfile.assignedDepartmentIds || [];
  if (assignedFirms.length === 0 && assignedDepts.length === 0) {
    return tenders;
  }

  return tenders.filter((t) => {
    if (t.createdBy === uid) return true;
    if (Array.isArray(t.assignedUserIds) && t.assignedUserIds.includes(uid)) return true;
    if (assignedFirms.length > 0 && assignedFirms.includes(t.firmId)) return true;
    if (assignedDepts.length > 0 && assignedDepts.includes(t.departmentId)) return true;
    return false;
  });
}

export async function generateNextTenderUniqueId() {
  if (!isFirebaseConfigured || !db) {
    return nextLocalTenderId();
  }
  const snap = await getDocs(collection(db, COLLECTION));
  const items = snap.docs.map((d) => d.data());
  return computeNextTenderUniqueId(items);
}

export async function getAllTenders() {
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION);
  }
  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getTenderById(id) {
  if (!id) return null;
  if (!isFirebaseConfigured || !db) {
    return getLocalDoc(COLLECTION, id);
  }
  const snap = await getDoc(doc(db, COLLECTION, id));
  if (!snap.exists()) return null;
  return { id: snap.id, ...snap.data() };
}

export function subscribeToTenders(callback, statusFilter = null) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (items) => {
      const filtered = statusFilter ? items.filter((t) => t.status === statusFilter) : items;
      callback(filtered);
    });
  }

  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      callback(statusFilter ? items.filter((t) => t.status === statusFilter) : items);
    },
    (err) => {
      console.warn("Tenders listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function createTender(data, file, user) {
  const uniqueId = data.uniqueId?.trim() || (await generateNextTenderUniqueId());

  if (!isFirebaseConfigured || !db) {
    const dup = readCollection(COLLECTION).find((t) => t.uniqueId === uniqueId);
    if (dup) throw new Error(`Tender ID ${uniqueId} already exists.`);
  } else {
    const dupQ = query(collection(db, COLLECTION), where("uniqueId", "==", uniqueId));
    const dupSnap = await getDocs(dupQ);
    if (!dupSnap.empty) {
      throw new Error(`Tender ID ${uniqueId} already exists.`);
    }
  }

  let docMeta = { documentUrl: "", documentPath: "", documentName: "" };
  if (file) {
    const uploaded = await uploadFileToStorage(file, `tenders/${uniqueId}/tender_doc`);
    docMeta = {
      documentUrl: uploaded.url,
      documentPath: uploaded.path,
      documentName: uploaded.name,
    };
  }

  const payload = {
    uniqueId,
    tenderNumber: data.tenderNumber.trim(),
    firmId: data.firmId,
    firmName: data.firmName,
    ...buildRecordPartnerFields(data),
    location: data.location.trim(),
    departmentId: data.departmentId,
    departmentName: data.departmentName,
    workTypeId: data.workTypeId,
    workTypeName: data.workTypeName,
    emdAmount: Number(data.emdAmount || 0),
    tenderValue: Number(data.tenderValue || 0),
    tenderStartDate: data.tenderStartDate || "",
    tenderEndDate: data.tenderEndDate || "",
    holdDays: null,
    holdEndDate: "",
    securityDepositMode: "",
    securityDepositPercent: 0,
    securityDepositAmount: 0,
    securityDepositRemarks: "",
    ...docMeta,
    remarks: (data.remarks || "").trim(),
    status: TENDER_STATUS.TENDER_SEARCH,
    readyDate: "",
    readyRemarks: "",
    fillingDate: "",
    submissionDate: "",
    filledBy: "",
    submissionRemarks: "",
    submissionReceiptUrl: "",
    submissionReceiptPath: "",
    submissionReceiptName: "",
    supportingDocs: [],
    resultDate: "",
    resultRemarks: "",
    billingCount: 0,
    assignedUserIds: data.assignedUserIds || (user?.uid ? [user.uid] : []),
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
    tenderId: createdId,
    tenderUniqueId: uniqueId,
    tenderNumber: payload.tenderNumber,
    previousStatus: "",
    newStatus: TENDER_STATUS.TENDER_SEARCH,
    actionName: "Tender Created",
    actionDate: new Date().toISOString().slice(0, 10),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: payload.remarks || "Created in Tender Fight (Bid Award)",
  });

  await createNotification({
    type: "TENDER_ADDED",
    title: "New Tender Added",
    message: `${uniqueId} (${payload.tenderNumber}) added for ${payload.firmName}.`,
    tenderId: createdId,
    tenderUniqueId: uniqueId,
    link: `/tenders?id=${createdId}`,
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: payload.assignedUserIds,
    firmId: payload.firmId,
    departmentId: payload.departmentId,
    createdBy: user?.uid || "",
  });

  return { id: createdId, ...payload };
}

export async function updateTender(tender, data, file, user) {
  if (!tender?.id) throw new Error("Invalid tender.");

  let docMeta = {
    documentUrl: tender.documentUrl || "",
    documentPath: tender.documentPath || "",
    documentName: tender.documentName || "",
  };

  if (file) {
    if (tender.documentPath) {
      await deleteFileFromStorage(tender.documentPath);
    }
    const uploaded = await uploadFileToStorage(file, `tenders/${tender.uniqueId}/tender_doc`);
    docMeta = {
      documentUrl: uploaded.url,
      documentPath: uploaded.path,
      documentName: uploaded.name,
    };
  }

  const updates = {
    tenderNumber: data.tenderNumber.trim(),
    firmId: data.firmId,
    firmName: data.firmName,
    ...buildRecordPartnerFields(data),
    location: data.location.trim(),
    departmentId: data.departmentId,
    departmentName: data.departmentName,
    workTypeId: data.workTypeId,
    workTypeName: data.workTypeName,
    emdAmount: Number(data.emdAmount || 0),
    tenderValue: Number(data.tenderValue || 0),
    tenderStartDate: data.tenderStartDate ?? tender.tenderStartDate ?? "",
    tenderEndDate: data.tenderEndDate ?? tender.tenderEndDate ?? "",
    ...docMeta,
    remarks: (data.remarks || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, tender.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, tender.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await syncTenderToLinkedCollections(tender.id, updates);

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: updates.tenderNumber,
    previousStatus: tender.status,
    newStatus: tender.status,
    actionName: "Tender Details Updated",
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: "Updated tender information",
  });
}

export async function updateTenderStaffContacts(tender, contacts = {}, user) {
  if (!tender?.id) throw new Error("Invalid tender.");
  const updates = {
    deptHeadName: String(contacts.deptHeadName || "").trim(),
    deptHeadMobile: String(contacts.deptHeadMobile || "").trim(),
    tenderHeadName: String(contacts.tenderHeadName || "").trim(),
    tenderHeadMobile: String(contacts.tenderHeadMobile || "").trim(),
    fieldWorkHeadName: String(contacts.fieldWorkHeadName || "").trim(),
    fieldWorkHeadMobile: String(contacts.fieldWorkHeadMobile || "").trim(),
    companySupervisorName: String(contacts.companySupervisorName || "").trim(),
    companySupervisorMobile: String(contacts.companySupervisorMobile || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, tender.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, tender.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: tender.status,
    newStatus: tender.status,
    actionName: "Staff Phone Numbers Updated",
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: "Updated Department Head, Tender Head, Field Work Head & Bill Head contacts",
  });
}

export async function adminUpdateTenderFull(
  tender,
  data,
  { tenderDocFile = null, runDocFile = null } = {},
  user
) {
  if (!tender?.id) throw new Error("Invalid tender.");
  if (!user || user.role !== USER_ROLES.ADMIN) {
    throw new Error("Only Admin can edit tender details.");
  }

  const nextUniqueId = String(data.uniqueId ?? tender.uniqueId ?? "").trim();
  if (!nextUniqueId) throw new Error("Unique ID is required.");
  if (nextUniqueId !== tender.uniqueId) {
    if (!isFirebaseConfigured || !db) {
      const dup = readCollection(COLLECTION).find(
        (t) => t.id !== tender.id && t.uniqueId === nextUniqueId
      );
      if (dup) throw new Error(`Tender ID ${nextUniqueId} already exists.`);
    } else {
      const dupSnap = await getDocs(
        query(collection(db, COLLECTION), where("uniqueId", "==", nextUniqueId))
      );
      if (dupSnap.docs.some((d) => d.id !== tender.id)) {
        throw new Error(`Tender ID ${nextUniqueId} already exists.`);
      }
    }
  }

  let docMeta = {
    documentUrl: tender.documentUrl || "",
    documentPath: tender.documentPath || "",
    documentName: tender.documentName || "",
  };
  if (tenderDocFile) {
    if (tender.documentPath) {
      await deleteFileFromStorage(tender.documentPath).catch(() => {});
    }
    const uploaded = await uploadFileToStorage(
      tenderDocFile,
      `tenders/${nextUniqueId}/tender_doc`
    );
    docMeta = {
      documentUrl: uploaded.url,
      documentPath: uploaded.path,
      documentName: uploaded.name,
    };
  }

  let runDocMeta = {
    runDocumentUrl: tender.runDocumentUrl || "",
    runDocumentPath: tender.runDocumentPath || "",
    runDocumentName: tender.runDocumentName || "",
  };
  if (runDocFile) {
    if (tender.runDocumentPath) {
      await deleteFileFromStorage(tender.runDocumentPath).catch(() => {});
    }
    const uploaded = await uploadFileToStorage(
      runDocFile,
      `tenders/${nextUniqueId}/run_doc`
    );
    runDocMeta = {
      runDocumentUrl: uploaded.url,
      runDocumentPath: uploaded.path,
      runDocumentName: uploaded.name,
    };
  }

  const effectiveStartDate = String(data.tenderStartDate ?? tender.tenderStartDate ?? "").trim();
  const effectiveEndDate = String(data.tenderEndDate ?? tender.tenderEndDate ?? "").trim();
  const parsedHoldDays =
    data.holdDays !== null &&
    data.holdDays !== undefined &&
    data.holdDays !== "" &&
    Number(data.holdDays) > 0
      ? Math.floor(Number(data.holdDays))
      : null;
  const computedHoldEndDate =
    parsedHoldDays && effectiveEndDate
      ? addDaysISO(effectiveEndDate, -parsedHoldDays)
      : "";

  const tenderVal = Number(data.tenderValue ?? tender.tenderValue ?? 0);
  const emdVal = Number(data.emdAmount ?? tender.emdAmount ?? 0);
  const sdVal = Number(data.securityDepositAmount ?? tender.securityDepositAmount ?? 0);
  const firmPct = Number(data.tntFirmPercent ?? tender.tntFirmPercent ?? 70);
  const xyzPct = Number(data.tntXyzPercent ?? tender.tntXyzPercent ?? 30);
  const firmName = String(data.firmName ?? tender.firmName ?? "").trim();
  const nextStatus = data.status || tender.status;

  const updates = {
    uniqueId: nextUniqueId,
    tenderNumber: String(data.tenderNumber ?? tender.tenderNumber ?? "").trim(),
    firmId: data.firmId ?? tender.firmId ?? "",
    firmName,
    ...buildRecordPartnerFields(data),
    location: String(data.location ?? tender.location ?? "").trim(),
    departmentId: data.departmentId ?? tender.departmentId ?? "",
    departmentName: data.departmentName ?? tender.departmentName ?? "",
    workTypeId: data.workTypeId ?? tender.workTypeId ?? "",
    workTypeName: data.workTypeName ?? tender.workTypeName ?? "",
    tenderValue: tenderVal,
    emdAmount: emdVal,
    securityDepositAmount: sdVal,
    securityDepositMode: sdVal > 0 ? tender.securityDepositMode || "FIXED" : "",
    tenderStartDate: effectiveStartDate,
    tenderEndDate: effectiveEndDate,
    holdDays: parsedHoldDays,
    holdEndDate: computedHoldEndDate,
    tenderDate: String(data.tenderDate ?? tender.tenderDate ?? "").trim(),
    billReceiveDate: String(data.billReceiveDate ?? tender.billReceiveDate ?? "").trim(),
    resultDate: String(data.resultDate ?? tender.resultDate ?? "").trim(),
    status: nextStatus,
    tntInformation: firmName,
    tntXyz: String(data.tntXyz ?? tender.tntXyz ?? "").trim(),
    tntFirmPercent: firmPct,
    tntXyzPercent: xyzPct,
    tntFirmAmount: Number(((tenderVal * firmPct) / 100).toFixed(2)),
    tntXyzAmount: Number(((tenderVal * xyzPct) / 100).toFixed(2)),
    deptHeadName: String(data.deptHeadName ?? tender.deptHeadName ?? "").trim(),
    deptHeadMobile: String(data.deptHeadMobile ?? tender.deptHeadMobile ?? "").trim(),
    tenderHeadName: String(data.tenderHeadName ?? tender.tenderHeadName ?? "").trim(),
    tenderHeadMobile: String(data.tenderHeadMobile ?? tender.tenderHeadMobile ?? "").trim(),
    fieldWorkHeadName: String(data.fieldWorkHeadName ?? tender.fieldWorkHeadName ?? "").trim(),
    fieldWorkHeadMobile: String(data.fieldWorkHeadMobile ?? tender.fieldWorkHeadMobile ?? "").trim(),
    companySupervisorName: String(
      data.companySupervisorName ?? tender.companySupervisorName ?? ""
    ).trim(),
    companySupervisorMobile: String(
      data.companySupervisorMobile ?? tender.companySupervisorMobile ?? ""
    ).trim(),
    remarks: String(data.remarks ?? tender.remarks ?? "").trim(),
    ...docMeta,
    ...runDocMeta,
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, tender.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, tender.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await syncTenderToLinkedCollections(tender.id, updates);

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: nextUniqueId,
    tenderNumber: updates.tenderNumber,
    previousStatus: tender.status,
    newStatus: nextStatus,
    actionName: "Admin Edited Tender",
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "Admin",
    remarks: "Updated tender / run details by Admin",
  });
}

export async function deleteTender(tender, user) {
  if (!tender?.id) throw new Error("Invalid tender.");
  const isUserAdmin = user?.role === USER_ROLES.ADMIN;
  if (!isUserAdmin && tender.status !== TENDER_STATUS.TENDER_SEARCH) {
    throw new Error("Only Admin can delete a tender that has entered workflow stages.");
  }

  for (const path of [
    tender.documentPath,
    tender.runDocumentPath,
    tender.submissionReceiptPath,
  ]) {
    if (path) {
      await deleteFileFromStorage(path).catch(() => {});
    }
  }

  const linkedCollections = [
    "billingRecords",
    "emdRecords",
    "tenderRules",
    "billReportSheets",
    "notifications",
  ];

  if (!isFirebaseConfigured || !db) {
    linkedCollections.forEach((colName) => {
      readCollection(colName)
        .filter((item) => item.tenderId === tender.id)
        .forEach((item) => deleteLocalDoc(colName, item.id));
    });
    deleteLocalDoc(COLLECTION, tender.id);
  } else {
    const batch = writeBatch(db);
    for (const colName of linkedCollections) {
      const linkedSnap = await getDocs(
        query(collection(db, colName), where("tenderId", "==", tender.id))
      );
      linkedSnap.docs.forEach((d) => batch.delete(d.ref));
    }
    batch.delete(doc(db, COLLECTION, tender.id));
    await batch.commit();
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: tender.status,
    newStatus: "DELETED",
    actionName: "Tender Deleted",
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Deleted from ${tender.status}`,
  });
}

export function isTenderEndTimeReached(tender, today = getTodayISO()) {
  if (!tender?.tenderEndDate) return false;
  return tender.tenderEndDate <= today;
}

export function isTenderHoldTimeReached(tender, today = getTodayISO()) {
  if (tender?.holdEndDate) {
    return tender.holdEndDate <= today || isTenderEndTimeReached(tender, today);
  }
  return isTenderEndTimeReached(tender, today);
}

export function getEffectiveTenderStatus(tender, today = getTodayISO()) {
  if (!tender) return "";
  if (
    tender.status === TENDER_STATUS.TENDER_RECEIVE_RUN &&
    isTenderHoldTimeReached(tender, today)
  ) {
    return TENDER_STATUS.TENDER_HOLD;
  }
  return tender.status || "";
}

async function bulkTransitionTenderStage(
  tenders,
  {
    allowedFrom,
    nextStatus,
    dateField,
    remarksField,
    actionName,
    actionDate = "",
    remarks = "",
    extraUpdates = {},
    emptyError = "No eligible tenders selected.",
  },
  user
) {
  const eligible = tenders.filter((t) => allowedFrom.includes(t.status));
  if (eligible.length === 0) {
    throw new Error(emptyError);
  }
  const dateVal = actionDate || getTodayISO();
  const remarksVal = (remarks || "").trim();
  const payload = {
    status: nextStatus,
    ...(dateField ? { [dateField]: dateVal } : {}),
    ...(remarksField ? { [remarksField]: remarksVal } : {}),
    ...extraUpdates,
  };

  if (!isFirebaseConfigured || !db) {
    eligible.forEach((tender) => updateLocalDoc(COLLECTION, tender.id, payload));
  } else {
    const batch = writeBatch(db);
    eligible.forEach((tender) => {
      batch.update(doc(db, COLLECTION, tender.id), {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }

  if (extraUpdates.tenderEndDate) {
    await Promise.all(
      eligible.map((tender) =>
        syncTenderToLinkedCollections(tender.id, {
          tenderEndDate: extraUpdates.tenderEndDate,
        })
      )
    );
  }

  await Promise.all(
    eligible.map((tender) =>
      logActivity({
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId,
        tenderNumber: tender.tenderNumber,
        previousStatus: tender.status,
        newStatus: nextStatus,
        actionName,
        actionDate: dateVal,
        performedBy: user?.uid || "",
        performedByName: user?.name || user?.email || "User",
        remarks: remarksVal || actionName,
      })
    )
  );

  return eligible.length;
}

export async function moveTendersToHold(tenders, { remarks = "" } = {}, user) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [TENDER_STATUS.TENDER_RECEIVE_RUN, TENDER_STATUS.TENDER_END],
      nextStatus: TENDER_STATUS.TENDER_HOLD,
      dateField: "tenderHoldDate",
      remarksField: "tenderHoldRemarks",
      actionName: "Moved to Tender Hold",
      remarks,
      emptyError: "Select tenders to move to Tender Hold.",
    },
    user
  );
}

export async function moveTendersToFinalEnd(tenders, { remarks = "" } = {}, user) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [TENDER_STATUS.TENDER_END, TENDER_STATUS.TENDER_HOLD],
      nextStatus: TENDER_STATUS.TENDER_FINAL_END,
      dateField: "tenderFinalEndDate",
      remarksField: "tenderFinalEndRemarks",
      actionName: "Marked 100% End",
      remarks,
      emptyError: "Select tenders in Tender End to mark 100% End.",
    },
    user
  );
}

export async function moveTendersToMakeApplication(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [TENDER_STATUS.TENDER_FINAL_END],
      nextStatus: TENDER_STATUS.TENDER_MAKE_APPLICATION,
      dateField: "makeApplicationDate",
      remarksField: "makeApplicationRemarks",
      actionName: "Moved to Make Application",
      remarks,
      emptyError: "Select tenders in 100% End to move to Make Application.",
    },
    user
  );
}

export async function moveTendersToAppSent(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_FINAL_END,
        TENDER_STATUS.TENDER_MAKE_APPLICATION,
      ],
      nextStatus: TENDER_STATUS.TENDER_APP_SENT,
      dateField: "appSentDate",
      remarksField: "appSentRemarks",
      actionName: "Moved to Application Department Send",
      remarks,
      emptyError:
        "Select tenders in Make Application to send to Department.",
    },
    user
  );
}

export async function moveTendersToAmountReceived(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_MAKE_APPLICATION,
        TENDER_STATUS.TENDER_APP_SENT,
      ],
      nextStatus: TENDER_STATUS.TENDER_AMOUNT_RECEIVED,
      dateField: "amountReceivedDate",
      remarksField: "amountReceivedRemarks",
      actionName: "Marked Amount Received",
      remarks,
      emptyError:
        "Select tenders in Application Department Send to mark Amount Received.",
    },
    user
  );
}

export async function resumeTendersToRun(
  tenders,
  { tenderEndDate = "", holdDays = null, holdEndDate = undefined, remarks = "" } = {},
  user
) {
  const extraUpdates = {
    ...(tenderEndDate ? { tenderEndDate } : {}),
    ...(holdEndDate !== undefined
      ? {
          holdEndDate,
          holdDays:
            holdDays !== null && holdDays !== "" && Number(holdDays) > 0
              ? Number(holdDays)
              : null,
        }
      : {}),
  };
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_HOLD,
        TENDER_STATUS.TENDER_END,
        TENDER_STATUS.TENDER_RECEIVE_RUN,
      ],
      nextStatus: TENDER_STATUS.TENDER_RECEIVE_RUN,
      dateField: "tenderResumeDate",
      remarksField: "tenderResumeRemarks",
      actionName: "Extended / Restored to Tender Run",
      remarks,
      extraUpdates,
      emptyError: "Select tenders from Tender Hold or Tender End to restore.",
    },
    user
  );
}

export async function moveTendersToEnd(tenders, { remarks = "" } = {}, user) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [TENDER_STATUS.TENDER_RECEIVE_RUN, TENDER_STATUS.TENDER_HOLD],
      nextStatus: TENDER_STATUS.TENDER_END,
      dateField: "tenderManualEndDate",
      remarksField: "tenderEndRemarks",
      actionName: "Moved to Tender End",
      remarks,
      emptyError: "Select tenders from Tender Run or Tender Hold to move to Tender End.",
    },
    user
  );
}

export async function moveTendersToTechnicalDone(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_FILL,
        TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE,
      ],
      nextStatus: TENDER_STATUS.TENDER_TECHNICAL_DONE,
      dateField: "technicalDoneDate",
      remarksField: "technicalRemarks",
      actionName: "Moved to Technical Done",
      remarks,
      emptyError: "Select tenders in Tender Fill to move to Technical Done.",
    },
    user
  );
}

export async function moveTendersToTechnicalNotDone(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_FILL,
        TENDER_STATUS.TENDER_TECHNICAL_DONE,
      ],
      nextStatus: TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE,
      dateField: "technicalNotDoneDate",
      remarksField: "technicalRemarks",
      actionName: "Moved to Technical Not Done",
      remarks,
      emptyError:
        "Select tenders in Tender Fill or Technical Done to move to Technical Not Done.",
    },
    user
  );
}

export async function moveTendersToFinancialOpen(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_FILL,
        TENDER_STATUS.TENDER_TECHNICAL_DONE,
      ],
      nextStatus: TENDER_STATUS.TENDER_FINANCIAL_OPEN,
      dateField: "financialOpenDate",
      remarksField: "financialRemarks",
      actionName: "Moved to Financial (Open)",
      remarks,
      emptyError:
        "Select tenders in Tender Fill or Technical Done to move to Financial (Open).",
    },
    user
  );
}

export async function moveTendersToBidAward(
  tenders,
  { remarks = "" } = {},
  user
) {
  return bulkTransitionTenderStage(
    tenders,
    {
      allowedFrom: [
        TENDER_STATUS.TENDER_FILL,
        TENDER_STATUS.TENDER_TECHNICAL_DONE,
        TENDER_STATUS.TENDER_FINANCIAL_OPEN,
      ],
      nextStatus: TENDER_STATUS.TENDER_BID_AWARD,
      dateField: "resultDate",
      remarksField: "resultRemarks",
      actionName: "Moved to Tender Fight (Bid Award)",
      remarks,
      emptyError:
        "Select tenders from Tender Fill, Technical Done, or Financial (Open) to move to Tender Fight (Bid Award).",
    },
    user
  );
}

export async function bulkMoveToReady(tenders, { readyDate, remarks }, user) {
  const eligible = tenders.filter((t) => t.status === TENDER_STATUS.TENDER_SEARCH);
  if (eligible.length === 0) {
    throw new Error("Selected tenders are no longer in Tender Fight (Bid Award).");
  }

  if (!isFirebaseConfigured || !db) {
    eligible.forEach((tender) => {
      updateLocalDoc(COLLECTION, tender.id, {
        status: TENDER_STATUS.TENDER_READY,
        readyDate,
        readyRemarks: (remarks || "").trim(),
      });
    });
  } else {
    const batch = writeBatch(db);
    for (const tender of eligible) {
      batch.update(doc(db, COLLECTION, tender.id), {
        status: TENDER_STATUS.TENDER_READY,
        readyDate,
        readyRemarks: (remarks || "").trim(),
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  await Promise.all(
    eligible.map(async (tender) => {
      await logActivity({
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId,
        tenderNumber: tender.tenderNumber,
        previousStatus: TENDER_STATUS.TENDER_SEARCH,
        newStatus: TENDER_STATUS.TENDER_READY,
        actionName: "Moved to Tender Ready",
        actionDate: readyDate,
        performedBy: user?.uid || "",
        performedByName: user?.name || user?.email || "User",
        remarks: (remarks || "").trim(),
      });
      await createNotification({
        type: "TENDER_READY",
        title: "Tender Moved to Ready",
        message: `${tender.uniqueId} (${tender.tenderNumber}) moved to Tender Ready.`,
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId,
        link: "/tender-ready",
        targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
        targetUserIds: tender.assignedUserIds || [],
        firmId: tender.firmId,
        departmentId: tender.departmentId,
        createdBy: user?.uid || "",
      });
    })
  );

  return eligible.length;
}

export async function bulkMoveToFill(tenders, { fillingDate, remarks }, user) {
  const eligible = tenders.filter((t) => t.status === TENDER_STATUS.TENDER_READY);
  if (eligible.length === 0) {
    throw new Error("Selected tenders are no longer in Tender Ready.");
  }

  if (!isFirebaseConfigured || !db) {
    eligible.forEach((tender) => {
      updateLocalDoc(COLLECTION, tender.id, {
        status: TENDER_STATUS.TENDER_FILL,
        fillingDate,
        submissionRemarks: (remarks || "").trim() || tender.submissionRemarks || "",
      });
    });
  } else {
    const batch = writeBatch(db);
    for (const tender of eligible) {
      batch.update(doc(db, COLLECTION, tender.id), {
        status: TENDER_STATUS.TENDER_FILL,
        fillingDate,
        submissionRemarks: (remarks || "").trim() || tender.submissionRemarks || "",
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }

  await Promise.all(
    eligible.map(async (tender) => {
      await logActivity({
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId,
        tenderNumber: tender.tenderNumber,
        previousStatus: TENDER_STATUS.TENDER_READY,
        newStatus: TENDER_STATUS.TENDER_FILL,
        actionName: "Moved to Tender Fill",
        actionDate: fillingDate,
        performedBy: user?.uid || "",
        performedByName: user?.name || user?.email || "User",
        remarks: (remarks || "").trim(),
      });
      await createNotification({
        type: "TENDER_FILL",
        title: "Tender Moved to Fill",
        message: `${tender.uniqueId} (${tender.tenderNumber}) moved to Tender Fill.`,
        tenderId: tender.id,
        tenderUniqueId: tender.uniqueId,
        link: "/tender-fill",
        targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
        targetUserIds: tender.assignedUserIds || [],
        firmId: tender.firmId,
        departmentId: tender.departmentId,
        createdBy: user?.uid || "",
      });
    })
  );

  return eligible.length;
}

export async function updateTenderFillDetails(
  tender,
  { fillingDate, submissionDate, filledBy, submissionRemarks },
  receiptFile,
  supportingFiles,
  user
) {
  if (!tender?.id) throw new Error("Invalid tender.");

  let receiptMeta = {
    submissionReceiptUrl: tender.submissionReceiptUrl || "",
    submissionReceiptPath: tender.submissionReceiptPath || "",
    submissionReceiptName: tender.submissionReceiptName || "",
  };

  if (receiptFile) {
    if (tender.submissionReceiptPath) {
      await deleteFileFromStorage(tender.submissionReceiptPath);
    }
    const uploaded = await uploadFileToStorage(receiptFile, `tenders/${tender.uniqueId}/submission_receipt`);
    receiptMeta = {
      submissionReceiptUrl: uploaded.url,
      submissionReceiptPath: uploaded.path,
      submissionReceiptName: uploaded.name,
    };
  }

  const uploadedSupport = [];
  if (supportingFiles && supportingFiles.length > 0) {
    for (const f of supportingFiles) {
      const up = await uploadFileToStorage(f, `tenders/${tender.uniqueId}/supporting_docs`);
      uploadedSupport.push(up);
    }
  }

  const updatePayload = {
    fillingDate: fillingDate || "",
    submissionDate: submissionDate || "",
    filledBy: (filledBy || "").trim(),
    submissionRemarks: (submissionRemarks || "").trim(),
    ...receiptMeta,
  };

  if (!isFirebaseConfigured || !db) {
    if (uploadedSupport.length > 0) {
      updatePayload.supportingDocs = [...(tender.supportingDocs || []), ...uploadedSupport];
    }
    updateLocalDoc(COLLECTION, tender.id, updatePayload);
  } else {
    if (uploadedSupport.length > 0) {
      updatePayload.supportingDocs = arrayUnion(...uploadedSupport);
    }
    await updateDoc(doc(db, COLLECTION, tender.id), {
      ...updatePayload,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: tender.status,
    newStatus: tender.status,
    actionName: "Submission Details Updated",
    actionDate: submissionDate || fillingDate || new Date().toISOString().slice(0, 10),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (submissionRemarks || "").trim() || `Filled by ${filledBy || "User"}`,
  });
}

export function getSplitUniqueIds(baseUniqueId, count = 1) {
  const n = Math.max(1, Math.min(26, Math.floor(Number(count) || 1)));
  if (n <= 1) return [baseUniqueId];
  return Array.from({ length: n }, (_, idx) => {
    const letter = String.fromCharCode(65 + idx);
    return `${baseUniqueId}${letter}`;
  });
}

export async function markTenderReceiveRun(
  tender,
  {
    resultDate,
    tenderDate = "",
    billReceiveDate = "",
    tenderStartDate,
    tenderEndDate,
    holdDays = null,
    holdEndDate = "",
    noOfBills = 1,
    remarks,
    tntInformation,
    tntXyz,
    tntFirmPercent,
    tntXyzPercent,
    tntFirmAmount,
    tntXyzAmount,
    securityDepositMode,
    securityDepositPercent,
    securityDepositAmount,
    securityDepositRemarks,
    deptHeadName,
    deptHeadMobile,
    tenderHeadName,
    tenderHeadMobile,
    fieldWorkHeadName,
    fieldWorkHeadMobile,
    companySupervisorName,
    companySupervisorMobile,
    runDocumentFile = null,
  },
  user
) {
  if (!tender?.id) throw new Error("Invalid tender.");

  const billCount = Math.max(1, Math.min(26, Math.floor(Number(noOfBills) || 1)));
  const baseUniqueId = tender.baseUniqueId || tender.uniqueId;
  const splitUniqueIds = getSplitUniqueIds(baseUniqueId, billCount);

  let runDocMeta = {};
  if (runDocumentFile) {
    const uploaded = await uploadFileToStorage(
      runDocumentFile,
      `tenders/${baseUniqueId}/run_doc`
    );
    runDocMeta = {
      runDocumentUrl: uploaded.url,
      runDocumentPath: uploaded.path,
      runDocumentName: uploaded.name,
      ...(tender.documentUrl
        ? {}
        : {
            documentUrl: uploaded.url,
            documentPath: uploaded.path,
            documentName: uploaded.name,
          }),
    };
  }

  const effectiveStartDate = tenderStartDate || tender.tenderStartDate || "";
  const effectiveEndDate = tenderEndDate || tender.tenderEndDate || "";
  const parsedHoldDays =
    holdDays !== null && holdDays !== "" && Number(holdDays) > 0
      ? Math.floor(Number(holdDays))
      : null;
  const computedHoldEndDate =
    holdEndDate ||
    (parsedHoldDays && effectiveEndDate
      ? addDaysISO(effectiveEndDate, -parsedHoldDays)
      : "");

  const dateUpdates = {
    tenderDate: String(tenderDate ?? tender.tenderDate ?? "").trim(),
    billReceiveDate: String(billReceiveDate ?? tender.billReceiveDate ?? "").trim(),
    tenderStartDate: effectiveStartDate,
    tenderEndDate: effectiveEndDate,
    holdDays: parsedHoldDays,
    holdEndDate: computedHoldEndDate,
    tntInformation: (tntInformation ?? tender.tntInformation ?? tender.firmName ?? "").trim(),
    tntXyz: (tntXyz ?? tender.tntXyz ?? "").trim(),
    tntFirmPercent: Number(tntFirmPercent ?? tender.tntFirmPercent ?? 70),
    tntXyzPercent: Number(tntXyzPercent ?? tender.tntXyzPercent ?? 30),
    tntFirmAmount: Number(
      tntFirmAmount ??
        tender.tntFirmAmount ??
        ((Number(tender.tenderValue || 0) *
          Number(tntFirmPercent ?? tender.tntFirmPercent ?? 70)) /
          100)
    ),
    tntXyzAmount: Number(
      tntXyzAmount ??
        tender.tntXyzAmount ??
        ((Number(tender.tenderValue || 0) *
          Number(tntXyzPercent ?? tender.tntXyzPercent ?? 30)) /
          100)
    ),
    securityDepositMode: (
      securityDepositMode ??
      tender.securityDepositMode ??
      ""
    ).trim(),
    securityDepositPercent: Number(
      securityDepositPercent ?? tender.securityDepositPercent ?? 0
    ),
    securityDepositAmount: Number(
      securityDepositAmount ?? tender.securityDepositAmount ?? 0
    ),
    securityDepositRemarks: (
      securityDepositRemarks ??
      tender.securityDepositRemarks ??
      ""
    ).trim(),
    deptHeadName: (deptHeadName ?? tender.deptHeadName ?? "").trim(),
    deptHeadMobile: (deptHeadMobile ?? tender.deptHeadMobile ?? "").trim(),
    tenderHeadName: (tenderHeadName ?? tender.tenderHeadName ?? "").trim(),
    tenderHeadMobile: (tenderHeadMobile ?? tender.tenderHeadMobile ?? "").trim(),
    fieldWorkHeadName: (fieldWorkHeadName ?? tender.fieldWorkHeadName ?? "").trim(),
    fieldWorkHeadMobile: (fieldWorkHeadMobile ?? tender.fieldWorkHeadMobile ?? "").trim(),
    companySupervisorName: (companySupervisorName ?? tender.companySupervisorName ?? "").trim(),
    companySupervisorMobile: (companySupervisorMobile ?? tender.companySupervisorMobile ?? "").trim(),
  };

  const commonRunFields = {
    status: TENDER_STATUS.TENDER_RECEIVE_RUN,
    resultDate,
    ...dateUpdates,
    ...runDocMeta,
    resultRemarks: (remarks || "").trim(),
  };

  const childSplitZeroAmounts = {
    tenderValue: 0,
    emdAmount: 0,
    tntFirmAmount: 0,
    tntXyzAmount: 0,
    securityDepositAmount: 0,
  };

  const allowedWinFrom = [
    TENDER_STATUS.TENDER_FILL,
    TENDER_STATUS.TENDER_TECHNICAL_DONE,
    TENDER_STATUS.TENDER_FINANCIAL_OPEN,
    TENDER_STATUS.TENDER_BID_AWARD,
  ];
  if (!isFirebaseConfigured || !db) {
    const current = getLocalDoc(COLLECTION, tender.id);
    if (!current || !allowedWinFrom.includes(current.status)) {
      throw new Error(
        "Tender result has already been recorded or tender is not in Tender Fill / Technical / Financial stage."
      );
    }
    const firstSplitMeta =
      billCount > 1
        ? {
            uniqueId: splitUniqueIds[0],
            baseUniqueId,
            billSplitIndex: 1,
            billSplitTotal: billCount,
          }
        : {};
    updateLocalDoc(COLLECTION, tender.id, {
      ...commonRunFields,
      ...firstSplitMeta,
    });
    if (billCount > 1) {
      const cloneSource = { ...current };
      delete cloneSource.id;
      for (let i = 1; i < splitUniqueIds.length; i++) {
        insertLocalDoc(COLLECTION, {
          ...cloneSource,
          ...commonRunFields,
          ...childSplitZeroAmounts,
          uniqueId: splitUniqueIds[i],
          baseUniqueId,
          parentTenderId: tender.id,
          billSplitIndex: i + 1,
          billSplitTotal: billCount,
          billingCount: 0,
          lastBillingMonth: "",
        });
      }
    }
  } else {
    await runTransaction(db, async (transaction) => {
      const tRef = doc(db, COLLECTION, tender.id);
      const snap = await transaction.get(tRef);
      if (!snap.exists()) throw new Error("Tender not found.");
      const sourceData = snap.data();
      if (!allowedWinFrom.includes(sourceData.status)) {
        throw new Error(
          "Tender result has already been recorded or tender is not in Tender Fill / Technical / Financial stage."
        );
      }
      const firstSplitMeta =
        billCount > 1
          ? {
              uniqueId: splitUniqueIds[0],
              baseUniqueId,
              billSplitIndex: 1,
              billSplitTotal: billCount,
            }
          : {};
      transaction.update(tRef, {
        ...commonRunFields,
        ...firstSplitMeta,
        updatedAt: serverTimestamp(),
      });
      if (billCount > 1) {
        for (let i = 1; i < splitUniqueIds.length; i++) {
          const childRef = doc(collection(db, COLLECTION));
          transaction.set(childRef, {
            ...sourceData,
            ...commonRunFields,
            ...childSplitZeroAmounts,
            uniqueId: splitUniqueIds[i],
            baseUniqueId,
            parentTenderId: tender.id,
            billSplitIndex: i + 1,
            billSplitTotal: billCount,
            billingCount: 0,
            lastBillingMonth: "",
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      }
    });
  }

  const createdSummary = splitUniqueIds.join(", ");

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: splitUniqueIds[0],
    tenderNumber: tender.tenderNumber,
    previousStatus: TENDER_STATUS.TENDER_FILL,
    newStatus: TENDER_STATUS.TENDER_RECEIVE_RUN,
    actionName:
      billCount > 1
        ? `Tender Result: Tender Run (${billCount} Bills: ${createdSummary})`
        : "Tender Result: Tender Run",
    actionDate: resultDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (remarks || "").trim(),
  });

  await createNotification({
    type: "TENDER_RESULT_WIN",
    title: "Tender Awarded / Running",
    message:
      billCount > 1
        ? `${createdSummary} (${tender.tenderNumber}) created in Tender Run.`
        : `${tender.uniqueId} (${tender.tenderNumber}) marked as Tender Run.`,
    tenderId: tender.id,
    tenderUniqueId: splitUniqueIds[0],
    link: "/tender-receive",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: tender.assignedUserIds || [],
    firmId: tender.firmId,
    departmentId: tender.departmentId,
    createdBy: user?.uid || "",
  });
}

export async function markTenderNotReceive(tender, { resultDate, remarks }, user) {
  if (!tender?.id) throw new Error("Invalid tender.");

  const emdPayload = {
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    firmId: tender.firmId,
    firmName: tender.firmName,
    ...buildRecordPartnerFields(tender),
    departmentId: tender.departmentId,
    departmentName: tender.departmentName,
    tenderStatus: TENDER_STATUS.TENDER_NOT_RECEIVE,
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

  const allowedLostFrom = [
    TENDER_STATUS.TENDER_FILL,
    TENDER_STATUS.TENDER_TECHNICAL_DONE,
    TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE,
    TENDER_STATUS.TENDER_FINANCIAL_OPEN,
    TENDER_STATUS.TENDER_BID_AWARD,
  ];
  if (!isFirebaseConfigured || !db) {
    const current = getLocalDoc(COLLECTION, tender.id);
    if (!current || !allowedLostFrom.includes(current.status)) {
      throw new Error(
        "Tender result has already been recorded or tender is not in Tender Fill / Technical / Financial stage."
      );
    }
    updateLocalDoc(COLLECTION, tender.id, {
      status: TENDER_STATUS.TENDER_NOT_RECEIVE,
      resultDate,
      resultRemarks: (remarks || "").trim(),
    });
    const hasEmd = readCollection("emdRecords").some((e) => e.tenderId === tender.id);
    if (!hasEmd) {
      insertLocalDoc("emdRecords", emdPayload);
    }
  } else {
    const existingEmdQ = query(collection(db, "emdRecords"), where("tenderId", "==", tender.id));
    const existingEmdSnap = await getDocs(existingEmdQ);

    await runTransaction(db, async (transaction) => {
      const tRef = doc(db, COLLECTION, tender.id);
      const snap = await transaction.get(tRef);
      if (!snap.exists()) throw new Error("Tender not found.");
      const currentStatus = snap.data().status;
      if (!allowedLostFrom.includes(currentStatus)) {
        throw new Error(
          "Tender result has already been recorded or tender is not in Tender Fill / Technical / Financial stage."
        );
      }

      transaction.update(tRef, {
        status: TENDER_STATUS.TENDER_NOT_RECEIVE,
        resultDate,
        resultRemarks: (remarks || "").trim(),
        updatedAt: serverTimestamp(),
      });

      if (existingEmdSnap.empty) {
        const emdRef = doc(collection(db, "emdRecords"));
        transaction.set(emdRef, {
          ...emdPayload,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    });
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: TENDER_STATUS.TENDER_FILL,
    newStatus: TENDER_STATUS.TENDER_NOT_RECEIVE,
    actionName: "Tender Result: Fight (Not Award) (EMD Tracking Created)",
    actionDate: resultDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (remarks || "").trim(),
  });

  await createNotification({
    type: "TENDER_RESULT_LOST",
    title: "Tender Not Awarded",
    message: `${tender.uniqueId} (${tender.tenderNumber}) marked as Tender Fight (Not Award). EMD refund tracking created.`,
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    link: "/tender-not-receive",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: tender.assignedUserIds || [],
    firmId: tender.firmId,
    departmentId: tender.departmentId,
    createdBy: user?.uid || "",
  });
}
