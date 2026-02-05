"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

type AssessmentImage = {
  id: string;
  imageUrl: string;
  notes: string | null;
  createdAt: Date;
  uploadedByRole: string | null;
  uploadedByEmployee: { name: string } | null;
};

export function AssessmentModalButton({
  customerId,
  customerName,
}: {
  customerId: string;
  customerName: string;
}) {
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [images, setImages] = useState<AssessmentImage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = prevOverflow;
    };
  }, [open]);

  const handleOpen = async () => {
    setOpen(true);
    setLoading(true);
    setError(null);
    try {
      const res = await fetch(`/api/customers/${customerId}/assessments`);
      if (!res.ok) throw new Error("Failed to load assessments");
      const data = await res.json();
      setImages(data.images ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  };

  const handleClose = () => {
    setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="soft-button text-xs"
      >
        Assessments
      </button>

      {mounted && open
        ? createPortal(
            <div
              className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/50 p-4"
              onClick={handleClose}
              role="dialog"
              aria-modal="true"
              aria-label={`Assessment Images - ${customerName}`}
            >
              <div
                className="relative max-h-[90vh] w-full max-w-3xl overflow-hidden rounded-xl bg-white shadow-2xl"
                onClick={(e) => e.stopPropagation()}
              >
                <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                  <div>
                    <div className="text-base font-semibold text-slate-900">
                      Assessment Images
                    </div>
                    <div className="mt-0.5 text-sm text-slate-600">
                      {customerName}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-700"
                  >
                    <svg
                      className="h-5 w-5"
                      fill="none"
                      viewBox="0 0 24 24"
                      stroke="currentColor"
                      strokeWidth={2}
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M6 18L18 6M6 6l12 12"
                      />
                    </svg>
                  </button>
                </div>

                <div className="max-h-[calc(90vh-8rem)] overflow-y-auto p-5">
                  {loading ? (
                    <div className="flex items-center justify-center py-12">
                      <div className="h-8 w-8 animate-spin rounded-full border-4 border-slate-200 border-t-slate-600" />
                    </div>
                  ) : error ? (
                    <div className="rounded-lg bg-red-50 p-4 text-sm text-red-700">
                      {error}
                    </div>
                  ) : images.length === 0 ? (
                    <div className="rounded-lg bg-slate-50 p-8 text-center text-sm text-slate-600">
                      No assessment images for this customer yet.
                    </div>
                  ) : (
                    <div className="grid gap-4 sm:grid-cols-2">
                      {images.map((img) => (
                        <a
                          key={img.id}
                          href={img.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="group overflow-hidden rounded-lg border border-slate-200 bg-white"
                          title="Open full image"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={img.imageUrl}
                            alt="Assessment"
                            className="h-48 w-full object-cover transition group-hover:scale-[1.02]"
                            loading="lazy"
                          />
                          <div className="p-3">
                            <div className="text-xs text-slate-500">
                              {new Date(img.createdAt).toLocaleString()}
                              {img.uploadedByRole ? ` • ${img.uploadedByRole}` : ""}
                              {img.uploadedByEmployee?.name
                                ? ` • ${img.uploadedByEmployee.name}`
                                : ""}
                            </div>
                            {img.notes ? (
                              <div className="mt-1 text-sm text-slate-800">
                                {img.notes}
                              </div>
                            ) : null}
                          </div>
                        </a>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex items-center justify-end gap-2 border-t border-slate-200 px-5 py-3">
                  <a
                    href={`/customers/${customerId}#assessment-images`}
                    className="soft-button text-sm"
                  >
                    Go to customer page
                  </a>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="btn-secondary text-sm"
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
