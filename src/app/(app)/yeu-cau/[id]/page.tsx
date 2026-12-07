import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeftIcon } from "lucide-react";
import { requestCode } from "@/lib/constants";
import { requireUser } from "@/lib/session";
import { getEmployeeRequest } from "@/server/request-queries";
import { EmployeeRequestEditor } from "./employee-request-editor";

export const metadata: Metadata = { title: "Chi tiết yêu cầu" };

export default async function MyRequestDetailPage({ params }: PageProps<"/yeu-cau/[id]">) {
  const user = await requireUser();
  if (user.role === "admin") redirect("/admin/thu-chi");
  const { id } = await params;
  const req = await getEmployeeRequest(user.id, id);
  if (!req) notFound();

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <Link href="/yeu-cau" className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeftIcon className="size-4" /> Yêu cầu của tôi
      </Link>
      <h1 className="text-2xl font-semibold">{requestCode(req.code)}</h1>
      {/* key = version → khi dữ liệu mới về thì reset form */}
      <EmployeeRequestEditor key={req.version} request={req} userId={user.id} />
    </div>
  );
}
