/** Trạng thái yêu cầu — xem features/constants/jobStatus.md */
export const JOB_STATUSES = ["waiting", "in_progress", "done", "cancelled"] as const;
export type JobStatus = (typeof JOB_STATUSES)[number];

export const JOB_STATUS_LABEL: Record<JobStatus, string> = {
  waiting: "Đợi",
  in_progress: "Đang làm",
  done: "Hoàn thành",
  cancelled: "Hủy",
};

export const JOB_STATUS_HINT: Record<JobStatus, string> = {
  waiting: "Chưa làm, có thể để hôm khác",
  in_progress: "Đang thực hiện hoặc làm trong hôm nay",
  done: "Xong công việc, bao gồm cả thu/chi",
  cancelled: "Hủy việc và có lý do",
};

/** Employee chỉ được sửa yêu cầu ở các trạng thái này */
export const EMPLOYEE_EDITABLE: readonly JobStatus[] = ["waiting", "in_progress"];

export const MONEY_KINDS = ["income", "expense"] as const;
export type MoneyKind = (typeof MONEY_KINDS)[number];
export const MONEY_KIND_LABEL: Record<MoneyKind, string> = { income: "Thu", expense: "Chi" };

export function requestCode(code: number): string {
  return `YC-${String(code).padStart(4, "0")}`;
}
