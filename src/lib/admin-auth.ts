import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { prisma } from "@/lib/prisma";

/**
 * Verifies the current request belongs to an authenticated ADMIN user
 * by checking both the session and the live database role.
 */
export async function requireAdmin(): Promise<
  { adminId: string; errorResponse?: never } | { adminId?: never; errorResponse: NextResponse }
> {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return { errorResponse: NextResponse.json({ message: "Unauthorized" }, { status: 401 }) };
  }

  const adminId = (session.user as any).id as string;
  const user = await prisma.user.findUnique({
    where: { id: adminId },
    select: { role: true },
  });

  if (user?.role !== "ADMIN") {
    return {
      errorResponse: NextResponse.json(
        { message: "Forbidden: Admin access required." },
        { status: 403 }
      ),
    };
  }

  return { adminId };
}
