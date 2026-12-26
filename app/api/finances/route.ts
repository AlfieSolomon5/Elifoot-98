import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });

  try {
    const [club, totals, entries, investments, loans, loanTransactions] = await Promise.all([
      db.query(
        `SELECT id, name, budget_cents::text AS "balanceCents"
         FROM public.clubs WHERE id=$1`,
        [clubId]
      ),
      db.query(
        `SELECT
           COALESCE(SUM(amount_cents) FILTER (WHERE entry_type='ticket_income'),0)::text AS "incomeCents",
           (COALESCE(SUM(amount_cents) FILTER (WHERE entry_type IN ('matchday_cost','travel_cost')),0)
             + (SELECT COALESCE(SUM(amount_cents),0) FROM public.stadium_investments WHERE club_id=$1))::text AS "expenseCents"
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
      db.query(
        `SELECT id,NULL::integer AS "round",'stadium_upgrade'::text AS type,
                amount_cents::text AS "amountCents",
                'Expansão do estádio: +' || capacity_added || ' lugares' AS description,
                'Investimento'::text AS "seasonName",created_at AS "playedAt"
         FROM public.stadium_investments WHERE club_id=$1
         ORDER BY created_at DESC LIMIT 20`,
        [clubId]
      ),
      db.query(
        `SELECT id,principal_cents::text AS "principalCents",
                outstanding_cents::text AS "outstandingCents",
                total_interest_cents::text AS "totalInterestCents",
                installment_cents::text AS "installmentCents",
                installments_total AS "installmentsTotal",
                installments_paid AS "installmentsPaid",
                missed_installments AS "missedInstallments",
                interest_rate_bps AS "interestRateBps",status,created_at AS "createdAt"
         FROM public.club_loans WHERE club_id=$1 ORDER BY created_at DESC LIMIT 20`,
        [clubId]
      ),
      db.query(
        `SELECT t.id,t.transaction_type AS type,t.amount_cents::text AS "amountCents",
                t.description,t.round_no AS round,s.name AS "seasonName",t.created_at AS "createdAt"
         FROM public.club_loan_transactions t
         LEFT JOIN public.seasons s ON s.id=t.season_id
         WHERE t.club_id=$1 ORDER BY t.created_at DESC LIMIT 50`,
        [clubId]
      ),
    ]);
    if (!club.rowCount) return NextResponse.json({ message: "Clube não encontrado." }, { status: 404 });
    const transactions = [...entries.rows, ...investments.rows]
      .sort((a,b) => new Date(b.playedAt).getTime() - new Date(a.playedAt).getTime())
      .slice(0,100);
    return NextResponse.json({
      status: "ok",
      club: club.rows[0],
      totals: {
        ...totals.rows[0],
        debtCents: loans.rows.filter((loan) => loan.status !== "paid")
          .reduce((sum, loan) => sum + BigInt(loan.outstandingCents), BigInt(0)).toString()
      },
      loans: loans.rows,
      loanTransactions: loanTransactions.rows,
      transactions,
    });
  } catch (error) {
    console.error("Finances API failed:", error);
    return NextResponse.json({ message: "Não foi possível carregar as finanças." }, { status: 503 });
  }
}
