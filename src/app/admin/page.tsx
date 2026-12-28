import type { Metadata } from "next";
import { getServerSession } from "next-auth";
import { authOptions } from "@/app/api/auth/[...nextauth]/route";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import Link from "next/link";
import AdminClient from "./AdminClient";

export const metadata: Metadata = {
  title: "Admin",
  robots: { index: false, follow: false },
};

export default async function AdminPage() {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    redirect("/login");
  }

  const userId = (session.user as any).id as string;

  // Verify fresh admin role from the database
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, name: true, email: true },
  });

  if (currentUser?.role !== "ADMIN") {
    return (
      <div className="min-h-screen bg-[#F5F7FA] text-[#102A43] flex items-center justify-center p-6">
        <div className="max-w-md w-full p-8 rounded-3xl bg-white border border-[#E2E8F0] text-center flex flex-col items-center gap-4 shadow-sm">
          <div className="w-14 h-14 rounded-2xl bg-rose-50 text-rose-600 border border-rose-200 flex items-center justify-center text-2xl font-black">
            ✕
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-[#102A43]">Access Restricted</h1>
          <p className="text-[#64748B] text-xs leading-relaxed">
            Your account (<strong className="text-[#102A43]">{currentUser?.email}</strong>) does not hold administrative clearance.
          </p>
          <div className="p-3 rounded-2xl bg-[#F5F7FA] border border-[#E2E8F0] text-[11px] text-[#64748B] w-full text-left">
            💡 If you are the system owner, grant admin status locally using:
            <code className="block mt-1 font-mono text-[#1769D2] font-semibold">
              node scripts/make-admin.js {currentUser?.email}
            </code>
          </div>
          <Link
            href="/"
            className="w-full py-2.5 rounded-xl bg-[#1769D2] hover:bg-[#1558b0] text-white font-bold text-xs transition-colors"
          >
            Return to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  // Fetch Aggregated Operations Metrics & Initial Queues
  const [
    totalUsers,
    activeUsers,
    bannedUsers,
    walletAggregates,
    pendingRedemptionsAgg,
    rawRedemptions,
    rawUsers,
    rawAuditLogs,
    rawOffers,
    rawQuests,
    rawProducts,
  ] = await Promise.all([
    prisma.user.count(),
    prisma.user.count({ where: { accountStatus: "ACTIVE" } }),
    prisma.user.count({ where: { accountStatus: "BANNED" } }),
    prisma.wallet.aggregate({
      _sum: {
        availableCoins: true,
        reservedCoins: true,
      },
    }),
    prisma.redemptionRequest.aggregate({
      where: { status: "PENDING" },
      _count: { id: true },
      _sum: { coinsSpent: true },
    }),
    prisma.redemptionRequest.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        user: {
          select: {
            name: true,
            email: true,
            countryCode: true,
            riskScore: true,
          },
        },
        product: {
          select: {
            title: true,
          },
        },
      },
    }),
    prisma.user.findMany({
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        wallet: {
          select: {
            availableCoins: true,
            pendingCoins: true,
            reservedCoins: true,
            lifetimeEarnedCoins: true,
          },
        },
        _count: {
          select: {
            redemptions: true,
            referrals: true,
          },
        },
      },
    }),
    prisma.auditLog.findMany({
      orderBy: { createdAt: "desc" },
      take: 30,
      include: {
        user: {
          select: {
            email: true,
          },
        },
      },
    }),
    prisma.offer.findMany({
      orderBy: { createdAt: "desc" },
    }),
    prisma.quest.findMany({
      orderBy: [{ sortOrder: "asc" }, { createdAt: "desc" }],
    }),
    prisma.giftCardProduct.findMany({
      orderBy: { coinsCost: "asc" },
    }),
  ]);

  const stats = {
    totalUsers,
    activeUsers,
    bannedUsers,
    totalAvailableCoins: walletAggregates._sum.availableCoins ?? 0,
    totalReservedCoins: walletAggregates._sum.reservedCoins ?? 0,
    pendingRedemptionsCount: pendingRedemptionsAgg._count.id ?? 0,
    pendingRedemptionsCoins: pendingRedemptionsAgg._sum.coinsSpent ?? 0,
  };

  const initialRedemptions = rawRedemptions.map((r) => ({
    id: r.id,
    userId: r.userId,
    userName: r.user.name,
    userEmail: r.user.email,
    userCountry: r.user.countryCode,
    userRiskScore: r.user.riskScore,
    coinsSpent: r.coinsSpent,
    displayCurrency: r.displayCurrency,
    rewardValue: Number(r.rewardValue),
    payoutMethod: r.payoutMethod,
    payoutAddress: r.payoutAddress,
    status: r.status,
    adminNotes: r.adminNotes,
    providerTxId: r.providerTxId,
    productTitle: r.product?.title ?? null,
    createdAt: r.createdAt.toISOString(),
  }));

  const initialUsers = rawUsers.map((u) => ({
    id: u.id,
    name: u.name,
    email: u.email,
    role: u.role,
    countryCode: u.countryCode,
    accountStatus: u.accountStatus,
    riskScore: u.riskScore,
    referralCode: u.referralCode,
    createdAt: u.createdAt.toISOString(),
    wallet: u.wallet,
    redemptionsCount: u._count.redemptions,
    referralsCount: u._count.referrals,
  }));

  const initialAuditLogs = rawAuditLogs.map((log) => ({
    id: log.id,
    action: log.action,
    adminEmail: log.user?.email ?? null,
    details: log.details,
    createdAt: log.createdAt.toISOString(),
  }));

  const initialOffers = rawOffers.map((o) => ({
    id: o.id,
    title: o.title,
    description: o.description,
    provider: o.provider,
    category: o.category,
    difficulty: o.difficulty,
    rewardCoins: o.rewardCoins,
    timeEstimate: o.timeEstimate,
    device: o.device,
    countryCode: o.countryCode,
    instructions: o.instructions,
    externalUrl: o.externalUrl,
    isActive: o.isActive,
  }));

  const initialQuests = rawQuests.map((q) => ({
    id: q.id,
    slug: q.slug,
    title: q.title,
    description: q.description,
    category: q.category,
    rewardType: q.rewardType,
    rewardAmount: q.rewardAmount,
    rewardDisplay: q.rewardDisplay,
    actionLabel: q.actionLabel,
    actionUrl: q.actionUrl,
    isRecurring: q.isRecurring,
    isActive: q.isActive,
  }));

  const initialProducts = rawProducts.map((p) => ({
    id: p.id,
    title: p.title,
    brand: p.brand,
    description: p.description,
    countryCode: p.countryCode,
    currency: p.currency,
    faceValue: Number(p.faceValue),
    coinsCost: p.coinsCost,
    imageUrl: p.imageUrl,
    isActive: p.isActive,
  }));

  return (
    <AdminClient
      stats={stats}
      initialRedemptions={initialRedemptions}
      initialUsers={initialUsers}
      initialAuditLogs={initialAuditLogs}
      initialOffers={initialOffers}
      initialQuests={initialQuests}
      initialProducts={initialProducts}
    />
  );
}
