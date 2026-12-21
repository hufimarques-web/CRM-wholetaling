import type { Booking } from './types';

export function followUp(owner: any, bookings: Booking[]) {
  const history = bookings.filter(b => b.ownerId === owner.id);
  const current = history.filter(b => b.status === 'Marcada' || b.status === 'Confirmada');
  const booking = current[0] || history.filter(b => b.status !== 'Cancelada').at(-1) || history.at(-1);
  const flow = owner.funnel;
  const done = !!(flow?.contactadoEm || owner.callValidatedAt);
  const archived = owner.stage === 'Base de informação' || owner.stage === 'Contrato assinado';
  const callback = !!flow?.chamadaEm && !booking && !done && !archived;
  const state = archived ? owner.stage : booking ? booking.status : callback ? 'Chamada pedida'
    : done ? 'Contactado' : 'Sem marcação';
  return { booking, callback, done, state };
}

export function funnelSummary(o: any) {
  const d = o.funnel?.dados;
  return [o.propertyType, d?.tipologia || d?.terrenoTipo, d?.terrenoArea].filter(Boolean).join(' · ');
}

export function sameFilter(filter: string, owner: any, bookings: Booking[]) {
  if (filter === 'Todas as origens') return true;
  if (filter === 'Funil Qamar') return originId(owner) === 'qamar';
  const { state } = followUp(owner, bookings);
  if (filter === 'Com avaliação') return state === 'Marcada' || state === 'Confirmada';
  return filter === state;
}

export function originId(o: any) {
  if (o.campaignId) return 'campaign:' + o.campaignId;
  if (!o.funnel?.origem) return 'manual';
  if (o.funnel.pagina === '/angariar' || (!o.funnel.pagina && o.funnel.origem === 'Funil de angariação')) return 'qamar';
  return 'funnel:' + (o.funnel.pagina || o.funnel.origem);
}

export function originLabel(o: any, campaigns: any[]) {
  const id = originId(o);
  if (id === 'qamar') return 'Funil Qamar';
  if (id === 'manual') return 'Angariação direta';
  return campaigns.find(c => c.id === o.campaignId)?.name || o.funnel?.origem || 'Campanha de angariação';
}

export function indexBookings(bookings: Booking[]) {
  const result = new Map<string, Booking[]>();
  for (const b of bookings) {
    if (!b.ownerId) continue;
    if (!result.has(b.ownerId)) result.set(b.ownerId, []);
    result.get(b.ownerId)!.push(b);
  }
  return result;
}

export function ownerPriority(o: any, bookings: Booking[]) {
  const { state, callback, booking } = followUp(o, bookings);
  if (callback) return 0;
  if (state === 'Reagendar') return 1;
  if (state === 'Sem marcação') return 2;
  if (state === 'Cancelada') return 3;
  if (booking && ['Marcada', 'Confirmada'].includes(state)) return 4;
  if (state === 'Contactado') return 5;
  return 6;
}

export function ownerMetrics(rows: any[], byOwner: Map<string, Booking[]>) {
  const summary = { total: rows.length, calls: 0, unbooked: 0, booked: 0, done: 0, agreements: 0, reschedule: 0 };
  for (const o of rows) {
    const { state } = followUp(o, byOwner.get(o.id) || []);
    if (state === 'Chamada pedida') summary.calls++;
    if (state === 'Sem marcação') summary.unbooked++;
    if (state === 'Marcada' || state === 'Confirmada') summary.booked++;
    if (state === 'Realizada') summary.done++;
    if (state === 'Reagendar') summary.reschedule++;
    if (state === 'Contrato assinado') summary.agreements++;
  }
  return summary;
}
