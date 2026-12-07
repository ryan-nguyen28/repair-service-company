"use client";

import { Textarea } from "@/components/ui/textarea";
import { FormField, errProps } from "@/components/form-field";
import { JOB_STATUSES, JOB_STATUS_HINT, JOB_STATUS_LABEL, type JobStatus } from "@/lib/constants";
import { cn } from "@/lib/utils";

type Props = {
  idPrefix: string;
  status: JobStatus;
  cancelReason: string;
  onChange: (v: { status: JobStatus; cancelReason: string }) => void;
  errors: Record<string, string>;
  /** Trạng thái không cho chọn (VD: tạo mới không được chọn Hoàn thành) */
  disabledStatuses?: JobStatus[];
};

/** Chọn trạng thái bằng nút lớn — dễ bấm trên điện thoại. */
export function StatusField({ idPrefix, status, cancelReason, onChange, errors, disabledStatuses = [] }: Props) {
  const reasonId = `${idPrefix}-cancelReason`;
  return (
    <div className="space-y-3">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">
          Trạng thái <span className="text-destructive">*</span>
        </legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
          {JOB_STATUSES.map((s) => {
            const disabled = disabledStatuses.includes(s);
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={status === s}
                disabled={disabled}
                title={JOB_STATUS_HINT[s]}
                onClick={() => onChange({ status: s, cancelReason })}
                className={cn(
                  "rounded-lg border px-3 py-2 text-left text-sm transition-colors disabled:cursor-not-allowed disabled:opacity-40",
                  status === s ? "border-primary bg-primary/5 ring-2 ring-primary/30" : "hover:bg-muted",
                )}
              >
                <span className="block font-medium">{JOB_STATUS_LABEL[s]}</span>
                <span className="block text-xs text-muted-foreground">{JOB_STATUS_HINT[s]}</span>
              </button>
            );
          })}
        </div>
        {errors.status && <p className="mt-1 text-xs text-destructive">{errors.status}</p>}
      </fieldset>
      {status === "cancelled" && (
        <FormField id={reasonId} label="Lý do hủy" error={errors.cancelReason}>
          <Textarea
            id={reasonId}
            rows={2}
            maxLength={500}
            value={cancelReason}
            placeholder="VD: Khách hoãn, hẹn lại tuần sau"
            onChange={(e) => onChange({ status, cancelReason: e.target.value })}
            {...errProps(reasonId, errors.cancelReason)}
          />
        </FormField>
      )}
    </div>
  );
}
