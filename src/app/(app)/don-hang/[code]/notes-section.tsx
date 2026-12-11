"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { useConfirm } from "@/components/use-confirm";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { formatDateTime } from "@/lib/format";
import { addNoteAction } from "@/server/orders/actions";

type Note = { id: string; body: string; createdByName: string; createdAt: string };

export function NotesSection({ orderId, notes }: { orderId: string; notes: Note[] }) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [error, setError] = useState<string>();
  const [pending, start] = useTransition();
  const { confirm, dialog } = useConfirm();

  async function submit() {
    if (pending) return;
    const ok = await confirm({
      title: "Thêm ghi chú?",
      confirmLabel: "Thêm ghi chú",
      body: <p className="line-clamp-4 whitespace-pre-wrap">{body.trim()}</p>,
    });
    if (!ok) return;
    start(async () => {
      const r = await addNoteAction(orderId, { body });
      if (!r.ok) {
        setError(r.fieldErrors?.body ?? r.error);
        return;
      }
      setBody("");
      setError(undefined);
      toast.success("Đã thêm ghi chú.");
      router.refresh();
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Ghi chú nội bộ ({notes.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="space-y-2">
          <Textarea
            rows={2}
            maxLength={2000}
            placeholder="Thêm ghi chú cho đơn (chỉ nhân viên thấy)..."
            aria-label="Ghi chú mới"
            value={body}
            onChange={(e) => setBody(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey) && body.trim()) {
                e.preventDefault();
                submit();
              }
            }}
            aria-invalid={Boolean(error) || undefined}
          />
          {error && <p className="text-xs text-destructive">{error}</p>}
          <div className="flex justify-end">
            <Button size="sm" onClick={submit} disabled={pending || !body.trim()}>
              {pending && <Loader2Icon className="animate-spin" />} Thêm ghi chú
            </Button>
          </div>
        </div>
        {notes.length > 0 && (
          <ul className="divide-y">
            {notes.map((n) => (
              <li key={n.id} className="py-2.5 text-sm">
                <p className="whitespace-pre-wrap">{n.body}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {n.createdByName} · {formatDateTime(n.createdAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
      {dialog}
    </Card>
  );
}
