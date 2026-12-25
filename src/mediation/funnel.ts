import { ownerTransaction, saveOwnerInTransaction } from './owners';
import { normalizePhone } from './domain.mjs';
import { resolveQuestions } from './questions';
import { InputError, str } from './validation';
import { ate, disponibilidade, horario, isoDia, isoHora, DIAS_A_MOSTRAR } from './agenda';

const actor = 'Funil de angariação';
const day = 86400000;
export const lisbonDate = (now: number) => new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit', day: '2-digit',
}).format(now);

function validDate(date: string) {
  return isoDia.test(date) && Number.isFinite(Date.parse(date)) && new Date(date).toISOString().slice(0, 10) === date;
}

export async function funnelAvailability(db: any, desde: string, now = Date.now()) {
  const diff = (Date.parse(desde) - now) / day;
  if (!validDate(desde) || diff < -2 || diff > 60) throw new InputError('Data inválida.');
  const ocupadas = await db.ownerBooking.findMany({
    where: { date: { gte: desde, lte: ate(desde) }, status: { not: 'Cancelada' } }, select: { date: true, time: true },
  });
  return { ok: true, dias: disponibilidade(desde, ocupadas) };
}

function fields(lead: any, keys: string[]) {
  const result: Record<string, string> = {};
  for (const key of keys) {
    const value = str(lead?.[key], 200);
    if (value) result[key] = value;
  }
  return result;
}

export async function funnelCandidatura(db: any, lead: any, respostas: any, contexto?: any) {
  if (!lead || typeof lead !== 'object') throw new InputError('Candidatura inválida.');
  // O funil deixou de pedir o telemóvel: a pessoa segue para o WhatsApp e o número
  // chega pela conversa. A candidatura entra no CRM sem telemóvel, para ser completada depois.
  const phone = normalizePhone(str(lead.tel, 30));
  const propertyType = str(lead.tipo, 40, true);
  if (!['Apartamento', 'Moradia', 'Terreno'].includes(propertyType)) throw new InputError('Tipo de imóvel inválido.');
  const name = str(lead.nome, 160, true);
  const county = str(lead.concelho, 60, true);
  const zone = [str(lead.freguesia, 160), county].filter(Boolean).join(', ');
  const askingPrice = Number(String(lead.valor || '0').replace(/\D/g, ''));
  if (!Number.isSafeInteger(askingPrice) || askingPrice < (propertyType === 'Terreno' ? 5000 : 30000)) throw new InputError('Valor líquido inválido.');
  const dados = fields(lead, [
    'concelho', 'freguesia', 'credito', 'motivo', 'prazo', 'avenda', 'hora',
    ...(propertyType === 'Terreno' ? ['terrenoTipo', 'terrenoArea', 'terrenoViab'] : ['tipologia', 'licenca', 'estado', 'ocupacao']),
  ]);
  const campanha = fields(contexto, ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']);
  const list = Array.isArray(respostas)
    ? respostas.slice(0, 40).map((r: any) => ({ pergunta: str(r?.pergunta, 200), resposta: str(r?.resposta, 400) })).filter((r: any) => r.pergunta)
    : [];
  return ownerTransaction(db, async tx => {
    // O telefone também pode pertencer a quem candidata um segundo imóvel.
    const recent = await tx.ownerLead.findMany({
      where: { phone, name, propertyType, zone, askingPrice, createdAt: { gte: new Date(Date.now() - day) } },
      select: { id: true, funnel: true, stage: true },
    });
    const repeated = recent.find((o: any) => !['Base de informação','Lixo'].includes(o.stage) && o.funnel?.origem === actor &&
      o.funnel.dados && Object.keys(dados).length === Object.keys(o.funnel.dados).length &&
      Object.entries(dados).every(([key, value]) => o.funnel.dados[key] === value));
    if (repeated) return { accepted: true, ref: repeated.id, repeated: true };
    if (await tx.ownerLead.count({ where: { createdAt: { gte: new Date(Date.now() - 3600000) } } }) >= 100) throw new InputError('Tente novamente mais tarde.', 429);

    const { questionSnapshot, questionVersionId } = await resolveQuestions(tx, 'Angariação');
    // O formulário atual não pergunta se a pessoa pode representar o proprietário.
    const known: Record<string, boolean | null> = {
      contact: true, area: true, mediation: true,
      authority: lead.dono === 'Não' ? false : typeof lead.dono === 'string' && lead.dono.startsWith('Sim') ? true : null,
    };
    const answers: Record<string, boolean | null> = {};
    for (const q of questionSnapshot.questions) {
      if (Object.prototype.hasOwnProperty.call(known, q.key)) answers[q.key] = known[q.key];
    }
    const saved = await saveOwnerInTransaction(tx, {
      name, phone, email: str(lead.email, 254), zone, propertyType, askingPrice, answers, questionVersionId,
      notes: 'Candidatura recebida em clientes.qamar.pt/angariar. Falta o telemóvel — chega pela conversa de WhatsApp.',
      marketingConsent: false,
    }, actor, false, {
      origem: actor, pagina: '/angariar', recebidoEm: new Date().toISOString(),
      contactoSolicitado: true, dados, campanha, respostas: list,
      ...(contexto?.videoDesbloqueado === true ? { videoDesbloqueado: true } : {}),
    }, true);
    return { accepted: true, ref: saved.id };
  });
}

async function fromFunnel(tx: any, ref: string) {
  const owner = await tx.ownerLead.findUnique({ where: { id: ref } });
  if (!owner || owner.funnel?.origem !== actor || ['Base de informação','Lixo'].includes(owner.stage)) throw new InputError('Candidatura não encontrada.', 404);
  return owner;
}

const active = (tx: any, ownerId: string) => tx.ownerBooking.findFirst({
  where: { ownerId, status: { in: ['Marcada', 'Confirmada'] } },
});

export async function funnelChamada(db: any, body: any) {
  const ref = str(body?.ref, 120, true);
  return ownerTransaction(db, async tx => {
    const owner = await fromFunnel(tx, ref);
    if (await active(tx, ref)) throw new InputError('Já existe uma avaliação marcada.', 409);
    if (owner.funnel.chamadaEm) return { accepted: true, repeated: true };
    await tx.ownerLead.update({ where: { id: ref }, data: {
      funnel: { ...owner.funnel, chamadaEm: new Date().toISOString() },
    } });
    await tx.mediationAudit.create({ data: { entityId: ref, actor, action: 'O proprietário pediu uma chamada.' } });
    return { accepted: true };
  });
}

export async function funnelMarcacao(db: any, body: any, now = Date.now()) {
  const ref = str(body?.ref, 120, true), data = str(body?.data, 10, true), hora = str(body?.hora, 5, true);
  if (!validDate(data) || !isoHora.test(hora) || !horario(data).includes(hora)) throw new InputError('Hora fora do horário da equipa.');
  const ahead = (Date.parse(data) - Date.parse(lisbonDate(now))) / day;
  if (ahead < 1 || ahead > DIAS_A_MOSTRAR) throw new InputError('Escolha uma data nas próximas quatro semanas.');
  return ownerTransaction(db, async tx => {
    const owner = await fromFunnel(tx, ref);
    const previous = await active(tx, ref);
    if (previous) {
      if (previous.date === data && previous.time === hora) return { accepted: true, id: previous.id, repeated: true };
      throw new InputError('Já existe uma avaliação marcada.', 409);
    }
    const taken = await tx.ownerBooking.findFirst({ where: { date: data, time: hora, status: { not: 'Cancelada' } }, select: { id: true } });
    if (taken) throw new InputError('Essa hora acabou de ser ocupada.', 409);
    const booking = await tx.ownerBooking.create({ data: { ownerId: owner.id, name: owner.name, phone: owner.phone, zone: owner.zone, date: data, time: hora, status: 'Marcada', source: 'Funil', assignedTo: owner.assignedTo } });
    await tx.mediationAudit.create({ data: { entityId: owner.id, actor, action: `Avaliação marcada: ${data} às ${hora}` } });
    return { accepted: true, id: booking.id };
  });
}

// Eventos anónimos de profundidade do funil (página e vídeo). Sem dados pessoais.
const FUNNEL_EVENTS = new Set([
  'PageView', 'VideoPlay', 'VideoDesbloqueou', 'VideoProgresso',
  'AbriuCandidatura', 'CandidaturaPasso', 'Lead', 'AbriuMarcacao', 'Schedule', 'PediuChamada', 'Confirmacao',
]);

export async function funnelEvento(db: any, body: any) {
  const event = str(body?.event, 40, true);
  if (!FUNNEL_EVENTS.has(event)) throw new InputError('Evento inválido.');
  const whole = (v: any, max: number) => {
    const n = Math.round(Number(v));
    return Number.isFinite(n) && n >= 0 && n <= max ? n : null;
  };
  // Respostas já dadas (candidaturas inacabadas): lista pergunta/resposta.
  const dados = Array.isArray(body?.dados)
    ? body.dados.slice(0, 40)
        .map((r: any) => ({ pergunta: str(r?.pergunta, 200), resposta: str(r?.resposta, 400) }))
        .filter((r: any) => r.pergunta && r.resposta)
    : [];
  // Trava simples contra inundação: ignora em silêncio acima de um teto por hora.
  if (await db.funnelEvent.count({ where: { createdAt: { gte: new Date(Date.now() - 3600000) } } }) >= 20000) return { accepted: true };
  await db.funnelEvent.create({ data: {
    sessionId: str(body?.sessionId, 60),
    funil: str(body?.funil, 40) || 'angariar',
    event,
    step: whole(body?.step, 60),
    stepId: str(body?.stepId, 40),
    total: whole(body?.total, 60),
    percent: whole(body?.percent, 100),
    seconds: whole(body?.seconds, 100000),
    utm: fields(body?.utm, ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term']),
    dados,
  } });
  return { accepted: true };
}
