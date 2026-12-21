'use client';
import React, { useState } from 'react';
import { Phone, MessageCircle, CalendarDays, Copy, ExternalLink, ArrowRight, PhoneCall, CalendarClock, CalendarCheck, FileCheck, Users } from 'lucide-react';
import type { Booking } from './types';
import { followUp, funnelSummary, sameFilter, originLabel, ownerMetrics } from './followup';

const eur = (v: number) => v.toLocaleString('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const stamp = (value: string) => new Date(value).toLocaleString('pt-PT', { timeZone: 'Europe/Lisbon', dateStyle: 'short', timeStyle: 'short' });
const slot = (b: Booking) => b.date.split('-').reverse().join('/') + ' · ' + b.time;

const funnelUrl = 'https://clientes.qamar.pt/angariar';
export function OwnerLinks() {
  const [copy, setCopy] = useState('');
  async function copyUrl() {
    try { await navigator.clipboard.writeText(funnelUrl); setCopy('Ligação copiada'); }
    catch { setCopy(funnelUrl); }
    window.setTimeout(() => setCopy(''), 3500);
  }
  return <div className="q-owner-links">
    <a className="secondary" target="_blank" rel="noreferrer" href={funnelUrl}>Abrir funil Qamar <ExternalLink size={14}/></a>
    <button className="secondary" type="button" onClick={copyUrl}><Copy size={14}/>Copiar ligação</button>
    <a className="text-button" target="_blank" rel="noreferrer" href="/angariar">Formulário direto <ExternalLink size={13}/></a>
    {copy && <small role="status">{copy}</small>}
  </div>;
}

export function FollowUpFilters({ owners, byOwner, selected, change }: {
  owners: any[]; byOwner: Map<string, Booking[]>; selected: string; change: (filter: string) => void;
}) {
  const stats = ownerMetrics(owners, byOwner);
  const items = [
    { label:'Todas', key:'Todas as origens', value:stats.total, Icon:Users },
    { label:'Ligar', key:'Chamada pedida', value:stats.calls, Icon:PhoneCall },
    { label:'Sem marcação', key:'Sem marcação', value:stats.unbooked, Icon:CalendarClock },
    { label:'Com avaliação', key:'Com avaliação', value:stats.booked, Icon:CalendarCheck },
    { label:'Contratos', key:'Contrato assinado', value:stats.agreements, Icon:FileCheck },
  ];
  return <>
    <div className="q-owner-metrics" role="group" aria-label="Resumo das angariações">
      {items.map(({label,key,value,Icon}) => <button key={key} type="button"
        aria-pressed={selected === key} onClick={() => change(key)}>
        <span><Icon size={16}/>{label}</span><b>{value}</b>
      </button>)}
    </div>
    <div className="qa-filters" role="group" aria-label="Outros estados">
      {['Contactado', 'Reagendar', 'Realizada', 'Cancelada'].map(f =>
        <button key={f} type="button" aria-pressed={selected === f} onClick={() => change(selected === f ? 'Todas as origens' : f)}>
          {f}<b>{owners.filter(o => sameFilter(f, o, byOwner.get(o.id) || [])).length}</b>
        </button>)}
    </div>
  </>;
}

export function OwnerCard({ o, campaigns, bookings, edit, agenda, convert, busy }: {
  o:any; campaigns:any[]; bookings:Booking[]; edit:()=>void; agenda:()=>void; convert:()=>void; busy:boolean;
}) {
  const { state, booking, callback } = followUp(o, bookings);
  const d = o.funnel?.dados;
  const phone = String(o.phone || '').replace(/\D/g, '');
  const active = ['Marcada', 'Confirmada'].includes(state);
  const showBooking = !!booking && !['Cancelada', 'Reagendar'].includes(booking.status);
  const hint = callback ? 'Ligar' : state === 'Sem marcação' ? 'Combinar avaliação' : state === 'Contactado' ? 'Confirmar disponibilidade' : state;
  return <article className="q-owner-card" data-urgent={callback || state === 'Reagendar'}>
    <div className="q-owner-line">
      <span>{[originLabel(o, campaigns), o.funnel?.campanha?.utm_campaign].filter(Boolean).join(' · ')}</span>
      <time>{o.createdAt && stamp(o.createdAt)}</time>
    </div>
    <div className="q-owner-body">
      <div>
        <button className="q-owner-name" onClick={edit}>{o.name}</button>
        <p>{funnelSummary(o)} · {o.zone}</p>
        <p>{[o.askingPrice > 0 && eur(o.askingPrice) + (o.funnel?.origem ? ' líquidos' : ''), d?.prazo].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="q-owner-action">
        <strong>{hint}</strong>
        <p>{active && booking ? slot(booking) : d?.hora ? 'Preferência · ' + d.hora : o.stage}</p>
        <p>{o.assignedTo === 'Queirós' ? 'André' : o.assignedTo} · {o.callValidatedAt ? 'Chamada validada' : o.screening}</p>
      </div>
    </div>
    <div className="q-owner-controls">
      <a className="secondary" href={`tel:+${phone}`}><Phone size={15}/>{o.phone}</a>
      <a className="secondary" target="_blank" rel="noreferrer" href={`https://wa.me/${phone}`}><MessageCircle size={15}/>WhatsApp</a>
      {o.stage !== 'Base de informação' && <button className="secondary" onClick={agenda}><CalendarDays size={15}/>{showBooking ? 'Ver avaliação' : 'Marcar avaliação'}</button>}
      {o.stage === 'Contrato assinado' && !o.propertyId && <button className="text-button" disabled={busy} onClick={convert}>Criar imóvel</button>}
      <button className="primary" onClick={edit}>Abrir ficha <ArrowRight size={14}/></button>
    </div>
  </article>;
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
      <strong>QAMAR · Angariação</strong>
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
