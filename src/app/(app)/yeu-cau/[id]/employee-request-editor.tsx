"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { LockIcon, SaveIcon, Undo2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import {
  MoneyLinesEditor,
  MoneyLinesView,
  draftsToInput,
  Totals,
  linesToDrafts,
  sumLines,
  type LineDraft,
} from "@/components/money-lines-editor";
import { RequestInfoView } from "@/components/request-info-view";
import { StatusField } from "@/components/status-field";
import { EMPLOYEE_EDITABLE, JOB_STATUS_LABEL, type JobStatus } from "@/lib/constants";
import { formatVnd } from "@/lib/format";
import { employeeUpdateSchema, fieldErrors, type EmployeeUpdateInput } from "@/lib/validation";
import { employeeUpdateRequest } from "@/server/request-actions";
import type { RequestDetail } from "@/server/request-queries";

export function EmployeeRequestEditor({ request: req, userId }: { request: RequestDetail; userId: string }) {
  const router = useRouter();
  const editable = EMPLOYEE_EDITABLE.includes(req.status);

  // Server chỉ trả về khoản của chính employee; lọc lại phòng hờ
  const mine = useMemo(() => req.lines.filter((l) => l.createdById === userId), [req.lines, userId]);
  const initialLines = useMemo(() => linesToDrafts(mine), [mine]);
  const [lines, setLines] = useState<LineDraft[]>(initialLines);
  const [status, setStatus] = useState<JobStatus>(req.status);
  const [cancelReason, setCancelReason] = useState(req.cancelReason ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toSave, setToSave] = useState<EmployeeUpdateInput | null>(null);
  const [pending, startTransition] = useTransition();

  const dirty =
    status !== req.status ||
    (status === "cancelled" && cancelReason !== (req.cancelReason ?? "")) ||
    JSON.stringify(draftsToInput(lines)) !== JSON.stringify(draftsToInput(initialLines));

  function reset() {
    setLines(initialLines);
    setStatus(req.status);
    setCancelReason(req.cancelReason ?? "");
    setErrors({});
  }

  function requestSave() {
    const res = employeeUpdateSchema.safeParse({
      status,
      cancelReason,
      lines: draftsToInput(lines),
      version: req.version,
    });
    if (!res.success) {
      setErrors(fieldErrors(res.error));
      toast.error(res.error.issues[0]?.message ?? "Kiểm tra lại thông tin");
      return;
    }
    setErrors({});
    setToSave(res.data);
  }

  function doSave() {
    if (!toSave) return;
    startTransition(async () => {
      const res = await employeeUpdateRequest(req.id, toSave);
      setToSave(null);
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }
      toast.success("Đã cập nhật yêu cầu");
      router.refresh();
    });
  }

  const totals = sumLines(lines);
  const removedCount = mine.filter((m) => !lines.some((l) => l.id === m.id)).length;
  const locking = toSave && !EMPLOYEE_EDITABLE.includes(toSave.status);

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Thông tin yêu cầu</CardTitle>
        </CardHeader>
        <CardContent>
          <RequestInfoView request={req} />
        </CardContent>
      </Card>

      {editable ? (
        <>
          <Card>
            <CardHeader>
              <CardTitle>Thu/Chi của tôi</CardTitle>
              <CardDescription>
                Chỉ hiện các khoản do bạn nhập. Khoản chi bắt buộc ghi rõ nguồn chi. Bạn có thể thêm, sửa,
                xoá khoản của mình khi yêu cầu đang Đợi hoặc Đang làm.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <MoneyLinesEditor
                idPrefix="emp"
                lines={lines}
                onChange={setLines}
                errors={errors}
                hideTotals
                emptyText="Bạn chưa nhập khoản thu/chi nào."
              />
            </CardContent>
          </Card>
          <Totals {...totals} />
          <Card>
            <CardHeader>
              <CardTitle>Cập nhật trạng thái</CardTitle>
            </CardHeader>
            <CardContent>
              <StatusField
                idPrefix="emp"
                status={status}
                cancelReason={cancelReason}
                onChange={(v) => {
                  setStatus(v.status);
                  setCancelReason(v.cancelReason);
                }}
                errors={errors}
              />
            </CardContent>
          </Card>

          {/* Thanh lưu cố định dưới cùng — dễ bấm trên điện thoại */}
          <div className="sticky bottom-0 -mx-4 flex gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur sm:justify-end">
            <Button variant="outline" size="lg" disabled={!dirty || pending} onClick={reset}>
              <Undo2Icon /> Hoàn tác
            </Button>
            <Button size="lg" className="flex-1 sm:flex-none" disabled={!dirty || pending} onClick={requestSave}>
              <SaveIcon /> Lưu cập nhật
            </Button>
          </div>
        </>
      ) : (
        <Card>
          <CardHeader>
            <CardTitle>Thu/Chi của tôi</CardTitle>
            <CardDescription className="flex items-center gap-1.5">
              <LockIcon className="size-3.5" /> Yêu cầu đã {JOB_STATUS_LABEL[req.status]}. Chỉ Admin có thể sửa.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <MoneyLinesView lines={mine} emptyText="Bạn không nhập khoản thu/chi nào." />
          </CardContent>
        </Card>
      )}

      <ConfirmDialog
        open={toSave !== null}
        onOpenChange={(o) => !o && setToSave(null)}
        title="Lưu cập nhật yêu cầu?"
        confirmLabel="Xác nhận lưu"
        pending={pending}
        onConfirm={doSave}
      >
        {toSave && (
          <>
            {toSave.status !== req.status && (
              <p>
                Trạng thái: {JOB_STATUS_LABEL[req.status]} →{" "}
                <strong className="text-foreground">{JOB_STATUS_LABEL[toSave.status]}</strong>
              </p>
            )}
            {removedCount > 0 && (
              <p className="font-medium text-destructive">Xoá {removedCount} khoản đã lưu. Không thể hoàn tác.</p>
            )}
            <p>
              Thu/chi của bạn: {toSave.lines.length} khoản · Thu <strong className="text-foreground">{formatVnd(totals.income)}</strong>{" "}
              · Chi <strong className="text-foreground">{formatVnd(totals.expense)}</strong>
            </p>
            {locking && (
              <p className="pt-2 font-medium text-amber-700 dark:text-amber-400">
                Sau khi lưu, bạn sẽ không sửa được yêu cầu này nữa. Chỉ Admin có thể mở lại.
              </p>
            )}
          </>
        )}
      </ConfirmDialog>
    </div>
  );
}
