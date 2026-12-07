"use client";

import { useState } from "react";
import { EyeIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { CustomerOption } from "@/components/customer-combobox";
import type { EmployeeOption } from "@/components/employee-multiselect";
import { StatusBadge } from "@/components/status-badge";
import { requestCode } from "@/lib/constants";
import { formatDate, formatVnd } from "@/lib/format";
import type { RequestDetail } from "@/server/request-queries";
import { RequestDetailDialog } from "./request-detail-dialog";

type Props = { rows: RequestDetail[]; customers: CustomerOption[]; employees: EmployeeOption[] };

export function RequestsTable({ rows, customers, employees }: Props) {
  const [openId, setOpenId] = useState<string | null>(null);
  const current = rows.find((r) => r.id === openId) ?? null;

  if (rows.length === 0) {
    return <Card className="p-8 text-center text-muted-foreground">Không có yêu cầu nào phù hợp.</Card>;
  }

  return (
    <>
      {/* Mobile */}
      <ul className="space-y-2 md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <button
              type="button"
              onClick={() => setOpenId(r.id)}
              className="w-full rounded-xl bg-card p-3 text-left ring-1 ring-foreground/10 active:bg-muted"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-muted-foreground">
                  {requestCode(r.code)} · {formatDate(r.workDate)}
                </span>
                <StatusBadge status={r.status} />
              </div>
              <p className="mt-1 line-clamp-2 font-medium">{r.description}</p>
              <p className="truncate text-xs text-muted-foreground">
                {r.customerName} · {r.assignees.map((a) => a.name).join(", ")}
              </p>
              <div className="mt-2 flex justify-between text-sm tabular-nums">
                <span className="text-emerald-700 dark:text-emerald-400">+ {formatVnd(r.totalIncome)}</span>
                <span className="text-rose-700 dark:text-rose-400">− {formatVnd(r.totalExpense)}</span>
              </div>
            </button>
          </li>
        ))}
      </ul>

      {/* Desktop */}
      <Card className="hidden py-0 md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-4">Mã</TableHead>
              <TableHead>Ngày</TableHead>
              <TableHead>Khách hàng</TableHead>
              <TableHead>Công việc</TableHead>
              <TableHead>Nhân viên</TableHead>
              <TableHead>Trạng thái</TableHead>
              <TableHead className="text-right">Thu</TableHead>
              <TableHead className="text-right">Chi</TableHead>
              <TableHead className="w-12 pr-4" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((r) => (
              <TableRow key={r.id}>
                <TableCell className="pl-4 text-muted-foreground">{requestCode(r.code)}</TableCell>
                <TableCell className="whitespace-nowrap">{formatDate(r.workDate)}</TableCell>
                <TableCell className="max-w-36 truncate">{r.customerName}</TableCell>
                <TableCell className="max-w-64 truncate" title={r.description}>{r.description}</TableCell>
                <TableCell className="max-w-40 truncate">{r.assignees.map((a) => a.name).join(", ")}</TableCell>
                <TableCell><StatusBadge status={r.status} /></TableCell>
                <TableCell className="text-right tabular-nums">{formatVnd(r.totalIncome)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatVnd(r.totalExpense)}</TableCell>
                <TableCell className="pr-4">
                  <Button variant="ghost" size="icon-sm" aria-label="Xem chi tiết" onClick={() => setOpenId(r.id)}>
                    <EyeIcon />
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Card>

      {current && (
        <RequestDetailDialog
          key={`${current.id}:${current.version}`}
          request={current}
          customers={customers}
          employees={employees}
          onClose={() => setOpenId(null)}
        />
      )}
    </>
  );
}
