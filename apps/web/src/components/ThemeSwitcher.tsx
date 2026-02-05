"use client";

import { useTheme } from "./ThemeProvider";
import { themes, defaultTheme, type ThemeId } from "@/lib/themes";

export function ThemeSwitcher() {
  const themeCtx = useTheme();
  
  // During SSR or before hydration, show a placeholder
  if (!themeCtx) {
    return (
      <div className="relative">
        <select
          disabled
          className="h-8 appearance-none rounded border border-white/20 bg-white/10 px-2 pr-6 text-xs text-white outline-none opacity-50"
          aria-label="Select theme"
        >
          <option>{themes[defaultTheme].label}</option>
        </select>
      </div>
    );
  }

  const { theme, setTheme } = themeCtx;

  return (
    <div className="relative">
      <select
        value={theme}
        onChange={(e) => setTheme(e.target.value as ThemeId)}
        className="h-8 appearance-none rounded border border-white/20 bg-white/10 px-2 pr-6 text-xs text-white outline-none transition-all hover:bg-white/20 focus:border-white/30"
        aria-label="Select theme"
      >
        {Object.entries(themes).map(([id, { label }]) => (
          <option key={id} value={id} className="bg-gray-800 text-white">
            {label}
          </option>
        ))}
      </select>
      <svg
        className="pointer-events-none absolute right-1.5 top-1/2 h-3 w-3 -translate-y-1/2 text-white/70"
        fill="none"
        viewBox="0 0 24 24"
        stroke="currentColor"
        strokeWidth={2}
      >
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
    </div>
  );
}
