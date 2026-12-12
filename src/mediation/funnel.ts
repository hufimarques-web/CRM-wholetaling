import { saveOwner } from './owners';
import { normalizePhone, PROPERTY_TYPES } from './domain.mjs';
import { resolveQuestions } from './questions';
import { InputError, str } from './validation';
import { ate, disponibilidade, horario, isoDia, isoHora } from './agenda';

// Regras da ligação ao funil de angariação. A rota app/api/funil só trata da autenticação.

export async function funnelAvailability(db: any, desde: string, now = Date.now()) {
  const diff = (Date.parse(desde) - now) / 864e5;
  if (!isoDia.test(desde) || diff < -2 || diff > 60) throw new InputError('Data inválida.');
  const ocupadas = await db.ownerBooking.findMany({
    where: { date: { gte: desde, lte: ate(desde) }, status: { not: 'Cancelada' } }, select: { date: true, time: true },
  });
  return { ok: true, dias: disponibilidade(desde, ocupadas) };
}

export async function funnelCandidatura(db: any, lead: any, respostas: any) {
  if (!lead || typeof lead !== 'object') throw new InputError('Candidatura inválida.');
  const phone = normalizePhone(str(lead.tel, 30, true));
  if (!phone) throw new InputError('Telemóvel inválido.');
  const propertyType = str(lead.tipo, 40, true);
  if (!PROPERTY_TYPES.includes(propertyType)) throw new InputError('Tipo de imóvel inválido.');

  // Repetição do mesmo envio (ou duplo clique): devolve a angariação já criada.
  const since = new Date(Date.now() - 86400000);
  const existing = await db.ownerLead.findFirst({ where: { phone, createdAt: { gte: since } }, select: { id: true } });
  if (existing) return { accepted: true, ref: existing.id, repeated: true };
  if (await db.ownerLead.count({ where: { createdAt: { gte: new Date(Date.now() - 3600000) } } }) >= 100) throw new InputError('Tente novamente mais tarde.', 429);

  // Respostas do funil → perguntas de triagem do CRM (só as que existem no conjunto ativo).
  const { questionSnapshot } = await resolveQuestions(db, 'Angariação');
  // O funil só deixa submeter quem passa nas regras (é dono, está na região,
  // já decidiu vender e quer a Qamar), por isso uma candidatura recebida satisfaz
  // as perguntas de triagem.
  const known: Record<string, boolean> = {
    contact: true,
    authority: typeof lead.dono === 'string' && lead.dono !== 'Não',
    area: !!lead.concelho,
    mediation: true,
  };
  const answers: Record<string, boolean> = {};
  for (const q of questionSnapshot.questions) if (q.key in known) answers[q.key] = known[q.key];

  const list = Array.isArray(respostas)
    ? respostas.slice(0, 40).map((r: any) => ({ pergunta: str(r?.pergunta, 200), resposta: str(r?.resposta, 400) })).filter((r: any) => r.pergunta)
    : [];
  const zone = [str(lead.freguesia, 100), str(lead.concelho, 60, true)].filter(Boolean).join(', ');
  const saved: any = await saveOwner(db, {
    name: str(lead.nome, 120, true), phone, email: str(lead.email, 254), zone, propertyType,
    askingPrice: Number(String(lead.valor || '0').replace(/\D/g, '')) || 0,
    answers, notes: 'Candidatura recebida pelo funil de angariação. Respostas completas na ficha.',
    // Ao submeter o funil, a pessoa pede à Qamar que a contacte sobre a venda.
    marketingConsent: true, attribution: { utm_source: 'funil-angariacao' },
  }, 'Funil de angariação', false);
  await db.ownerLead.update({ where: { id: saved.id }, data: { funnel: { origem: 'Funil de angariação', recebidoEm: new Date().toISOString(), respostas: list } } });
  return { accepted: true, ref: saved.id };
}

export async function funnelMarcacao(db: any, body: any, now = Date.now()) {
  const ref = str(body?.ref, 120, true), data = str(body?.data, 10, true), hora = str(body?.hora, 5, true);
  if (!isoDia.test(data) || !isoHora.test(hora) || !horario(data).includes(hora)) throw new InputError('Hora fora do horário da equipa.');
  if ((Date.parse(data) - now) / 864e5 < -1) throw new InputError('Essa data já passou.');
  const owner = await db.ownerLead.findUnique({ where: { id: ref } });
  if (!owner) throw new InputError('Candidatura não encontrada.', 404);
  const booking = await db.$transaction(async (tx: any) => {
    const taken = await tx.ownerBooking.findFirst({ where: { date: data, time: hora, status: { not: 'Cancelada' } }, select: { id: true } });
    if (taken) throw new InputError('Essa hora acabou de ser ocupada.', 409);
    const created = await tx.ownerBooking.create({ data: { ownerId: owner.id, name: owner.name, phone: owner.phone, zone: owner.zone, date: data, time: hora, source: 'Funil', assignedTo: owner.assignedTo } });
    await tx.mediationAudit.create({ data: { entityId: owner.id, actor: 'Funil de angariação', action: `Avaliação marcada: ${data} às ${hora}` } });
    return created;
  }, { isolationLevel: 'Serializable' });
  return { accepted: true, id: booking.id };
}
