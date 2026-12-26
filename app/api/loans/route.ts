import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const clubId = body?.clubId;
  const amountCents = Number(body?.amountCents);
  const installments = Number(body?.installments);
  if (typeof clubId !== "string" || !Number.isSafeInteger(amountCents) ||
      amountCents < 100000 || amountCents > 10000000 ||
      ![4, 8, 12].includes(installments)) {
    return NextResponse.json({ message: "Empréstimo inválido. Escolhe um valor entre 1.000 € e 100.000 € e 4, 8 ou 12 prestações." }, { status: 400 });
  }

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const club = await client.query("SELECT id,name,budget_cents FROM public.clubs WHERE id=$1 FOR UPDATE", [clubId]);
    if (!club.rowCount) throw new Error("Clube não encontrado.");
    const active = await client.query(
      "SELECT id FROM public.club_loans WHERE club_id=$1 AND status IN ('active','overdue') FOR UPDATE",
      [clubId]
    );
    if (active.rowCount) throw new Error("O clube já tem um empréstimo por liquidar.");

    const interestCents = Math.round(amountCents * 0.08);
    const totalRepayable = amountCents + interestCents;
    const installmentCents = Math.ceil(totalRepayable / installments);
    const created = await client.query(
      `INSERT INTO public.club_loans
         (club_id,principal_cents,outstanding_cents,total_interest_cents,installment_cents,
          installments_total,interest_rate_bps,status)
       VALUES($1,$2,$3,$4,$5,$6,800,'active')
       RETURNING id,principal_cents::text AS "principalCents",
         outstanding_cents::text AS "outstandingCents",
         total_interest_cents::text AS "totalInterestCents",
         installment_cents::text AS "installmentCents",
         installments_total AS "installmentsTotal",installments_paid AS "installmentsPaid",
         missed_installments AS "missedInstallments",interest_rate_bps AS "interestRateBps",status`,
      [clubId, amountCents, totalRepayable, interestCents, installmentCents, installments]
    );
    await client.query(
      "UPDATE public.clubs SET budget_cents=budget_cents+$2,updated_at=now() WHERE id=$1",
      [clubId, amountCents]
    );
    await client.query(
      `INSERT INTO public.club_loan_transactions
         (loan_id,club_id,transaction_type,amount_cents,description)
       VALUES($1,$2,'disbursement',$3,$4)`,
      [created.rows[0].id, clubId, amountCents, `Empréstimo bancário recebido: ${installments} prestações, juros totais de 8%.`]
    );
    await client.query("COMMIT");
    return NextResponse.json({
      status: "ok",
      message: `Empréstimo aprovado: ${(amountCents / 100).toLocaleString("pt-PT")} €. Juros totais de 8%, pagos em ${installments} prestações.`,
      loan: created.rows[0]
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Loan request failed:", error);
    return NextResponse.json({ message: error instanceof Error ? error.message : "Não foi possível aprovar o empréstimo." }, { status: 400 });
  } finally {
    client.release();
  }
}
