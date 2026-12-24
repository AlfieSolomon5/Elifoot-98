import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Mercado clássico: propostas simples, resposta da IA e transferência imediata quando aceite.
export async function GET(request: NextRequest) {
  try {
    const clubId = request.nextUrl.searchParams.get("clubId");
    const [players, offers] = await Promise.all([
      db.query(
        `SELECT p.id, p.full_name AS "playerName", p.position, p.overall, p.potential,
                p.birth_date AS "birthDate", p.market_value_cents::text AS "marketValueCents",
                p.wage_cents::text AS "wageCents", p.transfer_listed AS "transferListed",
                c.id AS "clubId", c.name AS "clubName", c.country, c.division
         FROM public.players p
         JOIN public.clubs c ON c.id=p.club_id
         ORDER BY p.transfer_listed DESC, p.overall DESC, p.full_name
         LIMIT 500`
      ),
      clubId
        ? db.query(
            `SELECT o.id, o.status, o.offer_amount_cents::text AS "amountCents",
                    o.wage_offer_cents::text AS "wageCents", o.offered_at AS "offeredAt",
                    p.full_name AS "playerName", s.name AS "sellingClub",
                    b.name AS "buyingClub"
             FROM public.market_offers o
             JOIN public.players p ON p.id=o.player_id
             JOIN public.clubs s ON s.id=o.selling_club_id
             JOIN public.clubs b ON b.id=o.buying_club_id
             WHERE o.buying_club_id=$1
             ORDER BY o.offered_at DESC LIMIT 30`,
            [clubId]
          )
        : Promise.resolve({ rows: [] as Record<string, unknown>[] }),
    ]);
    return NextResponse.json({ status: "ok", players: players.rows, offers: offers.rows });
  } catch (error) {
    console.error("Market API failed:", error);
    return NextResponse.json({ status: "error", message: "Não foi possível carregar o mercado." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const client = await db.connect();
  try {
    const body = await request.json();
    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const buyingClubId = typeof body.buyingClubId === "string" ? body.buyingClubId : "";
    const offerAmountCents = Number(body.offerAmountCents);
    const wageOfferCents = body.wageOfferCents == null ? null : Number(body.wageOfferCents);

    if (!playerId || !buyingClubId || !Number.isSafeInteger(offerAmountCents) || offerAmountCents <= 0 ||
        (wageOfferCents !== null && (!Number.isSafeInteger(wageOfferCents) || wageOfferCents < 0))) {
      return NextResponse.json({ status: "error", message: "Dados da proposta inválidos." }, { status: 400 });
    }

    await client.query("BEGIN");
    const playerResult = await client.query(
      `SELECT p.id, p.club_id AS "sellingClubId", p.market_value_cents AS "marketValueCents",
              p.wage_cents AS "currentWageCents", p.full_name AS "playerName",
              s.country AS "sellingCountry"
       FROM public.players p
       JOIN public.clubs s ON s.id=p.club_id
       WHERE p.id=$1 FOR UPDATE OF p`,
      [playerId]
    );
    if (!playerResult.rowCount) throw new Error("Jogador não encontrado.");
    const player = playerResult.rows[0];
    const auctionCheck = await client.query("SELECT 1 FROM public.player_auctions WHERE player_id=$1 AND status='active' LIMIT 1", [playerId]);
    if (auctionCheck.rowCount) throw new Error("Este jogador está num leilão ativo. Apresenta um lance no mercado de leilões.");
    const sellingClubId = player.sellingClubId as string;
    if (sellingClubId === buyingClubId) throw new Error("Não podes contratar um jogador do teu próprio clube.");

    const clubs = await client.query(
      `SELECT id, budget_cents AS "budgetCents" FROM public.clubs
       WHERE id = ANY($1::uuid[]) ORDER BY id FOR UPDATE`,
      [[buyingClubId, sellingClubId]]
    );
    const buyer = clubs.rows.find((row) => row.id === buyingClubId);
    const seller = clubs.rows.find((row) => row.id === sellingClubId);
    if (!buyer || !seller) throw new Error("Clube comprador ou vendedor não encontrado.");
    if (BigInt(String(buyer.budgetCents)) < BigInt(offerAmountCents)) {
      throw new Error("O clube não tem saldo suficiente para esta proposta.");
    }

    const marketValue = BigInt(String(player.marketValueCents ?? 0));
    const ratio = marketValue > BigInt(0) ? Number(BigInt(offerAmountCents) * BigInt(10000) / marketValue) / 100 : 100;
    const acceptChance = ratio >= 115 ? 0.97 : ratio >= 100 ? 0.88 : ratio >= 95 ? 0.65 : ratio >= 85 ? 0.25 : 0.05;
    const accepted = Math.random() < acceptChance;
    const status = accepted ? "completed" : "rejected";
    const finalWage = wageOfferCents ?? Number(player.currentWageCents ?? 0);

    const offer = await client.query(
      `INSERT INTO public.market_offers
         (player_id, selling_club_id, buying_club_id, offer_amount_cents,
          wage_offer_cents, status, responded_at)
       VALUES ($1,$2,$3,$4,$5,$6,NOW())
       RETURNING id, status, offered_at AS "offeredAt"`,
      [playerId, sellingClubId, buyingClubId, offerAmountCents, finalWage, status]
    );

    if (accepted) {
      const season = await client.query(
        `SELECT s.name FROM public.seasons s
         JOIN public.competitions c ON c.id=s.competition_id
         WHERE c.country=$1 ORDER BY s.start_date DESC NULLS LAST, s.created_at DESC LIMIT 1`,
        [player.sellingCountry]
      );
      const seasonLabel = season.rows[0]?.name ?? "1998/99";

      await client.query(
        `UPDATE public.clubs SET budget_cents=budget_cents-$1, updated_at=NOW() WHERE id=$2`,
        [offerAmountCents, buyingClubId]
      );
      await client.query(
        `UPDATE public.clubs SET budget_cents=budget_cents+$1, updated_at=NOW() WHERE id=$2`,
        [offerAmountCents, sellingClubId]
      );
      await client.query(
        `UPDATE public.players SET club_id=$1, wage_cents=$2, transfer_listed=FALSE, updated_at=NOW()
         WHERE id=$3`,
        [buyingClubId, finalWage, playerId]
      );
      await client.query(
        `INSERT INTO public.transfer_history
           (player_id, from_club_id, to_club_id, fee_cents, wage_cents, season_label)
         VALUES ($1,$2,$3,$4,$5,$6)`,
        [playerId, sellingClubId, buyingClubId, offerAmountCents, finalWage, seasonLabel]
      );
    }

    await client.query("COMMIT");
    return NextResponse.json({
      status: "ok",
      offer: offer.rows[0],
      accepted,
      message: accepted
        ? `${player.playerName} aceitou a transferência. O negócio foi concluído.`
        : `O clube vendedor rejeitou a proposta por ${player.playerName}.`,
    }, { status: 201 });
  } catch (error) {
    await client.query("ROLLBACK");
    const message = error instanceof Error ? error.message : "Não foi possível registar a proposta.";
    const status = ["Jogador não encontrado.", "Não podes contratar um jogador do teu próprio clube.", "Clube comprador ou vendedor não encontrado."].includes(message) ? 404 : 400;
    return NextResponse.json({ status: "error", message }, { status });
  } finally {
    client.release();
  }
}
