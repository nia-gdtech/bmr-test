"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({
  href,
  children,
  className,
}: {
  href: string;
  children: React.ReactNode;
  className?: string;
}) {
  const pathname = usePathname();
  const isActive =
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  const baseClassName = isActive
    ? "whitespace-nowrap rounded-md bg-white/15 px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/20"
    : "whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-200 hover:bg-white/10 hover:text-white";

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={`${baseClassName}${className ? ` ${className}` : ""}`}
    >
      {children}
    </Link>
  );
}
