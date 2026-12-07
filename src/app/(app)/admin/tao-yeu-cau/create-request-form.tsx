"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { SendIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/confirm-dialog";
import type { CustomerOption } from "@/components/customer-combobox";
import type { EmployeeOption } from "@/components/employee-multiselect";
import { RequestInfoFields, infoToInput, type RequestInfoDraft } from "@/components/request-info-fields";
import { StatusField } from "@/components/status-field";
import { JOB_STATUS_LABEL, type JobStatus } from "@/lib/constants";
import { formatDate, todayIso } from "@/lib/format";
import { createRequestSchema, fieldErrors, type CreateRequestInput } from "@/lib/validation";
import { createRequest } from "@/server/request-actions";

const empty = (): RequestInfoDraft => ({
  workDate: todayIso(),
  customer: null,
  location: "",
  description: "",
  assigneeIds: [],
});

export function CreateRequestForm({
  customers,
  employees,
}: {
  customers: CustomerOption[];
  employees: EmployeeOption[];
}) {
  const router = useRouter();
  const [info, setInfo] = useState<RequestInfoDraft>(empty);
  const [status, setStatus] = useState<JobStatus>("waiting");
  const [cancelReason, setCancelReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toSave, setToSave] = useState<CreateRequestInput | null>(null);
  const [pending, startTransition] = useTransition();

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const res = createRequestSchema.safeParse({ ...infoToInput(info), status, cancelReason });
    if (!res.success) {
      setErrors(fieldErrors(res.error));
      return;
    }
    setErrors({});
    setToSave(res.data);
  }

  function doSave() {
    if (!toSave) return;
    startTransition(async () => {
      const res = await createRequest(toSave);
      setToSave(null);
      if (!res.ok) {
        if (res.fieldErrors) setErrors(res.fieldErrors);
        toast.error(res.error);
        return;
      }
      toast.success(`Đã tạo yêu cầu ${res.data.code}`, {
        action: { label: "Xem", onClick: () => router.push("/admin/thu-chi") },
      });
      setInfo(empty());
      setStatus("waiting");
      setCancelReason("");
      router.refresh(); // cập nhật danh mục khách hàng mới
    });
  }

  const names = employees.filter((e) => toSave?.assigneeIds.includes(e.id)).map((e) => e.name);

  return (
    <Card>
      <CardContent>
        <form onSubmit={submit} noValidate className="space-y-6">
          {employees.length === 0 && (
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800 dark:bg-amber-900/30 dark:text-amber-300">
              Chưa có nhân viên nào trong hệ thống.
            </p>
          )}
          <RequestInfoFields
            idPrefix="new"
            value={info}
            onChange={setInfo}
            errors={errors}
            customers={customers}
            employees={employees}
          />
          <StatusField
            idPrefix="new"
            status={status}
            cancelReason={cancelReason}
            onChange={(v) => {
              setStatus(v.status);
              setCancelReason(v.cancelReason);
            }}
            errors={errors}
            disabledStatuses={["done"]}
          />
          <div className="flex justify-end">
            <Button type="submit" size="lg" className="w-full sm:w-auto">
              <SendIcon /> Tạo yêu cầu
            </Button>
          </div>
        </form>
      </CardContent>
      <ConfirmDialog
        open={toSave !== null}
        onOpenChange={(o) => !o && setToSave(null)}
        title="Tạo yêu cầu này?"
        confirmLabel="Xác nhận tạo"
        pending={pending}
        onConfirm={doSave}
      >
        {toSave && (
          <>
            <p>
              {formatDate(toSave.workDate)} · <strong className="text-foreground">{info.customer?.label}</strong>
              {"newName" in toSave.customer && " (khách mới)"}
            </p>
            <p className="line-clamp-3">{toSave.description}</p>
            <p>
              Giao cho: <strong className="text-foreground">{names.join(", ")}</strong>
            </p>
            <p>Trạng thái: {JOB_STATUS_LABEL[toSave.status]}</p>
          </>
        )}
      </ConfirmDialog>
    </Card>
  );
}
