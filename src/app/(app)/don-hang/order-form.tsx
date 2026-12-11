"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, SearchIcon, UserCheckIcon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { CatalogCombobox, type CatalogOption, type CatalogValue } from "@/components/catalog-combobox";
import { FormField, errProps } from "@/components/form-field";
import { useConfirm } from "@/components/use-confirm";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CHANNELS,
  DEVICE_TYPES,
  SERVICE_MODES,
  SERVICE_TYPES,
  URGENCY,
  type DeviceType,
} from "@/lib/orders";
import { formatPhone, normalizePhone } from "@/lib/phone";
import { orderInfoSchema, updateOrderInfoSchema } from "@/lib/validation/order";
import { fieldErrors } from "@/server/errors";
import { cn } from "@/lib/utils";
import { createOrderAction, lookupCustomerAction, updateOrderInfoAction } from "@/server/orders/actions";
import type { CustomerLookup } from "@/server/orders/catalog";

const NEW = "__new__";

export type OrderFormValues = {
  phone: string;
  customerName: string;
  addressId: string; // id đã lưu | NEW
  addressText: string;
  area: CatalogValue | null;
  deviceId: string; // id đã lưu | NEW
  deviceType: string;
  brand: string;
  model: string;
  serviceType: string;
  issueDescription: string;
  urgency: string;
  serviceMode: string;
  appointmentAt: string;
  channel: string;
};

const EMPTY: OrderFormValues = {
  phone: "",
  customerName: "",
  addressId: NEW,
  addressText: "",
  area: null,
  deviceId: NEW,
  deviceType: "",
  brand: "",
  model: "",
  serviceType: "repair",
  issueDescription: "",
  urgency: "normal",
  serviceMode: "onsite",
  appointmentAt: "",
  channel: "hotline",
};

type Props = {
  areas: CatalogOption[];
} & (
  | { mode: "create" }
  | { mode: "edit"; orderId: string; code: string; version: number; initial: OrderFormValues; customer: CustomerLookup | null }
);

function Segmented<T extends string>({
  id,
  options,
  value,
  onChange,
}: {
  id: string;
  options: Record<T, string>;
  value: string;
  onChange: (v: T) => void;
}) {
  return (
    <div id={id} role="radiogroup" className="inline-flex w-full rounded-lg bg-muted p-0.5">
      {(Object.keys(options) as T[]).map((k) => (
        <button
          key={k}
          type="button"
          role="radio"
          aria-checked={value === k}
          onClick={() => onChange(k)}
          className={cn(
            "seg-item flex-1 rounded-md px-3 text-sm font-medium whitespace-nowrap",
            value === k ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {options[k]}
        </button>
      ))}
    </div>
  );
}

function SelectField({
  id,
  value,
  onChange,
  options,
  placeholder,
  invalid,
}: {
  id: string;
  value: string;
  onChange: (v: string) => void;
  options: Record<string, string>;
  placeholder?: string;
  invalid?: boolean;
}) {
  return (
    <Select value={value || undefined} onValueChange={onChange}>
      <SelectTrigger id={id} className="w-full" aria-invalid={invalid || undefined}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        {Object.entries(options).map(([k, label]) => (
          <SelectItem key={k} value={k}>
            {label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function OrderForm(props: Props) {
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  const [v, setV] = useState<OrderFormValues>(props.mode === "edit" ? props.initial : EMPTY);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();
  const [customer, setCustomer] = useState<CustomerLookup | null>(props.mode === "edit" ? props.customer : null);
  const [lookup, setLookup] = useState<"idle" | "loading" | "found" | "new">(
    props.mode === "edit" ? (props.customer ? "found" : "new") : "idle",
  );
  const lastLooked = useRef<string | null>(props.mode === "edit" ? normalizePhone(props.initial.phone) : null);

  const set = <K extends keyof OrderFormValues>(k: K, val: OrderFormValues[K]) => setV((p) => ({ ...p, [k]: val }));

  // SA-201: SĐT đủ 10 số → tự tra khách cũ, điền tên + địa chỉ + thiết bị đã lưu
  const lookupSeq = useRef(0);
  function onPhoneChange(raw: string) {
    set("phone", raw);
    const phone = normalizePhone(raw);
    if (!phone) {
      if (props.mode === "create" && lastLooked.current) {
        lookupSeq.current += 1;
        lastLooked.current = null;
        setLookup("idle");
        setCustomer(null);
      }
      return;
    }
    if (phone === lastLooked.current) return;
    lastLooked.current = phone;
    const seq = ++lookupSeq.current;
    setLookup("loading");
    lookupCustomerAction(phone).then((r) => {
      if (seq !== lookupSeq.current) return; // đã gõ số khác
      const c = r.ok ? r.data : null;
      setCustomer(c);
      setLookup(c ? "found" : "new");
      setV((p) => ({
        ...p,
        customerName: c ? c.name : p.customerName,
        addressId: c?.addresses[0]?.id ?? NEW,
        deviceId: c?.devices[0]?.id ?? NEW,
      }));
    });
  }

  function payload() {
    const address =
      v.addressId === NEW
        ? {
            mode: "new" as const,
            text: v.addressText,
            area: v.area ? ("newName" in v.area ? { mode: "new" as const, newName: v.area.newName } : { mode: "saved" as const, id: v.area.id }) : null,
          }
        : { mode: "saved" as const, id: v.addressId };
    const device =
      v.deviceId === NEW
        ? { mode: "new" as const, deviceType: v.deviceType, brand: v.brand, model: v.model }
        : { mode: "saved" as const, id: v.deviceId };
    return {
      phone: v.phone,
      customerName: v.customerName,
      address,
      device,
      serviceType: v.serviceType,
      issueDescription: v.issueDescription,
      urgency: v.urgency,
      serviceMode: v.serviceMode,
      appointmentAt: v.appointmentAt || null,
      channel: v.channel,
    };
  }

  async function submit() {
    if (pending) return;
    const data = payload();
    // Kiểm tra trước trên máy để không phải xác nhận rồi mới thấy lỗi (server vẫn kiểm tra lại)
    const check =
      props.mode === "create"
        ? orderInfoSchema.safeParse(data)
        : updateOrderInfoSchema.safeParse({ ...data, version: props.version, reason });
    if (!check.success) {
      setErrors(fieldErrors(check.error));
      toast.error("Vui lòng kiểm tra lại các ô báo đỏ.");
      return;
    }
    setErrors({});
    const ok = await confirm(
      props.mode === "create"
        ? {
            title: "Tạo đơn mới?",
            confirmLabel: "Tạo đơn",
            body: (
              <>
                <p>
                  Khách: <b>{v.customerName.trim()}</b> · {formatPhone(normalizePhone(v.phone) ?? v.phone)}
                </p>
                <p>Mô tả lỗi: {v.issueDescription.trim()}</p>
              </>
            ),
          }
        : {
            title: `Lưu thay đổi đơn ${props.code}?`,
            confirmLabel: "Lưu thay đổi",
            body: <p>Lý do: {reason.trim()}</p>,
          },
    );
    if (!ok) return;
    start(async () => {
      const r =
        props.mode === "create"
          ? await createOrderAction(data)
          : await updateOrderInfoAction(props.orderId, { ...data, version: props.version, reason });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      if (props.mode === "create") {
        const o = r.data as { code: string };
        toast.success(`Đã tạo đơn ${o.code}`);
        router.push(`/don-hang/${o.code}`);
      } else {
        toast.success("Đã lưu thay đổi.");
        router.push(`/don-hang/${props.code}`);
        router.refresh();
      }
    });
  }

  const err = (k: string) => errors[k];

  return (
    <>
      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        // Ctrl+Enter (⌘+Enter trên Mac) để lưu nhanh khi đang nghe điện thoại
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
            e.preventDefault();
            submit();
          }
        }}
        className="space-y-4"
      >
        <Card>
          <CardHeader>
            <CardTitle>Khách hàng</CardTitle>
            <CardDescription>Nhập SĐT trước — khách cũ sẽ được tự điền.</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField id="phone" label="Số điện thoại" error={err("phone")}>
              <div className="relative">
                <Input
                  id="phone"
                  autoFocus={props.mode === "create"}
                  inputMode="tel"
                  autoComplete="off"
                  placeholder="0901 234 567"
                  value={v.phone}
                  onChange={(e) => onPhoneChange(e.target.value)}
                  className="pr-28"
                  {...errProps("phone", err("phone"))}
                />
                <span className="absolute top-1/2 right-2 -translate-y-1/2">
                  {lookup === "loading" && <Loader2Icon className="size-4 animate-spin text-muted-foreground" />}
                  {lookup === "found" && (
                    <Badge variant="secondary">
                      <UserCheckIcon /> Khách cũ
                    </Badge>
                  )}
                  {lookup === "new" && (
                    <Badge variant="outline">
                      <UserPlusIcon /> Khách mới
                    </Badge>
                  )}
                  {lookup === "idle" && <SearchIcon className="size-4 text-muted-foreground" />}
                </span>
              </div>
            </FormField>
            <FormField id="customerName" label="Tên khách" error={err("customerName")}>
              <Input
                id="customerName"
                value={v.customerName}
                onChange={(e) => set("customerName", e.target.value)}
                {...errProps("customerName", err("customerName"))}
              />
            </FormField>

            <FormField
              id="addressId"
              label="Địa chỉ"
              error={err("address")}
              hint="Khách mang máy đến cửa hàng: ghi địa chỉ của khách để liên hệ/bảo hành."
              className="sm:col-span-2"
            >
              {customer && customer.addresses.length > 0 && (
                <Select value={v.addressId} onValueChange={(x) => set("addressId", x)}>
                  <SelectTrigger id="addressId" className="mb-2 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {customer.addresses.map((a) => (
                      <SelectItem key={a.id} value={a.id}>
                        {a.address}
                        {a.areaName ? ` (${a.areaName})` : ""}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW}>+ Địa chỉ mới</SelectItem>
                  </SelectContent>
                </Select>
              )}
              {v.addressId === NEW && (
                <div className="grid gap-2 sm:grid-cols-[1fr_14rem]">
                  <Input
                    id={customer?.addresses.length ? "addressText" : "addressId"}
                    placeholder="Số nhà, đường, phường/xã..."
                    value={v.addressText}
                    onChange={(e) => set("addressText", e.target.value)}
                    aria-label="Địa chỉ mới"
                    {...errProps("addressText", err("address.text"))}
                  />
                  <CatalogCombobox
                    options={props.areas}
                    value={v.area}
                    onChange={(a) => set("area", a)}
                    allowCreate
                    placeholder="Khu vực"
                    createLabel="Thêm khu vực"
                    invalid={Boolean(err("address.area.newName") || err("address.area"))}
                  />
                </div>
              )}
              {(err("address.text") || err("address.area.newName")) && (
                <p className="mt-1 text-xs text-destructive">{err("address.text") ?? err("address.area.newName")}</p>
              )}
            </FormField>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Thiết bị & dịch vụ</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 sm:grid-cols-2">
            <FormField id="deviceId" label="Thiết bị" error={err("device") ?? err("device.deviceType")} className="sm:col-span-2">
              {customer && customer.devices.length > 0 && (
                <Select value={v.deviceId} onValueChange={(x) => set("deviceId", x)}>
                  <SelectTrigger id="deviceId" className="mb-2 w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {customer.devices.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {[DEVICE_TYPES[d.deviceType as DeviceType] ?? d.deviceType, d.brand, d.model].filter(Boolean).join(" · ")}
                      </SelectItem>
                    ))}
                    <SelectItem value={NEW}>+ Thiết bị mới</SelectItem>
                  </SelectContent>
                </Select>
              )}
              {v.deviceId === NEW && (
                <div className="grid gap-2 sm:grid-cols-3">
                  <SelectField
                    id={customer?.devices.length ? "deviceType" : "deviceId"}
                    value={v.deviceType}
                    onChange={(x) => set("deviceType", x)}
                    options={DEVICE_TYPES}
                    placeholder="Loại thiết bị"
                    invalid={Boolean(err("device.deviceType"))}
                  />
                  <Input placeholder="Hãng (Daikin, LG...)" aria-label="Hãng" value={v.brand} onChange={(e) => set("brand", e.target.value)} />
                  <Input placeholder="Model" aria-label="Model" value={v.model} onChange={(e) => set("model", e.target.value)} />
                </div>
              )}
            </FormField>

            <FormField id="serviceType" label="Loại dịch vụ" error={err("serviceType")}>
              <SelectField id="serviceType" value={v.serviceType} onChange={(x) => set("serviceType", x)} options={SERVICE_TYPES} />
            </FormField>
            <FormField id="channel" label="Kênh tiếp nhận" error={err("channel")}>
              <SelectField id="channel" value={v.channel} onChange={(x) => set("channel", x)} options={CHANNELS} />
            </FormField>

            <FormField id="issueDescription" label="Mô tả lỗi" error={err("issueDescription")} className="sm:col-span-2">
              <Textarea
                id="issueDescription"
                rows={3}
                placeholder="VD: Máy lạnh chảy nước, kêu to..."
                value={v.issueDescription}
                onChange={(e) => set("issueDescription", e.target.value)}
                {...errProps("issueDescription", err("issueDescription"))}
              />
            </FormField>

            <FormField id="urgency" label="Mức độ" error={err("urgency")}>
              <Segmented id="urgency" options={URGENCY} value={v.urgency} onChange={(x) => set("urgency", x)} />
            </FormField>
            <FormField id="serviceMode" label="Hình thức" error={err("serviceMode")}>
              <Segmented id="serviceMode" options={SERVICE_MODES} value={v.serviceMode} onChange={(x) => set("serviceMode", x)} />
            </FormField>
            <FormField id="appointmentAt" label="Thời gian khách mong muốn" required={false} error={err("appointmentAt")} hint="Dùng làm ngày hẹn">
              <Input
                id="appointmentAt"
                type="datetime-local"
                value={v.appointmentAt}
                onChange={(e) => set("appointmentAt", e.target.value)}
              />
            </FormField>
          </CardContent>
        </Card>

        {props.mode === "edit" && (
          <Card>
            <CardContent>
              <FormField id="reason" label="Lý do sửa" error={err("reason")} hint="Bắt buộc. VD: Khách hẹn lại ngày">
                <Input id="reason" value={reason} onChange={(e) => setReason(e.target.value)} {...errProps("reason", err("reason"))} />
              </FormField>
            </CardContent>
          </Card>
        )}

        <div className="sticky bottom-0 -mx-4 flex items-center justify-end gap-2 border-t bg-background/95 px-4 py-3 backdrop-blur">
          <span className="mr-auto hidden text-xs text-muted-foreground sm:inline">Ctrl + Enter để lưu</span>
          <Button type="button" variant="outline" onClick={() => router.back()}>
            Huỷ
          </Button>
          <Button type="submit" disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />} {props.mode === "create" ? "Tạo đơn" : "Lưu thay đổi"}
          </Button>
        </div>
      </form>
      {dialog}
    </>
  );
}
