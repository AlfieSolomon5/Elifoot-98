import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const client = await db.connect();
  try {
    const body = await request.json();
    const playerId = typeof body.playerId === "string" ? body.playerId : "";
    const clubId = typeof body.clubId === "string" ? body.clubId : "";
    const wageCents = Number(body.wageCents);
    const years = Number(body.years);
    if (!playerId || !clubId || !Number.isSafeInteger(wageCents) || wageCents <= 0 || !Number.isInteger(years) || years < 1 || years > 4) return NextResponse.json({ status: "error", message: "Indica jogador, salário válido e duração entre 1 e 4 épocas." }, { status: 400 });
    await client.query("BEGIN");
    const result = await client.query(`SELECT p.full_name AS "playerName", p.contract_until AS "contractUntil", p.club_id AS "clubId" FROM public.players p WHERE p.id=$1 FOR UPDATE`, [playerId]);
    if (!result.rowCount || result.rows[0].clubId !== clubId) throw new Error("Este jogador já não pertence ao teu clube.");
    const currentEnd = result.rows[0].contractUntil ? new Date(result.rows[0].contractUntil) : new Date("1999-06-30T00:00:00Z");
    currentEnd.setUTCFullYear(currentEnd.getUTCFullYear() + years);
    const contractUntil = currentEnd.toISOString().slice(0, 10);
    await client.query(`UPDATE public.players SET wage_cents=$1, contract_until=$2, updated_at=NOW() WHERE id=$3`, [wageCents, contractUntil, playerId]);
    await client.query("COMMIT");
    return NextResponse.json({ status: "ok", message: `Contrato de ${result.rows[0].playerName} renovado até ${new Date(contractUntil + "T00:00:00Z").toLocaleDateString("pt-PT")}.`, contractUntil, wageCents: String(wageCents) });
  } catch (error) {
    await client.query("ROLLBACK");
    return NextResponse.json({ status: "error", message: error instanceof Error ? error.message : "Não foi possível renovar o contrato." }, { status: 400 });
  } finally { client.release(); }
}