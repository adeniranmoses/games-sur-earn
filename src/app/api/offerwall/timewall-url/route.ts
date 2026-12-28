import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { timewallAdapter } from "@/lib/providers/timewall";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const userId = (session.user as any).id as string;
  const url = timewallAdapter.generateLaunchUrl(userId);

  if (!url) {
    return NextResponse.json(
      { message: "TimeWall is not configured yet. Please set TIMEWALL_SITE_ID." },
      { status: 503 }
    );
  }

  return NextResponse.json({ url });
}
