export default async function SalesReportPage() {
  const { redirect } = await import("next/navigation");
  redirect("/reports");
}
