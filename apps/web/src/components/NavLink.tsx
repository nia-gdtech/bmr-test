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
      className={`whitespace-nowrap inline-flex h-8 items-center justify-center rounded-full px-4 text-xs font-medium transition-all ${
        isActive
          ? "bg-white/10 text-white shadow-[inset_0_0_0_1px_rgba(255,255,255,0.1)] backdrop-blur-md"
          : "text-white/60 hover:bg-white/5 hover:text-white"
      }${className ? ` ${className}` : ""}`}
    >
      {children}
    </Link>
  );
});

NavLink.displayName = "NavLink";
