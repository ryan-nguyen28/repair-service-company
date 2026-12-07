import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { CalendarIcon, ChevronRightIcon, MapPinIcon, UsersIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Pagination } from "@/components/pagination";
import { StatusBadge } from "@/components/status-badge";
import { requestCode } from "@/lib/constants";
import { formatDate, formatVnd } from "@/lib/format";
import { requireUser } from "@/lib/session";
import { getEmployeeRequests, parseEmployeeFilters } from "@/server/request-queries";
import { EmployeeFilters } from "./employee-filters";

export const metadata: Metadata = { title: "Yêu cầu của tôi" };

export default async function MyRequestsPage({ searchParams }: PageProps<"/yeu-cau">) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin/thu-chi");
  const filters = parseEmployeeFilters(await searchParams);
  const { rows, summary, page, pageCount } = await getEmployeeRequests(user.id, filters);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Yêu cầu của tôi</h1>
        <p className="text-muted-foreground">
          {summary.count} yêu cầu được giao. Bấm vào một yêu cầu để nhập thu/chi và cập nhật trạng thái.
          Số tiền chỉ tính các khoản do bạn nhập.
        </p>
      </div>

      <EmployeeFilters />

      {rows.length === 0 ? (
        <Card className="p-8 text-center text-muted-foreground">Không có yêu cầu nào.</Card>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/yeu-cau/${r.id}`} className="group block h-full">
                <Card className="h-full gap-2 px-4 transition-colors group-hover:ring-primary/40">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-medium text-muted-foreground">{requestCode(r.code)}</span>
                    <StatusBadge status={r.status} />
                  </div>
                  <p className="line-clamp-2 font-medium">{r.description}</p>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    <p className="flex items-center gap-1.5">
                      <CalendarIcon className="size-3.5" /> {formatDate(r.workDate)} · {r.customerName}
                    </p>
                    <p className="flex items-center gap-1.5">
                      <MapPinIcon className="size-3.5 shrink-0" /> <span className="truncate">{r.location}</span>
                    </p>
                    {r.assignees.length > 1 && (
                      <p className="flex items-center gap-1.5">
                        <UsersIcon className="size-3.5 shrink-0" />
                        <span className="truncate">{r.assignees.map((a) => a.name).join(", ")}</span>
                      </p>
                    )}
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t pt-2 text-sm tabular-nums">
                    <span className="text-emerald-700 dark:text-emerald-400">+ {formatVnd(r.totalIncome)}</span>
                    <span className="text-rose-700 dark:text-rose-400">− {formatVnd(r.totalExpense)}</span>
                    <ChevronRightIcon className="size-4 text-muted-foreground" />
                  </div>
                </Card>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Pagination page={page} pageCount={pageCount} />
    </div>
  );
}
