"use client";

import { useMemo, useState } from "react";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { cleanName, customerKey, type CustomerRef } from "@/lib/validation";

export type CustomerOption = { id: string; name: string };

/** Giá trị đang chọn: ref gửi lên server + tên hiển thị */
export type CustomerValue = { ref: CustomerRef; label: string };

type Props = {
  id?: string;
  customers: CustomerOption[];
  value: CustomerValue | null;
  onChange: (v: CustomerValue | null) => void;
  /** Cho phép tạo khách hàng mới (form nhập). Filter thì tắt. */
  allowCreate?: boolean;
  /** Tên khách mới đang chờ lưu (trong danh sách nháp) — để chọn lại */
  pendingNames?: string[];
  placeholder?: string;
  invalid?: boolean;
  clearable?: boolean;
};

export function CustomerCombobox({
  id,
  customers,
  value,
  onChange,
  allowCreate = false,
  pendingNames = [],
  placeholder = "Chọn khách hàng",
  invalid,
  clearable,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");

  const existingKeys = useMemo(
    () => new Set(customers.map((c) => customerKey(c.name))),
    [customers],
  );
  const pending = useMemo(
    () =>
      [...new Map(pendingNames.map((n) => [customerKey(n), cleanName(n)])).entries()].filter(
        ([k]) => !existingKeys.has(k),
      ),
    [pendingNames, existingKeys],
  );

  const searchKey = customerKey(search);
  const canCreate =
    allowCreate &&
    searchKey.length > 0 &&
    !existingKeys.has(searchKey) &&
    !pending.some(([k]) => k === searchKey);

  const selectedKey = value ? customerKey(value.label) : null;

  function pick(v: CustomerValue) {
    onChange(v);
    setOpen(false);
    setSearch("");
  }

  return (
    <div className="flex gap-1">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid || undefined}
            className={cn("h-9 w-full min-w-0 justify-between font-normal", !value && "text-muted-foreground")}
          >
            <span className="truncate">{value ? value.label : placeholder}</span>
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command>
            <CommandInput
              placeholder={allowCreate ? "Tìm hoặc gõ tên khách mới..." : "Tìm khách hàng..."}
              value={search}
              onValueChange={setSearch}
              maxLength={120}
            />
            <CommandList>
              {!canCreate && <CommandEmpty>Không tìm thấy khách hàng.</CommandEmpty>}
              {canCreate && (
                <CommandGroup>
                  <CommandItem
                    value={`__create__${search}`}
                    onSelect={() =>
                      pick({ ref: { newName: cleanName(search) }, label: cleanName(search) })
                    }
                  >
                    <PlusIcon />
                    Tạo khách hàng mới: <strong className="truncate">{cleanName(search)}</strong>
                  </CommandItem>
                </CommandGroup>
              )}
              {pending.length > 0 && (
                <CommandGroup heading="Khách mới (chưa lưu)">
                  {pending.map(([k, name]) => (
                    <CommandItem
                      key={k}
                      value={`pending:${name}`}
                      onSelect={() => pick({ ref: { newName: name }, label: name })}
                    >
                      <CheckIcon className={cn(selectedKey === k ? "opacity-100" : "opacity-0")} />
                      {name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
              {customers.length > 0 && (
                <CommandGroup heading="Khách hàng">
                  {customers.map((c) => (
                    <CommandItem
                      key={c.id}
                      value={`${c.name}#${c.id}`}
                      onSelect={() => pick({ ref: { id: c.id }, label: c.name })}
                    >
                      <CheckIcon
                        className={cn(
                          value && "id" in value.ref && value.ref.id === c.id
                            ? "opacity-100"
                            : "opacity-0",
                        )}
                      />
                      {c.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {clearable && value && (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-9"
          aria-label="Bỏ chọn khách hàng"
          onClick={() => onChange(null)}
        >
          <XIcon />
        </Button>
      )}
    </div>
  );
}
