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

  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      ref={ref}
      className={`whitespace-nowrap inline-flex h-9 items-center justify-center px-3 text-sm transition-all ${
        isActive
          ? "font-semibold text-white"
          : "text-white/80 hover:bg-white/10 hover:text-white"
      }${className ? ` ${className}` : ""}`}
      style={
        isActive
          ? { backgroundColor: "var(--color-navbar-active)" }
          : undefined
      }
    >
      {children}
    </Link>
  );
});

NavLink.displayName = "NavLink";
