async function main() {
  const { prisma } = await import("../apps/web/src/lib/db");

  const rangeStart = new Date(2026, 0, 26);
  rangeStart.setHours(0, 0, 0, 0);
  const rangeEnd = new Date(2026, 0, 31);
  rangeEnd.setHours(0, 0, 0, 0);

  const rows = await prisma.memberReservation.findMany({
    where: {
      date: { gte: rangeStart, lte: rangeEnd },
    },
    orderBy: [{ date: "asc" }, { startTime: "asc" }],
    include: {
      customer: { select: { fullName: true } },
      branch: { select: { code: true, name: true } },
      trainer: { select: { name: true } },
    },
    take: 200,
  });

  const fmtDateLocal = (d: Date) => {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, "0");
    const day = String(d.getDate()).padStart(2, "0");
    return `${y}-${m}-${day}`;
  };

  const fmtTimeLocal = (d: Date | null) => {
    if (!d) return null;
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  };

  console.log(`Found ${rows.length} memberReservations in range.`);
  console.table(
    rows.map((r) => ({
      id: r.id,
      branch: r.branch?.code ?? r.branch?.name,
      dateLocal: fmtDateLocal(r.date),
      dateIso: r.date.toISOString(),
      startLocal: fmtTimeLocal(r.startTime),
      startIso: r.startTime ? r.startTime.toISOString() : null,
      trainer: r.trainer?.name ?? null,
      customer: r.customer?.fullName ?? null,
      status: r.status,
    })),
  );

  await prisma.$disconnect();
}

main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
