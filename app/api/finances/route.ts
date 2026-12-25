import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });

  try {
    const [club, totals, entries] = await Promise.all([
      db.query(
        `SELECT id, name, budget_cents::text AS "balanceCents"
         FROM public.clubs WHERE id=$1`,
        [clubId]
      ),
      db.query(
        `SELECT
           COALESCE(SUM(amount_cents) FILTER (WHERE entry_type='ticket_income'),0)::text AS "incomeCents",
           COALESCE(SUM(amount_cents) FILTER (WHERE entry_type IN ('matchday_cost','travel_cost')),0)::text AS "expenseCents"
         FROM public.club_finance_ledger WHERE club_id=$1`,
        [clubId]
      ),
      db.query(
        `SELECT l.id,l.round_no AS "round",l.entry_type AS type,
                l.amount_cents::text AS "amountCents",l.description,
                s.name AS "seasonName",m.played_at AS "playedAt"
         FROM public.club_finance_ledger l
         JOIN public.seasons s ON s.id=l.season_id
         JOIN public.matches m ON m.id=l.match_id
         WHERE l.club_id=$1
         ORDER BY m.played_at DESC,l.created_at DESC
         LIMIT 100`,
        [clubId]
      ),
    ]);
    if (!club.rowCount) return NextResponse.json({ message: "Clube não encontrado." }, { status: 404 });
    return NextResponse.json({
      status: "ok",
      club: club.rows[0],
      totals: totals.rows[0],
      transactions: entries.rows,
    });
  } catch (error) {
    console.error("Finances API failed:", error);
    return NextResponse.json({ message: "Não foi possível carregar as finanças." }, { status: 503 });
  }
}
