'use client';
import React, { useRef, useState } from 'react';
import { Plus, ExternalLink, Pencil, ArrowRight, Search, Radio, Trash2, UserRound, Home, ClipboardCheck, FileText, ShieldCheck, AlertTriangle, List, Columns3, LayoutGrid, MapPin, SlidersHorizontal, Upload, Download, Link2 } from 'lucide-react';
import { Modal, Field } from './editors';
import { OWNER_STAGES, PROPERTY_TYPES, screenOwner, questionSnapshot } from './domain.mjs';
import type { MediationData } from './types';
import { QuestionSelector, QuestionHistory, withQuestionDefaults } from './question-ui';
import type { Transport } from './Workspace';
import { EmptyIllustration } from './theme';
import { ApplicationPanel, OwnerSummary, FollowUpCell, FollowUpFilters, OwnerLinks, OwnerCard, OwnerBoard, OwnerTrash, OwnerMap, CsvDialog, downloadOwners } from './followup-ui';
import { followUp, sameFilter, funnelSummary, originId, originLabel, ownerPriority, indexBookings } from './followup';
import './agenda.css';

export function AcquisitionWorkspace({ mode, data, save, busy, transport, initialFilter, openAgenda, initialOwner }: { openAgenda?: (o:any) => void; initialOwner?: any; initialFilter?: string; mode: 'owners' | 'campaigns'; data: MediationData; save: (action: string, data: any, message?: string) => Promise<any>; busy: boolean; transport: Transport }) {
  const [draft, setDraft] = useState<any>(() => initialOwner && mode === 'owners' ? withQuestionDefaults(initialOwner, data, 'Angariação') : null), [error, setError] = useState(''), [search, setSearch] = useState('');
  const owners = mode === 'owners';
  const [campaignKind, setCampaignKind] = useState('Angariação');
  const [ownerView, setOwnerView] = useState('Em acompanhamento');
  const edit = (value: any) => { setError(''); setDraft(withQuestionDefaults(value, data, owners || value.kind === 'Angariação' ? 'Angariação' : 'Compradores')); };
  const set = (key: string, value: any) => setDraft((d: any) => ({ ...d, [key]: value }));
  const input = (key: string, label: string, required = false, type = 'text') => <Field label={label}><input required={required} type={type} min={type === 'number' ? 0 : undefined} value={draft[key] ?? ''} onChange={e => set(key, type === 'number' ? Number(e.target.value) : e.target.value)}/></Field>;
  const select = (key: string, label: string, values: string[]) => <Field label={label}><select disabled={key === 'kind' && !!draft.id} value={draft[key] || values[0]} onChange={e => key === 'kind' ? setDraft((d: any) => withQuestionDefaults({ ...d, id: undefined, kind: e.target.value, questionVersionId: undefined, questionSnapshot: undefined }, data, e.target.value === 'Angariação' ? 'Angariação' : 'Compradores')) : set(key, e.target.value)}>{values.map(v => <option key={v}>{v}</option>)}</select></Field>;
  const [filter, setFilter] = useState(initialFilter || 'Todas as origens');
  const [origin, setOrigin] = useState('all');
  const [assigned, setAssigned] = useState('all');
  const [kind, setKind] = useState('all');
  const [period, setPeriod] = useState('all');
  const [view, setView] = useState('board');
  const [advanced,toggleAdvanced] = useState(false);
  const [linkPanel,toggleLinks] = useState(false);
  const [importing,setImporting] = useState(false);
  const [order,setOrder] = useState('priority');
  const trash:any[] = (data as MediationData & {ownerTrash?:any[]}).ownerTrash || [];
  const inTrash = owners && view==='trash';
  const views = [
    {id:'table',label:'Listagem',Icon:List}, {id:'board',label:'Funil',Icon:Columns3},
    {id:'cards',label:'Fichas',Icon:LayoutGrid}, {id:'map',label:'Mapa',Icon:MapPin}, {id:'trash',label:'Lixo',Icon:Trash2},
  ];
  const bookings = data.bookings || [];
  const byOwner = indexBookings(bookings);
  const links = new Map<string,string>([['qamar','Funil Qamar'],['manual','Angariação direta']]);
  for (const c of data.campaigns) if (c.kind === 'Angariação') links.set('campaign:' + c.id, c.name);
  for (const o of data.owners) links.set(originId(o), originLabel(o, data.campaigns));
  const reset = () => {
    setSearch(''); setOrigin('all'); setAssigned('all'); setOwnerView('Em acompanhamento');
    setKind('all'); setPeriod('all'); setFilter('Todas as origens'); setOrder('priority');
  };
  const convert = (o: any) => save('convertOwner', { id: o.id }, 'Imóvel criado na carteira. Confirme o preço e as condições.').catch(() => {});
  const receivedAfter = period === 'all' ? 0 : Date.now() - Number(period) * 86400000;

  const match = (text: string) => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt').replace(/\s/g, '');
  const sourceRows = (owners ? data.owners : data.campaigns).filter(r => {
    if (!owners) return r.kind === campaignKind && match([r.name, r.slug].join(' ')).includes(match(search));
    if (origin !== 'all' && originId(r) !== origin) return false;
    if (assigned !== 'all' && r.assignedTo !== assigned) return false;
    if (kind !== 'all' && r.propertyType !== kind) return false;
    if (receivedAfter && !(Date.parse(r.createdAt) >= receivedAfter)) return false;
    const archived = r.stage === 'Base de informação';
    if (ownerView !== 'Todos' && (ownerView === 'Sem enquadramento') !== archived) return false;
    return match([r.name, r.phone, r.zone, r.assignedTo, r.assignedTo === 'Queirós' ? 'André' : '', r.propertyType, originLabel(r, data.campaigns), r.funnel?.origem,
      ...Object.values(r.funnel?.dados || {}), ...Object.values(r.funnel?.campanha || {})].join(' ')).includes(match(search));
  });
  const trashRows = trash.filter(r=>match([r.name,r.phone,r.zone,r.propertyType].join(' ')).includes(match(search)));
  const rows = owners ? sourceRows.filter(o => sameFilter(filter, o, byOwner.get(o.id) || []))
    .sort((a, b) => {
      if(order==='recent')return Date.parse(b.createdAt)-Date.parse(a.createdAt);
      if(order==='oldest')return Date.parse(a.createdAt)-Date.parse(b.createdAt);
      if(order==='price')return b.askingPrice-a.askingPrice;
      if(order==='name')return a.name.localeCompare(b.name,'pt');
      if(order==='visit'){
        const when=(o:any)=>{
          const b=followUp(o,byOwner.get(o.id)||[]).booking;
          return b && ['Marcada','Confirmada'].includes(b.status) ? b.date+b.time : 'z';
        };
        return when(a).localeCompare(when(b));
      }
      const rankA = ownerPriority(a, byOwner.get(a.id) || []), rankB = ownerPriority(b, byOwner.get(b.id) || []);
      return rankA - rankB || (rankA < 3 ? 1 : -1) * (Date.parse(a.createdAt) - Date.parse(b.createdAt));
    }) : sourceRows;
  const filtered = [kind, assigned, period].filter(x=>x!=='all').length + Number(ownerView!=='Em acompanhamento');
  const showing = inTrash ? trashRows : rows;
  const amount = showing.reduce((sum,o)=>sum+(Number(o.askingPrice)||0),0);
  return <>
    {owners ? <section className="q-owner-tools kb-tools" aria-label="Gestão das angariações">
      <div className="kb-top">
        <button className="primary" onClick={()=>{if(inTrash){setView('board');reset();}edit({answers:{},propertyType:'Apartamento',stage:'Novo'});}}><Plus size={16}/>Adicionar lead</button>
        <div className="kb-total" aria-live="polite">
          <strong>{showing.length}</strong><div><small>{showing.length===1?'Lead':'Leads'} · preço pedido</small>
          <b>{amount.toLocaleString('pt-PT',{style:'currency',currency:'EUR',maximumFractionDigits:0})}</b></div>
        </div>
        <div className="kb-files">
          <button type="button" onClick={()=>setImporting(true)}><Upload size={15}/>Importar</button>
          <button type="button" disabled={!rows.length||inTrash} onClick={()=>downloadOwners(rows,data.campaigns,byOwner)} title="Exportar a seleção para CSV"><Download size={15}/>Exportar</button>
        </div>
        <div className="kb-views" role="group" aria-label="Vista das angariações">
          {views.map(({id,label,Icon})=><button type="button" key={id} aria-pressed={view===id}
            onClick={()=>{if(inTrash||id==='trash')setSearch('');setView(id);}}><Icon size={15}/>{label}{id==='trash' && <b>{trash.length}</b>}</button>)}
        </div>
      </div>
      <div className="q-owner-toolbar kb-filters">
        <label className="search-field"><Search size={16}/><input aria-label="Pesquisar angariações" placeholder={inTrash?'Pesquisar no lixo':'Nome, telefone, zona ou campanha'} value={search} onChange={e => setSearch(e.target.value)}/></label>
        {!inTrash && <>
          <select aria-label="Origem da angariação" value={origin} onChange={e=>setOrigin(e.target.value)}>
            <option value="all">Todas as origens</option>
            {Array.from(links).map(([id,name])=><option key={id} value={id}>{name}</option>)}
          </select>
          <select aria-label="Acompanhamento" value={filter} onChange={e=>setFilter(e.target.value)}>
            <option value="Todas as origens">Todos os estados</option>
            {['Chamada pedida','Sem marcação','Contactado','Com avaliação','Reagendar','Realizada','Cancelada','Contrato assinado'].map(v=><option key={v}>{v}</option>)}
          </select>
          <select aria-label="Ordenar por" value={order} onChange={e=>setOrder(e.target.value)}>
            <option value="priority">Prioridade</option><option value="visit">Próxima visita</option><option value="recent">Mais recentes</option>
            <option value="oldest">Mais antigas</option><option value="price">Maior preço</option><option value="name">Nome A–Z</option>
          </select>
          <button className="secondary" aria-expanded={advanced} onClick={()=>toggleAdvanced(!advanced)}><SlidersHorizontal size={15}/>Filtros{filtered?' · '+filtered:''}</button>
          <button className="secondary" aria-expanded={linkPanel} onClick={()=>toggleLinks(!linkPanel)}><Link2 size={15}/>Ligações</button>
        </>}
        {(search || (!inTrash&&(origin!=='all'||filtered>0||filter!=='Todas as origens'||order!=='priority'))) && <button className="text-button" onClick={reset}>Limpar filtros</button>}
      </div>
      {!inTrash && linkPanel && <OwnerLinks/>}
      {!inTrash && advanced && <>
        <div className="q-owner-toolbar">
          <select aria-label="Responsável" value={assigned} onChange={e=>setAssigned(e.target.value)}><option value="all">Toda a equipa</option><option>Hugo</option><option value="Queirós">André</option></select>
          <select aria-label="Tipo de imóvel" value={kind} onChange={e=>setKind(e.target.value)}><option value="all">Todos os imóveis</option>{PROPERTY_TYPES.map(v=><option key={v}>{v}</option>)}</select>
          <select aria-label="Data de entrada" value={period} onChange={e=>setPeriod(e.target.value)}><option value="all">Todo o período</option><option value="1">Últimas 24 h</option><option value="7">Últimos 7 dias</option><option value="30">Últimos 30 dias</option></select>
          <select aria-label="Estado das angariações" value={ownerView} onChange={e=>setOwnerView(e.target.value)}>
            {['Em acompanhamento','Sem enquadramento','Todos'].map(v=><option key={v}>{v}</option>)}
          </select>
        </div>
        <FollowUpFilters owners={sourceRows} byOwner={byOwner} selected={filter} change={setFilter}/>
      </>}
    </section> : <><div className="campaign-filters" aria-label="Objetivo das campanhas">{['Angariação', 'Imóvel'].map(kind => <button key={kind} aria-pressed={campaignKind === kind} onClick={() => { setCampaignKind(kind); setSearch(''); }}>{kind === 'Angariação' ? 'Angariação contínua' : 'Anúncios de cada imóvel'} ({data.campaigns.filter(c => c.kind === kind).length})</button>)}</div><div className="workflow-guide"><strong>{campaignKind === 'Angariação' ? 'Campanhas permanentes para captar imóveis' : 'Uma página para cada imóvel anunciado'}</strong><p>{campaignKind === 'Angariação' ? 'Estas páginas recebem proprietários durante todo o ano. Cada campanha tem as suas perguntas e o seu Pixel.' : 'Escolha o imóvel, o conjunto de perguntas e o Pixel. Os compradores recebidos entram na lista única do CRM.'} A publicação da página não ativa anúncios; os anúncios são geridos no Meta Ads.</p></div></>}
    {!owners && <div className="filterbar"><label className="search-field"><Search size={17}/><input placeholder="Nome da campanha ou página" aria-label="Pesquisar" value={search} onChange={e => setSearch(e.target.value)}/></label><button className="primary" onClick={() => edit({ kind: campaignKind, headline: campaignKind === 'Angariação' ? 'A sua casa pode ser a próxima escolha de alguém.' : 'Encontre o seu próximo imóvel.', published: false, enabled: false })}><Plus size={17}/>Nova página</button></div>}
    {!owners && <div className="med-notice"><Radio size={18}/>Cada contacto mantém a página de origem. Os sinais de qualidade seguem apenas para o Pixel dessa página.</div>}
    {owners && importing && <CsvDialog save={save} busy={busy} close={()=>{setImporting(false);}}/>}
    {owners ? inTrash ? <OwnerTrash rows={trashRows} save={save} busy={busy}/>
      : view==='board' ? <OwnerBoard rows={rows} byOwner={byOwner} campaigns={data.campaigns} showBank={ownerView!=='Em acompanhamento'}
          edit={edit} agenda={o=>openAgenda?.(o)} convert={convert} save={save} busy={busy}/>
      : view==='map' ? <OwnerMap rows={rows} edit={edit}/>
      : view === 'cards' ? !rows.length ? <div className="med-empty ql-empty"><EmptyIllustration normal="home"/><h3>{data.owners.length ? 'Sem angariações nesta seleção.' : 'Ainda não há angariações.'}</h3>{data.owners.length ? <button className="text-button" onClick={reset}>Limpar filtros</button> : <p>As candidaturas entram aqui com as respostas e o pedido de contacto ou avaliação.</p>}</div> : <div className="q-owner-list">
      {rows.map(o => <OwnerCard key={o.id} o={o} campaigns={data.campaigns} bookings={byOwner.get(o.id) || []}
        busy={busy} edit={()=>edit(o)} agenda={()=>openAgenda?.(o)} convert={()=>convert(o)}/>)}
    </div> : <div className="table-wrap"><table><thead><tr><th>Proprietário</th><th>Imóvel</th><th>Origem e acompanhamento</th><th>Triagem</th><th>Etapa</th><th/></tr></thead><tbody>{rows.map(o => <tr key={o.id}><td><button className="name-button" onClick={() => edit(o)}>{o.name}</button><small><a href={`tel:${o.phone}`}>{o.phone}</a></small><small>{o.assignedTo === 'Queirós' ? 'André' : o.assignedTo}</small></td><td>{funnelSummary(o)}<small>{o.zone}</small>{o.askingPrice > 0 && <small>{o.askingPrice.toLocaleString('pt-PT')} €{o.funnel?.origem ? ' líquidos' : ''}</small>}</td><td>{originLabel(o, data.campaigns)}<small>{o.funnel?.campanha?.utm_campaign}</small><FollowUpCell o={o} bookings={byOwner.get(o.id) || []}/></td><td>{o.screening}<small>{o.callValidatedAt ? 'Chamada validada' : 'Por validar'}</small></td><td><span className="med-badge">{o.stage}</span></td><td><button className="secondary" onClick={() => edit(o)}><Pencil size={15}/>Abrir</button>{o.stage !== 'Base de informação' && <button className="text-button" onClick={()=>openAgenda?.(o)}>Agenda</button>}{o.stage === 'Contrato assinado' && !o.propertyId && <button className="text-button" disabled={busy} onClick={() => convert(o)}>Criar imóvel <ArrowRight size={15}/></button>}</td></tr>)}</tbody></table>{!rows.length && <div className="med-empty"><EmptyIllustration normal="home"/><h3>{data.owners.length ? 'Sem angariações nesta seleção.' : 'Ainda não há angariações.'}</h3>
      {data.owners.length ? <button className="text-button" onClick={reset}>Limpar filtros</button> : <p>As candidaturas entram aqui com as respostas e o pedido de contacto ou avaliação.</p>}</div>}</div>
    : <div className="property-grid">{rows.map(c => { const contacts = c.kind === 'Angariação' ? data.owners.filter(o => o.campaignId === c.id) : data.acquisitions.filter(a => a.campaignId === c.id); return <article className="property-item" key={c.id}><div className="property-head"><span className="med-badge">{c.kind}</span><button className="icon-button" aria-label={`Editar ${c.name}`} onClick={() => edit(c)}><Pencil size={16}/></button></div><h2>{c.name}</h2><p>{c.kind === 'Imóvel' ? data.properties.find(p => p.id === c.propertyId)?.title : 'Captação contínua de proprietários'}</p><p><strong>{contacts.length}</strong> contactos · {data.events.filter(e => e.campaignId === c.id && e.status === 'sent').length} sinais aceites</p><p>Pixel: <strong>{c.pixelId || 'Por configurar'}</strong></p><span className={`med-badge ${c.integration?.configured && c.enabled ? 'green' : 'amber'}`}>{!c.integration?.configured ? 'Ligação por configurar' : !c.enabled ? 'Envio desativado' : c.testCode ? 'Modo de teste' : 'Envio configurado'}</span><footer>{c.published ? <a className="text-button" href={`/p/${c.slug}`} target="_blank" rel="noreferrer">/p/{c.slug} <ExternalLink size={15}/></a> : <span>Rascunho · /p/{c.slug}</span>}</footer></article>; })}{!rows.length && <div className="med-empty"><Radio size={25}/><h3>Uma página para cada campanha.</h3><p>Crie a página de angariação e as páginas dos imóveis anunciados.</p></div>}</div>}
    {draft && owners && <OwnerEditor original={draft} data={data} busy={busy} save={save} transport={transport} close={() => setDraft(null)}/>}
    {draft && !owners && <Modal title="Página e destino Meta" onClose={() => setDraft(null)}><form onSubmit={async e => { e.preventDefault(); setError(''); try { await save('saveCampaign', draft); setDraft(null); } catch (e: any) { setError(e.message); } }}><div className="modal-content">{error && <div className="med-alert" role="alert">{error}</div>}
      <><div className="form-grid">{input('name', 'Nome interno da campanha', true)}{select('kind', 'Objetivo da página', ['Angariação', 'Imóvel'])}{input('slug', 'Ligação (ex.: apartamento-aveiro)', true)}{draft.kind === 'Imóvel' && <Field label="Imóvel anunciado"><select required value={draft.propertyId || ''} onChange={e => set('propertyId', e.target.value)}><option value="">Selecionar</option>{data.properties.map(p => <option key={p.id} value={p.id}>{p.title}</option>)}</select></Field>}</div><QuestionSelector data={data} kind={draft.kind === 'Angariação' ? 'Angariação' : 'Compradores'} value={draft} onChange={fields => setDraft((d: any) => ({ ...d, ...fields }))}/>{input('headline', 'Título público', true)}<Field label="Descrição pública"><textarea value={draft.description || ''} rows={3} onChange={e => set('description', e.target.value)}/></Field>{input('imageUrl', 'URL da fotografia (HTTPS)')}<h3 className="form-section">Destino exclusivo desta página</h3><div className="form-grid">{input('pixelId', 'ID do Pixel / conjunto de dados')}{input('tokenEnv', 'Nome da variável privada (META_TOKEN_…)')}{input('testCode', 'Código de teste Meta (opcional)')}</div><p className="muted">O token é guardado na Vercel. Aqui regista apenas o nome da variável, como META_TOKEN_APARTAMENTO_01. Deixe o código de teste vazio para produção.</p><label className="check-line"><input type="checkbox" checked={draft.published || false} onChange={e => set('published', e.target.checked)}/>Publicar a página</label><label className="check-line"><input type="checkbox" checked={draft.enabled || false} onChange={e => set('enabled', e.target.checked)}/>Ativar o envio de sinais de qualidade para este Pixel</label></>
    </div><footer><button type="button" className="secondary" onClick={() => setDraft(null)}>Cancelar</button><button className="primary" disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button></footer></form></Modal>}
  </>;
}

function OwnerEditor({ original, data, save, busy, transport, close }: {
  original:any; data:MediationData; save:(action:string, data:any, message?:string)=>Promise<any>;
  busy:boolean; transport:Transport; close:()=>void;
}) {
  const [o,update]=useState(()=>original.requestedStage?{...original,stage:original.requestedStage}:original);
  const [tab, setTab] = useState(original.requestedStage?'Triagem':'Ficha');
  const [error, setError] = useState('');
  const [confirming, setConfirming] = useState(false);
  const [slots, setSlots] = useState<{id:string;date:string;time:string;status:string}[]>([]);
  const [cancelSlots, setCancelSlots] = useState(false);
  const body = useRef<HTMLDivElement>(null);
  const pending = useRef(false);
  const existing = !!original.id;
  const fromFunnel = !!o.funnel?.origem;
  const bookings = (data.bookings || []).filter(b => existing && b.ownerId === original.id);
  const snapshot = questionSnapshot(o, 'Angariação');
  const answered = snapshot.questions.filter(q => typeof o.answers?.[q.key] === 'boolean').length;
  const screening = screenOwner(o);
  const valid = screening === 'Elegível';
  const validated = o.callValidatedAt && o.zone === original.zone && o.propertyType === original.propertyType &&
    snapshot.questions.every(q => (o.answers?.[q.key] ?? null) === (original.answers?.[q.key] ?? null));
  const blocking = original.stage === 'Contrato assinado' || original.propertyId
    ? 'Esta lead está protegida porque tem um contrato assinado ou um imóvel associado.'
    : '';
  function confirmRemoval() {
    setError('');
    setCancelSlots(false);
    setSlots(bookings.filter(b=>['Marcada','Confirmada','Reagendar'].includes(b.status))
      .map(({id,date,time,status})=>({id,date,time,status})));
    setConfirming(true);
  }
  const patch = (fields:any) => update((prev:any)=>({...prev,...fields}));
  const set = (key:string,value:any) => patch({[key]:value, ...(['answers','zone','propertyType'].includes(key) ? {validateCall:false} : {})});
  const input = (key:string, label:string, required=false, type='text') =>
    <Field label={label}><input type={type} required={required} min={type==='number' ? 0 : undefined}
      step={type==='number' ? 'any' : undefined} value={o[key] ?? ''}
      onChange={e=>set(key,type==='number' && e.target.value ? Number(e.target.value) : e.target.value)}/></Field>;
  const select = (key:string, label:string, values:string[]) =>
    <Field label={label}><select value={o[key] || values[0]} onChange={e=>set(key,e.target.value)}>
      {values.map(v=><option key={v}>{v}</option>)}
    </select></Field>;
  function navigate(next:string) {
    setTab(next);
    if (body.current) {
      body.current.scrollTop=0;
      const form = body.current.closest('form');
      if (form) form.scrollTop=0;
    }
  }
  function dismiss() {
    if (busy || pending.current) return;
    if (confirming) { setConfirming(false); setError(''); }
    else close();
  }
  async function commit(remove:boolean) {
    if (busy || pending.current || remove !== confirming || (remove && (!existing || blocking || (slots.length && !cancelSlots)))) return;
    pending.current = true;
    setError('');
    try {
      if (remove) {
        await save('trashOwner', {id:original.id,updatedAt:original.updatedAt,confirmDelete:true, cancelBookings:slots}, slots.length ? 'Lead no lixo e agenda atualizada.' : 'Lead movida para o lixo.');
      } else {
        await save('saveOwner',{...o, funnel:undefined, questionSnapshot:undefined,requestedStage:undefined});
      }
      close();
    } catch(e:any) { setError(e.message); }
    finally { pending.current=false; }
  }

  return <Modal title={confirming ? 'Eliminar lead' : existing ? 'Ficha de angariação' : 'Novo proprietário'} onClose={dismiss}>
    {confirming ? <div className="ql-delete">
      <section>
        <span className="ql-warn"><AlertTriangle size={24}/></span>
        <h3>{blocking ? 'Lead protegida' : 'Mover esta lead para o lixo?'}</h3>
        <div className="ql-target"><b>{original.name}</b>
          <p>{original.phone} · {original.propertyType} · {original.zone}</p>
          <small>{originLabel(original,data.campaigns)}</small>
        </div>
        <p>{blocking || 'Pode recuperar esta ficha no Lixo ou eliminá-la definitivamente. As avaliações canceladas não serão remarcadas automaticamente.'}</p>
        {!blocking && slots.length > 0 && <div className="ql-help">
          <strong>Avaliações pendentes</strong>
          {slots.map(b=><p key={b.id}>{b.date.split('-').reverse().join('/')} · {b.time} · {b.status}</p>)}
          <label className="check-line" style={{marginBottom:8,fontSize:13}}>
            <input type="checkbox" checked={cancelSlots} disabled={busy} onChange={e=>setCancelSlots(e.target.checked)}/>
            {slots.length === 1 ? 'Cancelar esta avaliação e libertar o horário' : 'Cancelar estas avaliações e libertar os horários'}
          </label>
          <small>O CRM não envia uma mensagem ao proprietário.</small>
        </div>}
        {error && <div role="alert" className="med-alert">{error}</div>}
      </section>
      <footer>
        <button type="button" className="secondary" autoFocus disabled={busy} onClick={dismiss}>Voltar à ficha</button>
        {!blocking && <button type="button" className="ql-danger" disabled={busy || (slots.length>0 && !cancelSlots)} onClick={()=>commit(true)}>
          <Trash2 size={16}/>{busy ? 'A mover…' : 'Mover para o lixo'}
        </button>}
      </footer>
    </div> : <form className="ql-editor" onSubmit={e=>{ e.preventDefault(); commit(false); }}
      onInvalidCapture={e=>{
        if(tab!=='Ficha'){
          const field=e.target as HTMLInputElement;
          e.preventDefault(); navigate('Ficha');
          requestAnimationFrame(()=>{field.focus();field.reportValidity();});
        }
      }}>
      {existing && <OwnerSummary o={original} campaigns={data.campaigns} bookings={bookings}/>}
      <div className="ql-tabs" role="group" aria-label="Secções da ficha">
        <button type="button" aria-pressed={tab==='Ficha'} onClick={()=>navigate('Ficha')}><UserRound size={16}/>Ficha</button>
        {fromFunnel && <button type="button" aria-pressed={tab==='Candidatura'} onClick={()=>navigate('Candidatura')}><FileText size={16}/>Candidatura</button>}
        <button type="button" aria-pressed={tab==='Triagem'} onClick={()=>navigate('Triagem')}><ClipboardCheck size={16}/>Triagem <span>{answered}/{snapshot.questions.length}</span></button>
      </div>
      <div className="ql-scroll" ref={body}>
        <div hidden={tab!=='Ficha'}>
          <section>
            <h3 className="ql-title"><UserRound size={17}/>Proprietário</h3>
            <div className="ql-grid">
              {input('name','Nome',true)}{input('phone','Telemóvel',true,'tel')}{input('email','Email',false,'email')}
            </div>
          </section>
          <section>
            <h3 className="ql-title"><Home size={17}/>Imóvel</h3>
            <div className="ql-grid">
              {input('zone','Localidade',true)}{select('propertyType','Tipo de imóvel',PROPERTY_TYPES)}
              {input('askingPrice',fromFunnel?'Valor líquido (€)':'Preço pretendido (€)',false,'number')}
            </div>
          </section>
          <section>
            <h3 className="ql-title"><ClipboardCheck size={17}/>Acompanhamento <span>{screening}</span></h3>
            <div className="ql-grid">
              {select('stage','Etapa',OWNER_STAGES)}
              <Field label="Responsável"><select value={o.assignedTo || 'Hugo'} onChange={e=>set('assignedTo',e.target.value)}>
                <option>Hugo</option><option value="Queirós">André</option>
              </select></Field>
              <Field label="Página de origem"><select disabled={existing} value={o.campaignId || ''} onChange={e=>set('campaignId',e.target.value)}>
                <option value="">{o.campaignId ? 'Angariação direta' : originLabel(o,data.campaigns)}</option>
                {data.campaigns.filter(c=>c.kind==='Angariação').map(c=><option key={c.id} value={c.id}>{c.name}</option>)}
              </select></Field>
            </div>
            {fromFunnel && !followUp(o,bookings).done && <label className="check-line"><input type="checkbox" checked={!!o.completeCallback}
              onChange={e=>set('completeCallback',e.target.checked)}/>Já falei com o proprietário</label>}
            <Field label="Notas da equipa"><textarea rows={3} value={o.notes || ''} placeholder="Próximo passo, documentos ou detalhes da conversa" onChange={e=>set('notes',e.target.value)}/></Field>
          </section>
        </div>
        {fromFunnel && tab==='Candidatura' && <ApplicationPanel o={original} bookings={bookings}/>}
        <div hidden={tab!=='Triagem'}>
          <h3 className="ql-title"><ShieldCheck size={17}/>Validação da chamada <span>{screening}</span></h3>
          {original.requestedStage && <p className="ql-help">Etapa selecionada · {o.stage}. Confirme a chamada e guarde para avançar.</p>}
          <progress aria-label="Perguntas respondidas" max={snapshot.questions.length || 1} value={answered}/>
          <p className="ql-caption">{snapshot.name} · v{snapshot.version}</p>
          <div className="ql-questions">
            {snapshot.questions.map((q:any,i:number)=><fieldset key={q.key}>
              <legend>{i+1}. {q.label}</legend>
              <div>{[true,false,null].map(v=><label key={String(v)}>
                <input type="radio" name={q.key} checked={(o.answers?.[q.key] ?? null)===v}
                  onChange={()=>set('answers',{...o.answers,[q.key]:v})}/>
                <span>{v===null ? 'Por confirmar' : v ? 'Sim' : 'Não'}</span>
              </label>)}</div>
            </fieldset>)}
          </div>
          {validated && <p className="ql-help">Chamada validada em {new Date(o.callValidatedAt).toLocaleDateString('pt-PT',{timeZone:'Europe/Lisbon'})}.</p>}
          <label className="check-line"><input type="checkbox" checked={!!o.validateCall} disabled={!valid}
            onChange={e=>set('validateCall',e.target.checked)}/>Confirmei estes dados numa chamada com o proprietário.</label>
          <label className="check-line"><input type="checkbox" checked={!!o.marketingConsent}
            onChange={e=>set('marketingConsent',e.target.checked)}/>Autorização de medição publicitária registada</label>
          <details><summary>Alterar o conjunto de perguntas</summary>
            <QuestionSelector data={data} kind="Angariação" value={o} reassessment onChange={patch}/>
          </details>
          {existing && <QuestionHistory id={o.id} transport={transport}/>}
        </div>
      </div>
      {error && <div role="alert" className="med-alert">{error}</div>}
      <footer>
        {existing && <button type="button" className="ql-remove" disabled={busy} onClick={confirmRemoval}>
          <Trash2 size={16}/>Eliminar lead
        </button>}
        <button type="button" className="secondary" disabled={busy} onClick={dismiss}>Cancelar</button>
        <button type="submit" className="primary" disabled={busy}>{busy ? 'A guardar…' : 'Guardar'}</button>
      </footer>
    </form>}
  </Modal>;
}
