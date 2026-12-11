"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronLeftIcon, ChevronRightIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

/** `param`: tên tham số URL (mặc định "page") — trang có nhiều bảng phân trang riêng */
export function Pagination({ page, pageCount, param = "page", label = "Phân trang" }: { page: number; pageCount: number; param?: string; label?: string }) {
  const pathname = usePathname();
  const sp = useSearchParams();
  if (pageCount <= 1) return null;

  const href = (p: number) => {
    const params = new URLSearchParams(sp.toString());
    if (p <= 1) params.delete(param);
    else params.set(param, String(p));
    const qs = params.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };

  return (
    <nav aria-label={label} className="flex items-center justify-center gap-2">
      {page > 1 ? (
        <Button variant="outline" size="sm" asChild>
          <Link href={href(page - 1)} scroll={false}>
            <ChevronLeftIcon /> Trước
          </Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          <ChevronLeftIcon /> Trước
        </Button>
      )}
      <span className="text-sm text-muted-foreground">
        Trang {page}/{pageCount}
      </span>
      {page < pageCount ? (
        <Button variant="outline" size="sm" asChild>
          <Link href={href(page + 1)} scroll={false}>
            Sau <ChevronRightIcon />
          </Link>
        </Button>
      ) : (
        <Button variant="outline" size="sm" disabled>
          Sau <ChevronRightIcon />
        </Button>
      )}
    </nav>
  );
}
