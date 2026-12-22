import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { readSession, SESSION_COOKIE } from '@/lib/session';

// Medição do funil de angariação: profundidade por sessão (página e vídeo).
// Só leitura, só para a equipa autenticada. Conta sessões distintas por marco.
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const reply = (data: any, status = 200) => NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const n = (v: any) => Number(v) || 0;

export async function GET(req: NextRequest) {
  if (!await readSession(req.cookies.get(SESSION_COOKIE)?.value)) return reply({ error: 'Inicie sessão.' }, 401);
  const pedido = Number(new URL(req.url).searchParams.get('dias'));
  const dias = Number.isFinite(pedido) && pedido >= 1 && pedido <= 365 ? Math.round(pedido) : 30;
  const desde = new Date(Date.now() - dias * 86400000);
  try {
    const porEvento = await prisma.$queryRawUnsafe<{ event: string; sessions: bigint }[]>(
      `SELECT "event", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "createdAt" >= $1 AND "sessionId" <> '' GROUP BY "event"`, desde);
    const passos = await prisma.$queryRawUnsafe<{ step: number; sessions: bigint }[]>(
      `SELECT "step", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "event" = 'CandidaturaPasso' AND "createdAt" >= $1 AND "sessionId" <> '' AND "step" IS NOT NULL
       GROUP BY "step" ORDER BY "step"`, desde);
    const video = await prisma.$queryRawUnsafe<{ percent: number; sessions: bigint }[]>(
      `SELECT "percent", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "event" = 'VideoProgresso' AND "createdAt" >= $1 AND "sessionId" <> '' AND "percent" IS NOT NULL
       GROUP BY "percent" ORDER BY "percent"`, desde);

    const eventos: Record<string, number> = {};
    for (const r of porEvento) eventos[r.event] = n(r.sessions);
    return reply({
      dias,
      eventos,
      passos: passos.map(r => ({ step: n(r.step), sessions: n(r.sessions) })),
      video: video.map(r => ({ percent: n(r.percent), sessions: n(r.sessions) })),
    });
  } catch (error: any) {
    if (error?.code === 'P2021' || error?.code === 'P2022' || error?.code === '42P01') return reply({ error: 'A tabela de medição ainda não está instalada.' }, 503);
    return reply({ error: 'Não foi possível carregar a medição.' }, 503);
  }
}
