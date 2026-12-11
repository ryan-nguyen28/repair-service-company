"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon, UserPlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { MAX_ASSIGNEES } from "@/lib/orders";
import { setAssigneesAction } from "@/server/orders/actions";
import { TechnicianPicker, type TechnicianOption } from "./technician-picker";

export type { TechnicianOption };

type Props = {
  orderId: string;
  version: number;
  current: string[];
  technicians: TechnicianOption[];
  autoAssign: boolean;
};

/** SA-204: giao 1–2 KTV */
export function AssignDialog({ orderId, version, current, technicians, autoAssign }: Props) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [selected, setSelected] = useState<string[]>(current);
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();

  function submit() {
    start(async () => {
      const r = await setAssigneesAction(orderId, { userIds: selected, version });
      if (!r.ok) {
        setError(r.fieldErrors?.userIds ?? r.error);
        return;
      }
      toast.success("Đã cập nhật KTV.");
      setOpen(false);
      router.refresh();
    });
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        if (pending) return;
        setOpen(o);
        if (o) setSelected(current);
        setError(undefined);
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm">
          <UserPlusIcon /> {current.length ? "Đổi KTV" : "Giao việc"}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Giao việc cho KTV</DialogTitle>
          <DialogDescription>
            Chọn tối đa {MAX_ASSIGNEES} KTV.{autoAssign && " Đơn sẽ tự chuyển sang \"Đã giao việc\"."}
          </DialogDescription>
        </DialogHeader>
        <TechnicianPicker
          technicians={technicians}
          selected={selected}
          onChange={(ids) => {
            setError(undefined);
            setSelected(ids);
          }}
          invalid={Boolean(error)}
        />
        {error && <p className="text-sm text-destructive">{error}</p>}
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)} disabled={pending}>
            Huỷ
          </Button>
          <Button onClick={submit} disabled={pending}>
            {pending && <Loader2Icon className="animate-spin" />} Lưu
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
