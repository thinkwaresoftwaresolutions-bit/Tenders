import {
  collection,
  doc,
  addDoc,
  updateDoc,
  deleteDoc,
  query,
  orderBy,
  onSnapshot,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import {
  insertLocalDoc,
  subscribeLocalCollection,
  updateLocalDoc,
  deleteLocalDoc,
} from "@/lib/localDb";
import { logActivity } from "@/services/activityService";
import { getTodayISO } from "@/utils/formatters";

const COLLECTION = "bankAccounts";

export function normalizeLedgerEntry(entry) {
  const hasSplitFields =
    entry?.paymentSend !== undefined || entry?.paymentReceived !== undefined;
  const legacyAmt = Number(entry?.amount || 0);
  const paymentSend = hasSplitFields
    ? Number(entry?.paymentSend || 0)
    : entry?.type === "LESS"
    ? legacyAmt
    : 0;
  const paymentReceived = hasSplitFields
    ? Number(entry?.paymentReceived || 0)
    : entry?.type !== "LESS"
    ? legacyAmt
    : 0;
  const paymentSendRemark =
    entry?.paymentSendRemark !== undefined
      ? String(entry.paymentSendRemark || "")
      : entry?.type === "LESS"
      ? String(entry?.particulars || "")
      : "";
  const paymentReceivedRemark =
    entry?.paymentReceivedRemark !== undefined
      ? String(entry.paymentReceivedRemark || "")
      : entry?.type !== "LESS"
      ? String(entry?.particulars || "")
      : "";
  const verifyStatus =
    entry?.verifyStatus === "Verify" ? "Verify" : "Not Verify";

  return {
    ...entry,
    paymentSend: Number.isFinite(paymentSend) ? paymentSend : 0,
    paymentReceived: Number.isFinite(paymentReceived) ? paymentReceived : 0,
    paymentSendRemark,
    paymentReceivedRemark,
    verifyStatus,
  };
}

export function computeBankBalances(account) {
  const openingBalance = Number(account?.openingBalance || 0);
  const entries = Array.isArray(account?.ledgerEntries)
    ? account.ledgerEntries
    : [];

  let addBalance = 0;
  let lessBalance = 0;

  entries.forEach((raw) => {
    const entry = normalizeLedgerEntry(raw);
    if (entry.paymentReceived > 0) addBalance += entry.paymentReceived;
    if (entry.paymentSend > 0) lessBalance += entry.paymentSend;
  });

  const totalBalance = Number((openingBalance + addBalance).toFixed(2));
  const closingBalance = Number((totalBalance - lessBalance).toFixed(2));

  return {
    openingBalance: Number(openingBalance.toFixed(2)),
    addBalance: Number(addBalance.toFixed(2)),
    totalBalance,
    lessBalance: Number(lessBalance.toFixed(2)),
    closingBalance,
    entryCount: entries.length,
  };
}

export function subscribeToBankAccounts(callback) {
  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (list) => {
      callback(
        list
          .slice()
          .sort((a, b) =>
            String(a.firmName || "").localeCompare(String(b.firmName || ""))
          )
      );
    });
  }

  const q = query(collection(db, COLLECTION), orderBy("createdAt", "desc"));
  return onSnapshot(
    q,
    (snap) => {
      callback(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    },
    (err) => {
      console.warn("Bank accounts listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function createBankAccount(data, user) {
  const firmName = String(data.firmName || "").trim();
  const bankName = String(data.bankName || "").trim();
  const accountNumber = String(data.accountNumber || "").trim();
  const accountType = String(data.accountType || "").trim() || "Current";
  const openingBalance = Number(data.openingBalance || 0);

  if (!firmName) throw new Error("Firm name is required.");
  if (!bankName) throw new Error("Bank name is required.");
  if (!accountNumber) throw new Error("Account number is required.");
  if (!Number.isFinite(openingBalance)) {
    throw new Error("Opening balance must be a valid number.");
  }

  const payload = {
    firmId: String(data.firmId || "").trim(),
    firmName,
    partnerId: String(data.partnerId || "").trim(),
    partnerName: String(data.partnerName || "").trim(),
    bankName,
    accountNumber,
    accountType,
    ifscCode: String(data.ifscCode || "").trim().toUpperCase(),
    branchName: String(data.branchName || "").trim(),
    remarks: String(data.remarks || "").trim(),
    openingBalance: Number(openingBalance.toFixed(2)),
    ledgerEntries: [],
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
    actionName: `Bank Account Added (${bankName} - ${accountNumber})`,
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Firm: ${firmName}, Type: ${accountType}, Opening: ${openingBalance}`,
    entityType: "BANK",
    entityId: createdId,
  });

  return createdId;
}

export async function updateBankAccount(id, data, user) {
  if (!id) throw new Error("Invalid bank account ID.");
  const firmName = String(data.firmName || "").trim();
  const bankName = String(data.bankName || "").trim();
  const accountNumber = String(data.accountNumber || "").trim();
  const accountType = String(data.accountType || "").trim() || "Current";
  const openingBalance = Number(data.openingBalance || 0);

  if (!firmName) throw new Error("Firm name is required.");
  if (!bankName) throw new Error("Bank name is required.");
  if (!accountNumber) throw new Error("Account number is required.");
  if (!Number.isFinite(openingBalance)) {
    throw new Error("Opening balance must be a valid number.");
  }

  const updates = {
    firmId: String(data.firmId || "").trim(),
    firmName,
    bankName,
    accountNumber,
    accountType,
    ifscCode: String(data.ifscCode || "").trim().toUpperCase(),
    branchName: String(data.branchName || "").trim(),
    remarks: String(data.remarks || "").trim(),
    openingBalance: Number(openingBalance.toFixed(2)),
  };

  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, id, updates);
  } else {
    await updateDoc(doc(db, COLLECTION, id), {
      ...updates,
      updatedAt: serverTimestamp(),
    });
  }

  await logActivity({
    actionName: `Bank Account Updated (${bankName} - ${accountNumber})`,
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `Firm: ${firmName}, Opening: ${openingBalance}`,
    entityType: "BANK",
    entityId: id,
  });
}

export async function deleteBankAccount(id, user) {
  if (!id) throw new Error("Invalid bank account ID.");
  if (!isFirebaseConfigured || !db) {
    deleteLocalDoc(COLLECTION, id);
  } else {
    await deleteDoc(doc(db, COLLECTION, id));
  }

  await logActivity({
    actionName: "Bank Account Deleted",
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    entityType: "BANK",
    entityId: id,
  });
}

async function saveLedgerEntries(accountId, nextEntries) {
  if (!isFirebaseConfigured || !db) {
    updateLocalDoc(COLLECTION, accountId, { ledgerEntries: nextEntries });
  } else {
    await updateDoc(doc(db, COLLECTION, accountId), {
      ledgerEntries: nextEntries,
      updatedAt: serverTimestamp(),
    });
  }
}

export async function addBankLedgerEntry(account, entry, user) {
  if (!account?.id) throw new Error("Invalid bank account.");
  const date = String(entry?.date || "").trim() || getTodayISO();
  const paymentSend = Number(entry?.paymentSend || 0);
  const paymentReceived = Number(entry?.paymentReceived || 0);
  const paymentSendRemark = String(entry?.paymentSendRemark || "").trim();
  const paymentReceivedRemark = String(entry?.paymentReceivedRemark || "").trim();
  const verifyStatus = entry?.verifyStatus === "Verify" ? "Verify" : "Not Verify";

  if (!Number.isFinite(paymentSend) || paymentSend < 0) {
    throw new Error("Payment Send amount must be valid.");
  }
  if (!Number.isFinite(paymentReceived) || paymentReceived < 0) {
    throw new Error("Payment Received amount must be valid.");
  }
  if (
    paymentSend <= 0 &&
    paymentReceived <= 0 &&
    !paymentSendRemark &&
    !paymentReceivedRemark
  ) {
    throw new Error("Enter Payment Send, Payment Received, or a Remark.");
  }

  const existing = Array.isArray(account.ledgerEntries)
    ? account.ledgerEntries
    : [];

  const nextEntry = {
    id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    date,
    type: paymentSend > 0 && paymentReceived <= 0 ? "LESS" : "ADD",
    paymentSend: Number(paymentSend.toFixed(2)),
    paymentSendRemark,
    paymentReceived: Number(paymentReceived.toFixed(2)),
    paymentReceivedRemark,
    verifyStatus,
    ...(entry?.linkedSoftwareKey
      ? {
          linkedSoftwareKey: String(entry.linkedSoftwareKey),
          linkedSoftwareLabel: String(entry.linkedSoftwareLabel || ""),
          linkedSoftwareAmount: Number(entry.linkedSoftwareAmount || 0),
          linkedSoftwareKind: String(entry.linkedSoftwareKind || ""),
          linkedSoftwareDate: String(entry.linkedSoftwareDate || ""),
        }
      : {}),
    createdByName: user?.name || user?.email || "User",
    createdAt: new Date().toISOString(),
  };

  const nextEntries = [...existing, nextEntry];
  await saveLedgerEntries(account.id, nextEntries);

  await logActivity({
    actionName: `Bank Ledger Entry (Send: ₹${paymentSend}, Received: ₹${paymentReceived})`,
    actionDate: date,
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `${account.bankName} (${account.accountNumber}) — ${verifyStatus}`,
    entityType: "BANK",
    entityId: account.id,
  });

  return nextEntries;
}

export async function toggleBankLedgerVerify(account, entryId, user) {
  if (!account?.id || !entryId) throw new Error("Invalid ledger entry.");
  const existing = Array.isArray(account.ledgerEntries)
    ? account.ledgerEntries
    : [];
  let nextStatus = "Not Verify";
  const nextEntries = existing.map((e) => {
    if (e.id !== entryId) return e;
    nextStatus = e.verifyStatus === "Verify" ? "Not Verify" : "Verify";
    return { ...e, verifyStatus: nextStatus };
  });

  await saveLedgerEntries(account.id, nextEntries);

  await logActivity({
    actionName: `Bank Ledger Verify Status -> ${nextStatus}`,
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `${account.bankName} (${account.accountNumber})`,
    entityType: "BANK",
    entityId: account.id,
  });

  return nextEntries;
}

export async function updateBankLedgerEntry(account, entryId, partialUpdates, user) {
  if (!account?.id || !entryId) throw new Error("Invalid ledger entry.");
  const existing = Array.isArray(account.ledgerEntries)
    ? account.ledgerEntries
    : [];

  const nextEntries = existing.map((raw) => {
    if (raw.id !== entryId) return raw;
    const merged = { ...raw, ...partialUpdates };
    const paymentSend = Number(merged.paymentSend || 0);
    const paymentReceived = Number(merged.paymentReceived || 0);
    return {
      ...merged,
      date: String(merged.date || "").trim() || getTodayISO(),
      type: paymentSend > 0 && paymentReceived <= 0 ? "LESS" : "ADD",
      paymentSend: Number.isFinite(paymentSend) && paymentSend >= 0 ? Number(paymentSend.toFixed(2)) : 0,
      paymentSendRemark: String(merged.paymentSendRemark || ""),
      paymentReceived: Number.isFinite(paymentReceived) && paymentReceived >= 0 ? Number(paymentReceived.toFixed(2)) : 0,
      paymentReceivedRemark: String(merged.paymentReceivedRemark || ""),
      verifyStatus: merged.verifyStatus === "Verify" ? "Verify" : "Not Verify",
    };
  });

  await saveLedgerEntries(account.id, nextEntries);

  await logActivity({
    actionName: "Bank Ledger Entry Updated",
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `${account.bankName} (${account.accountNumber})`,
    entityType: "BANK",
    entityId: account.id,
  });

  return nextEntries;
}

export async function deleteBankLedgerEntry(account, entryId, user) {
  if (!account?.id || !entryId) throw new Error("Invalid ledger entry.");
  const existing = Array.isArray(account.ledgerEntries)
    ? account.ledgerEntries
    : [];
  const nextEntries = existing.filter((e) => e.id !== entryId);
  await saveLedgerEntries(account.id, nextEntries);

  await logActivity({
    actionName: "Bank Ledger Entry Removed",
    actionDate: getTodayISO(),
    performedBy: user?.uid || "",
    performedByName: user?.name || user?.email || "User",
    remarks: `${account.bankName} (${account.accountNumber})`,
    entityType: "BANK",
    entityId: account.id,
  });

  return nextEntries;
}

export async function linkBankLedgerSoftwareEntry(
  account,
  entryId,
  softwareItem,
  user
) {
  if (!account?.id || !entryId) throw new Error("Invalid ledger entry.");
  const partialUpdates = softwareItem
    ? {
        linkedSoftwareKey: String(softwareItem.key || ""),
        linkedSoftwareLabel: String(softwareItem.label || ""),
        linkedSoftwareAmount: Number(softwareItem.amount || 0),
        linkedSoftwareKind: String(softwareItem.kind || ""),
        linkedSoftwareDate: String(softwareItem.date || ""),
        verifyStatus: "Verify",
      }
    : {
        linkedSoftwareKey: "",
        linkedSoftwareLabel: "",
        linkedSoftwareAmount: 0,
        linkedSoftwareKind: "",
        linkedSoftwareDate: "",
      };

  return updateBankLedgerEntry(account, entryId, partialUpdates, user);
}
