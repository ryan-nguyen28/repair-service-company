"use client";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FormField, errProps } from "@/components/form-field";
import { CustomerCombobox, type CustomerOption, type CustomerValue } from "@/components/customer-combobox";
import { EmployeeMultiSelect, type EmployeeOption } from "@/components/employee-multiselect";

export type RequestInfoDraft = {
  workDate: string;
  customer: CustomerValue | null;
  location: string;
  description: string;
  assigneeIds: string[];
};

type Props = {
  idPrefix: string;
  value: RequestInfoDraft;
  onChange: (v: RequestInfoDraft) => void;
  errors: Record<string, string>;
  customers: CustomerOption[];
  employees: EmployeeOption[];
};

export function RequestInfoFields({ idPrefix, value, onChange, errors, customers, employees }: Props) {
  const set = <K extends keyof RequestInfoDraft>(k: K, v: RequestInfoDraft[K]) => onChange({ ...value, [k]: v });
  const id = (k: string) => `${idPrefix}-${k}`;

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
      <FormField id={id("workDate")} label="Ngày thực hiện" error={errors.workDate}>
        <Input
          id={id("workDate")}
          type="date"
          className="h-9"
          value={value.workDate}
          onChange={(e) => set("workDate", e.target.value)}
          {...errProps(id("workDate"), errors.workDate)}
        />
      </FormField>
      <FormField id={id("customer")} label="Khách hàng" error={errors.customer ?? errors["customer.newName"]}>
        <CustomerCombobox
          id={id("customer")}
          customers={customers}
          value={value.customer}
          onChange={(v) => set("customer", v)}
          allowCreate
          invalid={!!errors.customer}
        />
      </FormField>
      <FormField id={id("location")} label="Địa điểm" error={errors.location} className="sm:col-span-2">
        <Input
          id={id("location")}
          className="h-9"
          maxLength={200}
          placeholder="VD: 12 Lê Lợi, Q1"
          value={value.location}
          onChange={(e) => set("location", e.target.value)}
          {...errProps(id("location"), errors.location)}
        />
      </FormField>
      <FormField id={id("description")} label="Nội dung công việc" error={errors.description} className="sm:col-span-2">
        <Textarea
          id={id("description")}
          rows={3}
          maxLength={2000}
          placeholder="VD: Sửa điều hoà phòng khách, kiểm tra gas"
          value={value.description}
          onChange={(e) => set("description", e.target.value)}
          {...errProps(id("description"), errors.description)}
        />
      </FormField>
      <FormField id={id("assignees")} label="Nhân viên được giao" error={errors.assigneeIds} className="sm:col-span-2">
        <EmployeeMultiSelect
          id={id("assignees")}
          employees={employees}
          value={value.assigneeIds}
          onChange={(ids) => set("assigneeIds", ids)}
          invalid={!!errors.assigneeIds}
          describedBy={errors.assigneeIds ? `${id("assignees")}-error` : undefined}
        />
      </FormField>
    </div>
  );
}

export function infoToInput(v: RequestInfoDraft) {
  return {
    workDate: v.workDate,
    customer: v.customer?.ref,
    location: v.location,
    description: v.description,
    assigneeIds: v.assigneeIds,
  };
}
