"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { KeyRoundIcon, LogOutIcon, UserIcon, WrenchIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { navFor } from "@/lib/nav";
import { formatPhone } from "@/lib/phone";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { cn } from "@/lib/utils";

type Props = { user: { name: string; phone: string | null; role: Role } };

export function AppHeader({ user }: Props) {
  const pathname = usePathname();
  const router = useRouter();

  async function logout() {
    await authClient.signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="sticky top-0 z-40 border-b bg-background/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 rounded-md font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
            <WrenchIcon className="size-4" />
          </span>
          <span className="hidden sm:inline">Quản Lý Công Việc</span>
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto">
          {navFor(user.role).map((f) => (
            <Link
              key={f.href + f.title}
              href={f.href}
              aria-current={pathname.startsWith(f.href) ? "page" : undefined}
              className={cn(
                "seg-item flex items-center gap-1.5 rounded-md px-2.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground",
                pathname.startsWith(f.href) && "bg-secondary font-medium text-secondary-foreground",
              )}
            >
              <f.icon className="size-4" />
              {f.title}
            </Link>
          ))}
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1.5" aria-label="Tài khoản">
              <UserIcon />
              <span className="hidden max-w-32 truncate md:inline">
                {user.name}
              </span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuLabel className="space-y-1">
              <span className="block truncate">{user.name}</span>
              <Badge
                variant={user.role === "technician" ? "secondary" : "default"}
              >
                {ROLE_LABEL[user.role]}
              </Badge>
            </DropdownMenuLabel>
            {user.phone && (
              <DropdownMenuLabel className="pt-0 text-xs font-normal text-muted-foreground">
                {formatPhone(user.phone)}
              </DropdownMenuLabel>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link href="/tai-khoan">
                <KeyRoundIcon /> Đổi mật khẩu
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={logout}>
              <LogOutIcon /> Đăng xuất
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
