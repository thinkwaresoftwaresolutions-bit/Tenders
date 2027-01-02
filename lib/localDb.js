"use client";

import {
  TENDER_STATUS,
  BILL_STATUS,
  EMD_STATUS,
  USER_ROLES,
  DEFAULT_WORK_TYPES,
  DEFAULT_COMPANY_SETTINGS,
} from "@/constants/tenderConstants";

const PREFIX = "tf_local_v1_";
const listeners = new Map();

function isBrowser() {
  return typeof window !== "undefined" && typeof window.localStorage !== "undefined";
}

function notifyListeners(collectionName) {
  const subs = listeners.get(collectionName);
  if (!subs) return;
  const items = readCollection(collectionName);
  subs.forEach((cb) => {
    try {
      cb(items);
    } catch (err) {
      console.error("Local listener error:", err);
    }
  });
}

export function subscribeLocalCollection(collectionName, callback) {
  ensureSeeded();
  if (!listeners.has(collectionName)) {
    listeners.set(collectionName, new Set());
  }
  const set = listeners.get(collectionName);
  set.add(callback);
  callback(readCollection(collectionName));
  return () => {
    set.delete(callback);
  };
}

export function readCollection(collectionName) {
  ensureSeeded();
  if (!isBrowser()) return [];
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${collectionName}`);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

export function writeCollection(collectionName, items) {
  if (!isBrowser()) return;
  window.localStorage.setItem(`${PREFIX}${collectionName}`, JSON.stringify(items));
  notifyListeners(collectionName);
}

export function getLocalDoc(collectionName, id) {
  return readCollection(collectionName).find((d) => d.id === id) || null;
}

export function insertLocalDoc(collectionName, data, customId = null) {
  const items = readCollection(collectionName);
  const now = new Date().toISOString();
  const id = customId || `${collectionName}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const record = {
    ...data,
    id,
    createdAt: data.createdAt || now,
    updatedAt: now,
  };
  writeCollection(collectionName, [record, ...items]);
  return record;
}

export function updateLocalDoc(collectionName, id, updates) {
  const items = readCollection(collectionName);
  const now = new Date().toISOString();
  let updatedRecord = null;
  const next = items.map((item) => {
    if (item.id !== id) return item;
    updatedRecord = { ...item, ...updates, updatedAt: now };
    return updatedRecord;
  });
  writeCollection(collectionName, next);
  return updatedRecord;
}

export function deleteLocalDoc(collectionName, id) {
  const items = readCollection(collectionName);
  writeCollection(
    collectionName,
    items.filter((item) => item.id !== id)
  );
}

export function getLocalSingleton(key, defaultValue = {}) {
  ensureSeeded();
  if (!isBrowser()) return defaultValue;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}singleton_${key}`);
    return raw ? { ...defaultValue, ...JSON.parse(raw) } : defaultValue;
  } catch {
    return defaultValue;
  }
}

export function setLocalSingleton(key, value) {
  if (!isBrowser()) return;
  window.localStorage.setItem(`${PREFIX}singleton_${key}`, JSON.stringify(value));
}

export function getLocalSessionUid() {
  if (!isBrowser()) return null;
  return window.localStorage.getItem(`${PREFIX}session_uid`);
}

export function setLocalSessionUid(uid) {
  if (!isBrowser()) return;
  if (uid) {
    window.localStorage.setItem(`${PREFIX}session_uid`, uid);
  } else {
    window.localStorage.removeItem(`${PREFIX}session_uid`);
  }
}

export function computeNextTenderUniqueId(items = []) {
  const year = new Date().getFullYear();
  const existing = new Set(
    items.map((t) => String(t?.uniqueId || "").trim()).filter(Boolean)
  );
  const baseCount = items.filter((t) => !t?.parentTenderId).length;
  let seq = baseCount + 1;
  const formatId = (n) => `TND-${year}-${String(n).padStart(4, "0")}`;
  while (existing.has(formatId(seq)) || existing.has(`${formatId(seq)}A`)) {
    seq += 1;
  }
  return formatId(seq);
}

export function nextLocalTenderId() {
  return computeNextTenderUniqueId(readCollection("tenders"));
}

export function resetLocalDatabase() {
  if (!isBrowser()) return;
  Object.keys(window.localStorage).forEach((k) => {
    if (k.startsWith(PREFIX)) {
      window.localStorage.removeItem(k);
    }
  });
  ensureSeeded(true);
  [
    "users",
    "firms",
    "partners",
    "departments",
    "workTypes",
    "branches",
    "tenders",
    "billingRecords",
    "emdRecords",
    "activityLogs",
    "notifications",
  ].forEach(notifyListeners);
}

function isoOffsetDays(days) {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function currentMonthLabel() {
  return new Date().toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

const ADMIN_EMAIL = "kumarikhushbu35145@gmail.com";
const ADMIN_PASSWORD = "khushbu35145";

function ensureSeeded(force = false) {
  if (!isBrowser()) return;
  if (!force && window.localStorage.getItem(`${PREFIX}seeded`) === "1") {
    try {
      const rawUsers = window.localStorage.getItem(`${PREFIX}users`);
      const parsedUsers = rawUsers ? JSON.parse(rawUsers) : [];
      if (Array.isArray(parsedUsers)) {
        const needsUpdate = parsedUsers.some(
          (u) =>
            u.id === "user_admin_1" &&
            (u.email !== ADMIN_EMAIL || u.password !== ADMIN_PASSWORD)
        );
        if (needsUpdate) {
          const updatedUsers = parsedUsers.map((u) =>
            u.id === "user_admin_1"
              ? { ...u, email: ADMIN_EMAIL, password: ADMIN_PASSWORD }
              : u
          );
          window.localStorage.setItem(`${PREFIX}users`, JSON.stringify(updatedUsers));
        }
      }
    } catch {
      // ignore storage errors
    }
    return;
  }

  const now = new Date().toISOString();
  const year = new Date().getFullYear();

  const users = [
    {
      id: "user_admin_1",
      uid: "user_admin_1",
      name: "Admin User",
      email: ADMIN_EMAIL,
      password: ADMIN_PASSWORD,
      mobile: "9876543210",
      role: USER_ROLES.ADMIN,
      active: true,
      assignedFirmIds: [],
      assignedDepartmentIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "user_manager_1",
      uid: "user_manager_1",
      name: "Operations Manager",
      email: "manager@tenderflow.local",
      password: "Password@123",
      mobile: "9876543211",
      role: USER_ROLES.MANAGER,
      active: true,
      assignedFirmIds: [],
      assignedDepartmentIds: [],
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "user_emp_1",
      uid: "user_emp_1",
      name: "Tender Executive",
      email: "employee@tenderflow.local",
      password: "Password@123",
      mobile: "9876543212",
      role: USER_ROLES.EMPLOYEE,
      active: true,
      assignedFirmIds: ["firm_1"],
      assignedDepartmentIds: ["dept_1"],
      createdAt: now,
      updatedAt: now,
    },
  ];

  const firms = [
    {
      id: "firm_1",
      firmName: "Apex Infra & Builders Pvt Ltd",
      registrationNumber: "REG-2021-101",
      registrationKey: "reg-2021-101",
      gstNumber: "27AABCA1234F1Z5",
      panNumber: "AABCA1234F",
      address: "Plot 14, Industrial Estate, Pune",
      contactPerson: "Rajesh Sharma",
      mobileNumber: "9822001122",
      email: "contact@apexinfra.in",
      remarks: "Class-A Civil & Road Contractor",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "firm_2",
      firmName: "Sunrise Electricals & Engineering",
      registrationNumber: "REG-2022-204",
      registrationKey: "reg-2022-204",
      gstNumber: "27AADCS5678G1Z9",
      panNumber: "AADCS5678G",
      address: "22 MG Road, Nagpur",
      contactPerson: "Vikram Patel",
      mobileNumber: "9823004455",
      email: "info@sunriseeng.in",
      remarks: "HT/LT Substation & Solar Contractor",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const partners = [
    {
      id: "partner_1",
      partnerName: "Metro Joint Venture Associates",
      mobileNumber: "9811223344",
      email: "jv@metroassociates.in",
      address: "Sector 18, Navi Mumbai",
      associatedFirmId: "firm_1",
      associatedFirmName: "Apex Infra & Builders Pvt Ltd",
      remarks: "50-50 JV partner for highway works",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "partner_2",
      partnerName: "Kiran Power Consultants",
      mobileNumber: "9844556677",
      email: "kiran@powerconsult.in",
      address: "Shivaji Nagar, Pune",
      associatedFirmId: "firm_2",
      associatedFirmName: "Sunrise Electricals & Engineering",
      remarks: "Substation commissioning partner",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const departments = [
    {
      id: "dept_1",
      departmentName: "Public Works Department (PWD)",
      departmentCode: "PWD",
      address: "Bandhkam Bhavan, Pune",
      contactPerson: "Executive Engineer",
      phoneNumber: "020-26123456",
      remarks: "State road and building tenders",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "dept_2",
      departmentName: "Municipal Corporation",
      departmentCode: "MCORP",
      address: "Main Administrative Building, Nagpur",
      contactPerson: "City Engineer",
      phoneNumber: "0712-2567890",
      remarks: "Urban infrastructure & streetlights",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "dept_3",
      departmentName: "State Electricity Board",
      departmentCode: "SEB",
      address: "Prakashgad, Mumbai",
      contactPerson: "Chief Engineer (Projects)",
      phoneNumber: "022-26474211",
      remarks: "Substation & feeder maintenance",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const workTypes = DEFAULT_WORK_TYPES.map((name, i) => ({
    id: `wt_${i + 1}`,
    name,
    description: `${name} category`,
    active: true,
    createdAt: now,
    updatedAt: now,
  }));

  const locations = [
    {
      id: "loc_1",
      name: "Pune District",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "loc_2",
      name: "Nagpur Urban",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "loc_3",
      name: "Mumbai Metro",
      active: true,
      createdAt: now,
      updatedAt: now,
    },
  ];

  const tenders = [
    {
      id: "tnd_1",
      uniqueId: `TND-${year}-0001`,
      tenderNumber: `NIT/PWD/${year}/104`,
      firmId: "firm_1",
      firmName: "Apex Infra & Builders Pvt Ltd",
      partnerId: "partner_1",
      partnerName: "Metro Joint Venture Associates",
      location: "Pune District",
      departmentId: "dept_1",
      departmentName: "Public Works Department (PWD)",
      workTypeId: "wt_4",
      workTypeName: "Road Work",
      emdAmount: 250000,
      tenderValue: 18500000,
      tenderStartDate: isoOffsetDays(-3),
      tenderEndDate: isoOffsetDays(10),
      documentUrl: "",
      documentPath: "",
      documentName: "",
      remarks: "Two-lane highway widening & resurfacing",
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
      assignedUserIds: ["user_emp_1"],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tnd_2",
      uniqueId: `TND-${year}-0002`,
      tenderNumber: `MCORP/EL/${year}/42`,
      firmId: "firm_2",
      firmName: "Sunrise Electricals & Engineering",
      partnerId: "partner_2",
      partnerName: "Kiran Power Consultants",
      location: "Nagpur City",
      departmentId: "dept_2",
      departmentName: "Municipal Corporation",
      workTypeId: "wt_2",
      workTypeName: "Electrical Work",
      emdAmount: 120000,
      tenderValue: 6400000,
      tenderStartDate: isoOffsetDays(-10),
      tenderEndDate: isoOffsetDays(3),
      documentUrl: "",
      documentPath: "",
      documentName: "",
      remarks: "LED Streetlight Smart Control Upgrade",
      status: TENDER_STATUS.TENDER_READY,
      readyDate: isoOffsetDays(-2),
      readyRemarks: "Technical bid documents verified",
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
      assignedUserIds: [],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tnd_3",
      uniqueId: `TND-${year}-0003`,
      tenderNumber: `PWD/BLD/${year}/19`,
      firmId: "firm_1",
      firmName: "Apex Infra & Builders Pvt Ltd",
      partnerId: "",
      partnerName: "",
      location: "Satara",
      departmentId: "dept_1",
      departmentName: "Public Works Department (PWD)",
      workTypeId: "wt_1",
      workTypeName: "Civil Work",
      emdAmount: 150000,
      tenderValue: 9200000,
      tenderStartDate: isoOffsetDays(-25),
      tenderEndDate: isoOffsetDays(-12),
      documentUrl: "",
      documentPath: "",
      documentName: "",
      remarks: "Primary Health Center Building Construction",
      status: TENDER_STATUS.TENDER_RECEIVE_RUN,
      readyDate: isoOffsetDays(-18),
      readyRemarks: "Approved for bidding",
      fillingDate: isoOffsetDays(-15),
      submissionDate: isoOffsetDays(-14),
      filledBy: "Tender Executive",
      submissionRemarks: "Submitted online with BG",
      submissionReceiptUrl: "",
      submissionReceiptPath: "",
      submissionReceiptName: "",
      supportingDocs: [],
      resultDate: isoOffsetDays(-5),
      resultRemarks: "Awarded L1",
      billingCount: 1,
      assignedUserIds: ["user_emp_1"],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
    {
      id: "tnd_4",
      uniqueId: `TND-${year}-0004`,
      tenderNumber: `SEB/SUB/${year}/77`,
      firmId: "firm_2",
      firmName: "Sunrise Electricals & Engineering",
      partnerId: "",
      partnerName: "",
      location: "Thane",
      departmentId: "dept_3",
      departmentName: "State Electricity Board",
      workTypeId: "wt_5",
      workTypeName: "Maintenance",
      emdAmount: 95000,
      tenderValue: 4800000,
      tenderStartDate: isoOffsetDays(-30),
      tenderEndDate: isoOffsetDays(-16),
      documentUrl: "",
      documentPath: "",
      documentName: "",
      remarks: "33kV Substation Annual Maintenance",
      status: TENDER_STATUS.TENDER_NOT_RECEIVE,
      readyDate: isoOffsetDays(-22),
      readyRemarks: "",
      fillingDate: isoOffsetDays(-19),
      submissionDate: isoOffsetDays(-18),
      filledBy: "Operations Manager",
      submissionRemarks: "Submitted before closing",
      submissionReceiptUrl: "",
      submissionReceiptPath: "",
      submissionReceiptName: "",
      supportingDocs: [],
      resultDate: isoOffsetDays(-7),
      resultRemarks: "L2 in financial bid",
      billingCount: 0,
      assignedUserIds: [],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const mKey = currentMonthKey();
  const mLabel = currentMonthLabel();

  const billingRecords = [
    {
      id: "bill_1",
      tenderId: "tnd_3",
      tenderUniqueId: `TND-${year}-0003`,
      tenderNumber: `PWD/BLD/${year}/19`,
      firmId: "firm_1",
      firmName: "Apex Infra & Builders Pvt Ltd",
      partnerId: "",
      partnerName: "",
      departmentId: "dept_1",
      departmentName: "Public Works Department (PWD)",
      tenderValue: 9200000,
      billingMonth: mKey,
      billingMonthLabel: mLabel,
      workOrderNumber: `WO/PWD/${year}/55`,
      workOrderDate: isoOffsetDays(-4),
      moveRemarks: "RA Bill 1",
      status: BILL_STATUS.BILL_SENT,
      holdDate: "",
      holdReason: "",
      resumeRemarks: "",
      billNumber: `INV/${year}/001`,
      billAmount: 1850000,
      departmentSendDate: isoOffsetDays(-2),
      billDocUrl: "",
      billDocPath: "",
      billDocName: "",
      billSendRemarks: "Submitted with measurement book",
      receivedAmount: 0,
      remainingAmount: 1850000,
      lastReceivedDate: "",
      paymentRefNumber: "",
      paymentReceipts: [],
      assignedUserIds: ["user_emp_1"],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const emdRecords = [
    {
      id: "emd_1",
      tenderId: "tnd_4",
      tenderUniqueId: `TND-${year}-0004`,
      tenderNumber: `SEB/SUB/${year}/77`,
      firmId: "firm_2",
      firmName: "Sunrise Electricals & Engineering",
      partnerId: "",
      partnerName: "",
      departmentId: "dept_3",
      departmentName: "State Electricity Board",
      tenderStatus: TENDER_STATUS.TENDER_NOT_RECEIVE,
      emdAmount: 95000,
      status: EMD_STATUS.EMD_PENDING,
      applicationDate: "",
      applicationRefNumber: "",
      applicationDocUrl: "",
      applicationDocPath: "",
      applicationDocName: "",
      applicationRemarks: "",
      receivedDate: "",
      receivedAmount: 0,
      remainingAmount: 95000,
      paymentRefNumber: "",
      receiptUrl: "",
      receiptPath: "",
      receiptName: "",
      receiveRemarks: "",
      assignedUserIds: [],
      createdBy: "user_admin_1",
      createdByName: "Admin User",
      createdAt: now,
      updatedAt: now,
    },
  ];

  const activityLogs = [
    {
      id: "log_1",
      tenderId: "tnd_3",
      tenderUniqueId: `TND-${year}-0003`,
      tenderNumber: `PWD/BLD/${year}/19`,
      previousStatus: TENDER_STATUS.TENDER_FILL,
      newStatus: TENDER_STATUS.TENDER_RECEIVE_RUN,
      actionName: "Tender Result: Receive / Run",
      actionDate: isoOffsetDays(-5),
      performedBy: "user_admin_1",
      performedByName: "Admin User",
      remarks: "Awarded L1",
      entityType: "TENDER",
      entityId: "tnd_3",
      createdAt: now,
    },
    {
      id: "log_2",
      tenderId: "tnd_4",
      tenderUniqueId: `TND-${year}-0004`,
      tenderNumber: `SEB/SUB/${year}/77`,
      previousStatus: TENDER_STATUS.TENDER_FILL,
      newStatus: TENDER_STATUS.TENDER_NOT_RECEIVE,
      actionName: "Tender Result: Not Receive (EMD Tracking Created)",
      actionDate: isoOffsetDays(-7),
      performedBy: "user_admin_1",
      performedByName: "Admin User",
      remarks: "L2 in financial bid",
      entityType: "TENDER",
      entityId: "tnd_4",
      createdAt: now,
    },
  ];

  const notifications = [
    {
      id: "notif_1",
      type: "LOCAL_WELCOME",
      title: "Local Testing Mode Active",
      message: "Demo database initialized. Add, edit, move tenders, bills, and EMD records freely.",
      tenderId: "tnd_1",
      tenderUniqueId: `TND-${year}-0001`,
      link: "/tender-search",
      targetRoles: [USER_ROLES.ADMIN, USER_ROLES.MANAGER, USER_ROLES.EMPLOYEE],
      targetUserIds: [],
      firmId: "",
      departmentId: "",
      readBy: [],
      createdBy: "system",
      createdAt: now,
    },
  ];

  window.localStorage.setItem(`${PREFIX}users`, JSON.stringify(users));
  window.localStorage.setItem(`${PREFIX}firms`, JSON.stringify(firms));
  window.localStorage.setItem(`${PREFIX}partners`, JSON.stringify(partners));
  window.localStorage.setItem(`${PREFIX}departments`, JSON.stringify(departments));
  window.localStorage.setItem(`${PREFIX}workTypes`, JSON.stringify(workTypes));
  window.localStorage.setItem(`${PREFIX}locations`, JSON.stringify(locations));
  window.localStorage.setItem(`${PREFIX}tenders`, JSON.stringify(tenders));
  window.localStorage.setItem(`${PREFIX}billingRecords`, JSON.stringify(billingRecords));
  window.localStorage.setItem(`${PREFIX}emdRecords`, JSON.stringify(emdRecords));
  window.localStorage.setItem(`${PREFIX}activityLogs`, JSON.stringify(activityLogs));
  window.localStorage.setItem(`${PREFIX}notifications`, JSON.stringify(notifications));
  window.localStorage.setItem(
    `${PREFIX}singleton_counters`,
    JSON.stringify({ [`tenders_${year}`]: 4 })
  );
  window.localStorage.setItem(
    `${PREFIX}singleton_settings`,
    JSON.stringify(DEFAULT_COMPANY_SETTINGS)
  );
  window.localStorage.setItem(`${PREFIX}seeded`, "1");
}
