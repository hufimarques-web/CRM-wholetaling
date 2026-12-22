'use client';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Building2, CalendarDays, Check, CheckCircle2, ChevronRight, ClipboardCheck, Copy, Database, ExternalLink, Filter, Handshake, LayoutDashboard, LogOut, Menu, Pencil, Phone, Plus, Radio, RefreshCw, Search, Settings, ShieldCheck, Target, Users, X } from 'lucide-react';
import { BUYER_STAGES, SOURCES, funnelStats, isValidated, matchBuyer, rewardEligible } from './domain.mjs';
import type { Buyer, MediationData, Partner } from './types';
import { EntityEditor, Modal, Field, type Editor } from './editors';
import './workspace.css';
import { AcquisitionWorkspace } from './acquisition-ui';
import { QuestionLibrary } from './question-ui';
import { indexBookings, ownerMetrics } from './followup';
import { AgendaView } from './agenda-ui';
import { FunnelAnalyticsView } from './funnel-analytics-ui';
import './questions.css';
import './navigation.css';
import './studio.css';
import './dimensional.css';
import './themes.css';
import { CrmThemeProvider, ThemeSwitch, BrandMark, EmptyIllustration, useCrmTheme } from './theme';

export const money = (n: number) => new Intl.NumberFormat('pt-PT', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }).format(n || 0);
export const date = (value?: string) => value ? new Intl.DateTimeFormat('pt-PT', { day: '2-digit', month: 'short', year: 'numeric' }).format(new Date(value)) : '—';
export const userLabel = (user: string) => user === 'Queirós' ? 'André' : user;
const tabs = [
  { id: 'overview', label: 'Hoje', icon: LayoutDashboard },
  { id: 'screening', label: 'Por qualificar', icon: ClipboardCheck },
  { id: 'buyers', label: 'Qualificados', icon: Users },
  { id: 'properties', label: 'Carteira de imóveis', icon: Building2 },
  { id: 'owners', label: 'Angariação', icon: Handshake },
  { id: 'agenda', label: 'Agenda de avaliações', icon: CalendarDays },
  { id: 'campaigns', label: 'Páginas e anúncios', icon: Radio },
  { id: 'questions', label: 'Banco de perguntas', icon: ClipboardCheck },
  { id: 'launches', label: 'Lançamentos', icon: CalendarDays },
  { id: 'partners', label: 'Parceiros', icon: Handshake },
  { id: 'referrals', label: 'Indicações e prémios', icon: ArrowDownLeft },
  { id: 'bank', label: 'Sem enquadramento', icon: Database },
  { id: 'results', label: 'Resultados', icon: Target },
  { id: 'funnel', label: 'Funil', icon: Target },
  { id: 'meta', label: 'Envios à Meta', icon: Radio }
] as const;
type Tab = typeof tabs[number]['id'];
const areas: { id: string; label: string; icon: typeof Users; tabs: Tab[]; description: string }[] = [
  { id: 'today', label: 'Hoje', icon: LayoutDashboard, tabs: ['overview'], description: 'O que precisa da sua atenção.' },
  { id: 'contacts', label: 'Compradores', icon: Users, tabs: ['screening', 'buyers', 'bank'], description: 'Qualifique os contactos e acompanhe quem está pronto para comprar.' },
  { id: 'portfolio', label: 'Imóveis', icon: Building2, tabs: ['owners', 'agenda', 'properties', 'launches'], description: 'Angariação contínua de proprietários. Carteira e lançamentos de cada imóvel.' },
  { id: 'network', label: 'Rede de parceiros', icon: Handshake, tabs: ['partners', 'referrals'], description: 'Quem indica compradores e os prémios de cada negócio.' },
  { id: 'results', label: 'Resultados', icon: Target, tabs: ['results'], description: 'Veja de onde vêm os contactos e quais chegam à venda.' },
  { id: 'funnel', label: 'Funil', icon: Filter, tabs: ['funnel'], description: 'Até onde as pessoas vão no funil e no vídeo, e onde desistem.' },
  { id: 'settings', label: 'Configurações', icon: Settings, tabs: ['campaigns', 'questions', 'meta'], description: 'Prepare as páginas, as perguntas e a ligação à Meta.' }
];
export type Transport = (action?: string, data?: any) => Promise<any>;
async function server(action?: string, data?: any) {
  const response = await fetch('/api/mediation', action ? { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action, data }) } : { cache: 'no-store' });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Não foi possível concluir.');
  return result;
}
export function Badge({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: string }) { return <span className={`med-badge ${tone}`}>{children}</span>; }
function Empty({ title, detail }: { title: string; detail?: string }) { return <div className="med-empty"><EmptyIllustration/><h3>{title}</h3>{detail && <p>{detail}</p>}</div>; }

export default function Workspace(props: { previewData?: MediationData; previewTransport?: Transport }) {
  return <CrmThemeProvider><WorkspaceContent {...props}/></CrmThemeProvider>;
}
function WorkspaceContent({ previewData, previewTransport }: { previewData?: MediationData; previewTransport?: Transport }) {
  const { theme } = useCrmTheme();
  const [session, setSession] = useState<string | null>(previewData ? 'Hugo' : null);
  const [checking, setChecking] = useState(!previewData);
  const [data, setData] = useState<MediationData | null>(previewData || null);
  const [tab, setTab] = useState<Tab>('overview');
  const [search, setSearch] = useState(''), [source, setSource] = useState('Todas as origens'), [stage, setStage] = useState('Todas as etapas');
  const [mobileMenu, setMobileMenu] = useState(false), [editor, setEditor] = useState<Editor | null>(null);
  const [activeLaunch, setActiveLaunch] = useState<string | null>(null), [rewardConfirm, setRewardConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [notice, setNotice] = useState(''), [legacyOpen, setLegacyOpen] = useState(false);
  const transport = previewTransport || server;
  const refresh = useCallback(async () => { try { setData(await transport()); setError(''); } catch (e: any) { setError(e.message); } }, [transport]);
  useEffect(() => { if (previewData) return; let live = true;
    fetch('/api/auth/session', { cache: 'no-store' }).then(async r => { if (r.ok && live) setSession((await r.json()).user); }).catch(() => {}).finally(() => { if (live) setChecking(false); });
    return () => { live = false; }; }, [previewData]);
  useEffect(() => { if (!session) return; refresh(); const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30000); return () => clearInterval(timer); }, [session, refresh]);
  async function mutate(action: string, values: any, message = 'Alterações guardadas.') {
    setBusy(true); setError('');
    try { const result = await transport(action, values); await refresh(); setNotice(message); return result; }
    catch (e: any) { setError(e.message); throw e; } finally { setBusy(false); }
  }
  async function logout() { const r = await fetch('/api/auth/session', { method: 'DELETE' }); if (r.ok) { setSession(null); setData(null); } else setError('Não foi possível terminar a sessão.'); }
  async function copyLink(partner?: Partner) { try { await navigator.clipboard.writeText(`${window.location.origin}/comprar${partner ? `?ref=${partner.code}` : ''}`); setNotice('Ligação copiada.'); } catch { setError('Não foi possível copiar a ligação.'); } }
  const [ownerFilter, setOwnerFilter] = useState('Todas as origens');
  const [agendaOwner, setAgendaOwner] = useState('');
  const [openOwnerId, setOpenOwnerId] = useState('');
  const navigate = (next: Tab, filter = 'Todas as origens') => { setAgendaOwner(''); setOpenOwnerId(''); setOwnerFilter(filter); setTab(next); setMobileMenu(false); setSearch(''); setStage('Todas as etapas'); setSource('Todas as origens'); };
  const addBuyer = () => setEditor({ kind: 'buyer', data: { name: '', phone: '', zones: [], propertyTypes: [], answers: {}, assignedTo: session || 'Hugo' } });
  const openBuyer = (buyer: Buyer) => setEditor({ kind: 'buyer', data: buyer });
  const hasNewOrigin = (b: Buyer) => data?.acquisitions.some(a => a.buyerId === b.id && a.screening === 'Elegível' && (!b.callValidatedAt || new Date(a.createdAt) > new Date(b.callValidatedAt)));
  const selectedBuyers = useMemo(() => (data?.buyers || []).filter(b => {
    if (tab === 'screening' && ((isValidated(b) && !hasNewOrigin(b)) || b.stage === 'Base de informação')) return false;
    if (tab === 'buyers' && !isValidated(b)) return false;
    if (tab === 'bank' && b.stage !== 'Base de informação') return false;
    if (source !== 'Todas as origens' && b.source !== source) return false;
    if (stage !== 'Todas as etapas' && b.stage !== stage) return false;
    return `${b.name} ${b.phone} ${b.email || ''} ${b.zones.join(' ')}`.toLocaleLowerCase('pt').includes(search.toLocaleLowerCase('pt'));
  }), [data, tab, source, stage, search]);
  if (checking) return <div className="med-root med-loading"><RefreshCw className="spin"/>A verificar a sessão…</div>;
  if (!session) return <Login onLogin={setSession}/>;
  const qualified = data?.buyers.filter(isValidated) || [], pending = data?.buyers.filter(b => (!isValidated(b) || hasNewOrigin(b)) && b.stage !== 'Base de informação') || [];
  const sold2027 = data?.buyers.filter(b => b.stage === 'Vendido' && b.soldAt?.startsWith('2027')).length || 0;
  const title = tabs.find(t => t.id === tab)!.label;
  const area = areas.find(a => a.tabs.includes(tab))!;
  const ownerPending = data?.owners.filter(o => !o.callValidatedAt && o.stage !== 'Base de informação') || [];
  const queue = ownerMetrics(data?.owners || [], indexBookings(data?.bookings || []));
  const callbackCount = queue.calls;
  const hojeISO = new Date().toISOString().slice(0, 10);
  const proximasAvaliacoes = (data?.bookings || []).filter(b => b.date >= hojeISO && !['Cancelada', 'Realizada'].includes(b.status)).sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time));
  const launch = data?.launches.find(l => l.id === activeLaunch), reward = data?.referrals.find(r => r.id === rewardConfirm);
  return <div className="med-root">
    {mobileMenu && <button className="sidebar-shade" aria-label="Fechar navegação" onClick={() => setMobileMenu(false)}/>}
    <aside className={`med-sidebar ${mobileMenu ? 'open' : ''}`}>
      <a className="med-brand" href="#" onClick={e => { e.preventDefault(); navigate('overview'); }}><BrandMark/></a>
      <div className="workspace-label">ESPAÇO COMERCIAL <span>2027</span></div>
      <nav aria-label="Navegação principal">{areas.map(item => <button key={item.id} className={area.id === item.id ? 'selected' : ''} aria-current={area.id === item.id ? 'page' : undefined} onClick={() => navigate(item.tabs[0])}><item.icon size={19}/><span>{item.label}</span>{item.id === 'contacts' && pending.length > 0 && <b aria-label={`${pending.length} por qualificar`}>{pending.length}</b>}</button>)}</nav>
      <div className="sidebar-goal"><div><Target size={16}/><span>Objetivo 2027</span><strong>{sold2027}/65</strong></div><progress max="65" value={sold2027}/><small>Vendas concluídas</small></div>
      <div className="sidebar-user"><span className="avatar">{userLabel(session)[0]}</span><div><strong>{userLabel(session)}</strong><small>Equipa comercial</small></div><button className="icon-button" title="Terminar sessão" aria-label="Terminar sessão" onClick={logout}><LogOut size={17}/></button></div>
    </aside>
    <div className="med-body"><header className="med-topbar"><div><button className="icon-button mobile-only" aria-label="Abrir navegação" onClick={() => setMobileMenu(true)}><Menu size={21}/></button><span className="breadcrumb">{area.label}{area.tabs.length > 1 && <><ChevronRight size={14}/><strong>{title}</strong></>}</span></div><div><ThemeSwitch/><span className="region-label"><span className="status-dot"/>Aveiro e região</span><button className="icon-button" title="Atualizar dados" aria-label="Atualizar dados" onClick={refresh}><RefreshCw size={17}/></button><span className="avatar small">{userLabel(session)[0]}</span></div></header>
    <main className="med-main">
      {previewData && <div className="med-notice">Pré-visualização local · dados fictícios · nenhum evento enviado à Meta.</div>}
      {error && <div className="med-alert" role="alert"><span>{error}</span><button className="icon-button" title="Fechar aviso" onClick={() => setError('')}><X size={16}/></button></div>}
      {notice && <div className="med-notice" role="status"><CheckCircle2 size={17}/><span>{notice}</span><button className="icon-button" title="Fechar aviso" onClick={() => setNotice('')}><X size={16}/></button></div>}
      {!data ? <><Empty title={error ? 'Não foi possível carregar o CRM' : 'A carregar o espaço comercial…'}/>{error && <button className="secondary" onClick={refresh}>Tentar novamente</button>}</> : <>
        <div className="page-heading"><div><div className="eyebrow">QAMAR PROPERTIES · {theme === 'gotham' ? 'CENTRO DE OPERAÇÕES' : 'ESPAÇO DA EQUIPA'}</div><h1>{tab === 'overview' ? `Bom trabalho, ${userLabel(session)}.` : tab === 'owners' || tab === 'agenda' ? title : area.label}</h1><p>{tab === 'owners' ? 'Acompanhe cada proprietário desde a candidatura até ao contrato.' : tab === 'agenda' ? 'Disponibilidade da equipa e avaliações no imóvel, em hora de Lisboa.' : area.tabs.length > 1 ? area.description : ({ results: 'Acompanhe o funil e a conversão de cada origem.', questions: 'Conjuntos reutilizáveis, regras de qualificação e versões preservadas.', owners: 'Proprietários, chamadas e contratos de mediação.', agenda: 'Avaliações marcadas no funil e pela equipa.', campaigns: 'Angariação contínua e anúncios de cada imóvel, com origens separadas.', overview: 'Comece pelos contactos pendentes. Depois, acompanhe os próximos negócios.', screening: 'Contactos recebidos e chamadas por validar.', buyers: 'Uma lista única, mesmo quando o imóvel anunciado não é o certo.', properties: 'Angariações, mediação e construção de raiz.', launches: 'Primeiro a lista. Depois o mercado.', partners: 'A rede que traz os próximos compradores.', referrals: 'Da indicação ao CPCV, com cada prémio acompanhado.', bank: 'Contactos sem enquadramento atual, preservados para acompanhamento.', meta: 'Só a qualidade confirmada pela equipa gera um sinal.', funnel: 'Até onde as pessoas vão no funil e no vídeo, e onde desistem.' })[tab]}</p></div><div className="heading-actions">
          {['overview', 'screening', 'buyers', 'bank'].includes(tab) && <><button className="secondary" onClick={() => copyLink()}><Copy size={16}/>Link de compradores</button><button className="primary" onClick={addBuyer}><Plus size={17}/>Novo comprador</button></>}
          {tab === 'properties' && <button className="primary" onClick={() => setEditor({ kind: 'property', data: {} })}><Plus size={17}/>Novo imóvel</button>}
          {tab === 'partners' && <button className="primary" onClick={() => setEditor({ kind: 'partner', data: { kind: 'Profissional', reward: 2000, active: true } })}><Plus size={17}/>Novo parceiro</button>}
          {tab === 'launches' && <button className="primary" disabled={!data.properties.length} onClick={() => setEditor({ kind: 'launch', data: { status: 'Planeado' } })}><Plus size={17}/>Agendar lançamento</button>}
        </div></div>
        {area.tabs.length > 1 && <nav className="section-tabs" aria-label={`Secções de ${area.label}`}>{area.tabs.map(id => { const item = tabs.find(t => t.id === id)!; return <button key={id} aria-current={tab === id ? 'page' : undefined} className={tab === id ? 'active' : ''} onClick={() => navigate(id)}>{item.label}{id === 'screening' && pending.length > 0 && <span>{pending.length}</span>}</button>; })}</nav>}
        {(tab === 'owners' || tab === 'campaigns') && <AcquisitionWorkspace key={tab + ownerFilter} initialFilter={ownerFilter} initialOwner={openOwnerId ? data.owners.find(o => o.id === openOwnerId) : undefined}
          openAgenda={o => { navigate('agenda'); setAgendaOwner(o.id); }} mode={tab} data={data} save={mutate} busy={busy} transport={transport}/>}
        {tab === 'agenda' && <AgendaView data={data} save={mutate} busy={busy} initialOwnerId={agendaOwner}
          openOwner={id => { navigate('owners'); setOpenOwnerId(id); }}/>}
        {tab === 'questions' && <QuestionLibrary data={data} save={mutate} busy={busy}/>}
        {tab === 'overview' && <>
          <div className="acquisition-pulse dimensional-hero"><div className="hero-copy"><span className="hero-kicker">PROPRIETÁRIOS · REGIÃO DE AVEIRO</span><h2>Angariação</h2>
          <p>{ownerPending.length} por validar · {queue.booked} com avaliação</p>
          <div className="q-priorities">
            <button type="button" onClick={() => navigate('owners','Chamada pedida')}>{queue.calls} {queue.calls === 1 ? 'chamada pedida' : 'chamadas pedidas'}</button>
            <button type="button" onClick={() => navigate('owners','Sem marcação')}>{queue.unbooked} sem marcação</button>
            {queue.reschedule > 0 && <button type="button" onClick={() => navigate('owners','Reagendar')}>{queue.reschedule} a reagendar</button>}
          </div>
          <button className="secondary" onClick={() => navigate('owners')}>Acompanhar angariações <ArrowRight size={16}/></button></div><div className="hero-object" aria-hidden="true"><img src={`/images/crm/${theme === 'gotham' ? 'gotham-architecture' : 'architecture-copper'}.webp`} srcSet={`/images/crm/${theme === 'gotham' ? 'gotham-architecture' : 'architecture-copper'}-small.webp 480w, /images/crm/${theme === 'gotham' ? 'gotham-architecture' : 'architecture-copper'}.webp 960w`} sizes="(max-width: 760px) 300px, 420px" width={960} height={640} alt="" fetchPriority="high" decoding="async"/></div></div>
          <div className="metric-band">{[
            { label: 'Compradores qualificados', value: qualified.length, sub: 'Chamada validada', icon: Users, color: 'green' },
            { label: 'Por contactar', value: pending.length, sub: 'Compradores por qualificar', icon: Phone, color: 'amber' },
            { label: 'Imóveis ativos', value: data.properties.filter(p => !['Vendido', 'Suspenso'].includes(p.stage)).length, sub: 'Mediação e construção', icon: Building2, color: 'blue' },
            { label: 'Vendas em 2027', value: `${sold2027} / 65`, sub: 'Objetivo anual', icon: Target, color: 'violet' }
          ].map(m => <div className="metric" key={m.label}><div><span>{m.label}</span><m.icon size={18} className={m.color}/></div><strong>{m.value}</strong><small>{m.sub}</small></div>)}</div>
          <div className="today-layout"><section className="work-card"><div className="section-heading"><h2>Começar por aqui</h2><span>Próximas ações</span></div><div className="work-actions">
            <button onClick={() => navigate('screening')}><span className="work-icon"><Phone size={21}/></span><span><strong>Qualificar compradores</strong><small>{pending.length} contactos por analisar ou validar</small></span><ArrowRight size={18}/></button>
            {callbackCount > 0 && <button onClick={() => navigate('owners', 'Chamada pedida')}><span className="work-icon"><Phone size={21}/></span><span><strong>Pedidos de chamada</strong><small>{callbackCount} por responder · Funil Qamar</small></span><ArrowRight size={18}/></button>}
            <button onClick={() => navigate('owners')}><span className="work-icon"><Handshake size={21}/></span><span><strong>Falar com proprietários</strong><small>{ownerPending.length} angariações por validar</small></span><ArrowRight size={18}/></button>
            <button onClick={() => navigate('agenda')}><span className="work-icon"><CalendarDays size={21}/></span><span><strong>Avaliações marcadas</strong><small>{proximasAvaliacoes.length ? `${proximasAvaliacoes.length} por fazer · próxima a seguir` : 'Nenhuma marcada de momento'}</small></span><ArrowRight size={18}/></button>
            <button onClick={() => navigate('properties')}><span className="work-icon"><Building2 size={21}/></span><span><strong>Encontrar compradores para os imóveis</strong><small>Consulte a carteira e as correspondências</small></span><ArrowRight size={18}/></button>
          </div></section><div className="work-card"><section><div className="section-heading"><h2>A seguir</h2><button className="text-button" onClick={() => navigate('screening')}>Ver fila <ArrowRight size={15}/></button></div>{pending.length ? pending.slice(0, 4).map(b => <button className="followup-row" key={b.id} onClick={() => openBuyer(b)}><span className="avatar">{b.name[0]}</span><div><strong>{b.name}</strong><small>{b.zones.join(', ') || 'Zona por confirmar'}</small></div><ChevronRight size={17}/></button>) : <Empty title="Sem chamadas pendentes"/>}</section></div></div>
          <div className="section-heading"><h2>Próximos lançamentos</h2><button className="text-button" onClick={() => navigate('launches')}>Ver calendário <ArrowRight size={15}/></button></div><div className="launch-preview">{data.launches.filter(l => l.status === 'Planeado').slice(0, 3).map(l => { const p = data.properties.find(p => p.id === l.propertyId); return <button key={l.id} onClick={() => { setActiveLaunch(l.id); navigate('launches'); }}><CalendarDays size={20}/><div><strong>{p?.title}</strong><small>{date(l.scheduledAt)} · {data.buyers.filter(b => p && matchBuyer(b, p)).length} compradores compatíveis</small></div><ArrowUpRight size={18}/></button>; })}{!data.launches.some(l => l.status === 'Planeado') && <Empty title="Ainda não há lançamentos agendados"/>}</div>

        </>}
        {tab === 'results' && <>
          <div className="metric-band three"><div className="metric"><span>Contactos de compradores</span><strong>{data.buyers.length}</strong><small>Todas as origens</small></div><div className="metric"><span>Compradores qualificados</span><strong>{qualified.length}</strong><small>Chamada validada pela equipa</small></div><div className="metric"><span>Vendas em 2027</span><strong>{sold2027} / 65</strong><small>Objetivo anual</small></div></div>
          <div className="report-card"><section><div className="section-heading"><h2>Funil por origem</h2><span>Meta Ads · parceiros · referenciação</span></div><div className="table-wrap"><table><thead><tr><th>Origem</th><th>Contactos</th><th>Validados</th><th>CPCV</th><th>Vendas</th><th>Taxa</th></tr></thead><tbody>{funnelStats(data.buyers).map(r => <tr key={r.source}><td><span className={`source-dot ${r.source === 'Meta Ads' ? 'blue' : r.source === 'Parceiro profissional' ? 'green' : 'violet'}`}/>{r.source}</td><td>{r.total}</td><td>{r.qualified}</td><td>{r.cpcv}</td><td>{r.sold}</td><td>{r.total ? `${(r.sold / r.total * 100).toFixed(1)}%` : '—'}</td></tr>)}</tbody></table></div><div className="baseline">Referência inicial: 1 venda / 200 leads (0,5%). Taxas acima calculadas com os registos do CRM.</div></section></div>
          <div className="integration-strip"><Radio size={21}/><div><strong>{data.meta.configured && data.meta.enabled ? 'Meta: integração configurada' : 'Meta: ligação por configurar'}</strong><span>{data.events.filter(e => e.status === 'sent').length} eventos aceites em produção · {data.events.filter(e => ['pending', 'failed'].includes(e.status)).length} em espera</span></div><button className="secondary" onClick={() => navigate('meta')}>Consultar envios <ArrowRight size={15}/></button></div>
        </>}
        {['screening', 'buyers', 'bank'].includes(tab) && <>
          <div className="workflow-guide"><strong>{tab === 'screening' ? '1. Confirme as respostas numa chamada' : tab === 'buyers' ? '2. Acompanhe a visita, a proposta e o CPCV' : 'Contactos para retomar mais tarde'}</strong><p>{tab === 'screening' ? 'Abra a ficha, confirme os critérios e valide a chamada. Os contactos elegíveis passam para Qualificados.' : tab === 'buyers' ? 'Abra a ficha para atualizar a etapa e associar o imóvel. O CRM prepara o sinal para o Pixel da origem.' : 'Aqui ficam os compradores sem enquadramento atual. Não geram sinal de qualidade para a Meta.'}</p></div><div className="list-summary"><Badge tone={tab === 'buyers' ? 'green' : 'neutral'}>{selectedBuyers.length} contactos</Badge><span>{tab === 'screening' ? 'Triagem → chamada → qualificação' : tab === 'bank' ? 'Sem envio de sinal de qualidade à Meta' : 'Critérios confirmados na chamada'}</span></div>
          <div className="filterbar"><label className="search-field"><Search size={17}/><input aria-label="Pesquisar compradores" value={search} onChange={e => setSearch(e.target.value)} placeholder="Nome, telefone ou localização"/></label><select aria-label="Filtrar origem" value={source} onChange={e => setSource(e.target.value)}>{['Todas as origens', ...SOURCES].map(s => <option key={s}>{s}</option>)}</select><select aria-label="Filtrar etapa" value={stage} onChange={e => setStage(e.target.value)}>{['Todas as etapas', ...BUYER_STAGES].map(s => <option key={s}>{s}</option>)}</select></div>
          <div className="table-wrap"><table className="buyer-table"><thead><tr><th>Comprador</th><th>Procura</th><th>Orçamento</th><th>Financiamento</th><th>Origem</th><th>Etapa</th><th>Responsável</th><th/></tr></thead><tbody>{selectedBuyers.map(b => <tr key={b.id}><td><button className="name-button" onClick={() => openBuyer(b)}><span className="avatar">{b.name[0]}</span><span><strong>{b.name}</strong><small>{b.phone}</small></span></button></td><td>{b.propertyTypes.join(', ') || 'Por definir'}<small>{b.zones.join(', ') || 'Zona por definir'}</small></td><td className="numeric">{b.budget ? money(b.budget) : 'Por definir'}</td><td><Badge tone={['Aprovado', 'Pré-aprovado', 'Capitais próprios'].includes(b.financeStatus) ? 'green' : 'amber'}>{b.financeStatus}</Badge></td><td>{b.source}</td><td><Badge tone={isValidated(b) ? 'green' : 'neutral'}>{b.stage}</Badge></td><td>{userLabel(b.assignedTo)}</td><td><button className="icon-button" title={`Abrir ${b.name}`} aria-label={`Abrir ${b.name}`} onClick={() => openBuyer(b)}><ArrowUpRight size={18}/></button></td></tr>)}</tbody></table>{!selectedBuyers.length && <Empty title="Nenhum contacto nesta lista" detail={search ? 'Não foram encontrados resultados para a pesquisa.' : undefined}/>}</div>
        </>}
        {tab === 'bank' && <><details className="legacy-section"><summary>Interessados anteriores preservados ({data.legacyBuyers.length})</summary><div className="table-wrap"><table><thead><tr><th>Nome</th><th>Telefone</th><th>Estado anterior</th><th/></tr></thead><tbody>{data.legacyBuyers.map(b => <tr key={b.id}><td>{b.nome}</td><td>{b.telefone}</td><td>{b.fase}</td><td><button className="text-button" onClick={() => setEditor({kind:'buyer',data:{name:b.nome,phone:b.telefone,email:b.email,notes:'Contacto anterior. Critérios de compra a confirmar.',answers:{},zones:[],propertyTypes:[]}})}>Preparar qualificação</button></td></tr>)}</tbody></table></div></details></>}
        {tab === 'properties' && <>
          <div className="filterbar"><label className="search-field"><Search size={17}/><input aria-label="Pesquisar imóveis" placeholder="Imóvel ou localização" value={search} onChange={e => setSearch(e.target.value)}/></label><button className="secondary" onClick={() => setLegacyOpen(!legacyOpen)}><Database size={16}/>Proprietários anteriores ({data.legacyOwners.length})</button></div>
          {legacyOpen && <section className="legacy-section"><div className="section-heading"><h2>Contactos preservados</h2></div><div className="table-wrap"><table><thead><tr><th>Proprietário</th><th>Localização</th><th>Imóvel</th><th/></tr></thead><tbody>{data.legacyOwners.map(l => <tr key={l.id}><td>{l.nomeProprietario}<small>{l.telefone}</small></td><td>{l.moradaZona || l.freguesia}</td><td>{l.tipoImovel}</td><td><button className="text-button" onClick={() => setEditor({ kind: 'property', data: { legacyLeadId: l.id, ownerName: l.nomeProprietario, ownerPhone: l.telefone, title: `${l.tipoImovel} · ${l.moradaZona || l.freguesia}`, zone: l.freguesia === 'Por confirmar' ? '' : l.freguesia, propertyType: ['Moradia', 'Apartamento', 'Terreno', 'Prédio'].includes(l.tipoImovel) ? l.tipoImovel : 'Moradia', price: l.mediacaoPrecoVenda || 0, description: 'Preço de comercialização a confirmar com o proprietário.' } })}>Preparar angariação <ArrowRight size={15}/></button></td></tr>)}</tbody></table></div></section>}
          <div className="property-grid">{data.properties.filter(p => `${p.title} ${p.zone}`.toLowerCase().includes(search.toLowerCase())).map(p => <article className="property-item" key={p.id}><div className="property-head"><span className="property-symbol"><Building2 size={25}/></span><Badge tone={p.business === 'Construção de raiz' ? 'blue' : 'green'}>{p.business}</Badge><button className="icon-button" title={`Editar ${p.title}`} onClick={() => setEditor({ kind: 'property', data: p })}><Pencil size={16}/></button></div><h2>{p.title}</h2><p>{p.zone} · {p.propertyType}{p.bedrooms ? ` · T${p.bedrooms}` : ''}</p><strong className="property-price">{money(p.price)}</strong><div className="property-meta"><Badge>{p.stage}</Badge><span>{p.commission ? `${p.commission}% comissão` : 'Comissão por definir'}</span></div><footer><Users size={17}/><strong>{data.buyers.filter(b => matchBuyer(b, p)).length}</strong><span>compradores compatíveis</span><button className="icon-button" title="Agendar lançamento" onClick={() => setEditor({ kind: 'launch', data: { propertyId: p.id, status: 'Planeado' } })}><CalendarDays size={18}/></button></footer></article>)}</div>{!data.properties.length && <Empty title="A carteira começa com o próximo imóvel"/>}
        </>}
        {tab === 'launches' && <>
          <div className="launch-list">{data.launches.map(l => { const p = data.properties.find(p => p.id === l.propertyId); return <article key={l.id} className={`launch-row ${activeLaunch === l.id ? 'active' : ''}`}><CalendarDays size={25}/><div><h2>{p?.title || 'Imóvel'}</h2><p>Lançamento: {date(l.scheduledAt)} · Objetivo comprador: {date(new Date(new Date(l.scheduledAt).getTime() + 30 * 86400000).toISOString())}</p></div><Badge tone="blue">{data.buyers.filter(b => p && matchBuyer(b, p)).length} compatíveis</Badge><Badge>{l.status}</Badge><button className="secondary" onClick={() => setActiveLaunch(activeLaunch === l.id ? null : l.id)}>Ver lista <ChevronRight size={16}/></button><button className="icon-button" title="Editar lançamento" onClick={() => setEditor({ kind: 'launch', data: l })}><Pencil size={16}/></button></article>; })}</div>
          {!data.launches.length && <Empty title="Sem lançamentos agendados" detail="O objetivo de 30 dias é uma meta comercial, não uma garantia de venda."/>}
          {launch && <section><div className="section-heading"><h2>Compradores para este lançamento</h2><span>{launch.contactedIds.length} contactos registados</span></div>{data.buyers.filter(b => { const p = data.properties.find(p => p.id === launch.propertyId); return p && matchBuyer(b, p); }).map(b => <div className="match-row" key={b.id}><button className="name-button" onClick={() => openBuyer(b)}>{b.name}</button><span>{money(b.budget)}</span><a className="secondary" href={`tel:${b.phone}`}><Phone size={15}/>Ligar</a><button className="secondary" disabled={busy || launch.contactedIds.includes(b.id)} onClick={() => mutate('recordLaunchContact', { id: launch.id, buyerId: b.id }, 'Contacto registado.').catch(() => {})}><Check size={15}/>{launch.contactedIds.includes(b.id) ? 'Contactado' : 'Marcar contacto'}</button></div>)}</section>}
        </>}
        {tab === 'funnel' && <FunnelAnalyticsView/>}
        {tab === 'partners' && <div className="table-wrap"><table><thead><tr><th>Parceiro</th><th>Motor</th><th>Especialidade</th><th>Indicações</th><th>Prémio acordado</th><th>Estado</th><th>Ligação pessoal</th><th/></tr></thead><tbody>{data.partners.map(p => <tr key={p.id}><td><strong>{p.name}</strong><small>{p.phone || p.email}</small></td><td>{p.kind === 'Profissional' ? 'Parceiros profissionais' : 'Referenciação pública'}</td><td>{p.specialty || '—'}</td><td>{data.referrals.filter(r => r.partnerId === p.id).length}</td><td>{money(p.reward)}</td><td><Badge tone={p.active ? 'green' : 'neutral'}>{p.active ? 'Ativo' : 'Inativo'}</Badge></td><td><button className="secondary" disabled={!p.active} onClick={() => copyLink(p)}><Copy size={15}/>Copiar link</button></td><td><button className="icon-button" title={`Editar ${p.name}`} onClick={() => setEditor({ kind: 'partner', data: p })}><Pencil size={16}/></button></td></tr>)}</tbody></table>{!data.partners.length && <Empty title="Ainda não há parceiros registados"/>}</div>}
        {tab === 'referrals' && <><div className="metric-band three"><div className="metric"><span>Indicações recebidas</span><strong>{data.referrals.length}</strong></div><div className="metric"><span>Prémios elegíveis por pagar</span><strong>{money(data.referrals.filter(r => !r.paidAt && data.buyers.some(b => b.id === r.buyerId && rewardEligible(b))).reduce((s, r) => s + r.reward, 0))}</strong></div><div className="metric"><span>Pagamentos registados</span><strong>{money(data.referrals.filter(r => r.paidAt).reduce((s, r) => s + r.reward, 0))}</strong></div></div><div className="table-wrap"><table><thead><tr><th>Comprador</th><th>Indicado por</th><th>Etapa</th><th>Prémio</th><th>Pagamento</th><th/></tr></thead><tbody>{data.referrals.map(r => { const b = data.buyers.find(b => b.id === r.buyerId); return <tr key={r.id}><td>{b?.name}</td><td>{data.partners.find(p => p.id === r.partnerId)?.name}</td><td>{b?.stage}</td><td>{money(r.reward)}</td><td><Badge tone={r.paidAt ? 'green' : b && rewardEligible(b) ? 'amber' : 'neutral'}>{r.paidAt ? `Pago · ${date(r.paidAt)}` : b && rewardEligible(b) ? 'Elegível' : 'Aguarda CPCV e sinal'}</Badge></td><td>{!r.paidAt && <button className="secondary" disabled={!b || !rewardEligible(b) || busy} onClick={() => setRewardConfirm(r.id)}>Registar pagamento</button>}</td></tr>; })}</tbody></table>{!data.referrals.length && <Empty title="Ainda não há indicações"/>}</div></>}
        {tab === 'meta' && <>
          <div className="meta-state"><Radio size={28}/><div><h2>{data.meta.configured ? data.meta.enabled ? data.meta.testMode ? 'Modo de teste' : 'Envio em produção configurado' : 'Integração configurada, envio desativado' : 'À espera do Pixel e do token'}</h2><p>{'Consulte o destino de cada página em Páginas e anúncios.'}</p></div><Badge tone={data.meta.configured && data.meta.enabled ? 'green' : 'amber'}>{data.meta.configured && data.meta.enabled ? 'Configurada' : 'Por ligar'}</Badge></div>
          <div className="meta-layout"><section><h2>Configuração</h2><ol className="setup-list"><li>Criar ou selecionar o conjunto de dados no Gestor de Eventos.</li><li>Configurar o ID e o token privado na Vercel.</li><li>Validar um evento em teste antes de ativar a produção.</li><li>Selecionar o evento de qualidade na campanha, quando disponível.</li></ol><div className="env-list">{['META_TOKEN_ANGARIACAO', 'META_TOKEN_IMOVEL_01', 'META_API_VERSION'].map(key => <code key={key}>{key}</code>)}</div><a className="secondary" href="https://business.facebook.com/events_manager2/" target="_blank" rel="noreferrer">Gestor de Eventos <ExternalLink size={15}/></a></section><section><h2>Regras do sinal</h2><ul className="signal-rules"><li><CheckCircle2 size={18}/>Perguntas eliminatórias aprovadas</li><li><CheckCircle2 size={18}/>Chamada validada pela equipa</li><li><CheckCircle2 size={18}/>Autorização de medição registada</li><li><ShieldCheck size={18}/>Sem orçamento, crédito ou notas enviados à Meta</li></ul><p className="muted">Compradores: QualifiedLead · Schedule · Proposal · CPCV<br/>Angariação: QualifiedOwner · OwnerMeeting · ListingAgreement</p><p className="muted">A aceitação pela API não garante correspondência com anúncios nem otimização. Testes não contam como envios em produção.</p></section></div>
          <div className="section-heading"><h2>Registo de envios</h2><button className="secondary" disabled={busy || !data.meta.configured || !data.meta.enabled} onClick={() => mutate('processMeta', {}, 'Fila processada. Consulte os estados dos eventos.').catch(() => {})}><RefreshCw size={16}/>Processar pendentes</button></div><div className="table-wrap"><table><thead><tr><th>Contacto / página / Pixel</th><th>Evento</th><th>Data real</th><th>Estado</th><th>Tentativas</th><th>Detalhe</th></tr></thead><tbody>{data.events.map(e => <tr key={e.id}><td>{data.buyers.find(b => b.id === e.buyerId)?.name || data.owners.find(o => o.id === e.ownerId)?.name || 'Contacto'}<small>{data.campaigns.find(c => c.id === e.campaignId)?.name} · {e.pixelId}</small></td><td><code>{e.eventName}</code></td><td>{date(e.eventTime)}</td><td><Badge tone={e.status === 'sent' ? 'green' : e.status === 'failed' ? 'red' : 'neutral'}>{{ pending: 'Pendente', processing: 'A enviar', sent: 'Aceite pela Meta', failed: 'Falhou', test_sent: 'Aceite em teste', cancelled: 'Cancelado', expired: 'Expirado' }[e.status] || e.status}</Badge></td><td>{e.attempts}</td><td>{e.lastError || '—'}</td></tr>)}</tbody></table>{!data.events.length && <Empty title="Ainda não há eventos de qualidade"/>}</div>
        </>}
      </>}
    </main></div>
    {data && editor && <EntityEditor editor={editor} data={data} busy={busy} transport={transport} onClose={() => setEditor(null)} onSave={async (action, value) => { await mutate(action, value); setEditor(null); }}/>}
    {reward && data && <Modal title="Registar prémio como pago" onClose={() => setRewardConfirm(null)}><div className="modal-content"><p>Confirma que já efetuaste o pagamento de <strong>{money(reward.reward)}</strong> a <strong>{data.partners.find(p => p.id === reward.partnerId)?.name}</strong> fora do CRM?</p><p className="muted">Esta ação apenas regista o pagamento. Não transfere dinheiro.</p></div><footer><button className="secondary" onClick={() => setRewardConfirm(null)}>Cancelar</button><button className="primary" disabled={busy} onClick={async () => { try { await mutate('markRewardPaid', { id: reward.id, confirm: true }, 'Pagamento registado.'); setRewardConfirm(null); } catch {} }}>Confirmar registo</button></footer></Modal>}
  </div>;
}
function Login({ onLogin }: { onLogin: (user: string) => void }) {
  const [user, setUser] = useState('Hugo'), [password, setPassword] = useState(''), [error, setError] = useState(''), [busy, setBusy] = useState(false);
  async function submit(e: React.FormEvent) { e.preventDefault(); setBusy(true); setError(''); try { const r = await fetch('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, password }) }); const body = await r.json(); if (!r.ok) throw new Error(body.error); setPassword(''); onLogin(body.user); } catch (e: any) { setError(e.message || 'Não foi possível iniciar sessão.'); } finally { setBusy(false); } }
  return <div className="med-root med-login"><div className="login-theme"><ThemeSwitch/></div><div className="login-brand"><BrandMark/><span>Região de Aveiro</span></div><form onSubmit={submit}><div className="eyebrow">ESPAÇO DA EQUIPA</div><h1>Bem-vindo de volta.</h1><p>Mediação e construção de raiz.</p><Field label="Perfil"><select value={user} onChange={e => setUser(e.target.value)}><option>Hugo</option><option value="Queirós">André</option></select></Field><Field label="Palavra-passe"><input type="password" autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)}/></Field>{error && <p role="alert" className="med-alert">{error}</p>}<button className="primary" disabled={busy}>{busy ? 'A entrar…' : 'Entrar no CRM'}<ArrowRight size={17}/></button><small><ShieldCheck size={15}/>Acesso reservado à equipa</small></form></div>;
}
