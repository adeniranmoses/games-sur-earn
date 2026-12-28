/**
 * GET /api/offerwall/status
 *
 * Returns which offerwall providers are currently unlocked & configured.
 * BitLabs & CPX Research remain locked until explicitly approved via
 * BITLABS_APPROVED="true" / CPX_APPROVED="true".
 */

import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { bitlabsAdapter } from "@/lib/providers/bitlabs";
import { lootablyAdapter } from "@/lib/providers/lootably";
import { monlixAdapter } from "@/lib/providers/monlix";
import { timewallAdapter } from "@/lib/providers/timewall";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ message: "Unauthorized" }, { status: 401 });
  }

  const cpxAppId = process.env.CPX_APP_ID?.trim();
  const cpxConfigured = Boolean(cpxAppId && cpxAppId !== "your_cpx_app_id_here");

  return NextResponse.json(
    {
      providers: {
        bitlabs: {
          isUnlocked:
            process.env.BITLABS_APPROVED === "true" && bitlabsAdapter.isConfigured(),
          statusLabel: "Pending Approval",
        },
        cpxresearch: {
          isUnlocked: process.env.CPX_APPROVED === "true" && cpxConfigured,
          statusLabel: "Pending Approval",
        },
        lootably: {
          isUnlocked: lootablyAdapter.isConfigured(),
          statusLabel: lootablyAdapter.isConfigured() ? "Unlocked & Ready" : "Coming Soon",
        },
        monlix: {
          isUnlocked: monlixAdapter.isConfigured(),
          statusLabel: monlixAdapter.isConfigured() ? "Unlocked & Ready" : "Coming Soon",
        },
        timewall: {
          isUnlocked: timewallAdapter.isConfigured(),
          statusLabel: timewallAdapter.isConfigured() ? "Unlocked & Ready" : "Coming Soon",
        },
      },
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
