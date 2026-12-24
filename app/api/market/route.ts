import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Mercado clássico: consultar jogadores e apresentar propostas aos clubes vendedores.
export async function GET() {
  try {
    const result = await db.query(
      `SELECT
         p.id,
         p.full_name AS "playerName",
         p.position,
         p.overall,
         p.potential,
         p.birth_date AS "birthDate",
         p.market_value_cents::text AS "marketValueCents",
         p.wage_cents::text AS "wageCents",
         p.transfer_listed AS "transferListed",
         c.id AS "clubId",
         c.name AS "clubName",
         c.country AS "country",
         c.division AS "division"
       FROM public.players p
       JOIN public.clubs c ON c.id = p.club_id
       ORDER BY p.transfer_listed DESC, p.overall DESC, p.full_name
       LIMIT 500`
    );
    return NextResponse.json({ status: "ok", players: result.rows });
  } catch (error) {
    console.error("Market API failed:", error);
    return NextResponse.json({ status: "error", message: "Não foi possível carregar o mercado." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const buyingClubId = typeof body.buyingClubId === "string" ? body.buyingClubId : "";
    const offerAmountCents = Number(body.offerAmountCents);
    const wageOfferCents = body.wageOfferCents == null ? null : Number(body.wageOfferCents);

    if (!playerId || !buyingClubId || !Number.isSafeInteger(offerAmountCents) || offerAmountCents < 0 ||
        (wageOfferCents !== null && (!Number.isSafeInteger(wageOfferCents) || wageOfferCents < 0))) {
      return NextResponse.json({ status: "error", message: "Dados da proposta inválidos." }, { status: 400 });
    }

    const player = await db.query(
      `SELECT p.id, p.club_id AS "sellingClubId"
       FROM public.players p WHERE p.id = $1`,
      [playerId]
    );
    if (!player.rowCount) {
      return NextResponse.json({ status: "error", message: "Jogador não encontrado." }, { status: 404 });
    }
    const sellingClubId = player.rows[0].sellingClubId;
    if (sellingClubId === buyingClubId) {
      return NextResponse.json({ status: "error", message: "Não podes apresentar uma proposta por um jogador do teu próprio clube." }, { status: 400 });
    }

    const buyer = await db.query("SELECT id FROM public.clubs WHERE id = $1", [buyingClubId]);
    if (!buyer.rowCount) {
      return NextResponse.json({ status: "error", message: "Clube comprador não encontrado." }, { status: 404 });
    }

    const result = await db.query(
      `INSERT INTO public.market_offers
         (player_id, selling_club_id, buying_club_id, offer_amount_cents, wage_offer_cents)
       VALUES ($1, $2, $3, $4, $5)
       RETURNING id, status, offered_at AS "offeredAt"`,
      [playerId, sellingClubId, buyingClubId, offerAmountCents, wageOfferCents]
    );
    return NextResponse.json({ status: "ok", offer: result.rows[0] }, { status: 201 });
  } catch (error) {
    console.error("Market offer failed:", error);
    return NextResponse.json({ status: "error", message: "Não foi possível registar a proposta." }, { status: 503 });
  }
}
