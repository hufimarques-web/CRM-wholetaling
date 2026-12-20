'use client';
import React from 'react';
import { Phone, MessageCircle, CalendarDays } from 'lucide-react';
import type { Booking } from './types';
import { followUp, funnelSummary, sameFilter } from './followup';

const eur = (v: number) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const stamp = (value: string) => new Date(value).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' });
const slot = (b: Booking) => b.date.split('-').reverse().join('/') + ' · ' + b.time;

export function FollowUpFilters({ owners, bookings, selected, change }: {
  owners: any[]; bookings: Booking[]; selected: string; change: (filter: string) => void;
}) {
  return <div className="qa-filters" role="group" aria-label="Acompanhamento do funil Qamar">
    {['Todas as origens', 'Funil Qamar', 'Chamada pedida', 'Sem marcação', 'Com avaliação', 'Reagendar', 'Realizada', 'Cancelada'].map(f =>
      <button key={f} type="button" aria-pressed={selected === f} onClick={() => change(f)}>
        {f}<b>{owners.filter(o => sameFilter(f, o, bookings)).length}</b>
      </button>)}
  </div>;
}

export function FollowUpCell({ o, bookings }: { o: any; bookings: Booking[] }) {
  const { booking, state, callback } = followUp(o, bookings);
  const info = o.funnel?.dados;
  return <>
    <span className={'med-badge ' + (callback || state === 'Reagendar' ? 'amber' : booking ? 'blue' : '')}>{state}</span>
    {booking && <small>{slot(booking)}</small>}
    {info?.hora && !booking && <small>Preferência · {info.hora}</small>}
    {info?.prazo && <small>Venda · {info.prazo}</small>}
    {o.funnel?.recebidoEm && <small>Entrada · {stamp(o.funnel.recebidoEm)}</small>}
  </>;
}

export function ApplicationPanel({ o, bookings, complete }: { o: any; bookings: Booking[]; complete: (done: boolean) => void }) {
  const f = o.funnel;
  const { booking, done, callback, state } = followUp(o, bookings);
  const d = f.dados || {};
  const campaign = f.campanha || {};
  const phone = String(o.phone || '').replace(/\D/g, '');
  return <section className="qa-application" aria-label="Candidatura Qamar">
    <div className="qa-heading">
      <strong>Qamar · Angariação</strong>
      <span>{f.recebidoEm && stamp(f.recebidoEm)}</span>
    </div>
    <h3>{funnelSummary(o)} · {eur(o.askingPrice)} líquidos</h3>
    <p>{[o.zone, d.motivo, d.prazo].filter(Boolean).join(' · ')}</p>
    <div className="qa-next">
      <strong>{callback ? 'Ligar ao proprietário' : booking ? 'Avaliação · ' + state : state}</strong>
      {booking && <span><CalendarDays size={15}/> {slot(booking)}</span>}
      {d.hora && <span>Melhor hora para ligar · {d.hora}</span>}
    </div>
    {f.chamadaEm && <p>Chamada solicitada em {stamp(f.chamadaEm)}</p>}
    {f.contactadoEm && <p>Contacto registado em {stamp(f.contactadoEm)} por {f.contactadoPor === 'Queirós' ? 'André' : f.contactadoPor}</p>}
    <div className="qa-links">
      <a className="secondary" href={`tel:+${phone}`}><Phone size={15}/>Ligar</a>
      <a className="secondary" target="_blank" rel="noreferrer" href={`https://wa.me/${phone}`}><MessageCircle size={15}/>WhatsApp</a>
    </div>
    {!done && <label className="check-line"><input type="checkbox" checked={!!o.completeCallback}
      onChange={e => complete(e.target.checked)}/>Já falei com o proprietário</label>}
    {d.licenca === 'Não sei' && <p>Confirmar a licença de habitação com o proprietário.</p>}
    {d.terrenoViab && <p>Construção · {d.terrenoViab}</p>}
    {booking && ['Marcada','Confirmada'].includes(state) && <p>Confirmar a morada e a hora por WhatsApp. Pedir a caderneta predial e a certidão permanente{o.propertyType === 'Terreno' ? '.' : ', e, se disponíveis, o certificado energético e as plantas.'}</p>}
    {f.contactoSolicitado && <small>Contacto solicitado para a venda. A medição publicitária requer autorização própria.</small>}
    {f.videoDesbloqueado && <small>Vídeo · atingiu os 30 segundos</small>}
    {Object.keys(campaign).length > 0 && <small>Origem · {Object.entries(campaign).map(([k, v]) => k.replace('utm_', '') + ' = ' + v).join(' · ')}</small>}
  </section>;
}
