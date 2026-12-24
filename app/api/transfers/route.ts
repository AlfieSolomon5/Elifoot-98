import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const countryCode = request.nextUrl.searchParams.get("countryCode") || "PT";
    const result = await db.query(
      `SELECT h.id,h.season_label AS "seasonLabel",h.fee_cents::text AS "feeCents",
              h.wage_cents::text AS "wageCents",h.transferred_at AS "transferredAt",
              p.full_name AS "playerName",p.position,p.overall,
              f.name AS "fromClub",t.name AS "toClub"
       FROM public.transfer_history h
       JOIN public.players p ON p.id=h.player_id
       JOIN public.clubs f ON f.id=h.from_club_id
       JOIN public.clubs t ON t.id=h.to_club_id
       WHERE f.country_code=$1 OR t.country_code=$1
       ORDER BY h.transferred_at DESC LIMIT 100`,
      [countryCode]
    );
    return NextResponse.json({ status: "ok", transfers: result.rows });
  } catch (error) {
    console.error("Transfer history GET failed:", error);
    return NextResponse.json({ status: "error", message: "Não foi possível carregar o histórico de transferências." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const client = await db.connect();
  try {
    const body = await request.json();
    if (body.action !== "advance-ai") {
      return NextResponse.json({ status: "error", message: "Ação de transferências desconhecida." }, { status: 400 });
    }
    const countryCode = String(body.countryCode || "PT");
    const humanClubId = String(body.clubId || "");
    if (!humanClubId) throw new Error("Clube do treinador não identificado.");

    await client.query("BEGIN");
    // O mercado da IA é movimentado, mas não gera transferências em todas as jornadas.
    if (Math.random() > 0.55) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", transferred: false, message: "Não houve negócios entre clubes nesta jornada." });
    }

    const playerResult = await client.query(
      `SELECT p.id,p.club_id AS "sellerId",p.full_name AS "playerName",
              p.market_value_cents AS "marketValueCents",p.wage_cents AS "wageCents",
              p.position,p.overall,c.country
       FROM public.players p
       JOIN public.clubs c ON c.id=p.club_id
       WHERE c.country_code=$1 AND c.id<>$2
         AND NOT EXISTS (SELECT 1 FROM public.player_auctions a WHERE a.player_id=p.id AND a.status='active')
         AND (
           p.transfer_listed=TRUE OR
           (SELECT COUNT(*) FROM public.players extra WHERE extra.club_id=p.club_id AND extra.position=p.position) >
             CASE p.position WHEN 'GK' THEN 2 WHEN 'DF' THEN 5 WHEN 'MF' THEN 4 ELSE 7 END
         )
       ORDER BY p.transfer_listed DESC,p.overall DESC,random()
       LIMIT 1
       FOR UPDATE OF p`,
      [countryCode,humanClubId]
    );

    if (!playerResult.rowCount) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", transferred: false, message: "Os clubes da IA não encontraram um negócio adequado." });
    }

    const player = playerResult.rows[0];
    const value = BigInt(String(player.marketValueCents || 0));
    const fee = value + value * BigInt(10) / BigInt(100);
    if (fee <= BigInt(0)) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", transferred: false, message: "O jogador selecionado não tem valor de mercado válido." });
    }

    const buyerResult = await client.query(
      `SELECT id,budget_cents FROM public.clubs
       WHERE country_code=$1 AND id<>$2 AND id<>$3 AND budget_cents >= $4
       ORDER BY random() LIMIT 1`,
      [countryCode,humanClubId,player.sellerId,fee.toString()]
    );
    if (!buyerResult.rowCount) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", transferred: false, message: "Nenhum clube da IA tinha orçamento para contratar este jogador." });
    }

    const buyerId = buyerResult.rows[0].id as string;
    const lockedClubs = await client.query(
      "SELECT id,budget_cents FROM public.clubs WHERE id=ANY($1::uuid[]) ORDER BY id FOR UPDATE",
      [[buyerId,player.sellerId]]
    );
    const buyer = lockedClubs.rows.find((row) => row.id === buyerId);
    const seller = lockedClubs.rows.find((row) => row.id === player.sellerId);
    if (!buyer || !seller || BigInt(String(buyer.budget_cents)) < fee) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", transferred: false, message: "O orçamento mudou e o negócio foi cancelado." });
    }

    const season = await client.query(
      `SELECT s.name FROM public.seasons s
       JOIN public.competitions c ON c.id=s.competition_id
       WHERE c.country=$1 ORDER BY s.start_date DESC NULLS LAST,s.created_at DESC LIMIT 1`,
      [player.country]
    );
    const seasonLabel = season.rows[0]?.name || "1998/99";
    const finalWage = String(player.wageCents || 0);

    await client.query(
      `UPDATE public.clubs SET budget_cents=budget_cents-$1,updated_at=NOW() WHERE id=$2`,
      [fee.toString(),buyerId]
    );
    await client.query(
      `UPDATE public.clubs SET budget_cents=budget_cents+$1,updated_at=NOW() WHERE id=$2`,
      [fee.toString(),player.sellerId]
    );
    await client.query(
      "UPDATE public.players SET club_id=$1,transfer_listed=FALSE,updated_at=NOW() WHERE id=$2",
      [buyerId,player.id]
    );
    await client.query(
      `INSERT INTO public.market_offers
       (player_id,selling_club_id,buying_club_id,offer_amount_cents,wage_offer_cents,status,responded_at)
       VALUES ($1,$2,$3,$4,$5,'completed',NOW())`,
      [player.id,player.sellerId,buyerId,fee.toString(),finalWage]
    );
    await client.query(
      `INSERT INTO public.transfer_history
       (player_id,from_club_id,to_club_id,fee_cents,wage_cents,season_label)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [player.id,player.sellerId,buyerId,fee.toString(),finalWage,seasonLabel]
    );

    await client.query("COMMIT");
    const buyerName = await db.query("SELECT name FROM public.clubs WHERE id=$1",[buyerId]);
    const sellerName = await db.query("SELECT name FROM public.clubs WHERE id=$1",[player.sellerId]);
    return NextResponse.json({
      status: "ok",transferred: true,
      message: `${player.playerName} transferiu-se de ${sellerName.rows[0]?.name} para ${buyerName.rows[0]?.name} por ${fee.toString()} cêntimos.`
    });
  } catch (error) {
    await client.query("ROLLBACK");
    const message = error instanceof Error ? error.message : "Não foi possível atualizar o mercado da IA.";
    return NextResponse.json({ status: "error", message }, { status: 400 });
  } finally {
    client.release();
  }
}
