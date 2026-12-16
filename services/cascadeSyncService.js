import {
  collection,
  getDocs,
  query,
  where,
  writeBatch,
  serverTimestamp,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { readCollection, updateLocalDoc } from "@/lib/localDb";

const BATCH_LIMIT = 400;

async function applyUpdatesInBatches(tasks) {
  if (!tasks || tasks.length === 0) return;

  if (!isFirebaseConfigured || !db) {
    tasks.forEach(({ collectionName, id, payload }) => {
      updateLocalDoc(collectionName, id, payload);
    });
    return;
  }

  for (let i = 0; i < tasks.length; i += BATCH_LIMIT) {
    const chunk = tasks.slice(i, i + BATCH_LIMIT);
    const batch = writeBatch(db);
    chunk.forEach(({ ref, payload }) => {
      batch.update(ref, {
        ...payload,
        updatedAt: serverTimestamp(),
      });
    });
    await batch.commit();
  }
}

async function queryLinkedDocs(collectionName, field, value) {
  if (!isFirebaseConfigured || !db) {
    return readCollection(collectionName)
      .filter((docItem) => docItem?.[field] === value)
      .map((docItem) => ({ id: docItem.id, data: docItem, ref: null }));
  }
  const snap = await getDocs(
    query(collection(db, collectionName), where(field, "==", value))
  );
  return snap.docs.map((d) => ({ id: d.id, data: d.data(), ref: d.ref }));
}

function pickDefined(source, keyMap) {
  const out = {};
  Object.entries(keyMap).forEach(([srcKey, destKey]) => {
    if (source[srcKey] !== undefined) {
      out[destKey] = source[srcKey];
    }
  });
  return out;
}

/**
 * Propagate any edited tender fields into billingRecords, emdRecords, tenderRules, and notifications
 * so edits reflect everywhere in the app.
 */
export async function syncTenderToLinkedCollections(tenderId, tenderUpdates) {
  if (!tenderId || !tenderUpdates) return;

  const billingPayload = pickDefined(tenderUpdates, {
    uniqueId: "tenderUniqueId",
    tenderNumber: "tenderNumber",
    firmId: "firmId",
    firmName: "firmName",
    partnerId: "partnerId",
    partnerIds: "partnerIds",
    partnerName: "partnerName",
    partnerNames: "partnerNames",
    departmentId: "departmentId",
    departmentName: "departmentName",
    workTypeId: "workTypeId",
    workTypeName: "workTypeName",
    location: "location",
    tenderValue: "tenderValue",
    tenderDate: "tenderDate",
    billReceiveDate: "billReceiveDate",
    tenderStartDate: "tenderStartDate",
    tenderEndDate: "tenderEndDate",
  });

  const emdBasePayload = pickDefined(tenderUpdates, {
    uniqueId: "tenderUniqueId",
    tenderNumber: "tenderNumber",
    firmId: "firmId",
    firmName: "firmName",
    partnerId: "partnerId",
    partnerIds: "partnerIds",
    partnerName: "partnerName",
    partnerNames: "partnerNames",
    departmentId: "departmentId",
    departmentName: "departmentName",
    workTypeId: "workTypeId",
    workTypeName: "workTypeName",
    location: "location",
    emdAmount: "emdAmount",
  });

  const rulePayload = pickDefined(tenderUpdates, {
    uniqueId: "tenderUniqueId",
    tenderNumber: "tenderNumber",
  });

  const notifPayload = pickDefined(tenderUpdates, {
    uniqueId: "tenderUniqueId",
    firmId: "firmId",
    departmentId: "departmentId",
  });

  const tasks = [];

  if (Object.keys(billingPayload).length > 0) {
    const billingDocs = await queryLinkedDocs(
      "billingRecords",
      "tenderId",
      tenderId
    );
    billingDocs.forEach(({ id, ref }) => {
      tasks.push({
        collectionName: "billingRecords",
        id,
        ref,
        payload: billingPayload,
      });
    });
  }

  if (Object.keys(emdBasePayload).length > 0) {
    const emdDocs = await queryLinkedDocs("emdRecords", "tenderId", tenderId);
    emdDocs.forEach(({ id, ref, data }) => {
      const payload = { ...emdBasePayload };
      if (emdBasePayload.emdAmount !== undefined) {
        const nextEmd = Number(emdBasePayload.emdAmount || 0);
        const received = Number(data?.receivedAmount || 0);
        payload.remainingAmount = Math.max(0, nextEmd - received);
      }
      tasks.push({
        collectionName: "emdRecords",
        id,
        ref,
        payload,
      });
    });
  }

  if (Object.keys(rulePayload).length > 0) {
    const ruleDocs = await queryLinkedDocs("tenderRules", "tenderId", tenderId);
    ruleDocs.forEach(({ id, ref }) => {
      tasks.push({
        collectionName: "tenderRules",
        id,
        ref,
        payload: rulePayload,
      });
    });
  }

  if (Object.keys(notifPayload).length > 0) {
    const notifDocs = await queryLinkedDocs(
      "notifications",
      "tenderId",
      tenderId
    );
    notifDocs.forEach(({ id, ref }) => {
      tasks.push({
        collectionName: "notifications",
        id,
        ref,
        payload: notifPayload,
      });
    });
  }

  await applyUpdatesInBatches(tasks);
}

/**
 * Propagate Master name updates (Firm, Partner, Department, Work Type) across
 * tenders, billingRecords, emdRecords, and associated partner records.
 */
export async function syncMasterRenameToLinkedCollections(
  kind,
  masterId,
  updates = {}
) {
  if (!masterId) return;
  const tasks = [];

  if (kind === "firm" && updates.firmName) {
    const cleanName = updates.firmName.trim();
    for (const colName of ["tenders", "billingRecords", "emdRecords"]) {
      const docs = await queryLinkedDocs(colName, "firmId", masterId);
      docs.forEach(({ id, ref, data }) => {
        const payload = { firmName: cleanName };
        if (colName === "tenders") {
          payload.tntInformation = cleanName;
        }
        if (
          data?.firmName !== cleanName ||
          (colName === "tenders" && data?.tntInformation !== cleanName)
        ) {
          tasks.push({ collectionName: colName, id, ref, payload });
        }
      });
    }

    const partnerDocs =
      !isFirebaseConfigured || !db
        ? readCollection("partners").map((d) => ({ id: d.id, data: d, ref: null }))
        : (await getDocs(collection(db, "partners"))).docs.map((d) => ({
            id: d.id,
            data: d.data(),
            ref: d.ref,
          }));

    partnerDocs.forEach(({ id, ref, data }) => {
      const ids = Array.isArray(data?.associatedFirmIds)
        ? data.associatedFirmIds
        : data?.associatedFirmId
        ? [data.associatedFirmId]
        : [];
      const idx = ids.indexOf(masterId);
      if (idx === -1) return;
      const names = Array.isArray(data?.associatedFirmNames)
        ? [...data.associatedFirmNames]
        : [];
      names[idx] = cleanName;
      tasks.push({
        collectionName: "partners",
        id,
        ref,
        payload: {
          associatedFirmIds: ids,
          associatedFirmNames: names,
          associatedFirmId: ids[0] || "",
          associatedFirmName: names.filter(Boolean).join(", "),
        },
      });
    });
  } else if (kind === "department" && updates.departmentName) {
    const cleanName = updates.departmentName.trim();
    for (const colName of ["tenders", "billingRecords", "emdRecords"]) {
      const docs = await queryLinkedDocs(colName, "departmentId", masterId);
      docs.forEach(({ id, ref, data }) => {
        if (data?.departmentName !== cleanName) {
          tasks.push({
            collectionName: colName,
            id,
            ref,
            payload: { departmentName: cleanName },
          });
        }
      });
    }
  } else if (kind === "workType" && updates.workTypeName) {
    const cleanName = updates.workTypeName.trim();
    for (const colName of ["tenders", "billingRecords", "emdRecords"]) {
      const docs = await queryLinkedDocs(colName, "workTypeId", masterId);
      docs.forEach(({ id, ref, data }) => {
        if (data?.workTypeName !== cleanName) {
          tasks.push({
            collectionName: colName,
            id,
            ref,
            payload: { workTypeName: cleanName },
          });
        }
      });
    }
  } else if (kind === "partner" && updates.partnerName) {
    const cleanName = updates.partnerName.trim();
    for (const colName of ["tenders", "billingRecords", "emdRecords"]) {
      const allDocs =
        !isFirebaseConfigured || !db
          ? readCollection(colName).map((d) => ({ id: d.id, data: d, ref: null }))
          : (await getDocs(collection(db, colName))).docs.map((d) => ({
              id: d.id,
              data: d.data(),
              ref: d.ref,
            }));

      allDocs.forEach(({ id, ref, data }) => {
        const ids =
          Array.isArray(data?.partnerIds) && data.partnerIds.length > 0
            ? data.partnerIds
            : data?.partnerId
            ? [data.partnerId]
            : [];
        const idx = ids.indexOf(masterId);
        if (idx === -1) return;
        const names =
          Array.isArray(data?.partnerNames) && data.partnerNames.length > 0
            ? [...data.partnerNames]
            : data?.partnerName
            ? String(data.partnerName)
                .split(",")
                .map((s) => s.trim())
            : [];
        names[idx] = cleanName;
        tasks.push({
          collectionName: colName,
          id,
          ref,
          payload: {
            partnerIds: ids,
            partnerNames: names,
            partnerId: ids[0] || "",
            partnerName: names.filter(Boolean).join(", "),
          },
        });
      });
    }
  }

  await applyUpdatesInBatches(tasks);
}
