"use client";

import { useCallback, useState } from "react";

// Clean SVG Icon
function FileDownIcon({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
      <polyline points="14,2 14,8 20,8" />
      <path d="M12 18v-6" />
      <path d="M9 15l3 3 3-3" />
    </svg>
  );
}

type ExportPDFButtonProps = {
  targetId: string;
  filename?: string;
  className?: string;
};

const COLOR_PROPS = [
  "color",
  "backgroundColor",
  "borderTopColor",
  "borderRightColor",
  "borderBottomColor",
  "borderLeftColor",
  "outlineColor",
  "textDecorationColor",
] as const;

const needsNormalize = (value: string) =>
  /\b(lab\(|oklch\(|lch\(|color-mix\(|color\()\b/i.test(value);

/**
 * Normalizes a modern CSS color to a canvas-safe hex value.
 * Uses a canvas context to convert the color.
 */
function normalizeColor(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "none" || trimmed === "transparent") return null;
  if (!needsNormalize(trimmed)) return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    ctx.fillStyle = "#ff00ff"; // Use magenta as sentinel
    ctx.fillStyle = trimmed;
    const result = ctx.fillStyle;

    // If still magenta, the color wasn't parsed
    if (result === "#ff00ff") return null;
    return result;
  } catch {
    return null;
  }
}

type SavedStyles = Map<HTMLElement | SVGElement, Map<string, string>>;

/**
 * Preprocesses the live DOM element to normalize unsupported CSS colors
 * BEFORE html2canvas starts parsing. Returns a restore function.
 */
function preprocessColors(element: HTMLElement): () => void {
  const savedStyles: SavedStyles = new Map();

  const processElement = (el: HTMLElement | SVGElement) => {
    const cs = window.getComputedStyle(el);
    const saved = new Map<string, string>();

    // Handle regular CSS properties
    for (const prop of COLOR_PROPS) {
      const cssProp = prop.replace(/([A-Z])/g, "-$1").toLowerCase();
      const val = cs.getPropertyValue(cssProp);
      if (val && needsNormalize(val)) {
        const normalized = normalizeColor(val);
        if (normalized) {
          saved.set(prop, el.style.getPropertyValue(cssProp));
          el.style.setProperty(cssProp, normalized, "important");
        }
      }
    }

    // Handle SVG fill/stroke attributes
    if (el instanceof SVGElement) {
      const fill = cs.getPropertyValue("fill");
      const stroke = cs.getPropertyValue("stroke");

      if (fill && needsNormalize(fill)) {
        const normalized = normalizeColor(fill);
        if (normalized) {
          saved.set("_svg_fill", el.getAttribute("fill") || "");
          saved.set("_svg_fill_style", el.style.fill || "");
          el.setAttribute("fill", normalized);
          el.style.fill = normalized;
        }
      }

      if (stroke && needsNormalize(stroke)) {
        const normalized = normalizeColor(stroke);
        if (normalized) {
          saved.set("_svg_stroke", el.getAttribute("stroke") || "");
          saved.set("_svg_stroke_style", el.style.stroke || "");
          el.setAttribute("stroke", normalized);
          el.style.stroke = normalized;
        }
      }
    }

    if (saved.size > 0) {
      savedStyles.set(el, saved);
    }
  };

  // Process all elements including SVG
  const allElements = element.querySelectorAll("*");
  processElement(element);
  allElements.forEach((el) => {
    if (el instanceof HTMLElement || el instanceof SVGElement) {
      processElement(el);
    }
  });

  // Return restore function
  return () => {
    for (const [el, saved] of savedStyles) {
      for (const [prop, originalValue] of saved) {
        if (prop === "_svg_fill") {
          if (originalValue) {
            (el as SVGElement).setAttribute("fill", originalValue);
          } else {
            (el as SVGElement).removeAttribute("fill");
          }
        } else if (prop === "_svg_fill_style") {
          (el as SVGElement).style.fill = originalValue;
        } else if (prop === "_svg_stroke") {
          if (originalValue) {
            (el as SVGElement).setAttribute("stroke", originalValue);
          } else {
            (el as SVGElement).removeAttribute("stroke");
          }
        } else if (prop === "_svg_stroke_style") {
          (el as SVGElement).style.stroke = originalValue;
        } else {
          const cssProp = prop.replace(/([A-Z])/g, "-$1").toLowerCase();
          if (originalValue) {
            el.style.setProperty(cssProp, originalValue);
          } else {
            el.style.removeProperty(cssProp);
          }
        }
      }
    }
  };
}

export function ExportPDFButton({
  targetId,
  filename = "analysis-dashboard",
  className = "",
}: ExportPDFButtonProps) {
  const [isExporting, setIsExporting] = useState(false);
  const [toast, setToast] = useState<
    { kind: "error"; message: string } | null
  >(null);

  const handleExportPDF = useCallback(async () => {
    setIsExporting(true);

    let restoreColors: (() => void) | null = null;
    let originalStyles: {
      width: string;
      maxWidth: string;
      overflow: string;
    } | null = null;

    try {
      // Dynamically import html2canvas and jspdf for client-side only
      const html2canvasModule = await import("html2canvas");
      const html2canvas = html2canvasModule.default;
      const { jsPDF } = await import("jspdf");

      // Ensure fonts are loaded
      if (document.fonts?.ready) {
        await document.fonts.ready;
      }

      const element = document.getElementById(targetId);
      if (!element) {
        console.error(`Element with id "${targetId}" not found`);
        setIsExporting(false);
        return;
      }

      // IMPORTANT: Preprocess colors on live DOM BEFORE html2canvas starts parsing
      // This prevents the "unsupported color function lab" error
      restoreColors = preprocessColors(element);

      // Store original styles
      originalStyles = {
        width: element.style.width,
        maxWidth: element.style.maxWidth,
        overflow: element.style.overflow,
      };

      // Expand element to full content size
      element.style.width = `${element.scrollWidth}px`;
      element.style.maxWidth = "none";
      element.style.overflow = "visible";

      // Small delay to let browser recalculate layout
      await new Promise((resolve) => setTimeout(resolve, 100));

      const options = {
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: "#ffffff",
        width: element.scrollWidth,
        height: element.scrollHeight,
        windowWidth: element.scrollWidth,
        windowHeight: element.scrollHeight,
        x: 0,
        y: 0,
        scrollX: -window.scrollX,
        scrollY: -window.scrollY,
        foreignObjectRendering: false,
        removeContainer: true,
      } as Parameters<typeof html2canvas>[1];

      const canvas = await html2canvas(element, options);

      // Restore colors immediately after capture
      if (restoreColors) {
        restoreColors();
        restoreColors = null;
      }

      // Restore original styles
      if (originalStyles) {
        element.style.width = originalStyles.width;
        element.style.maxWidth = originalStyles.maxWidth;
        element.style.overflow = originalStyles.overflow;
        originalStyles = null;
      }

      // Validate canvas
      if (canvas.width === 0 || canvas.height === 0) {
        throw new Error("Canvas capture failed - zero dimensions");
      }

      const imgData = canvas.toDataURL("image/png", 1.0);

      // A4 portrait dimensions in mm
      const pdf = new jsPDF({
        unit: "mm",
        format: "a4",
        orientation: "portrait",
      });
      const pageWidth = 210;
      const pageHeight = 297;
      const margin = 10;
      const contentWidth = pageWidth - margin * 2;
      const contentHeight = pageHeight - margin * 2;

      // Calculate image dimensions in mm
      const imgWidthMm = contentWidth;
      const imgHeightMm = (canvas.height * imgWidthMm) / canvas.width;

      // Calculate total pages needed
      const totalPages = Math.ceil(imgHeightMm / contentHeight);

      for (let page = 0; page < totalPages; page++) {
        if (page > 0) {
          pdf.addPage();
        }

        // Calculate y position for this page (negative offset to show correct portion)
        const yOffset = margin - page * contentHeight;

        pdf.addImage(
          imgData,
          "PNG",
          margin,
          yOffset,
          imgWidthMm,
          imgHeightMm,
          undefined,
          "FAST"
        );
      }

      pdf.save(`${filename}.pdf`);
    } catch (error) {
      console.error("Error generating PDF:", error);
      setToast({
        kind: "error",
        message: `Error generating PDF: ${error instanceof Error ? error.message : "Unknown error"}`,
      });
    } finally {
      // Ensure cleanup happens even on error
      if (restoreColors) {
        restoreColors();
      }
      if (originalStyles) {
        const element = document.getElementById(targetId);
        if (element) {
          element.style.width = originalStyles.width;
          element.style.maxWidth = originalStyles.maxWidth;
          element.style.overflow = originalStyles.overflow;
        }
      }
      setIsExporting(false);
    }
  }, [targetId, filename]);

  return (
    <>
      {toast ? (
        <div
          className="fixed bottom-4 right-4 z-[100] max-w-sm rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-900 shadow-lg"
          role="status"
        >
          <div className="flex items-start justify-between gap-3">
            <div className="font-medium leading-snug">{toast.message}</div>
            <button
              type="button"
              className="text-xs opacity-70 hover:opacity-100"
              onClick={() => setToast(null)}
              aria-label="Dismiss"
            >
              ✕
            </button>
          </div>
        </div>
      ) : null}

      <button
        onClick={() => {
          setToast(null);
          void handleExportPDF();
        }}
        disabled={isExporting}
        className={`btn-primary gap-2 disabled:cursor-not-allowed disabled:opacity-50 ${className}`}
      >
        <FileDownIcon className="h-4 w-4" />
        {isExporting ? "Exporting..." : "Export as PDF"}
      </button>
    </>
  );
}
