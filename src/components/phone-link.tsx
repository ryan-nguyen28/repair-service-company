import { SmartphoneIcon } from "lucide-react";
import { formatPhone } from "@/lib/phone";
import { cn } from "@/lib/utils";

/**
 * SA-208: số điện thoại bấm được để gọi — hiển thị như nút (icon điện thoại + viền)
 * để người dùng biết bấm vào là gọi, tránh bấm nhầm khi chỉ muốn đọc/chép số.
 */
export function PhoneLink({ phone, name, className }: { phone: string; name?: string; className?: string }) {
  const shown = formatPhone(phone);
  return (
    <a
      href={`tel:${phone}`}
      aria-label={`Gọi ${name ? `${name} ` : ""}${shown}`}
      title={`Gọi ${shown}`}
      className={cn(
        "inline-flex min-h-7 items-center gap-1 rounded-full border border-primary/30 bg-primary/5 py-0.5 pr-2.5 pl-2 align-middle text-sm text-primary tabular-nums transition-colors",
        "hover:bg-primary/10 focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none pointer-coarse:min-h-9",
        className,
      )}
    >
      <SmartphoneIcon className="size-3.5 shrink-0" aria-hidden />
      {shown}
    </a>
  );
}
