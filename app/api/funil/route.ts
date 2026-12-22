import { createHash, timingSafeEqual } from 'node:crypto';
import { prisma } from '@/lib/prisma';
import { InputError } from '@/mediation/validation';
import { funnelAvailability, funnelCandidatura, funnelMarcacao, funnelChamada, funnelEvento } from '@/mediation/funnel';

// Ligação servidor-a-servidor com o funil de angariação (Next.js).
// O funil envia o segredo FUNIL_SECRET no cabeçalho Authorization: Bearer …
//   GET  ?desde=AAAA-MM-DD          → horas livres das próximas 4 semanas
//   POST { action: 'candidatura' }  → cria a angariação com todas as respostas
//   POST { action: 'marcacao' }     → marca a avaliação na agenda
export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

const reply = (body: any, status = 200) => Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
const hash = (v: string) => createHash('sha256').update(v).digest();

function authorized(req: Request) {
  const secret = process.env.FUNIL_SECRET;
  if (!secret || secret.length < 24) return null; // fechado até ser configurado na Vercel
  const given = (req.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  return timingSafeEqual(hash(given), hash(secret));
}

function failure(e: any) {
  if (e instanceof InputError) return reply({ error: e.message }, e.status);
  if (e?.code === 'P2002') return reply({ error: 'Essa hora acabou de ser ocupada.' }, 409);
  if (e?.code === 'P2021' || e?.code === 'P2022') return reply({ error: 'A atualização da base de dados ainda não está instalada.' }, 503);
  return reply({ error: 'Não foi possível concluir. Tente novamente.' }, 503);
}

function gate(req: Request) {
  const ok = authorized(req);
  if (ok === null) return reply({ error: 'Ligação ao funil por configurar.' }, 503);
  if (!ok) return reply({ error: 'Não autorizado.' }, 401);
  return null;
}

export async function GET(req: Request) {
  const blocked = gate(req);
  if (blocked) return blocked;
  try { return reply(await funnelAvailability(prisma, new URL(req.url).searchParams.get('desde') || '')); }
  catch (e) { return failure(e); }
}

export async function POST(req: Request) {
  const blocked = gate(req);
  if (blocked) return blocked;
  try {
    const text = await req.text();
    if (text.length > 20000) throw new InputError('Pedido demasiado grande.', 413);
    const body = JSON.parse(text);
    if (body?.action === 'evento') return reply(await funnelEvento(prisma, body));
    if (body?.action === 'candidatura') return reply(await funnelCandidatura(prisma, body.lead, body.respostas, body.contexto));
    if (body?.action === 'chamada') return reply(await funnelChamada(prisma, body));
    if (body?.action === 'marcacao') return reply(await funnelMarcacao(prisma, body));
    throw new InputError('Ação inválida.');
  } catch (e) { return failure(e); }
}
