import { prisma } from "@/lib/db";
import { requireRole } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST() {
  let role: string;
  try {
    role = await requireRole();
  } catch {
    return new Response("Unauthorized", { status: 401 });
  }

  if (role !== "admin") {
    return new Response("Forbidden", { status: 403 });
  }

  const DEMO_PREFIX = "Demo ";

  const deleted = await prisma.$transaction(async (tx) => {
    // Scheduling/trials
    const sessionBookings = await tx.sessionBooking.deleteMany({
      where: { session: { title: { startsWith: DEMO_PREFIX } } },
    });
    const classSessions = await tx.classSession.deleteMany({
      where: { title: { startsWith: DEMO_PREFIX } },
    });
    const rooms = await tx.room.deleteMany({
      where: { name: { startsWith: DEMO_PREFIX } },
    });
    const trialReservations = await tx.trialReservation.deleteMany({
      where: { fullName: { startsWith: DEMO_PREFIX } },
    });

    // Customers and related
    const memberReservations = await tx.memberReservation.deleteMany({
      where: { customer: { fullName: { startsWith: DEMO_PREFIX } } },
    });

    const demoCustomers = await tx.customer.findMany({
      where: { fullName: { startsWith: DEMO_PREFIX } },
      select: { id: true },
    });
    const demoCustomerIds = demoCustomers.map((c) => c.id);

    let invoices = { count: 0 };
    let sales = { count: 0 };
    let counseling = { count: 0 };
    let assessmentItems = { count: 0 };
    let assessments = { count: 0 };
    let customers = { count: 0 };

    if (demoCustomerIds.length) {
      const demoSalesRows = await tx.sale.findMany({
        where: { customerId: { in: demoCustomerIds } },
        select: { id: true },
      });
      const demoSaleIds = demoSalesRows.map((s) => s.id);
      if (demoSaleIds.length) {
        invoices = await tx.invoice.deleteMany({
          where: { saleId: { in: demoSaleIds } },
        });
        sales = await tx.sale.deleteMany({
          where: { id: { in: demoSaleIds } },
        });
      }

      counseling = await tx.counselingResponse.deleteMany({
        where: { customerId: { in: demoCustomerIds } },
      });

      const assessmentRows = await tx.assessment.findMany({
        where: { customerId: { in: demoCustomerIds } },
        select: { id: true },
      });
      const assessmentIds = assessmentRows.map((a) => a.id);
      if (assessmentIds.length) {
        assessmentItems = await tx.assessmentItem.deleteMany({
          where: { assessmentId: { in: assessmentIds } },
        });
        assessments = await tx.assessment.deleteMany({
          where: { id: { in: assessmentIds } },
        });
      }

      customers = await tx.customer.deleteMany({
        where: { id: { in: demoCustomerIds } },
      });
    }

    // Staff / users / promos
    const employees = await tx.employee.deleteMany({
      where: { name: { startsWith: DEMO_PREFIX } },
    });
    const users = await tx.user.deleteMany({
      where: { email: { startsWith: "demo+" } },
    });
    const promos = await tx.promo.deleteMany({
      where: { name: { startsWith: DEMO_PREFIX } },
    });

    return {
      sessionBookings: sessionBookings.count,
      classSessions: classSessions.count,
      rooms: rooms.count,
      trialReservations: trialReservations.count,
      memberReservations: memberReservations.count,
      invoices: invoices.count,
      sales: sales.count,
      counseling: counseling.count,
      assessmentItems: assessmentItems.count,
      assessments: assessments.count,
      customers: customers.count,
      employees: employees.count,
      users: users.count,
      promos: promos.count,
    };
  });

  return Response.json({ ok: true, deleted });
}
