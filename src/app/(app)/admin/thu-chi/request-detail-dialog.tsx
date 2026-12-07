"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PencilIcon, SaveIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Separator } from "@/components/ui/separator";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { CustomerOption } from "@/components/customer-combobox";
import type { EmployeeOption } from "@/components/employee-multiselect";
import {
  MoneyLinesEditor,
  MoneyLinesView,
  draftsToInput,
  linesToDrafts,
  sumLines,
  type LineDraft,
} from "@/components/money-lines-editor";
import { RequestInfoFields, infoToInput, type RequestInfoDraft } from "@/components/request-info-fields";
import { RequestInfoView } from "@/components/request-info-view";
import { StatusField } from "@/components/status-field";
import { JOB_STATUS_LABEL, type JobStatus, requestCode } from "@/lib/constants";
import { formatVnd } from "@/lib/format";
import { adminUpdateSchema, fieldErrors, type AdminUpdateInput } from "@/lib/validation";
import { adminUpdateRequest } from "@/server/request-actions";
import type { RequestDetail } from "@/server/request-queries";

type Props = {
  request: RequestDetail;
  customers: CustomerOption[];
  employees: EmployeeOption[];
  onClose: () => void;
};

function toInfo(r: RequestDetail): RequestInfoDraft {
  return {
    workDate: r.workDate,
    customer: { ref: { id: r.customerId }, label: r.customerName },
    location: r.location,
    description: r.description,
    assigneeIds: r.assignees.map((a) => a.id),
  };
}

export function RequestDetailDialog({ request: req, customers, employees, onClose }: Props) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [info, setInfo] = useState<RequestInfoDraft>(() => toInfo(req));
  const [lines, setLines] = useState<LineDraft[]>(() => linesToDrafts(req.lines));
  const [status, setStatus] = useState<JobStatus>(req.status);
  const [cancelReason, setCancelReason] = useState(req.cancelReason ?? "");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toSave, setToSave] = useState<AdminUpdateInput | null>(null);
  const [pending, startTransition] = useTransition();

  // Admin có thể giao cho nhân viên đã bị khoá trước đó → vẫn hiện tên trong danh sách
  const employeeOptions = [
    ...employees,
    ...req.assignees
      .filter((a) => !employees.some((e) => e.id === a.id))
      .map((a) => ({ id: a.id, name: `${a.name} (không hoạt động)`, username: null })),
  ];

  function cancelEdit() {
    setEditing(false);
    setInfo(toInfo(req));
    setLines(linesToDrafts(req.lines));
    setStatus(req.status);
    setCancelReason(req.cancelReason ?? "");
    setErrors({});
  }

  function requestSave() {
    const res = adminUpdateSchema.safeParse({
      ...infoToInput(info),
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
      const res = await adminUpdateRequest(req.id, toSave);
      setToSave(null);
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }
      toast.success(`Đã cập nhật ${requestCode(req.code)}`);
      onClose();
      router.refresh();
    });
  }

  const totals = sumLines(lines);

  return (
    <>
      <Dialog open onOpenChange={(o) => !o && !pending && onClose()}>
        <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>
              {requestCode(req.code)} {editing && "· Đang sửa"}
            </DialogTitle>
            <DialogDescription>{editing ? "Sửa xong bấm Lưu thay đổi để xác nhận." : "Chi tiết yêu cầu và thu/chi."}</DialogDescription>
          </DialogHeader>

          {editing ? (
            <div className="space-y-6">
              <RequestInfoFields
                idPrefix="adm"
                value={info}
                onChange={setInfo}
                errors={errors}
                customers={customers}
                employees={employeeOptions}
              />
              <StatusField
                idPrefix="adm"
                status={status}
                cancelReason={cancelReason}
                onChange={(v) => {
                  setStatus(v.status);
                  setCancelReason(v.cancelReason);
                }}
                errors={errors}
              />
              <Separator />
              <div>
                <h3 className="mb-3 font-medium">Thu/Chi</h3>
                <MoneyLinesEditor idPrefix="adm" lines={lines} onChange={setLines} errors={errors} />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <RequestInfoView request={req} />
              <Separator />
              <div>
                <h3 className="mb-3 font-medium">Thu/Chi</h3>
                <MoneyLinesView lines={req.lines} />
              </div>
            </div>
          )}

          <DialogFooter className="gap-2">
            {editing ? (
              <>
                <Button variant="outline" onClick={cancelEdit} disabled={pending}>Huỷ</Button>
                <Button onClick={requestSave} disabled={pending}>
                  <SaveIcon /> Lưu thay đổi
                </Button>
              </>
            ) : (
              <Button onClick={() => setEditing(true)}>
                <PencilIcon /> Sửa
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={toSave !== null}
        onOpenChange={(o) => !o && setToSave(null)}
        title={`Lưu thay đổi ${requestCode(req.code)}?`}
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
            <p>
              Giao cho:{" "}
              <strong className="text-foreground">
                {employeeOptions.filter((e) => toSave.assigneeIds.includes(e.id)).map((e) => e.name).join(", ")}
              </strong>
            </p>
            <p>
              {toSave.lines.length} khoản · Thu <strong className="text-foreground">{formatVnd(totals.income)}</strong>{" "}
              · Chi <strong className="text-foreground">{formatVnd(totals.expense)}</strong>
            </p>
          </>
        )}
      </ConfirmDialog>
    </>
  );
}
