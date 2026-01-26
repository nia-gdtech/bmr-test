export default async function CustomerReportPage() {
  const { redirect } = await import("next/navigation");
  redirect("/reports");
}
