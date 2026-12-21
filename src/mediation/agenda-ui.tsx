'use client';
import React, { useEffect, useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Phone, Plus, X } from 'lucide-react';
import { BOOKING_STATES, horario } from './agenda';
import type { Booking, MediationData } from './types';
import { followUp, funnelSummary } from './followup';
import './agenda.css';

// Agenda de avaliações: o mesmo calendário do funil de angariação, no estilo do CRM.
const SEM = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb', 'Dom'];
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const DIAS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const toKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d, 12); };
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const longDate = (k: string) => { const d = fromKey(k); return cap(`${DIAS[d.getDay()]}, ${d.getDate()} de ${MESES[d.getMonth()]}`); };
const userLabel = (user: string) => user === 'Queirós' ? 'André' : user;
const tone = (s: string) => s === 'Realizada' ? 'green' : s === 'Cancelada' ? 'red' : s === 'Reagendar' ? 'amber' : s === 'Confirmada' ? 'blue' : '';

export function AgendaView({ data, save, busy, initialOwnerId, openOwner }: { initialOwnerId?: string; openOwner?: (id: string) => void; data: MediationData; save: (action: string, data: any, message?: string) => Promise<any>; busy: boolean }) {
  const now = new Date();
  const hoje = new Intl.DateTimeFormat('sv-SE', { timeZone:'Europe/Lisbon', year:'numeric', month:'2-digit', day:'2-digit' }).format(now);
  const localTime = new Intl.DateTimeFormat('pt-PT', { timeZone:'Europe/Lisbon', hour:'2-digit', minute:'2-digit', hourCycle:'h23' }).format(now);
  const [focusId, setFocusId] = useState(initialOwnerId || '');
  const target = focusId ? data.owners.find(o => o.id === focusId) : null;
  const prior = target && followUp(target, data.bookings || []).booking;
  const [dia, setDia] = useState(() => {
    if (prior && !['Reagendar','Cancelada'].includes(prior.status)) return prior.date;
    const candidate = fromKey(hoje);
    for (let i=0; target && i<28; i++, candidate.setDate(candidate.getDate()+1)) {
      const key = toKey(candidate);
      if (horario(key).some(h => (key > hoje || h > localTime) && !(data.bookings || []).some(b => b.date===key && b.time===h && b.status!=='Cancelada'))) return key;
    }
    return hoje;
  });
  const [cursor, setCursor] = useState(() => { const d = fromKey(dia); return { y: d.getFullYear(), m: d.getMonth() }; });
  const [dir, setDir] = useState<'f' | 'b'>('f');
  const [novo, setNovo] = useState<string | null>(null);
  const [ownerId, setOwnerId] = useState(focusId);
  const [aberto, setAberto] = useState<string | null>(prior?.id || null);

  const ativas = useMemo(() => (data.bookings || []).filter(b => b.status !== 'Cancelada'), [data.bookings]);
  const porDia = useMemo(() => {
    const m = new Map<string, Booking[]>();
    for (const b of data.bookings || []) m.set(b.date, [...(m.get(b.date) || []), b]);
    return m;
  }, [data.bookings]);

  const grelha = useMemo(() => {
    const first = new Date(cursor.y, cursor.m, 1, 12), lead = (first.getDay() + 6) % 7, n = new Date(cursor.y, cursor.m + 1, 0).getDate();
    const cells: (string | null)[] = Array(lead).fill(null);
    for (let d = 1; d <= n; d++) cells.push(toKey(new Date(cursor.y, cursor.m, d, 12)));
    while (cells.length % 7) cells.push(null);
    return cells;
  }, [cursor]);

  useEffect(() => { setNovo(null); setOwnerId(focusId); }, [dia, focusId]);

  function mover(delta: number) {
    setDir(delta > 0 ? 'f' : 'b');
    setCursor(c => { const d = new Date(c.y, c.m + delta, 1); return { y: d.getFullYear(), m: d.getMonth() }; });
  }

  const horas = horario(dia);
  const doDia = porDia.get(dia) || [];
  // Horas do horário + marcações fora do horário (feitas antes de uma mudança de horário).
  const linhas = Array.from(new Set([...horas, ...doDia.map(b => b.time)])).sort();
  const proximas = ativas.filter(b => b.date >= hoje && b.status !== 'Realizada').slice(0, 6);
  const owner = (id?: string | null) => data.owners.find(o => o.id === id);

  return <>
    {target && <div className="q-agenda-target">
      <div><small>{prior ? 'Avaliação do proprietário' : 'Marcar avaliação para'}</small>
        <strong>{target.name}</strong><span>{target.zone} · {funnelSummary(target)}</span>
      </div>
      <button className="secondary" type="button" onClick={() => openOwner?.(target.id)}>Abrir ficha</button>
      <button className="icon-button" aria-label="Limpar proprietário" onClick={() => setFocusId('')}><X size={16}/></button>
    </div>}
    <div className="agenda">
    <div className="agenda-main">
      <section className="ag-cal" aria-label="Calendário de avaliações">
        <div className="ag-head">
          <button className="ag-nav" onClick={() => mover(-1)} aria-label="Mês anterior"><ChevronLeft size={18}/></button>
          <h2 key={`${cursor.y}-${cursor.m}`} className={`ag-month ${dir}`}>{cap(MESES[cursor.m])} {cursor.y}</h2>
          <button className="ag-nav" onClick={() => mover(1)} aria-label="Mês seguinte"><ChevronRight size={18}/></button>
        </div>
        <div className="ag-sem" aria-hidden="true">{SEM.map(s => <span key={s}>{s}</span>)}</div>
        <div key={`${cursor.y}-${cursor.m}`} className={`ag-grid ${dir}`}>
          {grelha.map((k, i) => {
            if (!k) return <span key={`e${i}`} className="ag-d empty"/>;
            const n = (porDia.get(k) || []).filter(b => b.status !== 'Cancelada').length;
            const fechado = horario(k).length === 0;
            return <button key={k} style={{ '--i': i } as React.CSSProperties}
              className={`ag-d ${fechado ? 'off' : ''} ${k === hoje ? 'today' : ''} ${k < hoje ? 'past' : ''}`}
              aria-pressed={dia === k} onClick={() => setDia(k)}
              aria-label={`${longDate(k)}${n ? `, ${n} ${n === 1 ? 'avaliação' : 'avaliações'}` : ''}${fechado ? ', fechado' : ''}`}>
              <b>{fromKey(k).getDate()}</b>
              {n > 0 && <i className="ag-dots" aria-hidden="true">{Array.from({ length: Math.min(n, 4) }, (_, j) => <em key={j}/>)}</i>}
            </button>;
          })}
        </div>
        <div className="ag-legend"><span><em className="lg on"/>Avaliações marcadas</span><span><em className="lg off"/>Fechado</span></div>
      </section>

      <section className="ag-day" key={dia} aria-label="Horas do dia">
        <div className="ag-dayhead">
          <span>{dia === hoje ? 'Hoje' : dia < hoje ? 'Dia passado' : 'Agenda do dia'}</span>
          <h2>{longDate(dia)}</h2>
        </div>
        {!linhas.length && <p className="ag-muted">Agenda fechada neste dia.</p>}
        <div className="ag-slots">
          {linhas.map((h, i) => {
            const marcadas = doDia.filter(b => b.time === h);
            const ativa = marcadas.find(b => b.status !== 'Cancelada');
            return <div key={h} className={`ag-slot ${ativa ? 'busy' : 'free'}`} style={{ '--i': i } as React.CSSProperties}>
              <div className="ag-time"><b>{h}</b><small>{ativa ? ativa.status : 'Livre'}</small></div>
              {ativa ? <BookingCard key={ativa.id} openOwner={openOwner} b={ativa} o={owner(ativa.ownerId)} open={aberto === ativa.id} toggle={() => setAberto(aberto === ativa.id ? null : ativa.id)} save={save} busy={busy}/>
                : dia >= hoje && horas.includes(h) ? (novo === h
                  ? <form className="ag-new" onSubmit={async e => { e.preventDefault(); try { const result = await save('saveBooking', { ownerId, date: dia, time: h }, 'Avaliação marcada.'); setNovo(null); setFocusId(''); setOwnerId(''); setAberto(result?.booking?.id || null); } catch {} }}>
                      <select required value={ownerId} onChange={e => setOwnerId(e.target.value)} aria-label="Proprietário">
                        <option value="">Escolher proprietário</option>
                        {data.owners.filter(o => o.stage !== 'Base de informação').map(o => <option key={o.id} value={o.id}>{o.name} · {o.zone}</option>)}
                      </select>
                      <button className="primary" disabled={busy || !ownerId}>Marcar</button>
                      <button type="button" className="icon-button" aria-label="Cancelar" onClick={() => setNovo(null)}><X size={16}/></button>
                    </form>
                  : <button className="ag-add" onClick={() => { setOwnerId(focusId); setNovo(h); }}><Plus size={15}/>Marcar avaliação</button>)
                : <span className="ag-muted">—</span>}
            </div>;
          })}
        </div>
      </section>
    </div>

    <aside className="ag-side">
      <h2>Próximas avaliações</h2>
      {proximas.map(b => <button key={b.id} className="ag-next" onClick={() => { const d = fromKey(b.date); setDir('f'); setCursor({ y: d.getFullYear(), m: d.getMonth() }); setDia(b.date); setAberto(b.id); }}>
        <span className="ag-leaf"><small>{MESES[fromKey(b.date).getMonth()].slice(0, 3)}</small><b>{fromKey(b.date).getDate()}</b></span>
        <span><strong>{b.name}</strong><small>{b.time} · {b.zone}</small></span>
        {b.source === 'Funil' && <span className="med-badge blue">Funil</span>}
      </button>)}
      {!proximas.length && <p className="ag-muted">Sem avaliações marcadas. As marcações feitas no funil aparecem aqui.</p>}
    </aside>
  </div></>;
}

function BookingCard({ b, o, open, toggle, save, busy, openOwner }: { openOwner?: (id:string) => void; b: Booking; o?: any; open: boolean; toggle: () => void; save: (action: string, data: any, message?: string) => Promise<any>; busy: boolean }) {
  const [notes, setNotes] = useState(b.notes || '');
  const respostas: { pergunta: string; resposta: string }[] = o?.funnel?.respostas || [];
  if (!b.ownerId && b.name === 'Lead eliminada' && !b.phone) return <div className="ag-book">
    <span className="ag-muted">Lead eliminada · {b.status}</span>
  </div>;
  return <div className="ag-book">
    <button className="ag-bookhead" onClick={toggle} aria-expanded={open}>
      <span><strong>{b.name}</strong><small>{b.zone}{o ? ` · ${funnelSummary(o)}` : ''}</small></span>
      <span className={`med-badge ${tone(b.status)}`}>{b.status}</span>
      {b.source === 'Funil' && <span className="med-badge blue">Funil</span>}
    </button>
    {open && <div className="ag-detail">
      <div className="ag-actions">
        {o && openOwner && <button type="button" className="secondary" disabled={busy || notes !== (b.notes || '')} onClick={() => openOwner(o.id)}>Abrir ficha</button>}
        <a className="secondary" href={`tel:${b.phone}`}><Phone size={15}/>{b.phone}</a>
        <a className="secondary" target="_blank" rel="noreferrer" href={`https://wa.me/${b.phone.replace(/\D/g, '')}`}>WhatsApp</a>
        <select aria-label="Estado da avaliação" disabled={busy} value={b.status} onChange={e => save('saveBooking', { id: b.id, status: e.target.value, notes }, 'Estado atualizado.').catch(() => {})}>
          {BOOKING_STATES.map(s => <option key={s}>{s}</option>)}
        </select>
        <small className="ag-muted">Responsável: {userLabel(b.assignedTo)}</small>
      </div>
      {o?.funnel?.origem && <p>{o.askingPrice.toLocaleString('pt-PT')} € líquidos · {o.funnel.dados?.prazo}{o.funnel.dados?.hora && ' · Ligar de preferência: ' + o.funnel.dados.hora}</p>}
      {respostas.length > 0 && <dl className="ag-answers">{respostas.map((r, i) => <div key={i}><dt>{r.pergunta}</dt><dd>{r.resposta}</dd></div>)}</dl>}
      <label className="ag-notes"><span>Notas da avaliação</span><textarea rows={3} value={notes} onChange={e => setNotes(e.target.value)}/></label>
      <button className="secondary" disabled={busy || notes === (b.notes || '')} onClick={() => save('saveBooking', { id: b.id, status: b.status, notes }, 'Notas guardadas.').catch(() => {})}>Guardar notas</button>
    </div>}
  </div>;
}
