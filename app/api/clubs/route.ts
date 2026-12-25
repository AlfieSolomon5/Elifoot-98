import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await db.query(
      `SELECT
         c.id,
         c.name,
         c.short_name AS "shortName",
         c.city,
         c.stadium,
         c.country,
         c.country_code AS "countryCode",
         c.division,
         c.budget_cents::text AS "budgetCents",
         st.capacity AS "stadiumCapacity",
         st.ticket_price_cents::text AS "ticketPriceCents",
         st.attendance_average AS "attendanceAverage",
         COALESCE(
           json_agg(
             json_build_object(
               'id', p.id,
               'name', p.full_name,
               'position', p.position,
               'shirtNumber', p.shirt_number,
               'rating', p.overall,
               'wageCents', p.wage_cents::text,
               'contractUntil', p.contract_until,
               'age', EXTRACT(YEAR FROM AGE(DATE '1998-07-01', p.birth_date))::int,
               'injuryUntil', p.injury_until,
               'suspensionMatches', p.suspension_matches,
               'yellowCards', p.yellow_cards_season,
               'redCards', p.red_cards_season
             ) ORDER BY p.shirt_number NULLS LAST, p.full_name
           ) FILTER (WHERE p.id IS NOT NULL),
           '[]'::json
         ) AS players
       FROM public.clubs c
       LEFT JOIN public.players p ON p.club_id = c.id
       LEFT JOIN public.stadiums st ON st.club_id = c.id
       GROUP BY c.id, st.capacity, st.ticket_price_cents, st.attendance_average
       ORDER BY c.name`
    );

    return NextResponse.json({ status: "ok", clubs: result.rows });
  } catch (error) {
    console.error("Clubs API failed:", error);
    return NextResponse.json(
      { status: "error", message: "Não foi possível carregar os clubes." },
      { status: 503 }
    );
  }
}
