import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const countryCode = String(body?.countryCode || "PT");
  const humanClubId = String(body?.clubId || "");
  if (!humanClubId) return NextResponse.json({status:"error",message:"Clube do treinador não identificado."},{status:400});
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    if (Math.random() > 0.65) { await client.query("COMMIT"); return NextResponse.json({status:"ok",renewed:false,message:"Nenhuma renovação foi concluída nesta jornada."}); }
    const season = await client.query("SELECT s.name FROM public.seasons s JOIN public.competitions c ON c.id=s.competition_id WHERE c.country=(SELECT country FROM public.clubs WHERE id=$1) AND c.competition_type='league' ORDER BY s.start_date DESC NULLS LAST,s.created_at DESC LIMIT 1",[humanClubId]);
    const year = Number(String(season.rows[0]?.name || "1998/99").slice(0,4)) || 1998;
    const gameDate = `${year}-08-01`;
    const found = await client.query("SELECT p.id,p.full_name AS name,p.wage_cents AS wage,c.name AS club FROM public.players p JOIN public.clubs c ON c.id=p.club_id WHERE c.country_code=$1 AND c.id<>$2 AND p.overall>=30 AND (p.contract_until IS NULL OR p.contract_until<=($3::date + INTERVAL '365 days')) ORDER BY p.overall DESC,random() LIMIT 1 FOR UPDATE OF p",[countryCode,humanClubId,gameDate]);
    if (!found.rowCount) { await client.query("COMMIT"); return NextResponse.json({status:"ok",renewed:false,message:"A IA não encontrou jogadores importantes com contratos próximos do fim."}); }
    const player=found.rows[0];
    const wage=(BigInt(String(player.wage || 0))*BigInt(108)/BigInt(100)).toString();
    await client.query("UPDATE public.players SET wage_cents=$1,contract_until=(GREATEST(COALESCE(contract_until,$2::date),$2::date)+INTERVAL '2 years')::date,updated_at=NOW() WHERE id=$3",[wage,gameDate,player.id]);
    await client.query("COMMIT");
    return NextResponse.json({status:"ok",renewed:true,message:`${player.name} renovou com ${player.club} por mais duas épocas, com melhoria salarial.`});
  } catch(error) { await client.query("ROLLBACK"); return NextResponse.json({status:"error",message:error instanceof Error?error.message:"Erro na renovação da IA."},{status:400}); }
  finally { client.release(); }
}