"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";

import { NavLink } from "@/components/NavLink";

type NavItem = { href: string; label: ReactNode; className?: string };

// Avoid SSR warnings; measurements only run in the browser.
const useIsomorphicLayoutEffect =
  typeof window === "undefined" ? useEffect : useLayoutEffect;

function pxToNumber(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

export function ResponsiveNav({ items }: { items: NavItem[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const navRef = useRef<HTMLElement | null>(null);
  const triggerMeasureRef = useRef<HTMLSpanElement | null>(null);

  const itemRefs = useRef<Map<string, HTMLAnchorElement | null>>(new Map());
  const [visibleCount, setVisibleCount] = useState<number>(items.length);
  const [measured, setMeasured] = useState(false);

  const { visibleItems, overflowItems } = useMemo(() => {
    const safeCount = Math.max(0, Math.min(items.length, visibleCount));
    return {
      visibleItems: items.slice(0, safeCount),
      overflowItems: items.slice(safeCount),
    };
  }, [items, visibleCount]);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    const nav = navRef.current;
    if (!container || !nav) return;

    // Measure all items when visible
    const measureAllItems = () => {
      return items.map((item) => {
        const el = itemRefs.current.get(item.href);
        const w = el?.getBoundingClientRect().width ?? 0;
        return Number.isFinite(w) ? w : 0;
      });
    };

    const measure = () => {
      const containerWidth = container.getBoundingClientRect().width;
      if (!Number.isFinite(containerWidth) || containerWidth <= 0) return;

      const style = window.getComputedStyle(nav);
      const gap = pxToNumber(style.columnGap || style.gap || "0");

      // Get all item widths
      const itemWidths = measureAllItems();

      const triggerWidth =
        triggerMeasureRef.current?.getBoundingClientRect().width ?? 0;

      const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

      const totalWidth = (count: number, includeTrigger: boolean) => {
        const safe = Math.max(0, Math.min(items.length, count));
        const base = sum(itemWidths.slice(0, safe));
        const gaps = safe > 0 ? gap * (safe - 1) : 0;
        const trigger = includeTrigger ? triggerWidth : 0;
        const triggerGap = includeTrigger && safe > 0 ? gap : 0;
        return base + gaps + trigger + triggerGap;
      };

      // Try to fit all items first
      if (totalWidth(items.length, false) <= containerWidth) {
        setVisibleCount(items.length);
        setMeasured(true);
        return;
      }

      // Otherwise, reduce items until they fit with the dropdown trigger
      for (let count = items.length - 1; count >= 0; count--) {
        if (totalWidth(count, true) <= containerWidth) {
          setVisibleCount(count);
          setMeasured(true);
          return;
        }
      }

      setVisibleCount(0);
      setMeasured(true);
    };

    // Run once, then on resize
    const rafMeasure = () => window.requestAnimationFrame(measure);
    rafMeasure();

    const ro = new ResizeObserver(() => {
      rafMeasure();
    });
    ro.observe(container);

    return () => {
      ro.disconnect();
    };
  }, [items]);

  const closeOverflow = () => {
    if (detailsRef.current) detailsRef.current.open = false;
  };

  return (
    <div ref={containerRef} className="flex min-w-0 flex-1 items-center gap-1">
      <span
        ref={triggerMeasureRef}
        className="pointer-events-none absolute left-[-9999px] top-[-9999px] inline-flex items-center gap-1 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs text-white"
        aria-hidden="true"
      >
        <span>More</span>
        <span aria-hidden="true">▾</span>
      </span>
      <nav ref={navRef} className="flex min-w-0 items-center gap-1">
        {items.map((item) => {
          const isVisible = measured ? visibleItems.some((v) => v.href === item.href) : true;
          return (
            <span
              key={item.href}
              className={isVisible ? "" : "sr-only"}
              aria-hidden={!isVisible}
            >
              <NavLink
                href={item.href}
                ref={(el: HTMLAnchorElement | null) => {
                  itemRefs.current.set(item.href, el);
                }}
                className={item.className}
              >
                {item.label}
              </NavLink>
            </span>
          );
        })}
      </nav>

      {overflowItems.length > 0 && measured ? (
        <details ref={detailsRef} className="relative">
          <summary className="flex cursor-pointer list-none items-center gap-1 rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs text-white transition-all hover:bg-white/20 [&::-webkit-details-marker]:hidden">
            <span>More</span>
            <span aria-hidden="true">▾</span>
          </summary>
          <div className="absolute right-0 z-50 mt-2 w-48 overflow-hidden rounded-lg border border-[#e8dada] bg-white shadow-xl shadow-[#180000]/10">
            <div className="flex flex-col p-1">
              {overflowItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeOverflow}
                  className="rounded-md px-3 py-2 text-sm text-[#3a2828] transition-colors hover:bg-[#B11226] hover:text-white"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </details>
      ) : null}
    </div>
  );
}
