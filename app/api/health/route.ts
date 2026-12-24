import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await db.query(
      `SELECT
         current_database() AS database,
         (SELECT COUNT(*)::int FROM public.clubs) AS clubs,
         (SELECT COUNT(*)::int FROM public.players) AS players,
         (SELECT COUNT(*)::int FROM public.competitions) AS competitions`
    );

    return NextResponse.json({
      status: "ok",
      service: "Mister 26 API",
      database: result.rows[0],
    });
  } catch (error) {
    console.error("Database health check failed:", error);
    return NextResponse.json(
      { status: "error", message: "Não foi possível consultar a base de dados." },
      { status: 503 }
    );
  }
}
