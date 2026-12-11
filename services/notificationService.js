import {
  collection,
  addDoc,
  query,
  orderBy,
  limit,
  onSnapshot,
  updateDoc,
  doc,
  arrayUnion,
  serverTimestamp,
  getDocs,
  where,
} from "firebase/firestore";
import { db, isFirebaseConfigured } from "@/lib/firebase";
import { USER_ROLES } from "@/constants/tenderConstants";
import {
  insertLocalDoc,
  readCollection,
  subscribeLocalCollection,
  updateLocalDoc,
  getLocalDoc,
} from "@/lib/localDb";

const COLLECTION = "notifications";

export async function createNotification({
  type,
  title,
  message,
  tenderId = "",
  tenderUniqueId = "",
  link = "/dashboard",
  targetRoles = [USER_ROLES.ADMIN, USER_ROLES.MANAGER],
  targetUserIds = [],
  firmId = "",
  departmentId = "",
  createdBy = "",
}) {
  const payload = {
    type,
    title,
    message,
    tenderId,
    tenderUniqueId,
    link,
    targetRoles,
    targetUserIds,
    firmId,
    departmentId,
    readBy: [],
    createdBy,
  };

  if (!isFirebaseConfigured || !db) {
    const created = insertLocalDoc(COLLECTION, payload);
    return created.id;
  }

  try {
    const ref = await addDoc(collection(db, COLLECTION), {
      ...payload,
      createdAt: serverTimestamp(),
    });
    return ref.id;
  } catch (err) {
    console.warn("Notification creation skipped:", err?.message || err);
    return null;
  }
}

export function isNotificationRelevantToUser(notification, userProfile) {
  if (!userProfile) return false;
  if (userProfile.role === USER_ROLES.ADMIN || userProfile.role === USER_ROLES.MANAGER) {
    return true;
  }
  const uid = userProfile.uid || userProfile.id;
  if (Array.isArray(notification.targetUserIds) && notification.targetUserIds.includes(uid)) {
    return true;
  }
  if (
    Array.isArray(userProfile.assignedFirmIds) &&
    notification.firmId &&
    userProfile.assignedFirmIds.includes(notification.firmId)
  ) {
    return true;
  }
  if (
    Array.isArray(userProfile.assignedDepartmentIds) &&
    notification.departmentId &&
    userProfile.assignedDepartmentIds.includes(notification.departmentId)
  ) {
    return true;
  }
  return Array.isArray(notification.targetRoles) && notification.targetRoles.includes(userProfile.role);
}

export function subscribeToNotifications(userProfile, callback) {
  if (!userProfile) {
    callback([]);
    return () => {};
  }

  if (!isFirebaseConfigured || !db) {
    return subscribeLocalCollection(COLLECTION, (items) => {
      const relevant = items
        .filter((n) => isNotificationRelevantToUser(n, userProfile))
        .slice(0, 40);
      callback(relevant);
    });
  }

  const q = query(
    collection(db, COLLECTION),
    orderBy("createdAt", "desc"),
    limit(40)
  );

  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((n) => isNotificationRelevantToUser(n, userProfile));
      callback(items);
    },
    (err) => {
      console.warn("Notification listener error:", err?.message || err);
      callback([]);
    }
  );
}

export async function markNotificationRead(notificationId, uid) {
  if (!notificationId || !uid) return;
  if (!isFirebaseConfigured || !db) {
    const existing = getLocalDoc(COLLECTION, notificationId);
    if (!existing) return;
    const readBy = Array.from(new Set([...(existing.readBy || []), uid]));
    updateLocalDoc(COLLECTION, notificationId, { readBy });
    return;
  }
  await updateDoc(doc(db, COLLECTION, notificationId), {
    readBy: arrayUnion(uid),
  });
}

export async function markAllNotificationsRead(notifications, uid) {
  if (!uid || !Array.isArray(notifications)) return;
  const unread = notifications.filter((n) => !(n.readBy || []).includes(uid));
  await Promise.all(unread.map((n) => markNotificationRead(n.id, uid)));
}

export async function ensureClosingSoonNotification(tender, daysLeft, userProfile) {
  if (!tender?.id) return;
  const keyType = `CLOSING_SOON_${tender.id}_${tender.tenderEndDate}`;

  if (!isFirebaseConfigured || !db) {
    const exists = readCollection(COLLECTION).some((n) => n.type === keyType);
    if (exists) return;
  } else {
    const q = query(
      collection(db, COLLECTION),
      where("type", "==", keyType),
      limit(1)
    );
    const existing = await getDocs(q);
    if (!existing.empty) return;
  }

  await createNotification({
    type: keyType,
    title: "Tender Closing Approaching",
    message: `${tender.uniqueId} (${tender.tenderNumber}) closes in ${daysLeft} day(s) on ${tender.tenderEndDate}.`,
    tenderId: tender.id,
    tenderUniqueId: tender.uniqueId,
    link: tender.status === "TENDER_READY" ? "/tender-ready" : "/tender-search",
    targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
    targetUserIds: tender.assignedUserIds || [],
    firmId: tender.firmId || "",
    departmentId: tender.departmentId || "",
    createdBy: userProfile?.uid || "system",
  });
}
