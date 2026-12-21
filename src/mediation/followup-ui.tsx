'use client';
import React, { useState } from 'react';
import { Phone, MessageCircle, CalendarDays, Copy, ExternalLink, ArrowRight, PhoneCall, CalendarClock, CalendarCheck, FileCheck, Users, MapPin, Clock3, Home, Inbox, Mail, GripVertical, Trash2, RotateCcw, ChevronDown, Upload, Download } from 'lucide-react';
import { Modal } from './editors';
import type { Booking } from './types';
import { followUp, funnelSummary, sameFilter, originLabel, ownerMetrics, pipelineGroups, laneId, ownerCsv, parseOwnerCsv, pipeline } from './followup';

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
        <p><Home size={14}/>{funnelSummary(o)}</p>
        <p><MapPin size={14}/>{o.zone}</p>
        <p>{[o.askingPrice > 0 && eur(o.askingPrice) + (o.funnel?.origem ? ' líquidos' : ''), d?.prazo].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="q-owner-action">
        <strong>{callback ? <PhoneCall size={15}/> : <Clock3 size={15}/>}{hint}</strong>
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

export function OwnerSummary({ o, campaigns, bookings }: { o:any; campaigns:any[]; bookings:Booking[] }) {
  const { booking, state, callback } = followUp(o, bookings);
  const d = o.funnel?.dados || {};
  const phone = String(o.phone || '').replace(/\D/g,'');
  const initials = String(o.name || '').trim().split(/\s+/).slice(0,2).map(p=>p.charAt(0)).join('').toUpperCase();
  const entry = o.funnel?.recebidoEm || o.createdAt;
  return <section className="ql-summary" aria-label="Resumo da lead">
    <div className="ql-id">
      <span className="ql-initials" aria-hidden="true">{initials || <Home size={20}/>}</span>
      <div>
        <small>{originLabel(o, campaigns)}{entry && ' · ' + stamp(entry)}</small>
        <h3>{o.name || 'Novo proprietário'}</h3>
        <p>{[funnelSummary(o), o.zone, o.askingPrice > 0 && eur(o.askingPrice) + (o.funnel?.origem ? ' líquidos' : '')].filter(Boolean).join(' · ')}</p>
      </div>
      <div className="ql-quick">
        {phone && <><a href={'tel:+' + phone}><Phone size={15}/>Ligar</a>
          <a target="_blank" rel="noreferrer" href={'https://wa.me/' + phone}><MessageCircle size={15}/>WhatsApp</a></>}
        {o.email && <a aria-label="Enviar email" href={'mailto:' + o.email}><Mail size={15}/></a>}
      </div>
    </div>
    <div className="ql-next">
      <b>{callback ? <PhoneCall size={15}/> : <CalendarDays size={15}/>}{callback ? 'Chamada pedida' : booking ? 'Avaliação · ' + state : state}</b>
      {booking && <span>{slot(booking)}</span>}
      {d.hora && <span>Ligar · {d.hora}</span>}
      {d.prazo && <span>Venda · {d.prazo}</span>}
    </div>
  </section>;
}

export function ApplicationPanel({ o, bookings }: { o: any; bookings: Booking[] }) {
  const f = o.funnel || {};
  const { state, booking } = followUp(o, bookings);
  const d = f.dados || {};
  const campaign = Object.entries(f.campanha || {});
  const fields = [['Motivo da venda', d.motivo], ['Prazo', d.prazo], ['Melhor hora', d.hora],
    ['Estado', d.estado], ['Ocupação', d.ocupacao], ['Licença', d.licenca], ['Construção', d.terrenoViab],
    ['Crédito', d.credito], ['À venda', d.avenda]].filter(([,v])=>v);
  return <section aria-label="Candidatura original">
    <h3 className="ql-title"><Inbox size={17}/>Candidatura original</h3>
    {fields.length > 0 && <dl className="ql-facts">{fields.map(([k,v])=><div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
    {d.licenca === 'Não sei' && <p className="ql-help">Confirmar a licença de habitação com o proprietário.</p>}
    {booking && ['Marcada','Confirmada'].includes(state) && <p className="ql-help">Confirmar a morada e a hora por WhatsApp. Pedir a caderneta predial e a certidão permanente{o.propertyType === 'Terreno' ? '.' : ', e, se disponíveis, o certificado energético e as plantas.'}</p>}
    {!!f.respostas?.length && <>
      <h3 className="ql-title">Respostas do proprietário <span>{f.respostas.length}</span></h3>
      <dl className="ql-answers">{f.respostas.map((r:any, i:number)=><div key={i}>
        <dt>{r.pergunta}</dt><dd>{r.resposta || 'Sem resposta'}</dd>
      </div>)}</dl>
    </>}
    <div className="ql-origin">
      {f.recebidoEm && <p>Recebida em {stamp(f.recebidoEm)} · {f.pagina || f.origem}</p>}
      {f.chamadaEm && <p>Chamada solicitada em {stamp(f.chamadaEm)}</p>}
      {f.contactadoEm && <p>Contacto registado em {stamp(f.contactadoEm)} por {f.contactadoPor === 'Queirós' ? 'André' : f.contactadoPor}</p>}
      {f.contactoSolicitado && <p>Contacto solicitado para a venda. A medição publicitária requer autorização própria.</p>}
      {f.videoDesbloqueado && <p>Vídeo · atingiu os 30 segundos</p>}
      {!!campaign.length && <p>Origem · {campaign.map(([k,v])=>k.replace('utm_', '') + ' = ' + v).join(' · ')}</p>}
    </div>
  </section>;
}

export function downloadOwners(rows:any[], campaigns:any[], byOwner:Map<string,Booking[]>, model=false) {
  const csv=ownerCsv(rows,campaigns,byOwner);
  const a=document.createElement('a');
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.href=url;
  a.download=model?'QAMAR-modelo.csv':'QAMAR-angariacoes-'+new Date().toISOString().slice(0,10)+'.csv';
  a.click();
  setTimeout(()=>URL.revokeObjectURL(url),2000);
}

type Actions = { save:(name:string,value:any,notice?:string)=>Promise<any>; busy:boolean };
type BoardProps = Actions & {
  rows:any[]; byOwner:Map<string,Booking[]>; campaigns:any[]; showBank:boolean;
  edit:(o:any)=>void; agenda:(o:any)=>void; convert:(o:any)=>void;
};

export function OwnerBoard({rows,byOwner,campaigns,edit,agenda,convert,save,busy,showBank}:BoardProps) {
  const [drag,setDrag]=useState<any>(null);
  const [over,setOver]=useState('');
  const [move,setMove]=useState<any>(null);
  const [error,setError]=useState('');
  const groups=pipelineGroups(rows,byOwner).filter(g=>g.id!=='bank'||showBank);
  const arr = (o:any)=>byOwner.get(o.id)||[];
  function request(o:any,id:string) {
    setDrag(null);setOver('');setError('');
    if(!o || busy || id===laneId(o,arr(o))) return;
    const target=pipeline.find(p=>p.id===id);
    if(!target) return;
    const active=arr(o).some(b=>['Marcada','Confirmada','Reagendar'].includes(b.status));
    const needValidation=['offer','won'].includes(id) && !o.callValidatedAt;
    const blocked=(id==='lead' && active) ? 'Resolva primeiro a visita pendente na agenda para regressar a Leads.'
      : (o.stage==='Contrato assinado'||o.propertyId) ? 'Esta angariação já tem contrato. Consulte a ficha antes de alterar a etapa.'
      : o.stage==='Base de informação' ? 'Reveja a triagem e a etapa na ficha para voltar a acompanhar este proprietário.'
      : needValidation ? 'Para avançar, confirme os dados com o proprietário e valide a chamada na Triagem.' : '';
    setMove({o,target,active,blocked,needValidation});
  }
  async function applyMove(){
    if(!move || move.blocked || busy)return;
    const {o,target}=move;
    try {
      await save('saveOwner',{id:o.id,updatedAt:o.updatedAt,stage:target.stage},'Etapa atualizada · '+target.title);
      setMove(null);
    } catch(e:any){setError(e.message);}
  }
  return <>
    <div className="kb-scroll" role="region" aria-label="Funil de angariação" tabIndex={0}>
      <div className="kb-board" style={{gridTemplateColumns:'repeat('+groups.length+', minmax(232px, 1fr))'}}>
        {groups.map(g=><section key={g.id} data-lane={g.id} data-over={over===g.id} className="kb-lane"
          onDragOver={e=>{if(drag){e.preventDefault();e.dataTransfer.dropEffect='move';setOver(g.id);}}}
          onDrop={e=>{e.preventDefault();request(drag,g.id);}} aria-label={g.title}>
          <div className="kb-lane-head">
            <h2><i/>{g.title}</h2>
            <strong>{eur(g.amount)}</strong>
            <span>{g.rows.length} {g.rows.length===1?'lead':'leads'}</span>
          </div>
          <div className="kb-stack">
            {!g.rows.length && <div className="kb-empty"><span>{drag?'Largar aqui':'Sem leads'}</span><small>{g.hint}</small></div>}
            {g.rows.map(o=>{
              const {state,booking,callback}=followUp(o,arr(o));
              const active=booking && ['Marcada','Confirmada'].includes(booking.status);
              const phone=String(o.phone||'').replace(/\D/g,'');
              const rep=o.assignedTo==='Queirós'?'André':o.assignedTo || 'Hugo';
              const needsCall=callback || state==='Reagendar';
              const headline = g.id==='won'?'Contrato assinado':g.id==='bank'?'Rever triagem':needsCall?state:
                active ? slot(booking) : g.id==='offer'?'Aguardar decisão':state==='Realizada'?'Visita realizada':
                g.id==='visit'?'Agendar avaliação':state==='Contactado'?'Contactado':'Contactar proprietário';
              return <article key={o.id} className="kb-card" data-dragging={drag?.id===o.id}
                draggable={!busy && !['bank','won'].includes(g.id)}
                onDragStart={e=>{setDrag(o);e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',o.id);}}
                onDragEnd={()=>{setDrag(null);setOver('');}}>
                <div className="kb-meta"><span>{originLabel(o,campaigns)}</span><time title={stamp(o.createdAt)}>{new Date(o.createdAt).toLocaleDateString('pt-PT',{day:'2-digit',month:'short',timeZone:'Europe/Lisbon'})}</time></div>
                <button className="kb-title" type="button" onClick={()=>edit(o)}>{o.name}</button>
                <p className="kb-zone"><MapPin size={14}/>{o.zone}</p>
                <p className="kb-price">{funnelSummary(o)}<b>{o.askingPrice>0?eur(o.askingPrice):'Preço por confirmar'}</b></p>
                <div className="kb-event" data-alert={needsCall}>
                  {needsCall?<PhoneCall size={14}/>:active?<CalendarDays size={14}/>:<Clock3 size={14}/>}
                  <span>{headline}</span>
                </div>
                {o.funnel?.dados?.hora && !active && g.id==='lead' && <small>Ligar · {o.funnel.dados.hora}</small>}
                <div className="kb-contact"><span className="kb-rep" title={'Responsável · '+rep}><i>{rep[0]}</i>{rep}</span>
                  <a title="Ligar" aria-label={'Ligar a '+o.name} href={'tel:+'+phone}><Phone size={15}/></a>
                  <a title="WhatsApp" aria-label={'WhatsApp de '+o.name} href={'https://wa.me/'+phone} target="_blank" rel="noreferrer"><MessageCircle size={16}/></a>
                  {g.id!=='bank' && <button title="Agenda" aria-label={'Agenda de '+o.name} onClick={()=>agenda(o)}><CalendarDays size={16}/></button>}
                </div>
                <div className="kb-actions">
                  <button type="button" className="text-button" onClick={()=>edit(o)}>Abrir ficha <ArrowRight size={13}/></button>
                  {g.id==='won' && !o.propertyId && <button type="button" disabled={busy} className="text-button" onClick={()=>convert(o)}>Criar imóvel</button>}
                  {!['won','bank'].includes(g.id) && <label className="kb-shift">
                    <GripVertical size={13}/>Mover<ChevronDown size={12}/>
                    <select aria-label={'Mover '+o.name} value="" disabled={busy} onChange={e=>request(o,e.target.value)}>
                      <option value="" disabled>Mover para…</option>
                      {groups.filter(p=>p.id!==g.id && p.id!=='bank').map(p=><option key={p.id} value={p.id}>{p.title}</option>)}
                    </select>
                  </label>}
                </div>
              </article>;
            })}
          </div>
        </section>)}
      </div>
    </div>
    {move && <Modal title={'Mover para '+move.target.title} onClose={()=>{if(!busy)setMove(null);}}>
      <div className="kb-prompt">
        <h3>{move.o.name}</h3>
        <p>{move.o.propertyType} · {move.o.zone}</p>
        <p className="ql-help">{move.blocked || (move.target.id==='visit'?'A lead passa para Visita. Use a agenda para reservar a data e a hora.':
          move.target.id==='won'?'Confirme que o contrato de mediação já foi assinado.':
          move.target.id==='offer'?'Confirme que a proposta já foi enviada ao proprietário.':'A lead volta à primeira coluna do funil.')}</p>
        {error && <div className="med-alert" role="alert">{error}</div>}
      </div>
      <footer>
        <button className="secondary" disabled={busy} onClick={()=>setMove(null)}>Cancelar</button>
        {move.blocked ? move.active && move.target.id==='lead' ?
          <button className="primary" onClick={()=>agenda(move.o)}>Ver agenda</button> :
          <button className="primary" onClick={()=>{edit(move.needValidation ? {...move.o,requestedStage:move.target.stage} : move.o);setMove(null);}}>Abrir ficha</button>
          : <button className="primary" disabled={busy} onClick={applyMove}>{busy?'A guardar…':'Confirmar mudança'}</button>}
      </footer>
    </Modal>}
  </>;
}

export function OwnerTrash({rows,save,busy}:Actions & {rows:any[]}) {
  const [target,setTarget]=useState<any>(null);
  const [error,setError]=useState('');
  async function run(o:any,remove:boolean) {
    if(busy)return;
    try{
      await save(remove?'deleteOwner':'restoreOwner',{id:o.id,updatedAt:o.updatedAt,confirmDelete:remove},
        remove?'Lead eliminada definitivamente.':'Lead recuperada. As avaliações canceladas continuam livres.');
      setTarget(null);
    }catch(e:any){setError(e.message);}
  }
  if(!rows.length)return <div className="med-empty ql-empty"><Trash2 size={26}/><h3>Sem leads nesta seleção.</h3><p>As fichas movidas para o lixo ficam disponíveis para recuperação.</p></div>;
  return <section className="kb-trash">
    <p>Recuperar uma lead mantém as marcações e os envios publicitários cancelados.</p>
    {rows.map(o=><article key={o.id}>
      <div><h3>{o.name}</h3><p>{o.phone} · {o.propertyType} · {o.zone}</p></div>
      <div><small>Movida para o lixo</small><p>{stamp(o.funnel?.removed?.at || o.updatedAt)}</p></div>
      <button className="secondary" disabled={busy} onClick={()=>run(o,false)}><RotateCcw size={14}/>Recuperar</button>
      <button className="ql-remove" disabled={busy} onClick={()=>{setError('');setTarget(o);}}><Trash2 size={15}/>Eliminar</button>
    </article>)}
    {target && <Modal title="Eliminar definitivamente" onClose={()=>{if(!busy)setTarget(null);}}>
      <div className="ql-delete"><section><h3>{target.name}</h3>
        <div className="ql-target">{target.phone} · {target.zone}</div>
        <p>A ficha, as respostas e as notas serão apagadas. As avaliações encerradas ficam sem dados pessoais nem notas. Não é possível desfazer esta ação.</p>
        {error && <p role="alert">{error}</p>}</section>
        <footer><button className="secondary" autoFocus disabled={busy} onClick={()=>setTarget(null)}>Cancelar</button>
          <button className="ql-danger" disabled={busy} onClick={()=>run(target,true)}>Eliminar definitivamente</button></footer>
      </div>
    </Modal>}
  </section>;
}

export function CsvDialog({save,busy,close}:Actions & {close:()=>void}) {
  const [rows,setRows]=useState<any[]>([]);
  const [error,setError]=useState('');
  const [result,setResult]=useState<any>(null);
  const [reading,setReading]=useState(false);
  async function read(file?:File) {
    setRows([]);setError('');if(!file)return;
    setReading(true);
    try {
      if(file.size>500000)throw Error('Use um CSV até 500 KB.');
      const parsed=parseOwnerCsv(await file.text());
      if(JSON.stringify(parsed).length>24500)throw Error('Divida a lista em ficheiros mais pequenos.');
      setRows(parsed);
    }catch(e:any){setError(e.message);}
    finally{setReading(false);}
  }
  async function confirm(){
    if(!rows.length||busy||reading)return;
    try{setError('');setResult(await save('importOwners',{rows},'Importação processada.'));}
    catch(e:any){setError(e.message);}
  }
  return <Modal title="Importar leads" onClose={()=>{if(!busy)close();}}>
    <div className="kb-prompt">
      {result ? <p role="status">Leads criadas · {result.count} &nbsp; Duplicados ignorados · {result.skipped}</p> : <>
        <p>Selecione um CSV com até 50 contactos. Inclua nome, telemóvel, localidade e tipo de imóvel. Pode acrescentar preço, email e responsável.</p>
        <button type="button" className="secondary" onClick={()=>downloadOwners([],[],new Map(),true)}><Download size={15}/>Modelo CSV</button>
        <input aria-label="Ficheiro CSV" type="file" accept=".csv,text/csv" disabled={busy||reading} onChange={e=>read(e.target.files?.[0])}/>
        <p className="ql-help">Cada contacto entra em Leads, sem consentimento publicitário. Registos com o mesmo telemóvel, localidade e tipo de imóvel são ignorados.</p>
        {!!rows.length && <><h3>Pré-visualização · {rows.length}</h3>
          <div className="kb-preview">{rows.map((r,i)=><p key={i}>{r.name} · {r.phone} · {r.propertyType} · {r.zone}</p>)}</div></>}
        {error && <p className="med-alert" role="alert">{error}</p>}
      </>}
    </div>
    <footer><button className="secondary" disabled={busy} onClick={close}>{result?'Fechar':'Cancelar'}</button>
      {!result && <button className="primary" disabled={!rows.length||busy||reading} onClick={confirm}><Upload size={15}/>{busy?'A importar…':'Confirmar importação'}</button>}
    </footer>
  </Modal>;
}

export function OwnerMap({rows,edit}:{rows:any[];edit:(o:any)=>void}) {
  const [selected,selectZone]=useState('');
  const zones=Array.from(new Set<string>(rows.map(o=>o.zone))).sort((a,b)=>a.localeCompare(b,'pt'));
  const current=zones.includes(selected)?selected:'';
  const query=encodeURIComponent(current+', Portugal');
  return <div className="kb-map">
    <div>
      <h3>Localidades · {zones.length}</h3>
      {!zones.length && <p>Sem localidades para os filtros atuais.</p>}
      {zones.map(zone=>{
        const local=rows.filter(o=>o.zone===zone);
        return <div key={zone}>
          <button type="button" className="kb-where" aria-pressed={zone===current} onClick={()=>selectZone(zone===current?'':zone)}>
            <MapPin size={15}/>{zone}<b>{local.length}</b>
          </button>
          {zone===current && local.map(o=><button key={o.id} type="button" className="text-button" onClick={()=>edit(o)}>{o.name} · {o.propertyType}<ArrowRight size={13}/></button>)}
        </div>;
      })}
    </div>
    <section>{current ? <>
      <iframe referrerPolicy="no-referrer" loading="lazy" src={'https://maps.google.com/maps?q='+query+'&z=13&output=embed'} title={'Mapa de '+current}/>
      <a target="_blank" rel="noreferrer" className="text-button" href={'https://www.google.com/maps/search/?api=1&query='+query}>Abrir no Google Maps <ExternalLink size={14}/></a>
    </> : <div className="med-empty"><MapPin size={30}/><h3>Escolha uma localidade</h3>
      <p>O mapa mostra a zona aproximada. Ao selecionar, a localidade é enviada para o Google Maps.</p></div>}</section>
  </div>;
}
