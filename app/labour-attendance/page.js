"use client";

import { useState, useEffect, useMemo, Suspense } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarCheck,
  Search,
  Eye,
  Calendar,
  Upload,
  Image as ImageIcon,
  Trash2,
  Maximize2,
  Download,
  FileText,
} from "lucide-react";
import { DashboardShell } from "@/components/layout/DashboardShell";
import {
  useHubContext,
  matchesHubContext,
} from "@/components/layout/PageContextBar";
import { Modal } from "@/components/common/Modal";
import { EmptyState } from "@/components/common/EmptyState";
import { LoadingSpinner } from "@/components/common/LoadingSpinner";
import {
  Pagination,
  PageSizeSelect,
  resolvePageSize,
} from "@/components/common/Pagination";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/contexts/ToastContext";
import { BILL_STATUS, USER_ROLES } from "@/constants/tenderConstants";
import { subscribeToBillingRecords } from "@/services/billingService";
import { subscribeToTenders } from "@/services/tenderService";
import {
  LABOUR_STAGE,
  getLabourStage,
  subscribeToLabourRecords,
  subscribeToAllLabourAttendance,
  uploadTenderAttendancePhotos,
  deleteTenderAttendancePhoto,
} from "@/services/labourService";
import {
  formatDate,
  formatMonthLabel,
  getCurrentMonthKey,
} from "@/utils/formatters";

function LabourAttendanceTendersContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { userProfile } = useAuth();
  const toast = useToast();
  const hubContext = useHubContext();

  const monthParam = searchParams?.get("month") || "";

  const [bills, setBills] = useState([]);
  const [tenderMap, setTenderMap] = useState({});
  const [labourRecords, setLabourRecords] = useState([]);
  const [attendanceDocs, setAttendanceDocs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [selectedAttendanceFilter, setSelectedAttendanceFilter] =
    useState("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [uploadTargetBill, setUploadTargetBill] = useState(null);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [deletingPhotoId, setDeletingPhotoId] = useState("");
  const [previewPhoto, setPreviewPhoto] = useState(null);

  useEffect(() => {
    if (!userProfile) return;
    const unsubB = subscribeToBillingRecords((list) => {
      if (
        userProfile.role === USER_ROLES.ADMIN ||
        userProfile.role === USER_ROLES.MANAGER
      ) {
        setBills(list);
      } else {
        const uid = userProfile.uid || userProfile.id;
        const firms = userProfile.assignedFirmIds || [];
        const depts = userProfile.assignedDepartmentIds || [];
        if (firms.length === 0 && depts.length === 0) {
          setBills(list);
        } else {
          setBills(
            list.filter(
              (b) =>
                b.createdBy === uid ||
                (b.assignedUserIds || []).includes(uid) ||
                firms.includes(b.firmId) ||
                depts.includes(b.departmentId)
            )
          );
        }
      }
      setLoading(false);
    });
    const unsubT = subscribeToTenders((list) => {
      const map = {};
      list.forEach((t) => {
        map[t.id] = t;
      });
      setTenderMap(map);
    });
    const unsubL = subscribeToLabourRecords((list) => {
      setLabourRecords(list);
    });
    const unsubA = subscribeToAllLabourAttendance((docs) => {
      setAttendanceDocs(docs);
    });
    return () => {
      unsubB();
      unsubT();
      unsubL();
      unsubA();
    };
  }, [userProfile]);

  const activeWorkerCountByTender = useMemo(() => {
    const counts = {};
    labourRecords.forEach((r) => {
      if (!r.tenderId || getLabourStage(r) === LABOUR_STAGE.LEFT) return;
      counts[r.tenderId] = (counts[r.tenderId] || 0) + 1;
    });
    return counts;
  }, [labourRecords]);

  const attendanceCountByTenderMonth = useMemo(() => {
    const counts = {};
    attendanceDocs.forEach((doc) => {
      if (!doc?.tenderId || !doc?.monthKey) return;
      const markedCount = Object.values(doc.entries || {}).filter(
        (e) =>
          String(e?.salaryAtt ?? "").trim() !== "" ||
          String(e?.pfAtt ?? "").trim() !== ""
      ).length;
      if (markedCount > 0) {
        counts[`${doc.tenderId}_${doc.monthKey}`] = markedCount;
      }
    });
    return counts;
  }, [attendanceDocs]);

  const photosByTenderMonth = useMemo(() => {
    const map = {};
    attendanceDocs.forEach((doc) => {
      if (!doc?.tenderId || !doc?.monthKey) return;
      if (Array.isArray(doc.attendancePhotos) && doc.attendancePhotos.length > 0) {
        map[`${doc.tenderId}_${doc.monthKey}`] = doc.attendancePhotos;
      }
    });
    return map;
  }, [attendanceDocs]);

  // All entries sent from 26 Report All Month to Current Bill & Labour Record
  const scopedSentBills = useMemo(
    () =>
      bills.filter(
        (b) =>
          b.status !== BILL_STATUS.BILL_PENDING &&
          matchesHubContext(b, hubContext)
      ),
    [bills, hubContext]
  );

  const effectiveLabourMonth = useMemo(() => {
    if (monthParam === "ALL") return "";
    if (monthParam) return monthParam;
    const curr = getCurrentMonthKey();
    const months = Array.from(
      new Set(
        scopedSentBills
          .map((b) => b.billingMonth)
          .filter((mk) => mk && /^\d{4}-\d{2}$/.test(mk))
      )
    ).sort((a, b) => a.localeCompare(b));
    if (months.includes(curr)) return curr;
    return months[0] || "";
  }, [monthParam, scopedSentBills]);

  const monthScopedBills = useMemo(() => {
    if (!effectiveLabourMonth) return scopedSentBills;
    return scopedSentBills.filter((b) => b.billingMonth === effectiveLabourMonth);
  }, [scopedSentBills, effectiveLabourMonth]);

  const attendanceAddedOptions = useMemo(() => {
    const seen = new Set();
    const list = [];
    monthScopedBills.forEach((b) => {
      const key = `${b.tenderId}__${b.billingMonth || ""}`;
      const markedCount =
        attendanceCountByTenderMonth[`${b.tenderId}_${b.billingMonth || ""}`] ||
        0;
      if (markedCount <= 0 || seen.has(key)) return;
      seen.add(key);
      const linked = tenderMap[b.tenderId];
      const dept = b.departmentName || linked?.departmentName || "-";
      const loc = b.location || linked?.location || "";
      list.push({
        key,
        tenderId: b.tenderId,
        tenderUniqueId: b.tenderUniqueId || "-",
        billingMonth: b.billingMonth || "",
        dept,
        loc,
        markedCount,
      });
    });
    return list.sort((a, b) =>
      String(a.tenderUniqueId || "").localeCompare(
        String(b.tenderUniqueId || ""),
        undefined,
        { numeric: true, sensitivity: "base" }
      )
    );
  }, [monthScopedBills, attendanceCountByTenderMonth, tenderMap]);

  const effectiveAttendanceFilter =
    selectedAttendanceFilter === "ALL" ||
    selectedAttendanceFilter === "ADDED" ||
    attendanceAddedOptions.some((o) => o.key === selectedAttendanceFilter)
      ? selectedAttendanceFilter
      : "ALL";

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return monthScopedBills
      .filter((b) => {
        const filterKey = `${b.tenderId}__${b.billingMonth || ""}`;
        const markedCount =
          attendanceCountByTenderMonth[`${b.tenderId}_${b.billingMonth || ""}`] ||
          0;
        if (effectiveAttendanceFilter === "ADDED") {
          if (markedCount <= 0) return false;
        } else if (effectiveAttendanceFilter !== "ALL") {
          if (filterKey !== effectiveAttendanceFilter) return false;
        }
        if (!q) return true;
        const linked = tenderMap[b.tenderId];
        return (
          (b.tenderUniqueId || "").toLowerCase().includes(q) ||
          (b.tenderNumber || "").toLowerCase().includes(q) ||
          (b.firmName || "").toLowerCase().includes(q) ||
          (b.partnerName || "").toLowerCase().includes(q) ||
          (b.location || linked?.location || "").toLowerCase().includes(q) ||
          (b.workTypeName || linked?.workTypeName || "")
            .toLowerCase()
            .includes(q) ||
          (b.departmentName || linked?.departmentName || "")
            .toLowerCase()
            .includes(q) ||
          (b.billingMonthLabel || formatMonthLabel(b.billingMonth))
            .toLowerCase()
            .includes(q)
        );
      })
      .slice()
      .sort((a, b) => {
        const monthCmp = (b.billingMonth || "").localeCompare(
          a.billingMonth || ""
        );
        if (monthCmp !== 0) return monthCmp;
        return String(b.tenderUniqueId || "").localeCompare(
          String(a.tenderUniqueId || ""),
          undefined,
          { numeric: true, sensitivity: "base" }
        );
      });
  }, [
    monthScopedBills,
    effectiveAttendanceFilter,
    attendanceCountByTenderMonth,
    search,
    tenderMap,
  ]);

  const totalFilteredMarkedTenders = useMemo(
    () =>
      filtered.filter(
        (b) =>
          (attendanceCountByTenderMonth[
            `${b.tenderId}_${b.billingMonth || ""}`
          ] || 0) > 0
      ).length,
    [filtered, attendanceCountByTenderMonth]
  );

  const totalFilteredPhotoTenders = useMemo(
    () =>
      filtered.filter(
        (b) =>
          (
            photosByTenderMonth[
              `${b.tenderId}_${b.billingMonth || getCurrentMonthKey()}`
            ] || []
          ).length > 0
      ).length,
    [filtered, photosByTenderMonth]
  );

  const activeUploadMonthKey = uploadTargetBill
    ? uploadTargetBill.billingMonth || getCurrentMonthKey()
    : "";
  const activeUploadPhotos = useMemo(() => {
    if (!uploadTargetBill) return [];
    return (
      photosByTenderMonth[
        `${uploadTargetBill.tenderId}_${activeUploadMonthKey}`
      ] || []
    );
  }, [uploadTargetBill, activeUploadMonthKey, photosByTenderMonth]);

  const handleUploadPhotos = async (fileList) => {
    if (!uploadTargetBill || !fileList || fileList.length === 0) return;
    setUploadingPhotos(true);
    try {
      await uploadTenderAttendancePhotos(
        {
          tenderId: uploadTargetBill.tenderId,
          tenderUniqueId: uploadTargetBill.tenderUniqueId,
          monthKey: activeUploadMonthKey,
          files: fileList,
          existingPhotos: activeUploadPhotos,
        },
        userProfile
      );
      toast.success(
        `${fileList.length} attendance photo(s) uploaded for ${uploadTargetBill.tenderUniqueId}.`
      );
    } catch (err) {
      toast.error(err?.message || "Failed to upload attendance photo.");
    } finally {
      setUploadingPhotos(false);
    }
  };

  const handleDeletePhoto = async (photo) => {
    if (!uploadTargetBill || !photo) return;
    const pid = photo.id || photo.url;
    setDeletingPhotoId(pid);
    try {
      await deleteTenderAttendancePhoto(
        {
          tenderId: uploadTargetBill.tenderId,
          monthKey: activeUploadMonthKey,
          photo,
          existingPhotos: activeUploadPhotos,
        },
        userProfile
      );
      toast.success("Attendance photo deleted.");
    } catch (err) {
      toast.error(err?.message || "Failed to delete attendance photo.");
    } finally {
      setDeletingPhotoId("");
    }
  };

  const effectivePageSize = resolvePageSize(pageSize, filtered.length);
  const paginated = filtered.slice(
    (page - 1) * effectivePageSize,
    page * effectivePageSize
  );

  const handleOpenTenderAttendance = (bill) => {
    const monthQuery = bill.billingMonth ? `&month=${bill.billingMonth}` : "";
    router.push(
      `/labour-attendance/work?tenderId=${bill.tenderId}${monthQuery}&tab=attendance`
    );
  };

  return (
    <DashboardShell>
      <div className="space-y-4">
        {/* Search, Attendance Added Dropdown & Pagination Bar */}
        <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
          <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1">
            <div className="relative flex-1 max-w-sm">
              <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search Unique ID, Month, Firm, Partner, Location, Work Type, Dept..."
                className="w-full pl-9 pr-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-[#0b6e4f]"
              />
            </div>

            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-[#063b2b] whitespace-nowrap">
                <CalendarCheck className="h-3.5 w-3.5 text-[#0b6e4f]" />
                Attendance Added:
              </span>
              <select
                value={effectiveAttendanceFilter}
                onChange={(e) => {
                  setSelectedAttendanceFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-2 text-xs font-semibold text-slate-800 bg-emerald-50/70 border border-emerald-300 rounded-lg focus:outline-none focus:border-[#0b6e4f] max-w-xs sm:max-w-sm cursor-pointer"
              >
                <option value="ALL">
                  All Tenders ({monthScopedBills.length})
                </option>
                <option value="ADDED">
                  Only Attendance Added ({attendanceAddedOptions.length})
                </option>
                {attendanceAddedOptions.map((opt, idx) => {
                  const deptLabel =
                    opt.dept.length > 32
                      ? `${opt.dept.slice(0, 32)}...`
                      : opt.dept;
                  return (
                    <option key={opt.key} value={opt.key}>
                      {idx + 1}. {opt.tenderUniqueId} - {deptLabel}
                      {opt.loc ? ` (${opt.loc})` : ""} [{opt.markedCount}{" "}
                      Attendance]
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          <PageSizeSelect
            value={pageSize}
            onChange={(nextSize) => {
              setPageSize(nextSize);
              setPage(1);
            }}
            label="Show Tenders:"
            suffix=""
          />
        </div>

        {/* Tenders Table */}
        {loading ? (
          <LoadingSpinner label="Loading month-wise tenders for labour attendence..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={CalendarCheck}
            title="No related tenders found"
            description="26 Report All Month se 'Send to Current Bill & Labour Record' karne ke baad tenders yahan month-wise show honge."
          />
        ) : (
          <div className="ledger-table-wrap">
            <div className="overflow-x-auto">
              <table className="ledger-table">
                <thead>
                  <tr className="ledger-num-row">
                    <th className="w-12 text-center">S.No</th>
                    <th>1</th>
                    <th>2</th>
                    <th>3</th>
                    <th>4</th>
                    <th>5</th>
                    <th className="text-center">6</th>
                    <th className="text-center">7</th>
                    <th className="text-right">8</th>
                  </tr>
                  <tr className="ledger-head-row">
                    <th className="text-center">SN</th>
                    <th>Unique ID</th>
                    <th>Month</th>
                    <th>Firm</th>
                    <th>Partner</th>
                    <th>Location, Dept &amp; Work Type</th>
                    <th className="text-center">Attendance</th>
                    <th className="text-center">Upload Attendance</th>
                    <th className="text-right">Action</th>
                  </tr>
                </thead>
                <tbody>
                  <tr className="ledger-total-row">
                    <td className="text-center">TOTAL</td>
                    <td colSpan={5}>{filtered.length} Tender(s)</td>
                    <td className="text-center whitespace-nowrap">
                      {totalFilteredMarkedTenders} Added
                    </td>
                    <td className="text-center whitespace-nowrap">
                      {totalFilteredPhotoTenders} Uploaded
                    </td>
                    <td />
                  </tr>
                  {paginated.map((b, idx) => {
                    const linked = tenderMap[b.tenderId];
                    const monthLabel =
                      b.billingMonthLabel &&
                      !/^\d{4}-\d{2}$/.test(b.billingMonthLabel)
                        ? b.billingMonthLabel
                        : formatMonthLabel(b.billingMonth);
                    const workerCount = activeWorkerCountByTender[b.tenderId] || 0;
                    const markedCount =
                      attendanceCountByTenderMonth[
                        `${b.tenderId}_${b.billingMonth || ""}`
                      ] || 0;
                    const rowPhotos =
                      photosByTenderMonth[
                        `${b.tenderId}_${b.billingMonth || getCurrentMonthKey()}`
                      ] || [];
                    return (
                      <tr key={b.id}>
                        <td className="text-center font-semibold text-slate-600">
                          {filtered.length -
                            ((page - 1) * effectivePageSize + idx)}
                        </td>
                        <td className="whitespace-nowrap">
                          <Link
                            href={`/tenders?id=${b.tenderId}`}
                            className="font-mono font-bold text-[#0b6e4f] hover:underline"
                          >
                            {b.tenderUniqueId || "-"}
                          </Link>
                        </td>
                        <td className="whitespace-nowrap">
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 text-[#063b2b] border border-emerald-200 text-[11px] font-semibold">
                            <Calendar className="h-3 w-3 text-[#0b6e4f]" />
                            {monthLabel}
                          </span>
                        </td>
                        <td className="font-semibold text-slate-900">
                          {b.firmName || "-"}
                        </td>
                        <td className="text-slate-700 font-medium">
                          {b.partnerName || "Direct"}
                        </td>
                        <td>
                          <div className="font-semibold text-slate-900">
                            {b.departmentName || linked?.departmentName || "-"}
                          </div>
                          <div className="text-[11px] text-[#0b6e4f] font-medium">
                            {b.workTypeName || linked?.workTypeName || "-"}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            Loc: {b.location || linked?.location || "-"}
                          </div>
                        </td>
                        <td className="text-center whitespace-nowrap">
                          {markedCount > 0 ? (
                            <span
                              className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-100 text-[#063b2b] border border-emerald-300 text-[11px] font-bold"
                              title="Attendance Added"
                            >
                              <CalendarCheck className="h-3 w-3 text-[#0b6e4f]" />
                              {markedCount} Added
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400 font-medium">
                              -
                            </span>
                          )}
                        </td>
                        <td className="text-center whitespace-nowrap">
                          <button
                            type="button"
                            onClick={() => setUploadTargetBill(b)}
                            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                              rowPhotos.length > 0
                                ? "bg-emerald-50 hover:bg-emerald-100 text-[#063b2b] border-emerald-300"
                                : "bg-amber-50 hover:bg-amber-100 text-amber-900 border-amber-300"
                            }`}
                            title="Upload or View Attendance Photo"
                          >
                            {rowPhotos.length > 0 ? (
                              <>
                                <ImageIcon className="h-3.5 w-3.5 text-[#0b6e4f]" />
                                <span>{rowPhotos.length} Photo(s)</span>
                              </>
                            ) : (
                              <>
                                <Upload className="h-3.5 w-3.5 text-amber-700" />
                                <span>Upload Photo</span>
                              </>
                            )}
                          </button>
                        </td>
                        <td className="text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <Link
                              href={`/tenders?id=${b.tenderId}`}
                              className="p-1.5 text-slate-500 hover:text-[#0b6e4f] hover:bg-emerald-50 rounded-md"
                              title="View Tender Details"
                            >
                              <Eye className="h-4 w-4" />
                            </Link>
                            <button
                              type="button"
                              onClick={() => handleOpenTenderAttendance(b)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#063b2b] hover:bg-[#0b5a41] text-white text-xs font-bold rounded-lg shadow-xs transition-colors cursor-pointer"
                            >
                              <CalendarCheck className="h-3.5 w-3.5" />
                              <span>Labour Attendence</span>
                              <span className="px-1.5 py-0.5 rounded-full bg-white text-[#063b2b] text-[10px] font-extrabold tabular-nums">
                                {workerCount}
                              </span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <Pagination
              currentPage={page}
              totalItems={filtered.length}
              pageSize={pageSize}
              onPageChange={setPage}
              onPageSizeChange={(nextSize) => {
                setPageSize(nextSize);
                setPage(1);
              }}
            />
          </div>
        )}
      </div>

      {/* Upload / View Attendance Photos Modal */}
      <Modal
        isOpen={Boolean(uploadTargetBill)}
        onClose={() => {
          if (!uploadingPhotos) setUploadTargetBill(null);
        }}
        title={
          uploadTargetBill
            ? `Upload Attendance Photo — ${uploadTargetBill.tenderUniqueId || ""}`
            : "Upload Attendance Photo"
        }
        subtitle={
          uploadTargetBill
            ? `${formatMonthLabel(activeUploadMonthKey)} • ${uploadTargetBill.firmName || "-"} • ${uploadTargetBill.departmentName || "-"} (${uploadTargetBill.location || "-"})`
            : ""
        }
        size="lg"
        footer={
          <button
            type="button"
            onClick={() => setUploadTargetBill(null)}
            className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            Close
          </button>
        }
      >
        <div className="space-y-4">
          <label className="flex flex-col items-center justify-center gap-2 p-5 border-2 border-dashed border-emerald-300 bg-emerald-50/50 hover:bg-emerald-50 rounded-xl cursor-pointer transition-colors">
            <div className="h-10 w-10 rounded-full bg-emerald-100 text-[#0b6e4f] flex items-center justify-center">
              <Upload className="h-5 w-5" />
            </div>
            <div className="text-center">
              <p className="text-xs font-bold text-[#063b2b]">
                {uploadingPhotos
                  ? "Uploading attendance photo(s)..."
                  : "Click to select attendance photo(s) or PDF"}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                Supports JPG, PNG, WEBP, PDF (you can select multiple files at once)
              </p>
            </div>
            <input
              type="file"
              accept="image/*,.pdf"
              multiple
              disabled={uploadingPhotos}
              onChange={(e) => {
                const chosen = Array.from(e.target.files || []);
                e.target.value = "";
                if (chosen.length > 0) {
                  handleUploadPhotos(chosen);
                }
              }}
              className="hidden"
            />
          </label>

          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs font-bold text-slate-700">
              <span>Uploaded Attendance Photos ({activeUploadPhotos.length})</span>
            </div>

            {activeUploadPhotos.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-400 border border-slate-200 rounded-xl bg-slate-50">
                Abhi koi attendance photo upload nahi hui hai.
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {activeUploadPhotos.map((photo) => {
                  const pid = photo.id || photo.url;
                  const isPdf =
                    (photo.contentType || "").toLowerCase().includes("pdf") ||
                    (photo.name || "").toLowerCase().endsWith(".pdf");
                  return (
                    <div
                      key={pid}
                      className="border border-slate-200 rounded-xl overflow-hidden bg-white shadow-2xs flex flex-col"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewPhoto(photo)}
                        className="block w-full h-40 bg-slate-100 flex items-center justify-center overflow-hidden group cursor-pointer"
                        title="Click to View Full Photo"
                      >
                        {isPdf ? (
                          <div className="flex flex-col items-center gap-1.5 text-slate-600">
                            <FileText className="h-9 w-9 text-[#0b6e4f]" />
                            <span className="text-[11px] font-semibold">
                              PDF Document
                            </span>
                          </div>
                        ) : (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={photo.url}
                            alt={photo.name || "Attendance Photo"}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                          />
                        )}
                      </button>
                      <div className="p-2.5 flex items-center justify-between gap-2 border-t border-slate-100">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold text-slate-800 truncate">
                            {photo.name || "Attendance Photo"}
                          </p>
                          <p className="text-[10px] text-slate-400 truncate">
                            {photo.uploadedAt
                              ? formatDate(photo.uploadedAt)
                              : ""}{" "}
                            {photo.uploadedByName
                              ? `• ${photo.uploadedByName}`
                              : ""}
                          </p>
                        </div>
                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewPhoto(photo)}
                            className="p-1.5 text-[#0b6e4f] hover:bg-emerald-50 rounded-md cursor-pointer"
                            title="View Full Photo"
                          >
                            <Maximize2 className="h-3.5 w-3.5" />
                          </button>
                          <a
                            href={photo.url}
                            download={photo.name || "attendance-photo"}
                            className="p-1.5 text-slate-600 hover:bg-slate-100 rounded-md"
                            title="Download"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </a>
                          <button
                            type="button"
                            disabled={deletingPhotoId === pid}
                            onClick={() => handleDeletePhoto(photo)}
                            className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-md disabled:opacity-50 cursor-pointer"
                            title="Delete Photo"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </Modal>

      {/* Full-Size Preview Modal */}
      <Modal
        isOpen={Boolean(previewPhoto)}
        onClose={() => setPreviewPhoto(null)}
        title={previewPhoto?.name || "Attendance Photo"}
        size="xl"
        footer={
          <div className="flex items-center justify-between w-full">
            <a
              href={previewPhoto?.url || "#"}
              download={previewPhoto?.name || "attendance-photo"}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#0b6e4f] hover:bg-[#08523b] rounded-lg"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download</span>
            </a>
            <button
              type="button"
              onClick={() => setPreviewPhoto(null)}
              className="px-4 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              Close
            </button>
          </div>
        }
      >
        {previewPhoto &&
          ((previewPhoto.contentType || "").toLowerCase().includes("pdf") ||
          (previewPhoto.name || "").toLowerCase().endsWith(".pdf") ? (
            <iframe
              src={previewPhoto.url}
              title={previewPhoto.name || "PDF Preview"}
              className="w-full h-[70vh] rounded-lg border border-slate-200"
            />
          ) : (
            <div className="flex items-center justify-center bg-slate-100 rounded-lg p-2 max-h-[75vh] overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={previewPhoto.url}
                alt={previewPhoto.name || "Attendance Photo"}
                className="max-w-full max-h-[70vh] object-contain rounded"
              />
            </div>
          ))}
      </Modal>
    </DashboardShell>
  );
}

export default function LabourAttendancePage() {
  return (
    <Suspense
      fallback={<LoadingSpinner label="Loading labour attendence tenders..." />}
    >
      <LabourAttendanceTendersContent />
    </Suspense>
  );
}
