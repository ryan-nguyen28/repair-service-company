"use client";

import { useState } from "react";
import { CheckIcon, ChevronsUpDownIcon, PlusIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cleanText, textKey } from "@/lib/validation/common";
import { cn } from "@/lib/utils";

export type CatalogOption = { id: string; name: string };
/** Đang chọn: có sẵn ({id}) hoặc tạo mới ({newName}) */
export type CatalogValue = { id: string; name: string } | { newName: string };

type Props = {
  id?: string;
  options: CatalogOption[];
  value: CatalogValue | null;
  onChange: (v: CatalogValue | null) => void;
  allowCreate?: boolean;
  placeholder: string;
  createLabel?: string;
  invalid?: boolean;
  clearable?: boolean;
  className?: string;
};

/** Chọn từ danh mục, gõ để tìm; cho phép tạo mục mới ngay (vd khu vực) */
export function CatalogCombobox({
  id,
  options,
  value,
  onChange,
  allowCreate,
  placeholder,
  createLabel = "Tạo mới",
  invalid,
  clearable = true,
  className,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const label = value ? ("newName" in value ? value.newName : value.name) : null;
  const key = textKey(search);
  const canCreate = allowCreate && key.length > 0 && !options.some((o) => textKey(o.name) === key);

  function pick(v: CatalogValue) {
    onChange(v);
    setOpen(false);
    setSearch("");
  }

  return (
    <div className={cn("flex gap-1", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid || undefined}
            className={cn("h-9 w-full min-w-0 justify-between font-normal", !label && "text-muted-foreground")}
          >
            <span className="truncate">
              {label ?? placeholder}
              {value && "newName" in value && <span className="ml-1 text-xs text-muted-foreground">(mới)</span>}
            </span>
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-56 p-0" align="start">
          <Command>
            <CommandInput placeholder="Tìm..." value={search} onValueChange={setSearch} maxLength={80} />
            <CommandList>
              {!canCreate && <CommandEmpty>Không tìm thấy.</CommandEmpty>}
              {canCreate && (
                <CommandGroup>
                  <CommandItem value={`__create__${search}`} onSelect={() => pick({ newName: cleanText(search) })}>
                    <PlusIcon /> {createLabel}: <strong className="truncate">{cleanText(search)}</strong>
                  </CommandItem>
                </CommandGroup>
              )}
              {options.length > 0 && (
                <CommandGroup>
                  {options.map((o) => (
                    <CommandItem key={o.id} value={`${o.name}#${o.id}`} onSelect={() => pick(o)}>
                      <CheckIcon className={cn(value && "id" in value && value.id === o.id ? "opacity-100" : "opacity-0")} />
                      {o.name}
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {clearable && value && (
        <Button type="button" variant="ghost" size="icon" className="size-9" aria-label="Bỏ chọn" onClick={() => onChange(null)}>
          <XIcon />
        </Button>
      )}
    </div>
  );
}
