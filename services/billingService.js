import {
  collection,
  doc,
  getDocs,
  query,
  where,
  orderBy,
  onSnapshot,
  updateDoc,
  writeBatch,
  increment,
  serverTimestamp,
  arrayUnion,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  BILL_STATUS,
  OVERDUE_TIME_STAGE,
  OVERDUE_TIME_STAGE_LABELS,
  USER_ROLES,
} from "@/constants/tenderConstants";
import { formatMonthLabel, getTodayISO } from "@/utils/formatters";
import { parseBillDateSpec } from "@/utils/billDateUtils";
import { uploadFileToStorage } from "@/services/storageService";
import { logActivity } from "@/services/activityService";
import { createNotification } from "@/services/notificationService";
import { buildRecordPartnerFields } from "@/services/partnerService";
import {
  getLocalDoc,
  insertLocalDoc,
  readCollection,
  subscribeLocalCollection,
  updateLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "billingRecords";

/**
 * Determines whether a billing record should currently be treated as overdue.
 * Bills explicitly sent from Tender Run after the tender end date (skipAutoOverdue /
 * workOrderDate > endDate) or already resolved from overdue stay in regular billing tabs.
 */
export function isBillRecordOverdue(bill, fallbackEndDate = "", today = getTodayISO()) {
  if (!bill) return false;
  if (bill.status === BILL_STATUS.BILL_OVERDUE) return true;
  if (
    bill.status === BILL_STATUS.BILL_RECEIVED ||
    bill.resolvedFromOverdue ||
    bill.skipAutoOverdue
  ) {
    return false;
  }
  const endDate = fallbackEndDate || bill.tenderEndDate || "";
  if (!endDate || endDate >= today) return false;
  const createdAfterEndDate =
    bill.workOrderDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(bill.workOrderDate) &&
    bill.workOrderDate > endDate;
  return !createdAfterEndDate;
}

export function subscribeToBillingRecords(callback) {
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
      console.warn("Billing listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function getAllBillingRecords() {
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION);
  }
  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function getBillingRecordsForTender(tenderId) {
  if (!tenderId) return [];
  if (!isFirebaseConfigured || !db) {
    return readCollection(COLLECTION).filter((b) => b.tenderId === tenderId);
  }
  const q = query(collection(db, COLLECTION), where("tenderId", "==", tenderId));
  const snap = await getDocs(q);
  return snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

export async function moveTenderToBilling(
  tender,
  { billingMonth, workOrderNumber, workOrderDate, remarks, skipAutoOverdue = false },
  user
) {
  if (!tender?.id) throw new Error("Invalid tender.");

  const cleanBillDate = String(tender.tenderDate || "").trim();
  if (!cleanBillDate || !parseBillDateSpec(cleanBillDate)) {
    throw new Error(
      `Tender ${tender.uniqueId || tender.tenderNumber || ""} me valid Bill Send (jaise 25-7 ya 25-30) hona mandatory hai. Bina Bill Send ke 26 Report me nahi bhej sakte.`
    );
  }

  const normalizedMonth = String(billingMonth || "").trim();
  if (!normalizedMonth) throw new Error("Please select billing month and year.");
  const monthLabel = formatMonthLabel(normalizedMonth);

  let existingForTender = [];
  if (!isFirebaseConfigured || !db) {
    existingForTender = readCollection(COLLECTION).filter(
      (b) => b.tenderId === tender.id
    );
  } else {
    const dupQ = query(
      collection(db, COLLECTION),
      where("tenderId", "==", tender.id)
    );
    const dupSnap = await getDocs(dupQ);
    existingForTender = dupSnap.docs.map((d) => ({ id: d.id, ...d.data() }));
  }

  const alreadySent = existingForTender.some(
    (b) => b.billingMonth === normalizedMonth
  );
  if (alreadySent) {
    throw new Error(
      `Tender ${tender.uniqueId || tender.tenderNumber} ko ${monthLabel} me pehle hi bhej diya gaya hai.`
    );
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
    workTypeId: tender.workTypeId || "",
    workTypeName: tender.workTypeName || "",
    location: tender.location || "",
    tenderValue: Number(tender.tenderValue || 0),
    tenderDate: tender.tenderDate || "",
    billReceiveDate: tender.billReceiveDate || "10-15",
    tenderStartDate: tender.tenderStartDate || "",
    tenderEndDate: tender.tenderEndDate || "",
    billingMonth,
    billingMonthLabel: monthLabel,
    workOrderNumber: (workOrderNumber || "").trim(),
    workOrderDate: workOrderDate || "",
    moveRemarks: (remarks || "").trim(),
    skipAutoOverdue: Boolean(skipAutoOverdue),
    status: BILL_STATUS.BILL_PENDING,
    holdDate: "",
    holdReason: "",
    resumeRemarks: "",
    billNumber: "",
    billAmount: 0,
    departmentSendDate: "",
    billDocUrl: "",
    billDocPath: "",
    billDocName: "",
    billSendRemarks: "",
    receivedAmount: 0,
    tdsAmount: 0,
    gstDeductionAmount: 0,
    differenceAmount: 0,
    remainingAmount: 0,
    lastReceivedDate: "",
    paymentRefNumber: "",
    paymentReceipts: [],
    assignedUserIds: tender.assignedUserIds || [],
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
  };

  let createdId = "";
  if (!isFirebaseConfigured || !db) {
    const created = insertLocalDoc(COLLECTION, payload);
    createdId = created.id;
    const tDoc = getLocalDoc("tenders", tender.id);
    updateLocalDoc("tenders", tender.id, {
      billingCount: Number(tDoc?.billingCount || 0) + 1,
      lastBillingMonth: billingMonth,
    });
  } else {
    const billRef = doc(collection(db, COLLECTION));
    const tenderRef = doc(db, "tenders", tender.id);
    const batch = writeBatch(db);
    batch.set(billRef, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(tenderRef, {
      billingCount: increment(1),
      lastBillingMonth: billingMonth,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    createdId = billRef.id;
  }

  await logActivity({
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    tenderNumber: tender.tenderNumber,
    previousStatus: tender.status,
    newStatus: BILL_STATUS.BILL_PENDING,
    actionName: `Moved to Billing (${monthLabel})`,
    actionDate: workOrderDate || new Date().toISOString().slice(0, 10),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `WO: ${workOrderNumber || "-"}${remarks ? ` — ${remarks}` : ""}`,
    entityType: "BILL",
    entityId: createdId,
  });

  return createdId;
}

async function transitionBillStage(
  bill,
  { nextStatus, dateField, remarksField, actionDate, actionLabel, remarks, extraUpdates = {} },
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const finalDate = actionDate || getTodayISO();
  const cleanRemarks = (remarks || "").trim();
  const updates = {
    previousActiveStatus: bill.status,
    status: nextStatus,
    [dateField]: finalDate,
    [remarksField]: cleanRemarks,
    ...extraUpdates,
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: nextStatus,
    actionName: actionLabel,
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: cleanRemarks,
    entityType: "BILL",
    entityId: bill.id,
  });
}

export async function moveBillToCurrent(
  bill,
  { currentDate = "", remarks = "" } = {},
  user
) {
  await transitionBillStage(
    bill,
    {
      nextStatus: BILL_STATUS.BILL_CURRENT,
      dateField: "currentBillDate",
      remarksField: "currentBillRemarks",
      actionDate: currentDate,
      actionLabel: `Moved to Make Current Bill (${bill.billingMonthLabel})`,
      remarks,
    },
    user
  );
}

export function isTenderInLabourRecord(tender) {
  return Boolean(tender?.sentToLabourRecord);
}

export async function moveBillToNotReady(
  bill,
  { notReadyDate = "", remarks = "" } = {},
  user
) {
  await transitionBillStage(
    bill,
    {
      nextStatus: BILL_STATUS.BILL_NOT_READY,
      dateField: "notReadyDate",
      remarksField: "notReadyRemarks",
      actionDate: notReadyDate,
      actionLabel: `Sent to Current Bill & Labour Record (${bill.billingMonthLabel})`,
      remarks,
    },
    user
  );

  if (bill?.tenderId) {
    try {
      if (!isFirebaseConfigured || !db) {
        updateLocalDoc("tenders", bill.tenderId, {
          sentToLabourRecord: true,
        });
      } else {
        await updateDoc(doc(db, "tenders", bill.tenderId), {
          sentToLabourRecord: true,
          sentToLabourRecordAt: serverTimestamp(),
        });
      }
    } catch (err) {
      console.warn("Labour record tender flag sync warning:", err?.message || err);
    }
  }
}

export async function moveBillToProcess(
  bill,
  { processDate = "", remarks = "" } = {},
  user
) {
  await transitionBillStage(
    bill,
    {
      nextStatus: BILL_STATUS.BILL_PROCESS,
      dateField: "processDate",
      remarksField: "processRemarks",
      actionDate: processDate,
      actionLabel: `Moved to Bill Process (${bill.billingMonthLabel})`,
      remarks,
    },
    user
  );
}

export async function moveBillToStageBack(
  bill,
  nextStatus,
  stageLabel,
  user
) {
  await transitionBillStage(
    bill,
    {
      nextStatus,
      dateField: "movedBackDate",
      remarksField: "movedBackRemarks",
      actionDate: getTodayISO(),
      actionLabel: `Moved back to ${stageLabel} (${bill.billingMonthLabel})`,
      remarks: `Moved back from ${bill.status} to ${stageLabel}`,
    },
    user
  );
}

export async function sendBillToSupervisor(
  bill,
  { billNumber = "", billDate = "", supervisorDate = "", remarks = "" } = {},
  user
) {
  const cleanBillNo = String(billNumber || bill.billNumber || "").trim();
  const cleanBillDate = String(billDate || supervisorDate || "").trim();
  if (!cleanBillNo || !cleanBillDate) {
    throw new Error("Bill Number and Bill Date are required to send to Supervisor.");
  }
  await transitionBillStage(
    bill,
    {
      nextStatus: BILL_STATUS.BILL_SUPERVISOR,
      dateField: "supervisorSendDate",
      remarksField: "supervisorSendRemarks",
      actionDate: cleanBillDate,
      actionLabel: `Sent to Supervisor (${bill.billingMonthLabel})`,
      remarks: remarks || `Bill No: ${cleanBillNo}, Bill Date: ${cleanBillDate}`,
      extraUpdates: {
        billNumber: cleanBillNo,
        supervisorBillDate: cleanBillDate,
        departmentSendDate: cleanBillDate,
      },
    },
    user
  );
}

export async function holdBillRecord(
  bill,
  { holdDate, holdReason, resolvedFromOverdue = false },
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const updates = {
    previousActiveStatus: bill.status,
    status: BILL_STATUS.BILL_HOLD,
    holdDate,
    holdReason: (holdReason || "").trim(),
    ...(resolvedFromOverdue ? { resolvedFromOverdue: true } : {}),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: BILL_STATUS.BILL_HOLD,
    actionName: `Bill Put on Hold (${bill.billingMonthLabel})`,
    actionDate: holdDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (holdReason || "").trim(),
    entityType: "BILL",
    entityId: bill.id,
  });
}

export async function resumeBillRecord(bill, { resumeRemarks }, user) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const targetStatus = bill.billNumber ? BILL_STATUS.BILL_SENT : BILL_STATUS.BILL_NOT_READY;

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, {
      status: targetStatus,
      resumeRemarks: (resumeRemarks || "").trim(),
      resumedAt: new Date().toISOString(),
    });
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      status: targetStatus,
      resumeRemarks: (resumeRemarks || "").trim(),
      resumedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: BILL_STATUS.BILL_HOLD,
    newStatus: targetStatus,
    actionName: `Bill Resumed from Hold (${bill.billingMonthLabel})`,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (resumeRemarks || "").trim() || "Resumed billing workflow",
    entityType: "BILL",
    entityId: bill.id,
  });
}

async function applyBillDocUpdate(billId, updates) {
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, billId, updates);
    return;
  }
  await updateDoc(doc(db, COLLECTION, billId), {
    ...updates,
    updatedAt: serverTimestamp(),
  });
}

async function updateBillInlineAmount(bill, field, amount, label, user) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const parsed = Number(amount || 0);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new Error(`${label} cannot be negative.`);
  }
  const nextBillAmount =
    field === "billAmount" ? parsed : Number(bill.billAmount || 0);
  const nextReceived =
    field === "receivedAmount" ? parsed : Number(bill.receivedAmount || 0);
  const tds = Number(bill.tdsAmount || 0);
  const gst = Number(bill.gstDeductionAmount || 0);
  const diff = Number(bill.differenceAmount || 0);
  const remaining = nextBillAmount - (nextReceived + tds + gst + diff);

  await applyBillDocUpdate(bill.id, {
    [field]: parsed,
    remainingAmount: remaining,
  });

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: bill.status,
    actionName: `${label} Updated (${bill.billingMonthLabel})`,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Manual ${label}: ${parsed}`,
    entityType: "BILL",
    entityId: bill.id,
  });
}

export function updateBillAmount(bill, amount, user) {
  return updateBillInlineAmount(bill, "billAmount", amount, "Bill Amount", user);
}

export function updateBillReceivedAmount(bill, amount, user) {
  return updateBillInlineAmount(
    bill,
    "receivedAmount",
    amount,
    "Received Amount",
    user
  );
}

export async function updateBillReceiveDetails(
  bill,
  {
    departmentSendDate,
    billNumber,
    billAmount,
    lastReceivedDate,
    receivedAmount,
    tdsAmount,
    gstDeductionAmount,
    differenceAmount,
  },
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const amtNum = Number(billAmount || 0);
  const recvNum = Number(receivedAmount || 0);
  const tdsNum = Number(tdsAmount || 0);
  const gstNum = Number(gstDeductionAmount || 0);
  const diffNum = Number(differenceAmount || 0);
  if ([amtNum, recvNum, tdsNum, gstNum, diffNum].some((n) => !Number.isFinite(n) || n < 0)) {
    throw new Error("Amounts cannot be negative.");
  }
  const totalBalance = amtNum - (recvNum + tdsNum + gstNum + diffNum);
  const cleanDeptDate = (departmentSendDate || "").trim();
  const updates = {
    departmentSendDate: cleanDeptDate,
    supervisorBillDate: cleanDeptDate,
    billNumber: (billNumber || "").trim(),
    billAmount: amtNum,
    lastReceivedDate: (lastReceivedDate || "").trim(),
    receivedAmount: recvNum,
    tdsAmount: tdsNum,
    gstDeductionAmount: gstNum,
    differenceAmount: diffNum,
    remainingAmount: totalBalance,
  };

  await applyBillDocUpdate(bill.id, updates);

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: bill.status,
    actionName: `Bill Receive Updated (${bill.billingMonthLabel})`,
    actionDate: updates.lastReceivedDate || new Date().toISOString().slice(0, 10),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Amt: ${amtNum}, R.Cheque: ${recvNum}, TDS: ${tdsNum}, GST: ${gstNum}, Diff: ${diffNum}, Total Bal: ${totalBalance}`,
    entityType: "BILL",
    entityId: bill.id,
  });
}

export async function sendBillToDepartment(
  bill,
  { billNumber, billAmount, departmentSendDate, remarks, resolvedFromOverdue = false },
  billFile,
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const amountNum = Number(billAmount ?? bill.billAmount ?? 0);
  if (amountNum < 0) throw new Error("Bill amount cannot be negative.");
  const finalBillNumber = (
    billNumber ||
    bill.billNumber ||
    bill.tenderNumber ||
    bill.tenderUniqueId ||
    ""
  ).trim();
  const finalSendDate = departmentSendDate || new Date().toISOString().slice(0, 10);

  let docMeta = {
    billDocUrl: bill.billDocUrl || "",
    billDocPath: bill.billDocPath || "",
    billDocName: bill.billDocName || "",
  };

  if (billFile) {
    const uploaded = await uploadFileToStorage(billFile, `bills/${bill.tenderUniqueId}/${bill.id}`);
    docMeta = {
      billDocUrl: uploaded.url,
      billDocPath: uploaded.path,
      billDocName: uploaded.name,
    };
  }

  const receivedSoFar = Number(bill.receivedAmount || 0);
  const remaining = Math.max(0, amountNum - receivedSoFar);
  const updates = {
    status: BILL_STATUS.BILL_SENT,
    billNumber: finalBillNumber,
    billAmount: amountNum,
    remainingAmount: remaining,
    departmentSendDate: finalSendDate,
    billSendRemarks: (remarks || "").trim(),
    ...(resolvedFromOverdue ? { resolvedFromOverdue: true } : {}),
    ...docMeta,
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: BILL_STATUS.BILL_SENT,
    actionName: `Bill Sent to Department (${finalBillNumber})`,
    actionDate: finalSendDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Amount: ${amountNum}${remarks ? ` — ${remarks}` : ""}`,
    entityType: "BILL",
    entityId: bill.id,
  });

  await createNotification({
    type: "BILL_SENT",
    title: "Bill Sent to Department",
    message: `Bill ${finalBillNumber} for ${bill.tenderUniqueId} (${bill.billingMonthLabel}) sent to ${bill.departmentName}.`,
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    link: "/bills",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: bill.assignedUserIds || [],
    firmId: bill.firmId,
    departmentId: bill.departmentId,
    createdBy: user?.uid || "",
  });
}

export async function recordBillPayment(
  bill,
  {
    receivedDate,
    receivedAmount,
    tdsAmount = 0,
    gstDeductionAmount = 0,
    differenceAmount = 0,
    paymentRefNumber,
    remarks,
  },
  receiptFile,
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const payNum = Number(
    receivedAmount ?? bill.remainingAmount ?? bill.billAmount ?? bill.tenderValue ?? 0
  );
  if (payNum < 0) throw new Error("Received amount cannot be negative.");
  const finalDate = receivedDate || new Date().toISOString().slice(0, 10);
  const finalRef = (paymentRefNumber || "").trim() || "Direct Receive";

  const billAmt = Number(bill.billAmount || 0);
  const prevReceived = Number(bill.receivedAmount || 0);
  const newReceived = prevReceived + payNum;
  if (billAmt > 0 && newReceived > billAmt) {
    throw new Error(`Received total (${newReceived}) exceeds bill amount (${billAmt}).`);
  }

  const tdsNum = Number(tdsAmount ?? bill.tdsAmount ?? 0);
  const gstNum = Number(gstDeductionAmount ?? bill.gstDeductionAmount ?? 0);
  const diffNum = Number(differenceAmount ?? bill.differenceAmount ?? 0);

  let receiptMeta = { receiptUrl: "", receiptPath: "", receiptName: "" };
  if (receiptFile) {
    const uploaded = await uploadFileToStorage(receiptFile, `bills/${bill.tenderUniqueId}/${bill.id}/receipts`);
    receiptMeta = {
      receiptUrl: uploaded.url,
      receiptPath: uploaded.path,
      receiptName: uploaded.name,
    };
  }

  const remaining = billAmt - (newReceived + tdsNum + gstNum + diffNum);
  const paymentEntry = {
    date: finalDate,
    amount: payNum,
    refNumber: finalRef,
    remarks: (remarks || "").trim(),
    ...receiptMeta,
    recordedBy: user?.uid || "",
    recordedByName: user?.name || user?.email || "User",
    recordedAt: new Date().toISOString(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, {
      status: BILL_STATUS.BILL_RECEIVED,
      receivedAmount: newReceived,
      tdsAmount: tdsNum,
      gstDeductionAmount: gstNum,
      differenceAmount: diffNum,
      remainingAmount: remaining,
      lastReceivedDate: finalDate,
      paymentRefNumber: finalRef,
      paymentReceipts: [...(bill.paymentReceipts || []), paymentEntry],
    });
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      status: BILL_STATUS.BILL_RECEIVED,
      receivedAmount: newReceived,
      tdsAmount: tdsNum,
      gstDeductionAmount: gstNum,
      differenceAmount: diffNum,
      remainingAmount: remaining,
      lastReceivedDate: finalDate,
      paymentRefNumber: finalRef,
      paymentReceipts: arrayUnion(paymentEntry),
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: BILL_STATUS.BILL_RECEIVED,
    actionName: remaining > 0 ? "Partial Bill Payment Received" : "Full Bill Payment Received",
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Received: ${payNum}, Ref: ${finalRef}${remarks ? ` — ${remarks}` : ""}`,
    entityType: "BILL",
    entityId: bill.id,
  });

  await createNotification({
    type: "BILL_RECEIVED",
    title: "Bill Payment Received",
    message: `Payment of ₹${payNum.toLocaleString("en-IN")} received for ${bill.tenderUniqueId} (${bill.billNumber || bill.billingMonthLabel}).`,
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    link: "/bills",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
    targetUserIds: bill.assignedUserIds || [],
    firmId: bill.firmId,
    departmentId: bill.departmentId,
    createdBy: user?.uid || "",
  });
}

export async function moveBillToOverdue(
  bill,
  { overdueDate, remarks } = {},
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const finalDate = overdueDate || new Date().toISOString().slice(0, 10);
  const updates = {
    previousActiveStatus: bill.status,
    status: BILL_STATUS.BILL_OVERDUE,
    overdueMarkedDate: finalDate,
    overdueRemarks: (remarks || "").trim(),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, bill.id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, bill.id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: BILL_STATUS.BILL_OVERDUE,
    actionName: "Moved to Over Due Time Tender",
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: (remarks || "").trim() || "Tender end date exceeded",
    entityType: "BILL",
    entityId: bill.id,
  });
}

async function updateBillStageAssignment(
  bill,
  {
    fieldPrefix,
    stageKey,
    allowedStages,
    pendingActionLabel,
    pendingRemark,
    actionTitlePrefix,
    user,
  }
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  if (!allowedStages.includes(stageKey)) {
    throw new Error("Invalid stage selection.");
  }
  const today = getTodayISO();
  const isReset = stageKey === OVERDUE_TIME_STAGE.PENDING;
  const stageLabel = OVERDUE_TIME_STAGE_LABELS[stageKey] || stageKey;

  await applyBillDocUpdate(bill.id, {
    [`${fieldPrefix}Stage`]: isReset ? "" : stageKey,
    [`${fieldPrefix}StageDate`]: isReset ? "" : today,
  });

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: bill.status,
    actionName: isReset
      ? `${pendingActionLabel} (${bill.billingMonthLabel || ""})`
      : `${actionTitlePrefix} → ${stageLabel} (${bill.billingMonthLabel || ""})`,
    actionDate: today,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: isReset ? pendingRemark : `Assigned to ${stageLabel}`,
    entityType: "BILL",
    entityId: bill.id,
  });
}

export async function moveBillOverdueTimeStage(bill, stageKey, user) {
  return updateBillStageAssignment(bill, {
    fieldPrefix: "overdueTime",
    stageKey,
    allowedStages: Object.values(OVERDUE_TIME_STAGE),
    pendingActionLabel: "Moved back to Over Due Time",
    pendingRemark: "Returned to Over Due Time pending list",
    actionTitlePrefix: "Over Due Time",
    user,
  });
}

export async function moveBillChequeOverdueStage(bill, stageKey, user) {
  return updateBillStageAssignment(bill, {
    fieldPrefix: "chequeOverdue",
    stageKey,
    allowedStages: [
      OVERDUE_TIME_STAGE.PENDING,
      OVERDUE_TIME_STAGE.CALLING_1,
      OVERDUE_TIME_STAGE.CALLING_2,
      OVERDUE_TIME_STAGE.CALLING_3,
      OVERDUE_TIME_STAGE.CALLING_4,
    ],
    pendingActionLabel: "Moved back to Cheque Receive Overdue",
    pendingRemark: "Returned to Cheque Receive Overdue pending list",
    actionTitlePrefix: "Cheque Receive Overdue",
    user,
  });
}

function summarizeLatestCallingRemark(list) {
  if (!Array.isArray(list) || list.length === 0) {
    return {
      latestCallingRemark: "",
      latestCallingDate: "",
      latestCallingBy: "",
    };
  }
  const latest = list[list.length - 1];
  return {
    latestCallingRemark: String(latest.remark || ""),
    latestCallingDate: String(latest.date || ""),
    latestCallingBy: String(latest.personName || latest.createdByName || ""),
  };
}

export async function addBillCallingRemark(
  bill,
  { date, personName, stageLabel, remark } = {},
  user
) {
  if (!bill?.id) throw new Error("Invalid billing record.");
  const cleanRemark = String(remark || "").trim();
  if (!cleanRemark) {
    throw new Error("Kya baat hui (Remark) likhna zaroori hai.");
  }
  const finalDate = String(date || "").trim() || getTodayISO();
  const cleanPerson =
    String(personName || "").trim() || user?.name || user?.email || "Staff";
  const cleanStage = String(stageLabel || "").trim();

  const existing = Array.isArray(bill.callingRemarks) ? bill.callingRemarks : [];
  const nextItem = {
    id: `call_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date: finalDate,
    personName: cleanPerson,
    stageLabel: cleanStage,
    remark: cleanRemark,
    createdBy: user?.uid || "",
    createdByName: user?.name || user?.email || "User",
    createdAt: new Date().toISOString(),
  };

  const nextList = [...existing, nextItem];
  await applyBillDocUpdate(bill.id, {
    callingRemarks: nextList,
    ...summarizeLatestCallingRemark(nextList),
  });

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: bill.status,
    actionName: `Calling Remark Added (${cleanPerson})`,
    actionDate: finalDate,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `${bill.billingMonthLabel || ""} — ${cleanRemark}`,
    entityType: "BILL",
    entityId: bill.id,
  });

  return nextList;
}

export async function deleteBillCallingRemark(bill, remarkId, user) {
  if (!bill?.id || !remarkId) throw new Error("Invalid calling remark.");
  const existing = Array.isArray(bill.callingRemarks) ? bill.callingRemarks : [];
  const nextList = existing.filter((item) => item.id !== remarkId);

  await applyBillDocUpdate(bill.id, {
    callingRemarks: nextList,
    ...summarizeLatestCallingRemark(nextList),
  });

  await logActivity({
    tenderId: bill.tenderId,
    tenderUniqueId: bill.tenderUniqueId,
    tenderNumber: bill.tenderNumber,
    previousStatus: bill.status,
    newStatus: bill.status,
    actionName: "Calling Remark Removed",
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: bill.billingMonthLabel || "",
    entityType: "BILL",
    entityId: bill.id,
  });

  return nextList;
}
