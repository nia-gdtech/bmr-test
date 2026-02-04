"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { forwardRef } from "react";

export const NavLink = forwardRef<
  HTMLAnchorElement,
  {
    href: string;
    children: React.ReactNode;
    className?: string;
  }
>(function NavLink({ href, children, className }, ref) {
  const pathname = usePathname();
  const isActive =
    pathname === href || (href !== "/" && pathname.startsWith(`${href}/`));

  const baseClassName = isActive
    ? "whitespace-nowrap inline-flex h-9 items-center justify-center rounded-md bg-white/20 px-3 text-sm font-semibold text-white ring-1 ring-white/20 transition-colors hover:bg-white/25"
    : "whitespace-nowrap inline-flex h-9 items-center justify-center rounded-md px-3 text-sm text-slate-200 transition-colors hover:bg-white/15 hover:text-white";

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      ref={ref}
      className={`${baseClassName}${className ? ` ${className}` : ""}`}
    >
      {children}
    </Link>
  );
});

NavLink.displayName = "NavLink";
