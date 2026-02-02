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
    ? "whitespace-nowrap rounded-md bg-white/15 px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/20"
    : "whitespace-nowrap rounded-md px-3 py-2 text-sm text-slate-200 hover:bg-white/10 hover:text-white";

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
