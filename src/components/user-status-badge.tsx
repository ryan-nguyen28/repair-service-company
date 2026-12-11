import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/format";

type Props = {
  banned: boolean;
  workStatus: string;
  absentFrom: string | null;
  absentTo: string | null;
};

export function UserStatusBadge({ banned, workStatus, absentFrom, absentTo }: Props) {
  if (banned) return <Badge variant="destructive">Đã khoá</Badge>;
  if (workStatus === "absent")
    return (
      <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950 dark:text-amber-200">
        Vắng mặt{absentFrom && absentTo ? ` ${formatDate(absentFrom).slice(0, 5)}–${formatDate(absentTo).slice(0, 5)}` : ""}
      </Badge>
    );
  return (
    <Badge variant="outline" className="border-emerald-300 bg-emerald-50 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">
      Đang hoạt động
    </Badge>
  );
}
