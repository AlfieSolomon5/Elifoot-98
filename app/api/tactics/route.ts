import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const formations = ["4-4-2", "4-3-3", "3-5-2", "4-2-3-1", "5-3-2"];
const strategies = ["balanced", "attacking", "defensive", "counter"];

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });
  try {
    const [club, tactics] = await Promise.all([
      db.query(
        `SELECT id, full_name AS name, position, shirt_number AS "shirtNumber",
                overall AS rating, injury_until AS "injuryUntil",
                suspension_matches AS "suspensionMatches"
         FROM public.players WHERE club_id = $1 ORDER BY position, shirt_number NULLS LAST, full_name`,
        [clubId]
      ),
      db.query(
        `SELECT formation, strategy,
                starting_player_ids AS "startingPlayerIds",
                substitute_player_ids AS "substitutePlayerIds"
         FROM public.club_tactics WHERE club_id = $1`,
        [clubId]
      ),
    ]);
    const saved = tactics.rows[0];
    return NextResponse.json({
      status: "ok",
      players: club.rows,
      tactics: saved ?? { formation: "4-4-2", strategy: "balanced", startingPlayerIds: [], substitutePlayerIds: [] },
    });
  } catch (error) {
    console.error("Tactics GET failed:", error);
    return NextResponse.json({ message: "Não foi possível carregar as táticas." }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const clubId = body?.clubId;
  const formation = body?.formation;
  const strategy = body?.strategy;
  const playerIds = body?.startingPlayerIds;
  const substituteIds = body?.substitutePlayerIds ?? [];

  if (typeof clubId !== "string" || !formations.includes(formation) ||
      !strategies.includes(strategy) || !Array.isArray(playerIds) ||
      playerIds.length !== 11 || new Set(playerIds).size !== 11 ||
      playerIds.some((id: unknown) => typeof id !== "string") ||
      !Array.isArray(substituteIds) || substituteIds.length > 5 ||
      new Set(substituteIds).size !== substituteIds.length ||
      substituteIds.some((id: unknown) => typeof id !== "string") ||
      substituteIds.some((id: string) => playerIds.includes(id))) {
    return NextResponse.json({ message: "Escolhe exatamente 11 titulares e até cinco suplentes diferentes." }, { status: 400 });
  }

  try {
    const selectedIds = [...playerIds, ...substituteIds];
    const eligible = await db.query(
      `SELECT id FROM public.players
       WHERE club_id = $1
         AND id = ANY($2::uuid[])
         AND (injury_until IS NULL OR injury_until <= CURRENT_DATE)
         AND suspension_matches = 0`,
      [clubId, selectedIds]
    );
    if (eligible.rowCount !== selectedIds.length) {
      return NextResponse.json({ message: "Só podes escolher jogadores do clube que estejam disponíveis, sem lesões ou castigos." }, { status: 400 });
    }

    await db.query(
      `INSERT INTO public.club_tactics
         (club_id, formation, strategy, starting_player_ids, substitute_player_ids, updated_at)
       VALUES ($1, $2, $3, $4::uuid[], $5::uuid[], now())
       ON CONFLICT (club_id) DO UPDATE SET
         formation = EXCLUDED.formation,
         strategy = EXCLUDED.strategy,
         starting_player_ids = EXCLUDED.starting_player_ids,
         substitute_player_ids = EXCLUDED.substitute_player_ids,
         updated_at = now()`,
      [clubId, formation, strategy, playerIds, substituteIds]
    );
    return NextResponse.json({ status: "ok", message: "Onze inicial, suplentes e táticas guardados." });
  } catch (error) {
    console.error("Tactics POST failed:", error);
    return NextResponse.json({ message: "Não foi possível guardar as táticas." }, { status: 500 });
  }
}
