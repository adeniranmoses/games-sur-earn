import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/admin-auth";

type CatalogType = "offer" | "quest" | "product";

const VALID_TYPES = new Set<CatalogType>(["offer", "quest", "product"]);

function parsePositiveInt(value: unknown, fallback = 0): number {
  const num = Math.round(Number(value));
  return Number.isFinite(num) && num >= 0 ? num : fallback;
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const { type, data } = body as { type?: CatalogType; data?: Record<string, any> };

    if (!type || !VALID_TYPES.has(type) || !data || typeof data !== "object") {
      return NextResponse.json({ message: "Invalid catalog type or payload." }, { status: 400 });
    }

    if (type === "offer") {
      const title = String(data.title || "").trim();
      const description = String(data.description || "").trim();
      const provider = String(data.provider || "mock_provider").trim();
      const rewardCoins = parsePositiveInt(data.rewardCoins);

      if (!title || !description || rewardCoins <= 0) {
        return NextResponse.json(
          { message: "Offer title, description, and positive rewardCoins are required." },
          { status: 400 }
        );
      }

      const item = await prisma.offer.create({
        data: {
          title,
          description,
          provider,
          category: data.category || "GAME",
          difficulty: data.difficulty || "Easy",
          rewardCoins,
          timeEstimate: String(data.timeEstimate || "~10 mins").trim(),
          device: String(data.device || "ALL").trim(),
          countryCode: String(data.countryCode || "GLOBAL").trim().toUpperCase(),
          externalUrl: data.externalUrl ? String(data.externalUrl).trim() : null,
          instructions: data.instructions ? String(data.instructions).trim() : null,
          isActive: data.isActive !== false,
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: auth.adminId,
          action: "CATALOG_OFFER_CREATED",
          details: JSON.stringify({ id: item.id, title: item.title, rewardCoins }),
        },
      });

      return NextResponse.json({ item }, { status: 201 });
    }

    if (type === "quest") {
      const title = String(data.title || "").trim();
      const slug = String(data.slug || "").trim().toLowerCase().replace(/[^a-z0-9-_]/g, "-");
      const description = String(data.description || "").trim();
      const actionLabel = String(data.actionLabel || "Complete").trim();
      const rewardAmount = parsePositiveInt(data.rewardAmount);

      if (!title || !slug || !description || rewardAmount <= 0) {
        return NextResponse.json(
          { message: "Quest title, slug, description, and positive rewardAmount are required." },
          { status: 400 }
        );
      }

      const rewardType = data.rewardType || "TICKETS";
      const rewardDisplay =
        String(data.rewardDisplay || "").trim() ||
        `${rewardAmount.toLocaleString()} ${rewardType === "TICKETS" ? "Tickets" : "Coins"}`;

      const item = await prisma.quest.create({
        data: {
          slug,
          title,
          description,
          category: data.category || "SOCIAL",
          rewardType,
          rewardAmount,
          rewardDisplay,
          actionLabel,
          actionUrl: data.actionUrl ? String(data.actionUrl).trim() : null,
          iconName: String(data.iconName || "social").trim(),
          isRecurring: Boolean(data.isRecurring),
          cooldownHours: parsePositiveInt(data.cooldownHours, data.isRecurring ? 24 : 0),
          sortOrder: parsePositiveInt(data.sortOrder, 0),
          isActive: data.isActive !== false,
        },
      });

      await prisma.auditLog.create({
        data: {
          userId: auth.adminId,
          action: "CATALOG_QUEST_CREATED",
          details: JSON.stringify({ id: item.id, slug: item.slug, title: item.title }),
        },
      });

      return NextResponse.json({ item }, { status: 201 });
    }

    // type === "product"
    const title = String(data.title || "").trim();
    const brand = String(data.brand || "").trim();
    const coinsCost = parsePositiveInt(data.coinsCost);
    const faceValue = Number(data.faceValue);

    if (!title || !brand || coinsCost <= 0 || !Number.isFinite(faceValue) || faceValue <= 0) {
      return NextResponse.json(
        { message: "Product title, brand, positive faceValue, and positive coinsCost are required." },
        { status: 400 }
      );
    }

    const created = await prisma.giftCardProduct.create({
      data: {
        title,
        brand,
        description: data.description ? String(data.description).trim() : null,
        countryCode: String(data.countryCode || "GLOBAL").trim().toUpperCase(),
        currency: String(data.currency || "USD").trim().toUpperCase(),
        faceValue,
        coinsCost,
        imageUrl: data.imageUrl ? String(data.imageUrl).trim() : null,
        isActive: data.isActive !== false,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: auth.adminId,
        action: "CATALOG_PRODUCT_CREATED",
        details: JSON.stringify({ id: created.id, title: created.title, coinsCost }),
      },
    });

    return NextResponse.json(
      { item: { ...created, faceValue: Number(created.faceValue) } },
      { status: 201 }
    );
  } catch (error: any) {
    console.error("[Admin Catalog POST] Error:", error.message);
    if (error.code === "P2002") {
      return NextResponse.json({ message: "An item with this unique slug already exists." }, { status: 409 });
    }
    return NextResponse.json({ message: error.message || "Failed to create catalog item." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const { type, id, data } = body as {
      type?: CatalogType;
      id?: string;
      data?: Record<string, any>;
    };

    if (!type || !VALID_TYPES.has(type) || !id || !data || typeof data !== "object") {
      return NextResponse.json({ message: "Missing catalog type, id, or update data." }, { status: 400 });
    }

    if (type === "offer") {
      const updateData: Record<string, any> = {};
      if (data.title !== undefined) updateData.title = String(data.title).trim();
      if (data.description !== undefined) updateData.description = String(data.description).trim();
      if (data.provider !== undefined) updateData.provider = String(data.provider).trim();
      if (data.category !== undefined) updateData.category = data.category;
      if (data.difficulty !== undefined) updateData.difficulty = String(data.difficulty).trim();
      if (data.rewardCoins !== undefined) updateData.rewardCoins = parsePositiveInt(data.rewardCoins);
      if (data.timeEstimate !== undefined) updateData.timeEstimate = String(data.timeEstimate).trim();
      if (data.device !== undefined) updateData.device = String(data.device).trim();
      if (data.countryCode !== undefined) updateData.countryCode = String(data.countryCode).trim().toUpperCase();
      if (data.externalUrl !== undefined) updateData.externalUrl = data.externalUrl ? String(data.externalUrl).trim() : null;
      if (data.instructions !== undefined) updateData.instructions = data.instructions ? String(data.instructions).trim() : null;
      if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);

      const item = await prisma.offer.update({ where: { id }, data: updateData });
      await prisma.auditLog.create({
        data: {
          userId: auth.adminId,
          action: "CATALOG_OFFER_UPDATED",
          details: JSON.stringify({ id, ...updateData }),
        },
      });
      return NextResponse.json({ item });
    }

    if (type === "quest") {
      const updateData: Record<string, any> = {};
      if (data.title !== undefined) updateData.title = String(data.title).trim();
      if (data.description !== undefined) updateData.description = String(data.description).trim();
      if (data.category !== undefined) updateData.category = data.category;
      if (data.rewardType !== undefined) updateData.rewardType = data.rewardType;
      if (data.rewardAmount !== undefined) updateData.rewardAmount = parsePositiveInt(data.rewardAmount);
      if (data.rewardDisplay !== undefined) updateData.rewardDisplay = String(data.rewardDisplay).trim();
      if (data.actionLabel !== undefined) updateData.actionLabel = String(data.actionLabel).trim();
      if (data.actionUrl !== undefined) updateData.actionUrl = data.actionUrl ? String(data.actionUrl).trim() : null;
      if (data.isRecurring !== undefined) updateData.isRecurring = Boolean(data.isRecurring);
      if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);

      const item = await prisma.quest.update({ where: { id }, data: updateData });
      await prisma.auditLog.create({
        data: {
          userId: auth.adminId,
          action: "CATALOG_QUEST_UPDATED",
          details: JSON.stringify({ id, ...updateData }),
        },
      });
      return NextResponse.json({ item });
    }

    const updateData: Record<string, any> = {};
    if (data.title !== undefined) updateData.title = String(data.title).trim();
    if (data.brand !== undefined) updateData.brand = String(data.brand).trim();
    if (data.description !== undefined) updateData.description = data.description ? String(data.description).trim() : null;
    if (data.countryCode !== undefined) updateData.countryCode = String(data.countryCode).trim().toUpperCase();
    if (data.currency !== undefined) updateData.currency = String(data.currency).trim().toUpperCase();
    if (data.faceValue !== undefined) updateData.faceValue = Number(data.faceValue);
    if (data.coinsCost !== undefined) updateData.coinsCost = parsePositiveInt(data.coinsCost);
    if (data.imageUrl !== undefined) updateData.imageUrl = data.imageUrl ? String(data.imageUrl).trim() : null;
    if (data.isActive !== undefined) updateData.isActive = Boolean(data.isActive);

    const updated = await prisma.giftCardProduct.update({ where: { id }, data: updateData });
    await prisma.auditLog.create({
      data: {
        userId: auth.adminId,
        action: "CATALOG_PRODUCT_UPDATED",
        details: JSON.stringify({ id, ...updateData }),
      },
    });
    return NextResponse.json({ item: { ...updated, faceValue: Number(updated.faceValue) } });
  } catch (error: any) {
    console.error("[Admin Catalog PATCH] Error:", error.message);
    return NextResponse.json({ message: error.message || "Failed to update catalog item." }, { status: 500 });
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const auth = await requireAdmin();
    if (auth.errorResponse) return auth.errorResponse;

    const body = await req.json().catch(() => ({}));
    const { type, id } = body as { type?: CatalogType; id?: string };

    if (!type || !VALID_TYPES.has(type) || !id) {
      return NextResponse.json({ message: "Missing catalog type or id." }, { status: 400 });
    }

    if (type === "offer") {
      await prisma.offer.delete({ where: { id } });
    } else if (type === "quest") {
      await prisma.quest.delete({ where: { id } });
    } else {
      await prisma.giftCardProduct.delete({ where: { id } });
    }

    await prisma.auditLog.create({
      data: {
        userId: auth.adminId,
        action: `CATALOG_${type.toUpperCase()}_DELETED`,
        details: JSON.stringify({ id }),
      },
    });

    return NextResponse.json({ deletedId: id });
  } catch (error: any) {
    console.error("[Admin Catalog DELETE] Error:", error.message);
    return NextResponse.json({ message: error.message || "Failed to delete catalog item." }, { status: 500 });
  }
}
