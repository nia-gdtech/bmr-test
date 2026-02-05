"use client";

import { useEffect, useSyncExternalStore, useCallback } from "react";

const sizes = [
  { key: "S", value: "14px" },
  { key: "M", value: "16px" },
  { key: "L", value: "18px" },
] as const;

type SizeKey = (typeof sizes)[number]["key"];

const STORAGE_KEY = "bemore-font-size";

function applySize(key: SizeKey) {
  const size = sizes.find((s) => s.key === key);
  if (size) {
    document.documentElement.style.fontSize = size.value;
  }
}

function getSnapshot(): SizeKey {
  const stored = localStorage.getItem(STORAGE_KEY) as SizeKey | null;
  if (stored && sizes.some((s) => s.key === stored)) {
    return stored;
  }
  return "M";
}

function getServerSnapshot(): SizeKey {
  return "M";
}

function subscribe(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  return () => window.removeEventListener("storage", callback);
}

export function FontSizeSwitcher() {
  const active = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  useEffect(() => {
    applySize(active);
  }, [active]);

  const handleChange = useCallback((key: SizeKey) => {
    localStorage.setItem(STORAGE_KEY, key);
    applySize(key);
    // Trigger re-render by dispatching storage event
    window.dispatchEvent(new StorageEvent("storage", { key: STORAGE_KEY }));
  }, []);

  return (
    <div className="flex items-center gap-0.5 rounded-md border border-white/20 bg-white/10 p-0.5">
      {sizes.map((s) => (
        <button
          key={s.key}
          type="button"
          onClick={() => handleChange(s.key)}
          className={`rounded px-2 py-1 text-xs font-medium transition-all ${
            active === s.key
              ? "bg-[#B11226] text-white shadow-sm"
              : "text-white hover:bg-white/20"
          }`}
          aria-pressed={active === s.key}
          title={`Font size ${s.key}`}
        >
          {s.key}
        </button>
      ))}
    </div>
  );
}
