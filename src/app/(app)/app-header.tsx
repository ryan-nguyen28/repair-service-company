"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { LogOutIcon, ShieldIcon, UserIcon, WalletIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { authClient } from "@/lib/auth-client";
import { featuresFor } from "@/lib/features";
import { cn } from "@/lib/utils";

type Props = { user: { name: string; username: string | null; role: "admin" | "employee" } };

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
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <WalletIcon className="size-5" />
          <span className="hidden sm:inline">Sổ Thu Chi</span>
        </Link>
        <nav className="flex flex-1 gap-1 overflow-x-auto">
          {featuresFor(user.role).map((f) => (
            <Link
              key={f.href}
              href={f.href}
              className={cn(
                "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-sm whitespace-nowrap text-muted-foreground hover:bg-muted hover:text-foreground",
                pathname.startsWith(f.href) && "bg-muted font-medium text-foreground",
              )}
            >
              <f.icon className="size-4" />
              {f.title}
            </Link>
          ))}
        </nav>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="sm" className="gap-1.5">
              {user.role === "admin" ? <ShieldIcon /> : <UserIcon />}
              <span className="hidden max-w-32 truncate md:inline">{user.name}</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuLabel className="flex items-center justify-between gap-2">
              <span className="truncate">{user.name}</span>
              <Badge variant={user.role === "admin" ? "default" : "secondary"}>
                {user.role === "admin" ? "Admin" : "Nhân viên"}
              </Badge>
            </DropdownMenuLabel>
            <DropdownMenuLabel className="pt-0 text-xs font-normal text-muted-foreground">
              @{user.username}
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={logout}>
              <LogOutIcon /> Đăng xuất
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
