export default async function CustomersPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { redirect } = await import("next/navigation");
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim() : "";

  const url = q ? `/members?q=${encodeURIComponent(q)}` : "/members";
  redirect(url);
}
