export const TENDER_STATUS = {
  TENDER_SEARCH: "TENDER_SEARCH",
  TENDER_READY: "TENDER_READY",
  TENDER_FILL: "TENDER_FILL",
  TENDER_TECHNICAL_DONE: "TENDER_TECHNICAL_DONE",
  TENDER_TECHNICAL_NOT_DONE: "TENDER_TECHNICAL_NOT_DONE",
  TENDER_FINANCIAL_OPEN: "TENDER_FINANCIAL_OPEN",
  TENDER_BID_AWARD: "TENDER_BID_AWARD",
  TENDER_RECEIVE_RUN: "TENDER_RECEIVE_RUN",
  TENDER_HOLD: "TENDER_HOLD",
  TENDER_END: "TENDER_END",
  TENDER_FINAL_END: "TENDER_FINAL_END",
  TENDER_MAKE_APPLICATION: "TENDER_MAKE_APPLICATION",
  TENDER_APP_SENT: "TENDER_APP_SENT",
  TENDER_AMOUNT_RECEIVED: "TENDER_AMOUNT_RECEIVED",
  TENDER_NOT_RECEIVE: "TENDER_NOT_RECEIVE",
};

export const TENDER_STATUS_LABELS = {
  [TENDER_STATUS.TENDER_SEARCH]: "Tender Search",
  [TENDER_STATUS.TENDER_READY]: "Ready For Action",
  [TENDER_STATUS.TENDER_FILL]: "Tender Fill",
  [TENDER_STATUS.TENDER_TECHNICAL_DONE]: "Technical Done",
  [TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE]: "Technical Not Done",
  [TENDER_STATUS.TENDER_FINANCIAL_OPEN]: "Financial (Open)",
  [TENDER_STATUS.TENDER_BID_AWARD]: "Tender Fight (Bid Award)",
  [TENDER_STATUS.TENDER_RECEIVE_RUN]: "Tender Run",
  [TENDER_STATUS.TENDER_HOLD]: "Tender Hold",
  [TENDER_STATUS.TENDER_END]: "Tender End",
  [TENDER_STATUS.TENDER_FINAL_END]: "100% End",
  [TENDER_STATUS.TENDER_MAKE_APPLICATION]: "Make Application",
  [TENDER_STATUS.TENDER_APP_SENT]: "Application Department Send",
  [TENDER_STATUS.TENDER_AMOUNT_RECEIVED]: "Amount Received",
  [TENDER_STATUS.TENDER_NOT_RECEIVE]: "Tender Fight (Not Award)",
};

export const TENDER_STATUS_COLORS = {
  [TENDER_STATUS.TENDER_SEARCH]: "bg-slate-100 text-slate-700 border-slate-200",
  [TENDER_STATUS.TENDER_READY]: "bg-emerald-50 text-[#0b6e4f] border-emerald-200",
  [TENDER_STATUS.TENDER_FILL]: "bg-indigo-50 text-indigo-700 border-indigo-200",
  [TENDER_STATUS.TENDER_TECHNICAL_DONE]: "bg-teal-50 text-teal-800 border-teal-200",
  [TENDER_STATUS.TENDER_TECHNICAL_NOT_DONE]: "bg-rose-50 text-rose-700 border-rose-200",
  [TENDER_STATUS.TENDER_FINANCIAL_OPEN]: "bg-amber-50 text-amber-800 border-amber-200",
  [TENDER_STATUS.TENDER_BID_AWARD]: "bg-emerald-50 text-[#065f46] border-emerald-300",
  [TENDER_STATUS.TENDER_RECEIVE_RUN]: "bg-emerald-50 text-emerald-700 border-emerald-200",
  [TENDER_STATUS.TENDER_HOLD]: "bg-amber-50 text-amber-700 border-amber-200",
  [TENDER_STATUS.TENDER_END]: "bg-rose-50 text-rose-700 border-rose-200",
  [TENDER_STATUS.TENDER_FINAL_END]: "bg-rose-100 text-rose-900 border-rose-300",
  [TENDER_STATUS.TENDER_MAKE_APPLICATION]: "bg-amber-50 text-amber-900 border-amber-300",
  [TENDER_STATUS.TENDER_APP_SENT]: "bg-indigo-50 text-indigo-900 border-indigo-300",
  [TENDER_STATUS.TENDER_AMOUNT_RECEIVED]: "bg-emerald-100 text-[#065f46] border-emerald-300",
  [TENDER_STATUS.TENDER_NOT_RECEIVE]: "bg-rose-50 text-rose-700 border-rose-200",
};

export const BILL_STATUS = {
  BILL_PENDING: "BILL_PENDING",
  BILL_CURRENT: "BILL_CURRENT",
  BILL_NOT_READY: "BILL_NOT_READY",
  BILL_PROCESS: "BILL_PROCESS",
  BILL_HOLD: "BILL_HOLD",
  BILL_SUPERVISOR: "BILL_SUPERVISOR",
  BILL_SENT: "BILL_SENT",
  BILL_RECEIVED: "BILL_RECEIVED",
  BILL_OVERDUE: "BILL_OVERDUE",
};

export const BILL_STATUS_LABELS = {
  [BILL_STATUS.BILL_PENDING]: "26 Report All Month",
  [BILL_STATUS.BILL_CURRENT]: "Make Current Bill",
  [BILL_STATUS.BILL_NOT_READY]: "Bill Not Ready",
  [BILL_STATUS.BILL_PROCESS]: "Bill Process",
  [BILL_STATUS.BILL_HOLD]: "Bill Office Hold",
  [BILL_STATUS.BILL_SUPERVISOR]: "Send to Supervisor",
  [BILL_STATUS.BILL_SENT]: "Bill Department Send",
  [BILL_STATUS.BILL_RECEIVED]: "Payment Receive",
  [BILL_STATUS.BILL_OVERDUE]: "Bill Date Over Due",
};

export const BILL_STATUS_COLORS = {
  [BILL_STATUS.BILL_PENDING]: "bg-slate-100 text-slate-700 border-slate-200",
  [BILL_STATUS.BILL_CURRENT]: "bg-emerald-50 text-[#065f46] border-emerald-300",
  [BILL_STATUS.BILL_NOT_READY]: "bg-orange-50 text-orange-700 border-orange-200",
  [BILL_STATUS.BILL_PROCESS]: "bg-teal-50 text-teal-800 border-teal-200",
  [BILL_STATUS.BILL_HOLD]: "bg-amber-50 text-amber-700 border-amber-200",
  [BILL_STATUS.BILL_SUPERVISOR]: "bg-indigo-50 text-indigo-700 border-indigo-200",
  [BILL_STATUS.BILL_SENT]: "bg-emerald-50 text-[#0b6e4f] border-emerald-200",
  [BILL_STATUS.BILL_RECEIVED]: "bg-emerald-50 text-emerald-700 border-emerald-200",
  [BILL_STATUS.BILL_OVERDUE]: "bg-rose-50 text-rose-700 border-rose-200",
};

export const OVERDUE_TIME_STAGE = {
  PENDING: "PENDING",
  PF_ESIC: "PF_ESIC",
  GST: "GST",
  EDITING: "EDITING",
  CALLING_1: "CALLING_1",
  CALLING_2: "CALLING_2",
  CALLING_3: "CALLING_3",
  CALLING_4: "CALLING_4",
};

export const OVERDUE_TIME_STAGE_LABELS = {
  [OVERDUE_TIME_STAGE.PENDING]: "Bill Date Over Due",
  [OVERDUE_TIME_STAGE.PF_ESIC]: "PF / ESIC (Arti mam)",
  [OVERDUE_TIME_STAGE.GST]: "GST (Arti mam)",
  [OVERDUE_TIME_STAGE.EDITING]: "Editing (Naveen Sir)",
  [OVERDUE_TIME_STAGE.CALLING_1]: "Calling 1 - Ummed Sir",
  [OVERDUE_TIME_STAGE.CALLING_2]: "Calling 2 - Rakshit Sir",
  [OVERDUE_TIME_STAGE.CALLING_3]: "Calling 3 - Arti mam",
  [OVERDUE_TIME_STAGE.CALLING_4]: "Calling 4 - Sharvan Sir",
};

export const EMD_STATUS = {
  EMD_PENDING: "EMD_PENDING",
  EMD_SENT: "EMD_SENT",
  EMD_RECEIVED: "EMD_RECEIVED",
};

export const EMD_STATUS_LABELS = {
  [EMD_STATUS.EMD_PENDING]: "EMD Pending",
  [EMD_STATUS.EMD_SENT]: "EMD Sent to Dept",
  [EMD_STATUS.EMD_RECEIVED]: "EMD Received",
};

export const EMD_STATUS_COLORS = {
  [EMD_STATUS.EMD_PENDING]: "bg-amber-50 text-amber-700 border-amber-200",
  [EMD_STATUS.EMD_SENT]: "bg-emerald-50 text-[#0b6e4f] border-emerald-200",
  [EMD_STATUS.EMD_RECEIVED]: "bg-emerald-50 text-emerald-700 border-emerald-200",
};

export const USER_ROLES = {
  ADMIN: "ADMIN",
  MANAGER: "MANAGER",
  EMPLOYEE: "EMPLOYEE",
};

export const USER_ROLE_LABELS = {
  [USER_ROLES.ADMIN]: "Admin",
  [USER_ROLES.MANAGER]: "Manager",
  [USER_ROLES.EMPLOYEE]: "Employee",
};

export const DEFAULT_WORK_TYPES = [
  "Civil Work",
  "Electrical Work",
  "Construction",
  "Road Work",
  "Maintenance",
  "Supply",
  "Other",
];

export const DEFAULT_COMPANY_SETTINGS = {
  companyName: "Apex Tender Corp",
  shortName: "TenderFlow",
  tagline: "Government & Private Tender Operations",
  address: "",
  phone: "",
  email: "",
  gstNumber: "",
  closingAlertDays: 5,
};
