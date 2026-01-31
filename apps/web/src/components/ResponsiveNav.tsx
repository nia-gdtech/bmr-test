"use client";

import Link from "next/link";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";

import { NavLink } from "@/components/NavLink";

type NavItem = { href: string; label: string };

function useIsomorphicLayoutEffect(
  effect: React.EffectCallback,
  deps: React.DependencyList,
) {
  // Avoid SSR warnings; measurements only run in the browser.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  return typeof window === "undefined" ? useEffect(effect, deps) : useLayoutEffect(effect, deps);
}

function pxToNumber(value: string): number {
  const n = Number.parseFloat(value);
  return Number.isFinite(n) ? n : 0;
}

export function ResponsiveNav({ items }: { items: NavItem[] }) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const detailsRef = useRef<HTMLDetailsElement | null>(null);
  const overflowTriggerMeasureRef = useRef<HTMLButtonElement | null>(null);

  const itemRefs = useRef<Map<string, HTMLAnchorElement | null>>(new Map());
  const [visibleCount, setVisibleCount] = useState<number>(items.length);

  const { visibleItems, overflowItems } = useMemo(() => {
    const safeCount = Math.max(0, Math.min(items.length, visibleCount));
    return {
      visibleItems: items.slice(0, safeCount),
      overflowItems: items.slice(safeCount),
    };
  }, [items, visibleCount]);

  useIsomorphicLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const measure = () => {
      const containerWidth = container.getBoundingClientRect().width;
      if (!Number.isFinite(containerWidth) || containerWidth <= 0) return;

      const style = window.getComputedStyle(container);
      const gap = pxToNumber(style.columnGap || style.gap || "0");

      const itemWidths = items.map((item) => {
        const el = itemRefs.current.get(item.href);
        const w = el?.getBoundingClientRect().width ?? 0;
        return Number.isFinite(w) ? w : 0;
      });

      // Width for the overflow trigger (e.g. "More")
      const triggerWidth =
        overflowTriggerMeasureRef.current?.getBoundingClientRect().width ?? 0;

      const sum = (arr: number[]) => arr.reduce((a, b) => a + b, 0);

      const totalWidth = (count: number, includeTrigger: boolean) => {
        const safe = Math.max(0, Math.min(items.length, count));
        const base = sum(itemWidths.slice(0, safe));
        const gaps = safe > 0 ? gap * (safe - 1) : 0;
        const trigger = includeTrigger ? triggerWidth : 0;
        const triggerGap = includeTrigger && safe > 0 ? gap : 0;
        return base + gaps + trigger + triggerGap;
      };

      // Start by trying to show everything.
      let count = items.length;
      if (totalWidth(count, false) <= containerWidth) {
        setVisibleCount(items.length);
        return;
      }

      // Otherwise, move items to overflow until it fits.
      // Once there is overflow, the trigger itself must fit too.
      for (count = items.length; count >= 0; count--) {
        const hasOverflow = count < items.length;
        if (totalWidth(count, hasOverflow) <= containerWidth) {
          setVisibleCount(count);
          return;
        }
      }

      setVisibleCount(0);
    };

    // Run once, then on resize.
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
    <div ref={containerRef} className="flex min-w-0 items-center gap-1">
      <nav className="flex min-w-0 items-center gap-1">
        {items.map((item) => {
          const isVisible = visibleItems.some((v) => v.href === item.href);
          return (
            <span
              key={item.href}
              className={isVisible ? "" : "hidden"}
            >
              <NavLink
                href={item.href}
                // @ts-expect-error - Link renders to anchor; ref used for measuring width.
                ref={(el: HTMLAnchorElement | null) => {
                  itemRefs.current.set(item.href, el);
                }}
              >
                {item.label}
              </NavLink>
            </span>
          );
        })}
      </nav>

      {/* Hidden measurement button for consistent trigger width */}
      <button
        ref={overflowTriggerMeasureRef}
        type="button"
        className="absolute left-[-9999px] top-[-9999px] rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs text-white"
        aria-hidden="true"
        tabIndex={-1}
      >
        More
      </button>

      {overflowItems.length > 0 ? (
        <details ref={detailsRef} className="relative">
          <summary className="cursor-pointer list-none rounded-md border border-white/20 bg-white/10 px-3 py-2 text-xs text-white hover:bg-white/15 [&::-webkit-details-marker]:hidden">
            More
          </summary>
          <div className="absolute left-0 z-50 mt-2 w-56 overflow-hidden rounded-md border border-slate-200 bg-white shadow-xl">
            <div className="flex flex-col p-1">
              {overflowItems.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={closeOverflow}
                  className="rounded-md px-3 py-2 text-sm text-slate-800 hover:bg-slate-100 hover:text-slate-900"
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
