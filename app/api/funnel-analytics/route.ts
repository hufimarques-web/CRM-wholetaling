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
  // O funil atual tem 11 passos (casa; o terreno tem menos). As visitas antigas ficaram
  // gravadas com mais passos (12/13) e os números por passo já não significam o mesmo
  // (o passo 5 antigo era "licença"; agora é o contacto). Cada evento guarda a extensão
  // do funil que viu no campo "total", por isso o quadro de abandono conta só os eventos
  // do funil atual: total de passos <= 11. Atualizar se o funil passar a ter mais passos.
  const FUNIL_PASSOS = 11;
  try {
    const porEvento = await prisma.$queryRawUnsafe<{ event: string; sessions: bigint }[]>(
      `SELECT "event", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "createdAt" >= $1 AND "sessionId" <> '' GROUP BY "event"`, desde);
    const passos = await prisma.$queryRawUnsafe<{ step: number; sessions: bigint }[]>(
      `SELECT "step", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "event" = 'CandidaturaPasso' AND "createdAt" >= $1 AND "sessionId" <> '' AND "step" IS NOT NULL
         AND "total" IS NOT NULL AND "total" <= $2
       GROUP BY "step" ORDER BY "step"`, desde, FUNIL_PASSOS);
    const video = await prisma.$queryRawUnsafe<{ percent: number; sessions: bigint }[]>(
      `SELECT "percent", COUNT(DISTINCT "sessionId") AS sessions FROM "FunnelEvent"
       WHERE "event" = 'VideoProgresso' AND "createdAt" >= $1 AND "sessionId" <> '' AND "percent" IS NOT NULL
       GROUP BY "percent" ORDER BY "percent"`, desde);

    // Candidaturas inacabadas: quem respondeu algo mas não submeteu (sem evento Lead).
    // Fica a última resposta mais completa de cada sessão.
    const inacabadasRaw = await prisma.$queryRawUnsafe<{ sessionId: string; step: number | null; dados: any; createdAt: Date }[]>(
      `SELECT DISTINCT ON ("sessionId") "sessionId", "step", "dados", "createdAt"
       FROM "FunnelEvent"
       WHERE "event" = 'CandidaturaPasso' AND "createdAt" >= $1 AND "sessionId" <> ''
         AND jsonb_array_length(COALESCE("dados", '[]'::jsonb)) > 0
         AND "sessionId" NOT IN (
           SELECT "sessionId" FROM "FunnelEvent"
           WHERE "event" IN ('Lead', 'InacabadaArquivada') AND "sessionId" <> ''
         )
       ORDER BY "sessionId", "createdAt" DESC
       LIMIT 300`, desde);

    const parseDados = (d: any): { pergunta: string; resposta: string }[] => {
      const arr = typeof d === 'string' ? (() => { try { return JSON.parse(d); } catch { return []; } })() : d;
      return Array.isArray(arr)
        ? arr.filter((r: any) => r && typeof r.pergunta === 'string' && typeof r.resposta === 'string')
             .map((r: any) => ({ pergunta: r.pergunta, resposta: r.resposta }))
        : [];
    };
    // Extrai o contacto (já é pedido cedo na candidatura) para ligar/WhatsApp direto.
    const acha = (list: { pergunta: string; resposta: string }[], re: RegExp) => list.find(r => re.test(r.pergunta))?.resposta || '';
    const tel9 = (s: string) => { let d = String(s || '').replace(/\D/g, ''); if (d.length > 9) d = d.slice(-9); return /^[29]\d{8}$/.test(d) ? d : ''; };
    const inacabadas = inacabadasRaw
      .map(r => {
        const respostas = parseDados(r.dados);
        return {
          id: r.sessionId,
          step: r.step ?? null,
          at: new Date(r.createdAt).toISOString(),
          nome: acha(respostas, /nome/i).trim(),
          tel: tel9(acha(respostas, /telem[oó]vel|telefone|contacto/i)),
          respostas,
        };
      })
      .filter(r => r.respostas.length > 0)
      .sort((a, b) => b.at.localeCompare(a.at));

    const eventos: Record<string, number> = {};
    for (const r of porEvento) eventos[r.event] = n(r.sessions);
    return reply({
      dias,
      eventos,
      passos: passos.map(r => ({ step: n(r.step), sessions: n(r.sessions) })),
      video: video.map(r => ({ percent: n(r.percent), sessions: n(r.sessions) })),
      inacabadas,
    });
  } catch (error: any) {
    if (error?.code === 'P2021' || error?.code === 'P2022' || error?.code === '42P01') return reply({ error: 'A tabela de medição ainda não está instalada.' }, 503);
    return reply({ error: 'Não foi possível carregar a medição.' }, 503);
  }
}

// Arquivar uma resposta inacabada: marca a sessão para deixar de aparecer na lista.
// Não apaga os eventos (os totais do funil ficam intactos); só a esconde.
export async function DELETE(req: NextRequest) {
  if (!await readSession(req.cookies.get(SESSION_COOKIE)?.value)) return reply({ error: 'Inicie sessão.' }, 401);
  let body: any = {};
  try { body = await req.json(); } catch {}
  const sessionId = String(body?.sessionId || '').slice(0, 60);
  if (!sessionId) return reply({ error: 'Falta o identificador.' }, 400);
  try {
    await prisma.funnelEvent.create({ data: { sessionId, funil: 'angariar', event: 'InacabadaArquivada' } });
    return reply({ ok: true });
  } catch {
    return reply({ error: 'Não foi possível arquivar.' }, 503);
  }
}
