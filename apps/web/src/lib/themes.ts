export type ThemeId = "crimson" | "ocean" | "crimson-dark" | "ocean-dark";

export interface ThemeColors {
  // Mode
  isDark: boolean;

  // Brand/Primary
  primary: string;
  primaryHover: string;
  primaryDeep: string;

  // Navbar
  navbarFrom: string;
  navbarVia: string;
  navbarTo: string;
  navbarBorder: string;
  navbarActive: string;
  navbarActiveHover: string;

  // Table header
  tableHeader: string;
  tableHeaderBorder: string;
  tableHeaderForeground: string;

  // Selection
  selectionBg: string;

  // Accent (for links, focus states)
  accentHover: string;

  // Dark mode specific
  background: string;
  backgroundPanel: string;
  backgroundMuted: string;
  foreground: string;
  foregroundMuted: string;
  border: string;
  borderStrong: string;
}

export const themes: Record<ThemeId, { label: string; colors: ThemeColors }> = {
  crimson: {
    label: "Crimson",
    colors: {
      isDark: false,

      // Brand Red
      primary: "#B11226",
      primaryHover: "#920012",
      primaryDeep: "#740000",

      // Navbar - Clean dark charcoal
      navbarFrom: "#1f1f1f",
      navbarVia: "#1f1f1f",
      navbarTo: "#1f1f1f",
      navbarBorder: "rgba(0, 0, 0, 0.1)",
      navbarActive: "#B11226",
      navbarActiveHover: "#920012",

      // Table header - Dark gray
      tableHeader: "#2E2E2E",
      tableHeaderBorder: "#3a3a3a",
      tableHeaderForeground: "#E5E5E5",

      // Selection
      selectionBg: "rgba(177, 18, 38, 0.15)",

      // Accent
      accentHover: "#B11226",

      // Light mode colors
      background: "#FFFFFF",
      backgroundPanel: "#FAFAFA",
      backgroundMuted: "#F5F5F5",
      foreground: "#222222",
      foregroundMuted: "#666666",
      border: "#EAEAEA",
      borderStrong: "#D4D4D4",
    },
  },
  ocean: {
    label: "Ocean",
    colors: {
      isDark: false,

      // Brand Blue
      primary: "#1E40AF",
      primaryHover: "#1E3A8A",
      primaryDeep: "#172554",

      // Navbar - Clean dark slate
      navbarFrom: "#1e293b",
      navbarVia: "#1e293b",
      navbarTo: "#1e293b",
      navbarBorder: "rgba(0, 0, 0, 0.1)",
      navbarActive: "#1E40AF",
      navbarActiveHover: "#1E3A8A",

      // Table header - Dark slate
      tableHeader: "#1E293B",
      tableHeaderBorder: "#334155",
      tableHeaderForeground: "#E2E8F0",

      // Selection
      selectionBg: "rgba(30, 64, 175, 0.15)",

      // Accent
      accentHover: "#1E40AF",

      // Light mode colors
      background: "#FFFFFF",
      backgroundPanel: "#FAFAFA",
      backgroundMuted: "#F5F5F5",
      foreground: "#222222",
      foregroundMuted: "#666666",
      border: "#EAEAEA",
      borderStrong: "#D4D4D4",
    },
  },
  "crimson-dark": {
    label: "Crimson Dark",
    colors: {
      isDark: true,

      // Brand Red
      primary: "#DC2626",
      primaryHover: "#EF4444",
      primaryDeep: "#B91C1C",

      // Navbar - Soft dark with subtle red tint
      navbarFrom: "#1f1f1f",
      navbarVia: "#262626",
      navbarTo: "#1f1f1f",
      navbarBorder: "rgba(220, 38, 38, 0.2)",
      navbarActive: "#DC2626",
      navbarActiveHover: "#EF4444",

      // Table header
      tableHeader: "#292929",
      tableHeaderBorder: "#3a3a3a",
      tableHeaderForeground: "#E5E5E5",

      // Selection
      selectionBg: "rgba(220, 38, 38, 0.25)",

      // Accent
      accentHover: "#EF4444",

      // Dark mode colors - Soft dark gray (not pure black)
      background: "#1a1a1a",
      backgroundPanel: "#222222",
      backgroundMuted: "#2a2a2a",
      foreground: "#e5e5e5",
      foregroundMuted: "#a3a3a3",
      border: "#333333",
      borderStrong: "#444444",
    },
  },
  "ocean-dark": {
    label: "Ocean Dark",
    colors: {
      isDark: true,

      // Brand Blue
      primary: "#3B82F6",
      primaryHover: "#60A5FA",
      primaryDeep: "#2563EB",

      // Navbar - Soft dark with subtle blue tint
      navbarFrom: "#1e2127",
      navbarVia: "#252a33",
      navbarTo: "#1e2127",
      navbarBorder: "rgba(59, 130, 246, 0.2)",
      navbarActive: "#3B82F6",
      navbarActiveHover: "#60A5FA",

      // Table header
      tableHeader: "#1e293b",
      tableHeaderBorder: "#334155",
      tableHeaderForeground: "#E2E8F0",

      // Selection
      selectionBg: "rgba(59, 130, 246, 0.25)",

      // Accent
      accentHover: "#60A5FA",

      // Dark mode colors - Soft slate gray
      background: "#1a1d24",
      backgroundPanel: "#21252e",
      backgroundMuted: "#282d38",
      foreground: "#e2e8f0",
      foregroundMuted: "#94a3b8",
      border: "#334155",
      borderStrong: "#475569",
    },
  },
};

export const defaultTheme: ThemeId = "crimson";
