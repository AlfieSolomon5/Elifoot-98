import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { PoolClient } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const SEASON = "1998/99";

async function prepareLeague(client: PoolClient, clubId: string) {
  const clubResult = await client.query(
    `SELECT id, name, country, country_code, division
     FROM public.clubs WHERE id = $1`,
    [clubId]
  );
  if (!clubResult.rowCount) throw new Error("Clube não encontrado.");
  const club = clubResult.rows[0];

  const competitionResult = await client.query(
    `SELECT id FROM public.competitions
     WHERE country = $1 AND tier = $2 AND competition_type = 'league'
     LIMIT 1`,
    [club.country, club.division]
  );
  if (!competitionResult.rowCount) throw new Error("Campeonato não encontrado.");
  const competitionId = competitionResult.rows[0].id;

  const seasonResult = await client.query(
    `INSERT INTO public.seasons (competition_id, name, start_date, end_date, status)
     VALUES ($1, $2, DATE '1998-08-01', DATE '1999-05-31', 'active')
     ON CONFLICT (competition_id, name) DO UPDATE SET status = 'active'
     RETURNING id`,
    [competitionId, SEASON]
  );
  const seasonId = seasonResult.rows[0].id;

  const teamsResult = await client.query(
    `SELECT id, name FROM public.clubs
     WHERE country_code = $1 AND division = $2
     ORDER BY name, id`,
    [club.country_code, club.division]
  );
  const teams = teamsResult.rows;
  if (teams.length < 2) throw new Error("Este campeonato ainda não tem clubes suficientes.");

  await client.query(
    `INSERT INTO public.standings (season_id, club_id)
     SELECT $1, id FROM public.clubs WHERE country_code = $2 AND division = $3
     ON CONFLICT (season_id, club_id) DO NOTHING`,
    [seasonId, club.country_code, club.division]
  );

  const existing = await client.query(
    "SELECT count(*)::int AS total FROM public.matches WHERE season_id = $1",
    [seasonId]
  );
  if (existing.rows[0].total === 0) {
    const rotation = [...teams];
    const firstLeg: Array<{ round: number; home: string; away: string }> = [];
    for (let round = 0; round < rotation.length - 1; round++) {
      for (let pair = 0; pair < rotation.length / 2; pair++) {
        const left = rotation[pair];
        const right = rotation[rotation.length - 1 - pair];
        const swap = (round + pair) % 2 === 1;
        firstLeg.push({
          round: round + 1,
          home: swap ? right.id : left.id,
          away: swap ? left.id : right.id,
        });
      }
      const fixed = rotation[0];
      const rest = rotation.slice(1);
      rest.unshift(rest.pop()!);
      rotation.splice(0, rotation.length, fixed, ...rest);
    }
    const fixtures = [
      ...firstLeg,
      ...firstLeg.map((match) => ({
        round: match.round + rotation.length - 1,
        home: match.away,
        away: match.home,
      })),
    ];
    const values: unknown[] = [];
    const placeholders = fixtures.map((fixture, index) => {
      const offset = index * 4;
      values.push(seasonId, fixture.round, fixture.home, fixture.away);
      return `($${offset + 1}, $${offset + 2}, $${offset + 3}, $${offset + 4})`;
    });
    await client.query(
      `INSERT INTO public.matches (season_id, round_no, home_club_id, away_club_id)
       VALUES ${placeholders.join(", ")}
       ON CONFLICT (season_id, round_no, home_club_id, away_club_id) DO NOTHING`,
      values
    );
  }
  return { club, seasonId };
}

function poisson(lambda: number) {
  const limit = Math.exp(-lambda);
  let product = 1;
  let goals = 0;
  do {
    goals++;
    product *= Math.random();
  } while (product > limit && goals < 8);
  return goals - 1;
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

async function teamStrength(client: PoolClient, clubId: string) {
  const result = await client.query(
    `SELECT
       COALESCE(AVG(overall) FILTER (WHERE position IN ('FW','MF')), 50)::float AS attack,
       COALESCE(AVG(overall) FILTER (WHERE position IN ('DF','GK')), 50)::float AS defence,
       COALESCE(AVG(overall), 50)::float AS overall,
       COALESCE((SELECT t.strategy FROM public.club_tactics t WHERE t.club_id = $1), 'balanced') AS strategy,
       COALESCE((SELECT t.formation FROM public.club_tactics t WHERE t.club_id = $1), '4-4-2') AS formation
     FROM public.players p WHERE p.club_id = $1
       AND (p.injury_until IS NULL OR p.injury_until <= CURRENT_DATE)
       AND p.suspension_matches = 0
       AND (NOT EXISTS (SELECT 1 FROM public.club_tactics t WHERE t.club_id = p.club_id)
            OR p.id = ANY(SELECT unnest(t.starting_player_ids) FROM public.club_tactics t WHERE t.club_id = p.club_id))`,
    [clubId]
  );
  return result.rows[0] as { attack: number; defence: number; overall: number; strategy: string; formation: string };
}

export async function GET(request: NextRequest) {
  const clubId = request.nextUrl.searchParams.get("clubId");
  if (!clubId) return NextResponse.json({ message: "Indica o clube." }, { status: 400 });
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { club, seasonId } = await prepareLeague(client, clubId);
    const [fixtures, table] = await Promise.all([
      client.query(
        `SELECT m.id, m.round_no AS "round", m.status,
                m.home_goals AS "homeGoals", m.away_goals AS "awayGoals",
                h.name AS "homeName", a.name AS "awayName",
                m.home_club_id AS "homeClubId", m.away_club_id AS "awayClubId"
         FROM public.matches m
         JOIN public.clubs h ON h.id = m.home_club_id
         JOIN public.clubs a ON a.id = m.away_club_id
         WHERE m.season_id = $1 AND (m.home_club_id = $2 OR m.away_club_id = $2)
         ORDER BY m.round_no LIMIT 14`,
        [seasonId, clubId]
      ),
      client.query(
        `SELECT c.id AS "clubId", c.name,
                s.played, s.wins, s.draws, s.losses,
                s.goals_for AS "goalsFor", s.goals_against AS "goalsAgainst", s.points
         FROM public.standings s JOIN public.clubs c ON c.id = s.club_id
         WHERE s.season_id = $1
         ORDER BY s.points DESC, (s.goals_for - s.goals_against) DESC, s.goals_for DESC, c.name`,
        [seasonId]
      ),
    ]);
    await client.query("COMMIT");
    return NextResponse.json({ status: "ok", club, fixtures: fixtures.rows, standings: table.rows });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Matches GET failed:", error);
    return NextResponse.json({ message: error instanceof Error ? error.message : "Erro ao carregar campeonato." }, { status: 500 });
  } finally {
    client.release();
  }
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const clubId = body?.clubId;
  if (typeof clubId !== "string") return NextResponse.json({ message: "Indica o clube." }, { status: 400 });
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const { seasonId } = await prepareLeague(client, clubId);
    const nextResult = await client.query(
      `SELECT * FROM public.matches
       WHERE season_id = $1 AND status = 'scheduled'
         AND (home_club_id = $2 OR away_club_id = $2)
       ORDER BY round_no LIMIT 1 FOR UPDATE`,
      [seasonId, clubId]
    );
    if (!nextResult.rowCount) {
      await client.query("COMMIT");
      return NextResponse.json({ status: "complete", message: "Não há mais jogos por disputar neste campeonato." });
    }
    const selectedMatch = nextResult.rows[0];
    const roundMatches = await client.query(
      `SELECT m.*, h.name AS home_name, a.name AS away_name
       FROM public.matches m
       JOIN public.clubs h ON h.id = m.home_club_id
       JOIN public.clubs a ON a.id = m.away_club_id
       WHERE m.season_id = $1 AND m.round_no = $2 AND m.status = 'scheduled'
       ORDER BY m.id FOR UPDATE OF m`,
      [seasonId, selectedMatch.round_no]
    );
    let userMatch: { id: string; round: number; homeName: string; awayName: string; homeGoals: number; awayGoals: number } | null = null;

    const updateStanding = async (teamId: string, scored: number, conceded: number) => {
      const win = scored > conceded ? 1 : 0;
      const draw = scored === conceded ? 1 : 0;
      const loss = scored < conceded ? 1 : 0;
      await client.query(
        `UPDATE public.standings SET
           played = played + 1, wins = wins + $3, draws = draws + $4,
           losses = losses + $5, goals_for = goals_for + $6,
           goals_against = goals_against + $7, points = points + $8,
           updated_at = now()
         WHERE season_id = $1 AND club_id = $2`,
        [seasonId, teamId, win, draw, loss, scored, conceded, win * 3 + draw]
      );
    };

    for (const match of roundMatches.rows) {
      const [home, away] = await Promise.all([
        teamStrength(client, match.home_club_id),
        teamStrength(client, match.away_club_id),
      ]);
      const attackBonus = (team: { strategy: string; formation: string }) =>
        (team.strategy === "attacking" ? 0.22 : team.strategy === "counter" ? 0.12 : team.strategy === "defensive" ? -0.12 : 0) +
        (team.formation === "4-3-3" ? 0.12 : team.formation === "3-5-2" ? 0.06 : team.formation === "4-2-3-1" ? 0.1 : 0);
      const defenceBonus = (team: { strategy: string; formation: string }) =>
        (team.strategy === "defensive" ? 0.22 : team.strategy === "attacking" ? -0.12 : 0) +
        (team.formation === "5-3-2" ? 0.18 : team.formation === "3-5-2" ? 0.05 : 0);
      const homeXg = clamp(1.25 + (home.attack - away.defence) * 0.035 + 0.22 + attackBonus(home) - defenceBonus(away), 0.25, 3.4);
      const awayXg = clamp(1.05 + (away.attack - home.defence) * 0.035 + attackBonus(away) - defenceBonus(home), 0.2, 3.1);
      const homeGoals = poisson(homeXg);
      const awayGoals = poisson(awayXg);

      await client.query(
        `UPDATE public.matches
         SET home_goals = $2, away_goals = $3, status = 'played', played_at = now()
         WHERE id = $1`,
        [match.id, homeGoals, awayGoals]
      );

      const previouslySuspended = await client.query(
        `SELECT id FROM public.players WHERE club_id = ANY($1::uuid[]) AND suspension_matches > 0`,
        [[match.home_club_id, match.away_club_id]]
      );

      // Small independent probabilities keep injuries and discipline occasional.
      for (const teamId of [match.home_club_id, match.away_club_id]) {
        const squad = await client.query(
          `SELECT id, yellow_cards_season FROM public.players
           WHERE club_id = $1
             AND (injury_until IS NULL OR injury_until <= CURRENT_DATE)
             AND suspension_matches = 0
             AND (NOT EXISTS (SELECT 1 FROM public.club_tactics t WHERE t.club_id = public.players.club_id)
                  OR id = ANY(SELECT unnest(t.starting_player_ids) FROM public.club_tactics t WHERE t.club_id = public.players.club_id))
           ORDER BY id`,
          [teamId]
        );
        for (const player of squad.rows) {
          const roll = Math.random();
          if (roll < 0.008) {
            const days = 7 + Math.floor(Math.random() * 35);
            await client.query(
              `UPDATE public.players SET injury_until = CURRENT_DATE + ($2 * INTERVAL '1 day'), updated_at = now()
               WHERE id = $1`,
              [player.id, days]
            );
          } else if (roll < 0.038) {
            const red = Math.random() < 0.06;
            if (red) {
              await client.query(
                `UPDATE public.players SET red_cards_season = red_cards_season + 1,
                   suspension_matches = suspension_matches + 2, updated_at = now() WHERE id = $1`,
                [player.id]
              );
            } else {
              const nextYellows = Number(player.yellow_cards_season) + 1;
              await client.query(
                `UPDATE public.players SET yellow_cards_season = CASE WHEN $2 >= 5 THEN 0 ELSE $2 END,
                   suspension_matches = suspension_matches + CASE WHEN $2 >= 5 THEN 1 ELSE 0 END,
                   updated_at = now() WHERE id = $1`,
                [player.id, nextYellows]
              );
            }
          }
        }
      }
      // Only suspensions that existed before kick-off count down; new red/yellow bans start next match.
      if (previouslySuspended.rowCount) {
        await client.query(
          `UPDATE public.players SET suspension_matches = GREATEST(0, suspension_matches - 1), updated_at = now()
           WHERE id = ANY($1::uuid[])`,
          [previouslySuspended.rows.map((player) => player.id)]
        );
      }

      await updateStanding(match.home_club_id, homeGoals, awayGoals);
      await updateStanding(match.away_club_id, awayGoals, homeGoals);

      if (match.id === selectedMatch.id) {
        userMatch = {
          id: match.id, round: match.round_no,
          homeName: match.home_name, awayName: match.away_name,
          homeGoals, awayGoals,
        };
      }
    }
    await client.query("COMMIT");
    return NextResponse.json({
      status: "ok",
      match: userMatch,
      matchesPlayedThisRound: roundMatches.rowCount,
    });
  } catch (error) {
    await client.query("ROLLBACK");
    console.error("Matches POST failed:", error);
    return NextResponse.json({ message: error instanceof Error ? error.message : "Erro ao simular jogo." }, { status: 500 });
  } finally {
    client.release();
  }
}
