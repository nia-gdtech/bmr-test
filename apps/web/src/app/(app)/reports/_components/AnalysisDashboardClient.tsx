"use client";

import { ReactNode } from "react";

type Props = {
  children: ReactNode;
};

export function AnalysisDashboardClient({ children }: Props) {
  return (
    <div>{children}</div>
  );
}
