import type { ReactNode } from "react";

export function PageTitle({
  title,
  description,
  right,
  className,
}: {
  title: ReactNode;
  description?: string;
  right?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`mb-6 flex flex-wrap items-start justify-between gap-3${className ? ` ${className}` : ""}`}
    >
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          {title}
        </h1>
        {description ? (
          <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
            {description}
          </p>
        ) : null}
      </div>
      {right ? <div className="pt-0.5">{right}</div> : null}
    </div>
  );
}
