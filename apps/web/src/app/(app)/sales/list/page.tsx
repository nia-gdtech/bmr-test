import { redirect } from "next/navigation";

export default async function SalesListRedirect({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";
  redirect(q ? `/sales?q=${encodeURIComponent(q)}` : "/sales");
}
