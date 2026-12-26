import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { PoolClient } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";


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

  const previousSeason = await client.query(
    `SELECT name, status FROM public.seasons
     WHERE competition_id = $1 ORDER BY start_date DESC NULLS LAST, created_at DESC LIMIT 1`,
    [competitionId]
  );
  let seasonStartYear = 1998;
  if (previousSeason.rowCount) {
    const previous = previousSeason.rows[0];
    const year = Number(String(previous.name).slice(0, 4));
    seasonStartYear = previous.status === "completed" && Number.isFinite(year) ? year + 1 : (Number.isFinite(year) ? year : 1998);
  }
  const seasonName = `${seasonStartYear}/${String((seasonStartYear + 1) % 100).padStart(2, "0")}`;
  const seasonResult = await client.query(
    `INSERT INTO public.seasons (competition_id, name, start_date, end_date, status)
     VALUES ($1, $2, make_date($3, 8, 1), make_date($3 + 1, 5, 31), 'active')
     ON CONFLICT (competition_id, name) DO UPDATE SET status = 'active'
     RETURNING id`,
    [competitionId, seasonName, seasonStartYear]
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

async function finishLeagueSeason(client: PoolClient, club: { id:string; country:string; country_code:string; division:number }, seasonId: string) {
  const season = await client.query("SELECT status FROM public.seasons WHERE id=$1 FOR UPDATE", [seasonId]);
  if (!season.rowCount || season.rows[0].status === "completed") return [];
  const table = await client.query(
    `SELECT s.club_id AS "clubId", s.points, s.goals_for AS gf, s.goals_against AS ga, c.name
     FROM public.standings s JOIN public.clubs c ON c.id=s.club_id
     WHERE s.season_id=$1
     ORDER BY s.points DESC,(s.goals_for-s.goals_against) DESC,s.goals_for DESC,c.name`,
    [seasonId]
  );
  if (table.rowCount !== 8 || table.rows.some((row) => Number(row.points) < 0)) {
    throw new Error("A classificação final deste campeonato ainda não está disponível.");
  }
  const moves: Array<{clubId:string;from:number;to:number}> = [];
  const pickAdjacent = async (division:number, direction:"strongest"|"weakest") => {
    const order = direction === "strongest" ? "DESC" : "ASC";
    const result = await client.query(
      `SELECT c.id AS "clubId"
       FROM public.clubs c
       LEFT JOIN LATERAL (
         SELECT st.points, st.goals_for, st.goals_against, st.played
         FROM public.standings st
         JOIN public.seasons ss ON ss.id=st.season_id
         JOIN public.competitions cp ON cp.id=ss.competition_id
         WHERE st.club_id=c.id AND cp.country=$1 AND cp.tier=$2
         ORDER BY ss.start_date DESC NULLS LAST,ss.created_at DESC LIMIT 1
       ) st ON true
       LEFT JOIN LATERAL (SELECT AVG(p.overall)::float AS strength FROM public.players p WHERE p.club_id=c.id) rating ON true
       WHERE c.country_code=$3 AND c.division=$2
       ORDER BY CASE WHEN COALESCE(st.played,0)>0 THEN 0 ELSE 1 END,
         CASE WHEN COALESCE(st.played,0)>0 THEN st.points END ${order},
         CASE WHEN COALESCE(st.played,0)>0 THEN (st.goals_for-st.goals_against) END ${order},
         rating.strength ${order}, c.name
       LIMIT 2`,
      [club.country,division,club.country_code]
    );
    return result.rows.map((row) => row.clubId as string);
  };
  if (club.division > 1) {
    const promoted = table.rows.slice(0,2).map((row) => row.clubId as string);
    const displaced = await pickAdjacent(club.division-1,"weakest");
    if (promoted.length===2 && displaced.length===2) {
      promoted.forEach((clubId,i)=>moves.push({clubId,from:club.division,to:club.division-1}));
      displaced.forEach((clubId,i)=>moves.push({clubId,from:club.division-1,to:club.division}));
    }
  }
  if (club.division < 4) {
    const relegated = table.rows.slice(-2).map((row) => row.clubId as string);
    const replacements = await pickAdjacent(club.division+1,"strongest");
    if (relegated.length===2 && replacements.length===2) {
      relegated.forEach((clubId)=>moves.push({clubId,from:club.division,to:club.division+1}));
      replacements.forEach((clubId)=>moves.push({clubId,from:club.division+1,to:club.division}));
    }
  }
  for (const move of moves) {
    await client.query("UPDATE public.clubs SET division=$2,updated_at=now() WHERE id=$1 AND division=$3", [move.clubId,move.to,move.from]);
    await client.query(
      `INSERT INTO public.club_division_history(club_id,season_id,from_division,to_division)
       VALUES($1,$2,$3,$4) ON CONFLICT(club_id,season_id) DO NOTHING`,
      [move.clubId,seasonId,move.from,move.to]
    );
  }
  await client.query(
    `UPDATE public.seasons SET status='completed',end_date=COALESCE(end_date,CURRENT_DATE),updated_at=now()
     WHERE id IN (SELECT s.id FROM public.seasons s JOIN public.competitions c ON c.id=s.competition_id
                  WHERE c.country=$1 AND c.competition_type='league' AND s.status='active')`,
    [club.country]
  );
  return moves;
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


type MatchPlayer = { id:string; name:string; position:string; rating:number; yellow:number };
type MatchTeam = { starters:MatchPlayer[]; bench:MatchPlayer[] };

function randomInt(min:number,max:number){ return Math.floor(Math.random()*(max-min+1))+min; }
function shuffled<T>(items:T[]){ return [...items].sort(()=>Math.random()-0.5); }

async function loadMatchTeam(client:PoolClient,clubId:string):Promise<MatchTeam>{
  const result=await client.query(
    `SELECT p.id,p.full_name AS name,p.position,p.overall AS rating,p.yellow_cards_season AS yellow
     FROM public.players p
     WHERE p.club_id=$1 AND (p.injury_until IS NULL OR p.injury_until<=CURRENT_DATE)
       AND p.suspension_matches=0
     ORDER BY p.overall DESC,p.shirt_number NULLS LAST`,[clubId]);
  const available=result.rows as MatchPlayer[];
  const tactics=await client.query(
    `SELECT starting_player_ids,substitute_player_ids FROM public.club_tactics WHERE club_id=$1`,[clubId]);
  const saved=tactics.rows[0];
  const byId=new Map(available.map(p=>[p.id,p]));
  let starters=saved?.starting_player_ids?.map((id:string)=>byId.get(id)).filter(Boolean) as MatchPlayer[]|undefined;
  if(!starters || starters.length!==11){
    const ranked=shuffled(available).sort((a,b)=>b.rating-a.rating);
    const chosen=[
      ...ranked.filter(p=>p.position==="GK").slice(0,1),
      ...ranked.filter(p=>p.position==="DF").slice(0,4),
      ...ranked.filter(p=>p.position==="MF").slice(0,4),
      ...ranked.filter(p=>p.position==="FW").slice(0,2),
    ];
    starters=[...chosen,...ranked.filter(p=>!chosen.some(c=>c.id===p.id))].slice(0,11);
  }
  const starterIds=new Set(starters.map(p=>p.id));
  const savedBench=(saved?.substitute_player_ids??[]).map((id:string)=>byId.get(id)).filter((p:MatchPlayer|undefined):p is MatchPlayer=>!!p&&!starterIds.has(p.id));
  const bench=[...savedBench,...available.filter((p:MatchPlayer)=>!starterIds.has(p.id)&&!savedBench.some((b:MatchPlayer)=>b.id===p.id))]
    .slice(0,5);
  return {starters,bench};
}

async function simulateMatchTimeline(
  client:PoolClient, match:any, homeGoals:number, awayGoals:number
){
  const home=await loadMatchTeam(client,match.home_club_id);
  const away=await loadMatchTeam(client,match.away_club_id);
  const teams=[
    {clubId:match.home_club_id,players:home,active:new Set(home.starters.map(p=>p.id)),used:new Set<string>(),subs:0,label:match.home_name},
    {clubId:match.away_club_id,players:away,active:new Set(away.starters.map(p=>p.id)),used:new Set<string>(),subs:0,label:match.away_name},
  ];
  const events:Array<{minute:number;clubId:string;playerId:string|null;relatedPlayerId:string|null;type:string;description:string;details:Record<string,unknown>}>=[];
  const add=(minute:number,clubId:string,playerId:string|null,type:string,description:string,relatedPlayerId:string|null=null,details:Record<string,unknown>={})=>{
    events.push({minute,clubId,playerId,relatedPlayerId,type,description,details});
  };
  add(0,match.home_club_id,null,"chance","O árbitro apita para o início da partida.");
  for(const [teamIndex,goals] of [[0,homeGoals],[1,awayGoals]] as const){
    const team=teams[teamIndex];
    const scorers=[...team.players.starters].filter(p=>p.position==="FW"||p.position==="MF");
    for(let i=0;i<goals;i++){
      const scorer=scorers.length?scorers[randomInt(0,scorers.length-1)]:team.players.starters[randomInt(0,team.players.starters.length-1)];
      add(randomInt(3,88),team.clubId,scorer.id,"goal",`GOLO! ${scorer.name} marca para ${team.label}.`,null,{scorer:scorer.name});
    }
    const cardCount=randomInt(0,2);
    for(let i=0;i<cardCount;i++){
      const player=team.players.starters[randomInt(0,team.players.starters.length-1)];
      add(randomInt(12,88),team.clubId,player.id,"yellow_card",`Cartão amarelo para ${player.name}.`);
    }
    if(Math.random()<0.035){
      const player=team.players.starters[randomInt(0,team.players.starters.length-1)];
      add(randomInt(30,87),team.clubId,player.id,"red_card",`Cartão vermelho! ${player.name} é expulso.`);
    }
    if(Math.random()<0.075){
      const player=team.players.starters[randomInt(0,team.players.starters.length-1)];
      add(randomInt(18,84),team.clubId,player.id,"injury",`Lesão: ${player.name} não consegue continuar.`);
    }
    if(team.players.bench.length && Math.random()<0.78){
      const outgoing=team.players.starters[randomInt(0,team.players.starters.length-1)];
      const incoming=team.players.bench[0];
      add(randomInt(55,82),team.clubId,outgoing.id,"substitution",`Substituição: sai ${outgoing.name}, entra ${incoming.name}.`,incoming.id,{outgoing:outgoing.name,incoming:incoming.name});
    }
  }
  add(45,match.home_club_id,null,"half_time","INTERVALO.");
  add(90,match.home_club_id,null,"full_time","FINAL DO JOGO.");
  events.sort((a,b)=>a.minute-b.minute);
  const lineups:Array<{clubId:string;player:MatchPlayer;role:string;entered:number|null;left:number|null}>=[];
  for(const team of teams){
    for(const player of team.players.starters) lineups.push({clubId:team.clubId,player,role:"starter",entered:null,left:null});
    for(const player of team.players.bench) lineups.push({clubId:team.clubId,player,role:"substitute",entered:null,left:null});
  }
  const timeline=[];
  for(const event of events){
    const team=teams.find(t=>t.clubId===event.clubId)!;
    if(event.type==="injury" && event.playerId){
      await client.query(
        `UPDATE public.players SET injury_until=CURRENT_DATE+($2*INTERVAL '1 day'),updated_at=now() WHERE id=$1`,
        [event.playerId,randomInt(7,41)]);
      const outgoing=team.players.starters.find(p=>p.id===event.playerId);
      const incoming=team.players.bench.find(p=>!team.used.has(p.id));
      if(outgoing && incoming && team.subs<5 && team.active.has(outgoing.id)){
        team.active.delete(outgoing.id);team.active.add(incoming.id);team.used.add(incoming.id);team.subs++;
        const row=lineups.find(l=>l.player.id===outgoing.id);if(row)row.left=event.minute;
        const benchRow=lineups.find(l=>l.player.id===incoming.id);if(benchRow)benchRow.entered=event.minute;
        const desc=`Substituição por lesão: sai ${outgoing.name}, entra ${incoming.name}.`;
        const sub={minute:event.minute,clubId:team.clubId,playerId:outgoing.id,relatedPlayerId:incoming.id,type:"substitution",description:desc,details:{reason:"injury"}};
        timeline.push(sub);
      }
    }
    if(event.type==="substitution" && event.playerId && event.relatedPlayerId && team.subs<5 && team.active.has(event.playerId) && !team.used.has(event.relatedPlayerId)){
      team.active.delete(event.playerId);team.active.add(event.relatedPlayerId);team.used.add(event.relatedPlayerId);team.subs++;
      const row=lineups.find(l=>l.player.id===event.playerId);if(row)row.left=event.minute;
      const benchRow=lineups.find(l=>l.player.id===event.relatedPlayerId);if(benchRow)benchRow.entered=event.minute;
    }
    if(event.type==="red_card" && event.playerId){
      team.active.delete(event.playerId);
      const dismissed=lineups.find(l=>l.player.id===event.playerId);if(dismissed) dismissed.left=event.minute;
      await client.query(`UPDATE public.players SET red_cards_season=red_cards_season+1,suspension_matches=suspension_matches+2,updated_at=now() WHERE id=$1`,[event.playerId]);
    }
    if(event.type==="yellow_card" && event.playerId){
      const player=team.players.starters.find(p=>p.id===event.playerId)||team.players.bench.find(p=>p.id===event.playerId);
      const next=Number(player?.yellow??0)+1;
      await client.query(
        `UPDATE public.players SET yellow_cards_season=CASE WHEN $2>=5 THEN 0 ELSE $2 END,
          suspension_matches=suspension_matches+CASE WHEN $2>=5 THEN 1 ELSE 0 END,updated_at=now() WHERE id=$1`,
        [event.playerId,next]);
      if(player)player.yellow=next>=5?0:next;
    }
    timeline.push(event);
  }
  for(const row of lineups){
    await client.query(
      `INSERT INTO public.match_lineups(match_id,club_id,player_id,lineup_role,entered_minute,left_minute)
       VALUES($1,$2,$3,$4,$5,$6) ON CONFLICT(match_id,player_id) DO NOTHING`,
      [match.id,row.clubId,row.player.id,row.role,row.entered,row.left]);
  }
  for(const event of timeline){
    await client.query(
      `INSERT INTO public.match_events(match_id,minute,club_id,player_id,related_player_id,event_type,description,details)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [match.id,event.minute,event.clubId,event.playerId,event.relatedPlayerId,event.type,event.description,event.details]);
  }
  return timeline.sort((a,b)=>a.minute-b.minute);
}

async function processLoanRepayment(client: PoolClient, clubId: string, seasonId: string, roundNo: number) {
  const loans = await client.query(
    `SELECT id,outstanding_cents,installment_cents
     FROM public.club_loans
     WHERE club_id=$1 AND status IN ('active','overdue')
     ORDER BY created_at FOR UPDATE`,
    [clubId]
  );
  for (const loan of loans.rows) {
    const dueAlready = await client.query(
      `SELECT id FROM public.club_loan_transactions
       WHERE loan_id=$1 AND season_id=$2 AND round_no=$3
         AND transaction_type IN ('repayment','missed') LIMIT 1`,
      [loan.id,seasonId,roundNo]
    );
    if (dueAlready.rowCount) continue;
    const due = Math.min(Number(loan.installment_cents),Number(loan.outstanding_cents));
    const club = await client.query("SELECT budget_cents FROM public.clubs WHERE id=$1 FOR UPDATE",[clubId]);
    const balance = Number(club.rows[0]?.budget_cents ?? 0);
    if (balance >= due) {
      const remaining = Math.max(0,Number(loan.outstanding_cents)-due);
      await client.query("UPDATE public.clubs SET budget_cents=budget_cents-$2,updated_at=now() WHERE id=$1",[clubId,due]);
      await client.query(
        `UPDATE public.club_loans
         SET outstanding_cents=$2,installments_paid=installments_paid+1,
             status=CASE WHEN $2=0 THEN 'paid' ELSE 'active' END,updated_at=now()
         WHERE id=$1`,
        [loan.id,remaining]
      );
      await client.query(
        `INSERT INTO public.club_loan_transactions
          (loan_id,club_id,season_id,round_no,transaction_type,amount_cents,description)
         VALUES($1,$2,$3,$4,'repayment',$5,$6)`,
        [loan.id,clubId,seasonId,roundNo,due,"Prestação bancária paga automaticamente."]
      );
    } else {
      await client.query(
        "UPDATE public.club_loans SET missed_installments=missed_installments+1,status='overdue',updated_at=now() WHERE id=$1",
        [loan.id]
      );
      await client.query(
        `INSERT INTO public.club_loan_transactions
          (loan_id,club_id,season_id,round_no,transaction_type,amount_cents,description)
         VALUES($1,$2,$3,$4,'missed',$5,$6)`,
        [loan.id,clubId,seasonId,roundNo,due,"Prestação em atraso: saldo insuficiente. Não foi debitado qualquer valor."]
      );
    }
  }
}

async function recordMatchFinances(
  client: PoolClient,
  match: { id: string; season_id: string; round_no: number; home_club_id: string; away_club_id: string }
) {
  const [clubs, stadiumResult] = await Promise.all([
    client.query(`SELECT id FROM public.clubs WHERE id = ANY($1::uuid[])`, [[match.home_club_id, match.away_club_id]]),
    client.query(`SELECT capacity,ticket_price_cents,attendance_average FROM public.stadiums WHERE club_id=$1 FOR UPDATE`, [match.home_club_id])
  ]);
  if (clubs.rowCount !== 2) throw new Error("Não foi possível calcular as finanças do jogo.");
  const stadium = stadiumResult.rows[0];
  if (!stadium) throw new Error("Estádio do clube da casa não encontrado.");

  const capacity = Number(stadium.capacity);
  const average = Math.min(capacity, Math.max(0, Number(stadium.attendance_average)));
  const demandFactor = 0.9 + Math.random() * 0.2;
  const attendance = Math.min(capacity, Math.max(0, Math.round(average * demandFactor)));
  const gateIncome = attendance * Number(stadium.ticket_price_cents);
  const homeOperatingCost = Math.round(gateIncome * 0.15);
  const awayTravelCost = 25000;

  await client.query(`UPDATE public.matches SET attendance=$2 WHERE id=$1`, [match.id, attendance]);
  await client.query(
    `UPDATE public.stadiums SET attendance_average=LEAST(capacity,ROUND(attendance_average*0.8+$2*0.2)::integer),updated_at=now() WHERE club_id=$1`,
    [match.home_club_id, attendance]
  );

  await client.query(
    `WITH inserted AS (
       INSERT INTO public.club_finance_ledger
         (club_id, season_id, match_id, round_no, entry_type, amount_cents, description)
       VALUES ($1,$2,$3,$4,'ticket_income',$5,$6)
       ON CONFLICT (club_id,match_id,entry_type) DO NOTHING
       RETURNING amount_cents
     )
     UPDATE public.clubs c SET budget_cents=c.budget_cents+inserted.amount_cents,updated_at=now()
     FROM inserted WHERE c.id=$1`,
    [match.home_club_id, match.season_id, match.id, match.round_no, gateIncome,
      `Bilheteira: ${attendance.toLocaleString("pt-PT")} / ${capacity.toLocaleString("pt-PT")} espectadores`]
  );

  const charge = async (clubId: string, type: "matchday_cost" | "travel_cost", requested: number, description: string) => {
    await client.query(
      `WITH available AS (
         SELECT budget_cents FROM public.clubs WHERE id=$1 FOR UPDATE
       ), inserted AS (
         INSERT INTO public.club_finance_ledger
           (club_id,season_id,match_id,round_no,entry_type,amount_cents,description)
         SELECT $1,$2,$3,$4,$5,LEAST(available.budget_cents,$6),$7
         FROM available WHERE available.budget_cents>0
         ON CONFLICT (club_id,match_id,entry_type) DO NOTHING
         RETURNING amount_cents
       )
       UPDATE public.clubs c SET budget_cents=GREATEST(0,c.budget_cents-inserted.amount_cents),updated_at=now()
       FROM inserted WHERE c.id=$1`,
      [clubId, match.season_id, match.id, match.round_no, type, requested, description]
    );
  };
  await charge(match.home_club_id, "matchday_cost", homeOperatingCost, "Despesas de organização do jogo em casa");
  await charge(match.away_club_id, "travel_cost", awayTravelCost, "Deslocação para jogo fora");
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
    const [fixtures, table, latestEvents, cupFixtures] = await Promise.all([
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
      client.query(
        `SELECT e.minute, e.event_type AS type, e.description, e.club_id AS "clubId"
         FROM public.match_events e
         WHERE e.match_id = (
           SELECT m.id FROM public.matches m
           WHERE m.season_id = $1 AND m.status = 'played'
             AND (m.home_club_id = $2 OR m.away_club_id = $2)
           ORDER BY m.played_at DESC NULLS LAST LIMIT 1
         )
         ORDER BY e.minute, e.created_at`,
        [seasonId, clubId]
      ),
      client.query(
        `SELECT m.id, m.round_no AS "round", m.status,
                m.home_goals AS "homeGoals", m.away_goals AS "awayGoals",
                h.name AS "homeName", a.name AS "awayName",
                cp.name AS "competitionName"
         FROM public.matches m
         JOIN public.clubs h ON h.id=m.home_club_id
         JOIN public.clubs a ON a.id=m.away_club_id
         JOIN public.seasons cs ON cs.id=m.season_id
         JOIN public.competitions cp ON cp.id=cs.competition_id
         WHERE cp.country=$2 AND cp.competition_type='cup'
           AND cs.id=(
             SELECT s.id FROM public.seasons s
             WHERE s.competition_id=cp.id
             ORDER BY s.start_date DESC NULLS LAST,s.created_at DESC LIMIT 1
           )
           AND (m.home_club_id=$1 OR m.away_club_id=$1)
         ORDER BY m.round_no,m.created_at`,
        [clubId, club.country]
      ),
    ]);
    await client.query("COMMIT");
    return NextResponse.json({ status: "ok", club, fixtures: fixtures.rows, cupFixtures: cupFixtures.rows, standings: table.rows, latestMatchEvents: latestEvents.rows });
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
      const completed = await finishLeagueSeason(client, { id:clubId, country:(await client.query("SELECT country,country_code,division FROM public.clubs WHERE id=$1",[clubId])).rows[0].country,
        country_code:(await client.query("SELECT country_code FROM public.clubs WHERE id=$1",[clubId])).rows[0].country_code,
        division:(await client.query("SELECT division FROM public.clubs WHERE id=$1",[clubId])).rows[0].division }, seasonId);
      await client.query("COMMIT");
      return NextResponse.json({
        status: "complete",
        message: "Época concluída. Foram aplicadas as promoções e despromoções.",
        movements: completed
      });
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
    let userMatch: { id: string; round: number; homeName: string; awayName: string; homeGoals: number; awayGoals: number; events: Array<{ minute:number; type:string; description:string; clubId:string }> } | null = null;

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
      const previouslySuspended = await client.query(
        `SELECT id FROM public.players WHERE club_id = ANY($1::uuid[]) AND suspension_matches > 0`,
        [[match.home_club_id, match.away_club_id]]
      );
      const timeline = await simulateMatchTimeline(client, match, homeGoals, awayGoals);
      await client.query(
        `UPDATE public.matches
         SET home_goals = $2, away_goals = $3, status = 'played', played_at = now()
         WHERE id = $1`,
        [match.id, homeGoals, awayGoals]
      );
      if (previouslySuspended.rowCount) {
        await client.query(
          `UPDATE public.players SET suspension_matches = GREATEST(0, suspension_matches - 1), updated_at = now()
           WHERE id = ANY($1::uuid[])`,
          [previouslySuspended.rows.map((player) => player.id)]
        );
      }
      await updateStanding(match.home_club_id, homeGoals, awayGoals);
      await updateStanding(match.away_club_id, awayGoals, homeGoals);
      await recordMatchFinances(client, match);
      await processLoanRepayment(client, match.home_club_id, seasonId, match.round_no);
      await processLoanRepayment(client, match.away_club_id, seasonId, match.round_no);

      if (match.id === selectedMatch.id) {
        userMatch = {
          id: match.id, round: match.round_no,
          homeName: match.home_name, awayName: match.away_name,
          homeGoals, awayGoals, events: timeline,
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
