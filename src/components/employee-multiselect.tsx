"use client";

import { useState } from "react";
import { CheckIcon, ChevronsUpDownIcon, XIcon } from "lucide-react";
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

export type EmployeeOption = { id: string; name: string; username: string | null };

type Props = {
  id?: string;
  employees: EmployeeOption[];
  value: string[];
  onChange: (ids: string[]) => void;
  invalid?: boolean;
  describedBy?: string;
};

export function EmployeeMultiSelect({ id, employees, value, onChange, invalid, describedBy }: Props) {
  const [open, setOpen] = useState(false);
  const selected = employees.filter((e) => value.includes(e.id));
  const toggle = (eid: string) =>
    onChange(value.includes(eid) ? value.filter((v) => v !== eid) : [...value, eid]);

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            id={id}
            type="button"
            variant="outline"
            role="combobox"
            aria-expanded={open}
            aria-invalid={invalid || undefined}
            aria-describedby={describedBy}
            className={cn("h-9 w-full justify-between font-normal", !selected.length && "text-muted-foreground")}
          >
            <span className="truncate">
              {selected.length ? `Đã chọn ${selected.length} nhân viên` : "Chọn nhân viên"}
            </span>
            <ChevronsUpDownIcon className="opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-(--radix-popover-trigger-width) min-w-64 p-0" align="start">
          <Command>
            <CommandInput placeholder="Tìm nhân viên..." />
            <CommandList>
              <CommandEmpty>Không tìm thấy nhân viên.</CommandEmpty>
              <CommandGroup>
                {employees.map((e) => (
                  <CommandItem key={e.id} value={`${e.name} ${e.username ?? ""}#${e.id}`} onSelect={() => toggle(e.id)}>
                    <CheckIcon className={cn(value.includes(e.id) ? "opacity-100" : "opacity-0")} />
                    <span className="truncate">{e.name}</span>
                    {e.username && <span className="ml-auto text-xs text-muted-foreground">@{e.username}</span>}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {selected.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {selected.map((e) => (
            <span key={e.id} className="inline-flex items-center gap-1 rounded-full bg-muted py-0.5 pr-1 pl-2.5 text-xs">
              {e.name}
              <button
                type="button"
                aria-label={`Bỏ ${e.name}`}
                className="rounded-full p-0.5 hover:bg-foreground/10"
                onClick={() => toggle(e.id)}
              >
                <XIcon className="size-3" />
              </button>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
