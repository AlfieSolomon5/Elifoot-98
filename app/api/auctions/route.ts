import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const code = request.nextUrl.searchParams.get("countryCode") || "PT";
    const result = await db.query(
      "SELECT a.id,a.starting_bid_cents::text AS \"startingBidCents\",a.current_bid_cents::text AS \"currentBidCents\",a.rounds_remaining AS \"roundsRemaining\",p.id AS \"playerId\",p.full_name AS \"playerName\",p.position,p.overall,p.market_value_cents::text AS \"marketValueCents\",s.name AS \"sellerClub\",b.name AS \"highestBidder\" FROM public.player_auctions a JOIN public.players p ON p.id=a.player_id JOIN public.clubs s ON s.id=a.seller_club_id LEFT JOIN public.clubs b ON b.id=a.current_bidder_club_id WHERE a.status='active' AND s.country_code=$1 ORDER BY a.created_at,p.overall DESC",
      [code]
    );
    return NextResponse.json({ status: "ok", auctions: result.rows });
  } catch (error) {
    console.error("Auctions GET failed:", error);
    return NextResponse.json({ status: "error", message: "Não foi possível carregar os leilões." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const client = await db.connect();
  try {
    const body = await request.json();
    await client.query("BEGIN");
    if (body.action === "bid") {
      const auctionId = String(body.auctionId || "");
      const clubId = String(body.clubId || "");
      const bid = Number(body.bidCents);
      if (!auctionId || !clubId || !Number.isSafeInteger(bid) || bid <= 0) throw new Error("Dados do lance inválidos.");
      const found = await client.query("SELECT a.*,p.club_id AS player_club_id FROM public.player_auctions a JOIN public.players p ON p.id=a.player_id WHERE a.id=$1 AND a.status='active' FOR UPDATE OF a,p", [auctionId]);
      if (!found.rowCount) throw new Error("Este leilão já não está ativo.");
      const a = found.rows[0];
      if (a.player_club_id === clubId) throw new Error("Não podes licitar um jogador do teu próprio clube.");
      if (a.current_bidder_club_id === clubId) throw new Error("Já tens o lance mais alto.");
      const current = BigInt(String(a.current_bid_cents || a.starting_bid_cents));
      const minimum = current + (current * BigInt(5) / BigInt(100) || BigInt(1));
      if (BigInt(bid) < minimum) throw new Error("O lance mínimo é " + minimum.toString() + " cêntimos.");
      const budget = await client.query("SELECT budget_cents FROM public.clubs WHERE id=$1 FOR UPDATE", [clubId]);
      if (!budget.rowCount || BigInt(String(budget.rows[0].budget_cents)) < BigInt(bid)) throw new Error("O clube não tem saldo suficiente.");
      await client.query("INSERT INTO public.auction_bids (auction_id,bidder_club_id,bid_cents) VALUES ($1,$2,$3)", [auctionId, clubId, bid]);
      await client.query("UPDATE public.player_auctions SET current_bid_cents=$1,current_bidder_club_id=$2 WHERE id=$3", [bid, clubId, auctionId]);
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", message: "Lance registado. Só pagarás se venceres o leilão." });
    }

    if (body.action !== "advance") throw new Error("Ação de leilão desconhecida.");
    const code = String(body.countryCode || "PT");
    const humanClubId = String(body.clubId || "");
    if (!humanClubId) throw new Error("Clube não identificado.");

    const count = await client.query("SELECT COUNT(*)::int AS n FROM public.player_auctions a JOIN public.clubs c ON c.id=a.seller_club_id WHERE a.status='active' AND c.country_code=$1", [code]);
    const createCount = Math.max(0, Math.min(2, 3 - Number(count.rows[0].n)));
    if (createCount) {
      await client.query(
        "WITH candidates AS (SELECT p.id,p.club_id,p.market_value_cents FROM public.players p JOIN public.clubs c ON c.id=p.club_id WHERE c.country_code=$1 AND p.club_id<>$2 AND NOT EXISTS (SELECT 1 FROM public.player_auctions a WHERE a.player_id=p.id AND a.status='active') ORDER BY p.transfer_listed DESC,random() LIMIT $3) INSERT INTO public.player_auctions (player_id,seller_club_id,starting_bid_cents,current_bid_cents,rounds_remaining) SELECT id,club_id,GREATEST(1,market_value_cents*80/100),0,3 FROM candidates",
        [code, humanClubId, createCount]
      );
    }

    const active = await client.query("SELECT a.id,a.player_id,a.seller_club_id,a.current_bid_cents,a.starting_bid_cents,a.rounds_remaining FROM public.player_auctions a JOIN public.clubs c ON c.id=a.seller_club_id WHERE a.status='active' AND c.country_code=$1 FOR UPDATE OF a", [code]);
    for (const a of active.rows) {
      const current = BigInt(String(a.current_bid_cents || a.starting_bid_cents));
      const next = current + (current * BigInt(8) / BigInt(100) || BigInt(1));
      const ai = await client.query("SELECT id FROM public.clubs WHERE country_code=$1 AND id<>$2 AND id<>$3 AND budget_cents >= $4 ORDER BY random() LIMIT 1", [code,a.seller_club_id,humanClubId,next.toString()]);
      if (ai.rowCount && Math.random() < 0.62) {
        const bidder = ai.rows[0].id;
        await client.query("INSERT INTO public.auction_bids (auction_id,bidder_club_id,bid_cents) VALUES ($1,$2,$3)", [a.id,bidder,next.toString()]);
        await client.query("UPDATE public.player_auctions SET current_bid_cents=$1,current_bidder_club_id=$2 WHERE id=$3", [next.toString(),bidder,a.id]);
      }
      const remaining = Number(a.rounds_remaining) - 1;
      if (remaining > 0) {
        await client.query("UPDATE public.player_auctions SET rounds_remaining=$1 WHERE id=$2", [remaining,a.id]);
        continue;
      }
      const latest = await client.query("SELECT a.current_bid_cents,a.current_bidder_club_id,p.club_id AS seller_id,p.wage_cents FROM public.player_auctions a JOIN public.players p ON p.id=a.player_id WHERE a.id=$1 FOR UPDATE OF a,p", [a.id]);
      const winnerId = latest.rows[0].current_bidder_club_id as string | null;
      const fee = BigInt(String(latest.rows[0].current_bid_cents || 0));
      let completed = false;
      if (winnerId && winnerId !== latest.rows[0].seller_id) {
        const winner = await client.query("SELECT budget_cents FROM public.clubs WHERE id=$1 FOR UPDATE", [winnerId]);
        if (winner.rowCount && BigInt(String(winner.rows[0].budget_cents)) >= fee) {
          const season = await client.query("SELECT s.name FROM public.seasons s JOIN public.competitions c ON c.id=s.competition_id WHERE c.country=$1 ORDER BY s.start_date DESC NULLS LAST LIMIT 1", [code === "PT" ? "Portugal" : code === "ES" ? "Espanha" : code === "IT" ? "Itália" : code === "EN" ? "Inglaterra" : "Alemanha"]);
          await client.query("UPDATE public.clubs SET budget_cents=budget_cents-$1,updated_at=NOW() WHERE id=$2", [fee.toString(),winnerId]);
          await client.query("UPDATE public.clubs SET budget_cents=budget_cents+$1,updated_at=NOW() WHERE id=$2", [fee.toString(),latest.rows[0].seller_id]);
          await client.query("UPDATE public.players SET club_id=$1,transfer_listed=FALSE,updated_at=NOW() WHERE id=$2", [winnerId,a.player_id]);
          await client.query("INSERT INTO public.transfer_history (player_id,from_club_id,to_club_id,fee_cents,wage_cents,season_label) VALUES ($1,$2,$3,$4,$5,$6)", [a.player_id,latest.rows[0].seller_id,winnerId,fee.toString(),latest.rows[0].wage_cents,season.rows[0]?.name || "1998/99"]);
          completed = true;
        }
      }
      await client.query("UPDATE public.player_auctions SET status=$1,rounds_remaining=0,completed_at=NOW() WHERE id=$2", [completed ? "completed" : "unsold",a.id]);
    }
    await client.query("COMMIT");
    return NextResponse.json({ status: "ok", message: "Leilões atualizados com a nova jornada.", created: createCount });
  } catch (error) {
    await client.query("ROLLBACK");
    const message = error instanceof Error ? error.message : "Não foi possível processar o leilão.";
    return NextResponse.json({ status: "error", message }, { status: message.includes("não está ativo") ? 404 : 400 });
  } finally {
    client.release();
  }
}
