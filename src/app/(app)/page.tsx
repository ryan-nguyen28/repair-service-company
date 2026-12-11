import { redirect } from "next/navigation";
import { homePath } from "@/lib/roles";
import { requireUser } from "@/lib/session";

export default async function HomePage() {
  const user = await requireUser();
  redirect(homePath(user.role));
}
