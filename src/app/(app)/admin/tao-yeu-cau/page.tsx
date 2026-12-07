import type { Metadata } from "next";
import { requireAdmin } from "@/lib/session";
import { listCustomers } from "@/server/customers";
import { listEmployees } from "@/server/users";
import { CreateRequestForm } from "./create-request-form";

export const metadata: Metadata = { title: "Tạo yêu cầu" };

export default async function CreateRequestPage() {
  await requireAdmin();
  const [customers, employees] = await Promise.all([listCustomers(), listEmployees()]);
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Tạo yêu cầu</h1>
        <p className="text-muted-foreground">Tạo việc mới và giao cho một hoặc nhiều nhân viên.</p>
      </div>
      <CreateRequestForm customers={customers} employees={employees} />
    </div>
  );
}
