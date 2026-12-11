"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** Đọc/ghi bộ lọc trên URL (giữ được khi tải lại, chia sẻ link). */
export function useUrlFilters() {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [pending, startTransition] = useTransition();

  function apply(updates: Record<string, string | null>) {
    const params = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(updates)) {
      if (v) params.set(k, v);
      else params.delete(k);
    }
    params.delete("page"); // đổi bộ lọc → về trang 1
    params.delete("cpage");
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  /** Xoá mọi bộ lọc, giữ lại các tham số điều hướng (vd: tab) */
  function reset(keep: string[] = []) {
    const params = new URLSearchParams();
    for (const k of keep) {
      const v = sp.get(k);
      if (v) params.set(k, v);
    }
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  /** Có bộ lọc nào đang bật (bỏ qua phân trang + tham số điều hướng) */
  const hasAny = [...sp.keys()].some((k) => !["page", "cpage", "tab", "view"].includes(k));
  return { sp, apply, reset, pending, hasAny };
}
