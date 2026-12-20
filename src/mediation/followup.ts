import type { Booking } from './types';

export function followUp(owner: any, bookings: Booking[]) {
  const history = bookings.filter(b => b.ownerId === owner.id);
  const booking = history.find(b => b.status === 'Marcada' || b.status === 'Confirmada')
    || history.filter(b => b.status !== 'Cancelada').at(-1)
    || history.at(-1);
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
  if (!owner.funnel?.origem) return false;
  const { state } = followUp(owner, bookings);
  if (filter === 'Funil Qamar') return true;
  if (filter === 'Com avaliação') return state === 'Marcada' || state === 'Confirmada';
  return filter === state;
}
