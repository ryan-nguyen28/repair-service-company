import { z } from "zod";

/** Lỗi nghiệp vụ dự kiến — thông báo được hiện thẳng cho người dùng */
export class UserError extends Error {
  constructor(
    message: string,
    readonly code?: "CONFLICT" | "FORBIDDEN" | "NOT_FOUND",
    readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

export function fieldErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".");
    out[key] ??= issue.message;
  }
  return out;
}

export function parseInput<S extends z.ZodType>(schema: S, input: unknown): z.infer<S> {
  const r = schema.safeParse(input);
  if (!r.success) throw new UserError("Vui lòng kiểm tra lại các ô báo đỏ.", undefined, fieldErrors(r.error));
  return r.data;
}

export const CONFLICT_MESSAGE = "Dữ liệu vừa được người khác cập nhật. Vui lòng tải lại trang rồi thử lại.";
