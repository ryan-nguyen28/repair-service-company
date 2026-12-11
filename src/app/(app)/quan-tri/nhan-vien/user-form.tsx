"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { FormField, errProps } from "@/components/form-field";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { ASSIGNABLE_ROLES, ROLE_LABEL } from "@/lib/roles";
import { WORK_STATUS, WORK_STATUS_LABEL, type WorkStatus } from "@/lib/validation/user";
import { createUserAction, updateUserAction } from "@/server/users/actions";

export type UserFormValues = {
  name: string;
  phone: string;
  email: string;
  role: string;
  joinedAt: string;
  workStatus: WorkStatus;
  absentFrom: string;
  absentTo: string;
};

const EMPTY: UserFormValues = {
  name: "",
  phone: "",
  email: "",
  role: "technician",
  joinedAt: "",
  workStatus: "active",
  absentFrom: "",
  absentTo: "",
};

type Props =
  | { mode: "create" }
  | { mode: "edit"; id: string; initial: UserFormValues; isSuperAdmin: boolean };

export function UserForm(props: Props) {
  const router = useRouter();
  const [v, setV] = useState<UserFormValues>(props.mode === "edit" ? props.initial : EMPTY);
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const lockedRole = props.mode === "edit" && props.isSuperAdmin;

  const set = <K extends keyof UserFormValues>(k: K, val: UserFormValues[K]) => setV((p) => ({ ...p, [k]: val }));

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (pending) return;
    const payload = {
      ...v,
      role: lockedRole ? null : v.role,
      joinedAt: v.joinedAt || null,
      absentFrom: v.absentFrom || null,
      absentTo: v.absentTo || null,
    };
    const ok = await confirm(
      props.mode === "create"
        ? { title: "Tạo nhân viên?", confirmLabel: "Tạo nhân viên", body: <p>{v.name.trim()} · {ROLE_LABEL[v.role as keyof typeof ROLE_LABEL] ?? ""}</p> }
        : { title: "Lưu thay đổi nhân viên?", confirmLabel: "Lưu thay đổi", body: <p>{v.name.trim()}</p> },
    );
    if (!ok) return;
    start(async () => {
      const r =
        props.mode === "create"
          ? await createUserAction({ ...payload, password })
          : await updateUserAction(props.id, payload);
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      if (props.mode === "create" && r.data) {
        toast.success("Đã tạo nhân viên.");
        router.push(`/quan-tri/nhan-vien/${(r.data as { id: string }).id}`);
      } else {
        toast.success("Đã lưu thay đổi.");
        router.refresh();
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Thông tin nhân viên</CardTitle>
      </CardHeader>
      <CardContent>
        <form onSubmit={onSubmit} noValidate className="grid gap-4 sm:grid-cols-2">
          <FormField id="name" label="Họ tên" error={errors.name}>
            <Input id="name" value={v.name} onChange={(e) => set("name", e.target.value)} {...errProps("name", errors.name)} />
          </FormField>
          <FormField id="phone" label="Số điện thoại" error={errors.phone} hint="Dùng để đăng nhập">
            <Input
              id="phone"
              inputMode="tel"
              autoComplete="off"
              placeholder="0901 234 567"
              value={v.phone}
              onChange={(e) => set("phone", e.target.value)}
              {...errProps("phone", errors.phone)}
            />
          </FormField>
          <FormField id="email" label="Email" required={false} error={errors.email} hint="Có thể dùng để đăng nhập">
            <Input
              id="email"
              type="email"
              autoComplete="off"
              value={v.email}
              onChange={(e) => set("email", e.target.value)}
              {...errProps("email", errors.email)}
            />
          </FormField>
          <FormField id="role" label="Vai trò" error={errors.role}>
            {lockedRole ? (
              <Input id="role" value={ROLE_LABEL.super_admin} disabled />
            ) : (
              <Select value={v.role} onValueChange={(r) => set("role", r)}>
                <SelectTrigger id="role" className="w-full" {...errProps("role", errors.role)}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSIGNABLE_ROLES.map((r) => (
                    <SelectItem key={r} value={r}>
                      {ROLE_LABEL[r]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField id="joinedAt" label="Ngày gia nhập công ty" required={false} error={errors.joinedAt}>
            <Input id="joinedAt" type="date" value={v.joinedAt} onChange={(e) => set("joinedAt", e.target.value)} />
          </FormField>
          <FormField id="workStatus" label="Trạng thái" error={errors.workStatus}>
            <Select value={v.workStatus} onValueChange={(s) => set("workStatus", s as WorkStatus)}>
              <SelectTrigger id="workStatus" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {WORK_STATUS.map((s) => (
                  <SelectItem key={s} value={s}>
                    {WORK_STATUS_LABEL[s]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FormField>
          {v.workStatus === "absent" && (
            <>
              <FormField id="absentFrom" label="Vắng mặt từ ngày" error={errors.absentFrom}>
                <Input
                  id="absentFrom"
                  type="date"
                  value={v.absentFrom}
                  onChange={(e) => set("absentFrom", e.target.value)}
                  {...errProps("absentFrom", errors.absentFrom)}
                />
              </FormField>
              <FormField id="absentTo" label="Đến ngày" error={errors.absentTo}>
                <Input
                  id="absentTo"
                  type="date"
                  value={v.absentTo}
                  onChange={(e) => set("absentTo", e.target.value)}
                  {...errProps("absentTo", errors.absentTo)}
                />
              </FormField>
            </>
          )}
          {props.mode === "create" && (
            <FormField id="password" label="Mật khẩu ban đầu" error={errors.password} hint="Tối thiểu 8 ký tự. Nhân viên tự đổi sau khi đăng nhập.">
              <Input
                id="password"
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                {...errProps("password", errors.password)}
              />
            </FormField>
          )}
          <div className="flex justify-end gap-2 sm:col-span-2">
            <Button type="button" variant="outline" onClick={() => router.push("/quan-tri/nhan-vien")}>
              Quay lại
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2Icon className="animate-spin" />} {props.mode === "create" ? "Tạo nhân viên" : "Lưu thay đổi"}
            </Button>
          </div>
        </form>
      </CardContent>
      {dialog}
    </Card>
  );
}
