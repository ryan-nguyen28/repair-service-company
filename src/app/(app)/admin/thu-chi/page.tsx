import type { Metadata } from "next";
import Link from "next/link";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/pagination";
import { requireAdmin } from "@/lib/session";
import { listCustomers } from "@/server/customers";
import { getAdminRequests, parseAdminFilters } from "@/server/request-queries";
import { listEmployees } from "@/server/users";
import { AdminFilters } from "./admin-filters";
import { SummaryCards } from "./summary-cards";
import { RequestsTable } from "./requests-table";

export const metadata: Metadata = { title: "Xem Thu/Chi" };

export default async function AdminThuChiPage({ searchParams }: PageProps<"/admin/thu-chi">) {
  await requireAdmin();
  const filters = parseAdminFilters(await searchParams);
  const [{ rows, summary, page, pageCount }, customers, employees] = await Promise.all([
    getAdminRequests(filters),
    listCustomers(),
    listEmployees(),
  ]);
  const hasFilter = Object.entries(filters).some(([k, v]) => k !== "page" && Boolean(v));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Xem Thu/Chi</h1>
          <p className="text-muted-foreground">Bấm biểu tượng con mắt để xem chi tiết và sửa.</p>
        </div>
        <Button asChild size="lg">
          <Link href="/admin/tao-yeu-cau">
            <PlusIcon /> Tạo yêu cầu
          </Link>
        </Button>
      </div>

      <AdminFilters customers={customers} employees={employees} />
      <SummaryCards summary={summary} hasFilter={hasFilter} />
      <RequestsTable rows={rows} customers={customers} employees={employees} />
      <Pagination page={page} pageCount={pageCount} />
    </div>
  );
}
