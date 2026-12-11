import Link from "next/link";
import { ShieldXIcon } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function Forbidden() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <ShieldXIcon className="size-10 text-muted-foreground" />
      <h1 className="text-xl font-semibold">Bạn không có quyền truy cập trang này</h1>
      <p className="text-sm text-muted-foreground">Nếu cần quyền, vui lòng liên hệ quản trị viên.</p>
      <Button asChild variant="outline">
        <Link href="/">Về trang chính</Link>
      </Button>
    </main>
  );
}
