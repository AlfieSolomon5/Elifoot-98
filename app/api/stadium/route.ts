import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });
  try {
    const result = await db.query(
      `SELECT s.club_id AS "clubId",c.name AS "clubName",s.capacity,
              s.ticket_price_cents::text AS "ticketPriceCents",
              s.attendance_average AS "attendanceAverage",
              c.budget_cents::text AS "budgetCents"
       FROM public.stadiums s JOIN public.clubs c ON c.id=s.club_id
       WHERE s.club_id=$1`,
      [clubId]
    );
    if (!result.rowCount) return NextResponse.json({ message: "Estádio não encontrado." }, { status: 404 });
    return NextResponse.json({ status: "ok", stadium: result.rows[0] });
  } catch (error) {
    console.error("Stadium GET failed:", error);
    return NextResponse.json({ message: "Não foi possível carregar o estádio." }, { status: 503 });
  }
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const clubId = typeof body?.clubId === "string" ? body.clubId : "";
  const action = body?.action;
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });

  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query(
      `SELECT s.capacity,s.ticket_price_cents,c.budget_cents
       FROM public.stadiums s JOIN public.clubs c ON c.id=s.club_id
       WHERE s.club_id=$1 FOR UPDATE OF s,c`,
      [clubId]
    );
    if (!result.rowCount) {
      await client.query("ROLLBACK");
      return NextResponse.json({ message: "Estádio não encontrado." }, { status: 404 });
    }
    const stadium = result.rows[0];

    if (action === "ticket-price") {
      const priceCents = Number(body.ticketPriceCents);
      if (!Number.isInteger(priceCents) || priceCents < 100 || priceCents > 10000) {
        await client.query("ROLLBACK");
        return NextResponse.json({ message: "O preço deve ficar entre 1 € e 100 €." }, { status: 400 });
      }
      await client.query(
        `UPDATE public.stadiums SET ticket_price_cents=$2,updated_at=now() WHERE club_id=$1`,
        [clubId, priceCents]
      );
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", message: "Preço dos bilhetes atualizado." });
    }

    if (action === "expand") {
      const seatsAdded = 1000;
      const costCents = 2500000;
      const capacity = Number(stadium.capacity);
      if (capacity + seatsAdded > 100000) {
        await client.query("ROLLBACK");
        return NextResponse.json({ message: "O estádio já atingiu a capacidade máxima de 100 000 lugares." }, { status: 400 });
      }
      if (BigInt(stadium.budget_cents) < BigInt(costCents)) {
        await client.query("ROLLBACK");
        return NextResponse.json({ message: "O clube não tem saldo suficiente para esta expansão." }, { status: 400 });
      }
      await client.query(
        `UPDATE public.clubs SET budget_cents=budget_cents-$2,updated_at=now() WHERE id=$1`,
        [clubId, costCents]
      );
      await client.query(
        `UPDATE public.stadiums SET capacity=capacity+$2,updated_at=now() WHERE club_id=$1`,
        [clubId, seatsAdded]
      );
      await client.query(
        `INSERT INTO public.stadium_investments (club_id,capacity_added,amount_cents) VALUES ($1,$2,$3)`,
        [clubId, seatsAdded, costCents]
      );
      await client.query("COMMIT");
      return NextResponse.json({ status: "ok", message: "Expansão concluída: mais 1 000 lugares.", capacity: capacity + seatsAdded });
    }

    await client.query("ROLLBACK");
    return NextResponse.json({ message: "Ação de estádio inválida." }, { status: 400 });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Stadium POST failed:", error);
    return NextResponse.json({ message: "Não foi possível atualizar o estádio." }, { status: 503 });
  } finally {
    client.release();
  }
}
