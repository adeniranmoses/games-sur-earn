/**
 * GET /api/offerwall/bitlabs-offers
 *
 * Fetches personalized live offers (games, apps, signups) from BitLabs Offers V2 API
 * for the authenticated user without exposing BITLABS_APP_TOKEN to the client.
 */

import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { bitlabsAdapter } from "@/lib/providers/bitlabs";
import { getClientIp, rateLimitAsync, rateLimitExceededResponse } from "@/lib/rate-limit";

export async function GET(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user) {
      return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
    }

    const userId = (session.user as any).id as string;

    const limitCheck = await rateLimitAsync(`bitlabs_offers:${userId}`, 30, 60 * 1000);
    if (!limitCheck.success) {
      return rateLimitExceededResponse(limitCheck);
    }

    const { searchParams } = req.nextUrl;
    const rawLimit = Number(searchParams.get("limit") || 30);
    const limit = Number.isFinite(rawLimit) ? Math.min(50, Math.max(1, Math.round(rawLimit))) : 30;

    const isGameParam = searchParams.get("is_game");
    const isGame =
      isGameParam === "true" ? true : isGameParam === "false" ? false : undefined;

    const devices = searchParams.get("devices")?.trim() || undefined;
    const clientIp = getClientIp(req);
    const userAgent = req.headers.get("user-agent");

    const result = await bitlabsAdapter.fetchOffers({
      userId,
      limit,
      isGame,
      devices,
      clientIp,
      userAgent,
    });

    return NextResponse.json(result, {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error: any) {
    console.error("[BitLabs Offers] Route error:", error?.message || error);
    return NextResponse.json(
      {
        configured: bitlabsAdapter.isConfigured(),
        offers: [],
        error: "Failed to load BitLabs offers.",
      },
      { status: 200, headers: { "Cache-Control": "no-store" } }
    );
  }
}
