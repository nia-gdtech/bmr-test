export default async function DashboardPage() {
  const { redirect } = await import("next/navigation");
  redirect("/kpi");
}
