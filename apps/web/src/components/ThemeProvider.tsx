"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { themes, defaultTheme, type ThemeId, type ThemeColors } from "@/lib/themes";

interface ThemeContextValue {
  theme: ThemeId;
  setTheme: (theme: ThemeId) => void;
  colors: ThemeColors;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme() {
  const ctx = useContext(ThemeContext);
  return ctx;
}

function applyTheme(themeId: ThemeId) {
  const colors = themes[themeId].colors;
  const root = document.documentElement;

  // Set CSS variables - Primary/Brand
  root.style.setProperty("--color-primary", colors.primary);
  root.style.setProperty("--color-primary-hover", colors.primaryHover);
  root.style.setProperty("--color-primary-deep", colors.primaryDeep);

  // Navbar
  root.style.setProperty("--color-navbar-from", colors.navbarFrom);
  root.style.setProperty("--color-navbar-via", colors.navbarVia);
  root.style.setProperty("--color-navbar-to", colors.navbarTo);
  root.style.setProperty("--color-navbar-border", colors.navbarBorder);
  root.style.setProperty("--color-navbar-active", colors.navbarActive);
  root.style.setProperty("--color-navbar-active-hover", colors.navbarActiveHover);

  // Table
  root.style.setProperty("--color-table-header", colors.tableHeader);
  root.style.setProperty("--color-table-header-border", colors.tableHeaderBorder);
  root.style.setProperty("--color-table-header-foreground", colors.tableHeaderForeground);

  // Selection & Accent
  root.style.setProperty("--color-selection-bg", colors.selectionBg);
  root.style.setProperty("--color-accent-hover", colors.accentHover);

  // Background & Foreground (for dark mode support)
  root.style.setProperty("--background", colors.background);
  root.style.setProperty("--background-panel", colors.backgroundPanel);
  root.style.setProperty("--background-muted", colors.backgroundMuted);
  root.style.setProperty("--foreground", colors.foreground);
  root.style.setProperty("--foreground-muted", colors.foregroundMuted);
  root.style.setProperty("--color-border", colors.border);
  root.style.setProperty("--color-border-strong", colors.borderStrong);

  // Set data attribute for CSS selectors
  root.setAttribute("data-theme", themeId);
  
  // Set dark mode class for Tailwind
  if (colors.isDark) {
    root.classList.add("dark");
  } else {
    root.classList.remove("dark");
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeId>(defaultTheme);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Load saved theme from localStorage
    const saved = localStorage.getItem("bemore-theme") as ThemeId | null;
    if (saved && themes[saved]) {
      setThemeState(saved);
      applyTheme(saved);
    } else {
      applyTheme(defaultTheme);
    }
    setMounted(true);
  }, []);

  const setTheme = (newTheme: ThemeId) => {
    setThemeState(newTheme);
    localStorage.setItem("bemore-theme", newTheme);
    applyTheme(newTheme);
  };

  // Avoid hydration mismatch by not rendering until mounted
  if (!mounted) {
    return <>{children}</>;
  }

  return (
    <ThemeContext.Provider
      value={{ theme, setTheme, colors: themes[theme].colors }}
    >
      {children}
    </ThemeContext.Provider>
  );
}
