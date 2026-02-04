import { prisma } from "@/lib/db";
import { getRole } from "@/lib/auth";
import { NextResponse } from "next/server";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const role = await getRole();
  if (!role) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id: customerId } = await params;

  const images = await prisma.assessmentImage.findMany({
    where: { customerId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      imageUrl: true,
      notes: true,
      createdAt: true,
      uploadedByRole: true,
      uploadedByEmployee: {
        select: { name: true },
      },
    },
  });

  return NextResponse.json({ images });
}
