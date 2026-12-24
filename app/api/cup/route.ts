import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { PoolClient } from "pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const countries: Record<string,string> = { PT:"Portugal", ES:"Espanha", IT:"Itália", EN:"Inglaterra", DE:"Alemanha" };
const cupNames: Record<string,string> = { PT:"Taça de Portugal", ES:"Taça de Espanha", IT:"Taça de Itália", EN:"Taça de Inglaterra", DE:"Taça da Alemanha" };
function randomInt(min:number,max:number){ return Math.floor(Math.random()*(max-min+1))+min; }
function poisson(lambda:number){ const limit=Math.exp(-lambda);let product=1,goals=0;do{goals++;product*=Math.random();}while(product>limit&&goals<8);return goals-1; }
function shuffled<T>(items:T[]){return [...items].sort(()=>Math.random()-0.5);}

async function prepareCup(client:PoolClient, code:string){
  const country=countries[code];
  if(!country) throw new Error("País inválido.");
  let comp=await client.query("SELECT id FROM public.competitions WHERE country=$1 AND competition_type='cup' LIMIT 1",[country]);
  let competitionId:string;
  if(!comp.rowCount){
    const inserted=await client.query("INSERT INTO public.competitions(name,country,competition_type,tier) VALUES($1,$2,'cup',NULL) RETURNING id",[cupNames[code],country]);
    competitionId=inserted.rows[0].id;
  } else competitionId=comp.rows[0].id;
  const previous=await client.query("SELECT name FROM public.seasons WHERE competition_id=$1 ORDER BY start_date DESC NULLS LAST,created_at DESC LIMIT 1",[competitionId]);
  const leagueSeason=await client.query(
    `SELECT s.name FROM public.seasons s JOIN public.competitions c ON c.id=s.competition_id
     WHERE c.country=$1 AND c.competition_type='league'
     ORDER BY s.start_date DESC NULLS LAST,s.created_at DESC LIMIT 1`,[country]);
  let year=1998;
  const parsedCup=previous.rowCount?Number(String(previous.rows[0].name).slice(0,4)):NaN;
  const parsedLeague=leagueSeason.rowCount?Number(String(leagueSeason.rows[0].name).slice(0,4)):NaN;
  if(Number.isFinite(parsedCup))year=parsedCup;
  if(Number.isFinite(parsedLeague))year=Math.max(year,parsedLeague);
  const seasonName=`${year}/${String((year+1)%100).padStart(2,"0")}`;
  const season=await client.query(
    `INSERT INTO public.seasons(competition_id,name,start_date,end_date,status)
     VALUES($1,$2,make_date($3,8,1),make_date($3+1,5,31),'active')
     ON CONFLICT(competition_id,name) DO UPDATE SET status=CASE WHEN seasons.status='completed' THEN seasons.status ELSE 'active' END
     RETURNING id,status`,[competitionId,seasonName,year]);
  const seasonId=season.rows[0].id as string;
  const count=await client.query("SELECT count(*)::int AS total FROM public.matches WHERE season_id=$1",[seasonId]);
  if(count.rows[0].total===0){
    const clubs=await client.query("SELECT id FROM public.clubs WHERE country_code=$1 ORDER BY name",[code]);
    if(clubs.rowCount!==32) throw new Error("A taça exige 32 clubes nacionais (8 por divisão).");
    const draw=shuffled(clubs.rows);
    for(let i=0;i<32;i+=2){
      await client.query("INSERT INTO public.matches(season_id,round_no,home_club_id,away_club_id,status) VALUES($1,1,$2,$3,'scheduled')",[seasonId,draw[i].id,draw[i+1].id]);
    }
  }
  await createNextRound(client,seasonId);
  return {country,competitionId,seasonId,seasonName};
}

async function createNextRound(client:PoolClient,seasonId:string){
  const last=await client.query("SELECT COALESCE(MAX(round_no),0)::int AS round FROM public.matches WHERE season_id=$1",[seasonId]);
  const round=Number(last.rows[0].round);
  if(round===0)return;
  const status=await client.query("SELECT count(*) FILTER(WHERE status='scheduled')::int AS pending,count(*)::int AS total FROM public.matches WHERE season_id=$1 AND round_no=$2",[seasonId,round]);
  if(status.rows[0].pending>0)return;
  if(round>=5){
    await client.query("UPDATE public.seasons SET status='completed',updated_at=now() WHERE id=$1",[seasonId]);
    return;
  }
  const winners=await client.query(
    `SELECT winner_club_id AS id FROM public.matches WHERE season_id=$1 AND round_no=$2 AND winner_club_id IS NOT NULL ORDER BY id`,
    [seasonId,round]);
  if(winners.rowCount!==status.rows[0].total || winners.rowCount!==32/Math.pow(2,round))return;
  const draw=shuffled(winners.rows);
  for(let i=0;i<draw.length;i+=2){
    await client.query("INSERT INTO public.matches(season_id,round_no,home_club_id,away_club_id,status) VALUES($1,$2,$3,$4,'scheduled')",[seasonId,round+1,draw[i].id,draw[i+1].id]);
  }
}

async function getCup(client:PoolClient,code:string){
  const setup=await prepareCup(client,code);
  const rows=await client.query(
    `SELECT m.id,m.round_no AS round,m.status,m.home_goals AS "homeGoals",m.away_goals AS "awayGoals",
      h.name AS "homeName",a.name AS "awayName",m.winner_club_id AS "winnerClubId",
      w.name AS "winnerName"
     FROM public.matches m JOIN public.clubs h ON h.id=m.home_club_id JOIN public.clubs a ON a.id=m.away_club_id
     LEFT JOIN public.clubs w ON w.id=m.winner_club_id
     WHERE m.season_id=$1 ORDER BY m.round_no,m.created_at,m.id`,[setup.seasonId]);
  const winner=rows.rows.find((m)=>m.round===5&&m.status==="played");
  return {...setup,matches:rows.rows,winner:winner?.winnerName??null};
}

export async function GET(request:NextRequest){
  const code=request.nextUrl.searchParams.get("countryCode")??"PT";
  const client=await db.connect();
  try{await client.query("BEGIN");const data=await getCup(client,code);await client.query("COMMIT");return NextResponse.json({status:"ok",...data});}
  catch(error){await client.query("ROLLBACK");return NextResponse.json({message:error instanceof Error?error.message:"Erro ao carregar taça."},{status:500});}
  finally{client.release();}
}

export async function POST(request:NextRequest){
  const body=await request.json().catch(()=>null);
  const code=body?.countryCode;
  const client=await db.connect();
  try{
    await client.query("BEGIN");
    const cup=await getCup(client,code);
    const scheduled=await client.query(
      `SELECT m.*,h.name AS "homeName",a.name AS "awayName"
       FROM public.matches m JOIN public.clubs h ON h.id=m.home_club_id JOIN public.clubs a ON a.id=m.away_club_id
       WHERE m.season_id=$1 AND m.status='scheduled'
         AND m.round_no=(SELECT MIN(round_no) FROM public.matches WHERE season_id=$1 AND status='scheduled')
       ORDER BY m.id FOR UPDATE OF m`,[cup.seasonId]);
    if(!scheduled.rowCount){
      await createNextRound(client,cup.seasonId);
      const refreshed=await getCup(client,code);
      await client.query("COMMIT");return NextResponse.json({status:"complete",...refreshed,message:refreshed.winner?`Vencedor: ${refreshed.winner}`:"A taça já foi concluída."});
    }
    const results=[];
    for(const match of scheduled.rows){
      const ratings=await client.query(
        `SELECT
          (SELECT COALESCE(AVG(overall),50)::float FROM public.players WHERE club_id=$1) AS home,
          (SELECT COALESCE(AVG(overall),50)::float FROM public.players WHERE club_id=$2) AS away`,
        [match.home_club_id,match.away_club_id]);
      const homeRating=ratings.rows[0].home,awayRating=ratings.rows[0].away;
      let homeGoals=poisson(Math.max(.25,1.35+(homeRating-awayRating)*.025));
      let awayGoals=poisson(Math.max(.2,1.15+(awayRating-homeRating)*.025));
      let winnerId:string;
      if(homeGoals===awayGoals){if(Math.random()<.5){homeGoals++;winnerId=match.home_club_id;}else{awayGoals++;winnerId=match.away_club_id;}}
      else winnerId=homeGoals>awayGoals?match.home_club_id:match.away_club_id;
      await client.query("UPDATE public.matches SET home_goals=$2,away_goals=$3,winner_club_id=$4,status='played',played_at=now() WHERE id=$1",[match.id,homeGoals,awayGoals,winnerId]);
      results.push({round:match.round_no,homeName:match.homeName,awayName:match.awayName,homeGoals,awayGoals,winnerId});
    }
    await createNextRound(client,cup.seasonId);
    const refreshed=await getCup(client,code);
    await client.query("COMMIT");
    return NextResponse.json({status:"ok",results,...refreshed});
  }catch(error){await client.query("ROLLBACK");return NextResponse.json({message:error instanceof Error?error.message:"Erro ao simular taça."},{status:500});}
  finally{client.release();}
}
