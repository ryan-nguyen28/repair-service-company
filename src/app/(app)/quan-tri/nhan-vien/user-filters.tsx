"use client";

import { useEffect, useState } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { useUrlFilters } from "@/components/use-url-filters";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export function UserFilters() {
  const { sp, apply, reset, hasAny } = useUrlFilters();
  const [q, setQ] = useState(sp.get("q") ?? "");

  // Tìm khi ngừng gõ 300ms
  useEffect(() => {
    if (q === (sp.get("q") ?? "")) return;
    const t = setTimeout(() => apply({ q: q.trim() || null }), 300);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-wrap gap-2">
      <div className="relative min-w-56 flex-1">
        <SearchIcon className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Tìm theo tên hoặc SĐT"
          className="pl-8"
          aria-label="Tìm theo tên hoặc SĐT"
        />
      </div>
      <Select value={sp.get("status") ?? "all"} onValueChange={(v) => apply({ status: v === "all" ? null : v })}>
        <SelectTrigger className="w-44" aria-label="Lọc trạng thái">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mọi trạng thái</SelectItem>
          <SelectItem value="active">Đang hoạt động</SelectItem>
          <SelectItem value="absent">Đang vắng mặt</SelectItem>
          <SelectItem value="locked">Đã khoá</SelectItem>
        </SelectContent>
      </Select>
      <Select value={sp.get("role") ?? "all"} onValueChange={(v) => apply({ role: v === "all" ? null : v })}>
        <SelectTrigger className="w-40" aria-label="Lọc vai trò">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Mọi vai trò</SelectItem>
          <SelectItem value="sale_admin">Sale Admin</SelectItem>
          <SelectItem value="technician">Kỹ thuật viên</SelectItem>
          <SelectItem value="super_admin">Super Admin</SelectItem>
        </SelectContent>
      </Select>
      {hasAny && (
        <Button
          variant="ghost"
          onClick={() => {
            setQ("");
            reset();
          }}
        >
          <XIcon /> Xoá lọc
        </Button>
      )}
    </div>
  );
}
