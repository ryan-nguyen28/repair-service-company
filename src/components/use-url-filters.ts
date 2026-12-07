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
    const qs = params.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  }

  function reset() {
    startTransition(() => router.replace(pathname, { scroll: false }));
  }

  const hasAny = [...sp.keys()].some((k) => k !== "page");
  return { sp, apply, reset, pending, hasAny };
}
