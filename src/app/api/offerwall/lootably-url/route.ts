import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { lootablyAdapter } from "@/lib/providers/lootably";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const userId = (session.user as any).id as string;
  const url = lootablyAdapter.generateLaunchUrl(userId);

  if (!url) {
    return NextResponse.json(
      { message: "Lootably is not configured yet. Please set LOOTABLY_PLACEMENT_ID." },
      { status: 503 }
    );
  }

  return NextResponse.json({ url });
}
