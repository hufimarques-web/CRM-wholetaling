import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw } from 'lucide-react';

// Medição do funil de angariação: até onde as pessoas vão (página e vídeo).
type Data = {
  dias: number;
  eventos: Record<string, number>;
  passos: { step: number; sessions: number }[];
  video: { percent: number; sessions: number }[];
  inacabadas?: { id?: string; step: number | null; at: string; nome?: string; tel?: string; respostas: { pergunta: string; resposta: string }[] }[];
};

const formatTel = (t: string) => t.replace(/(\d{3})(\d{3})(\d{3})/, '$1 $2 $3');

// Mensagem já escrita para abrir o WhatsApp com quem não terminou a candidatura.
// Neutra: o que a Qamar faz, sem comparações com outras imobiliárias.
function waInacabada(r: { nome?: string; respostas: { pergunta: string; resposta: string }[] }): string {
  const nome = (r.nome || '').trim().split(/\s+/)[0];
  const imovel = r.respostas.find(x => /im[oó]vel/i.test(x.pergunta))?.resposta;
  const L = [`Olá${nome ? ` ${nome}` : ''}! Aqui é a Qamar Properties.`];
  L.push(`Vi que começou o pedido para vender ${imovel ? imovel.toLowerCase() : 'o seu imóvel'} e queria ajudar a avançar com a venda líquida — recebe o valor por inteiro.`);
  L.push('Quando lhe dá jeito falarmos?');
  return L.join(' ');
}

function haQuanto(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.round(diff / 60000);
  if (min < 1) return 'agora mesmo';
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  return `há ${d} ${d === 1 ? 'dia' : 'dias'}`;
}

const STAGES: { key: string; label: string }[] = [
  { key: 'PageView', label: 'Viram a página' },
  { key: 'VideoPlay', label: 'Deram play no vídeo' },
  { key: 'VideoDesbloqueou', label: 'Viram 30 s (desbloqueou)' },
  { key: 'AbriuCandidatura', label: 'Abriram a candidatura' },
  { key: 'Lead', label: 'Submeteram a candidatura' },
  { key: 'AbriuMarcacao', label: 'Chegaram à marcação' },
  { key: 'Schedule', label: 'Agendaram avaliação' },
  { key: 'Confirmacao', label: 'Confirmação (fim)' },
];

const pct = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

function Bar({ label, value, base, prev, tone = 'copper' }: { label: string; value: number; base: number; prev?: number; tone?: 'copper' | 'muted' }) {
  const width = base > 0 ? Math.max(value > 0 ? 2 : 0, pct(value, base)) : 0;
  return (
    <div style={{ display: 'grid', gap: 4, marginBottom: 10 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 12, fontSize: 13 }}>
        <span>{label}</span>
        <span style={{ fontVariantNumeric: 'tabular-nums', color: 'inherit' }}>
          <strong style={{ fontSize: 15 }}>{value.toLocaleString('pt-PT')}</strong>
          <span style={{ opacity: 0.7, marginLeft: 8 }}>{pct(value, base)}%{typeof prev === 'number' && prev > 0 && prev !== base ? ` · ${pct(value, prev)}% do passo anterior` : ''}</span>
        </span>
      </div>
      <div style={{ height: 10, borderRadius: 6, background: 'rgba(140,110,70,.14)', overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${width}%`, borderRadius: 6, background: tone === 'copper' ? 'linear-gradient(90deg,#c9a06a,#a9743e)' : 'rgba(140,110,70,.4)', transition: 'width .4s ease' }} />
      </div>
    </div>
  );
}

export function FunnelAnalyticsView() {
  const [dias, setDias] = useState(30);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load(d = dias) {
    setLoading(true); setError('');
    try {
      const r = await fetch(`/api/funnel-analytics?dias=${d}`, { cache: 'no-store' });
      const j = await r.json();
      if (!r.ok) throw new Error(j?.error || 'Não foi possível carregar.');
      setData(j);
    } catch (e: any) { setError(e?.message || 'Não foi possível carregar.'); }
    finally { setLoading(false); }
  }
  useEffect(() => { load(dias); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [dias]);

  const [apagando, setApagando] = useState<string | null>(null);
  async function apagarInacabada(id?: string) {
    if (!id || apagando) return;
    if (!window.confirm('Apagar esta resposta inacabada? Deixa de aparecer na lista (os totais do funil não mudam).')) return;
    setApagando(id);
    try {
      const r = await fetch('/api/funnel-analytics', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ sessionId: id }) });
      if (!r.ok) throw new Error();
      setData(d => d ? { ...d, inacabadas: (d.inacabadas || []).filter(x => x.id !== id) } : d);
    } catch { alert('Não foi possível apagar. Tenta outra vez.'); }
    finally { setApagando(null); }
  }

  const top = data?.eventos?.PageView || 0;
  const play = data?.eventos?.VideoPlay || 0;

  const videoRows = useMemo(() => {
    const byPct: Record<number, number> = {};
    for (const v of data?.video || []) byPct[v.percent] = v.sessions;
    return [
      { label: 'Deram play', value: play },
      { label: '25 % do vídeo', value: byPct[25] || 0 },
      { label: '50 % do vídeo', value: byPct[50] || 0 },
      { label: '75 % do vídeo', value: byPct[75] || 0 },
      { label: '95 % do vídeo', value: byPct[95] || 0 },
    ];
  }, [data, play]);

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
        <div role="tablist" aria-label="Período" style={{ display: 'inline-flex', gap: 6 }}>
          {[7, 30, 90].map(d => (
            <button key={d} className={d === dias ? 'active' : ''} aria-pressed={d === dias}
              onClick={() => setDias(d)}
              style={{ padding: '6px 12px', borderRadius: 8, border: '1px solid rgba(140,110,70,.3)', background: d === dias ? 'rgba(140,110,70,.16)' : 'transparent', fontWeight: d === dias ? 600 : 400, cursor: 'pointer' }}>
              {d} dias
            </button>
          ))}
        </div>
        <button className="icon-button" title="Atualizar" aria-label="Atualizar" onClick={() => load()}><RefreshCw size={16} /></button>
      </div>

      {error && <div className="med-notice" role="alert">{error}</div>}
      {loading && !data && <p style={{ opacity: 0.7 }}>A carregar a medição…</p>}
      {!loading && !error && top === 0 && (
        <section className="work-card"><p style={{ margin: 0 }}>Ainda não há visitas registadas neste período. Os sinais começam a aparecer quando alguém abre o funil.</p></section>
      )}

      {data && top > 0 && (
        <>
          <section className="work-card">
            <div className="section-heading"><h2>Onde as pessoas vão (página)</h2><span>Sessões · últimos {data.dias} dias</span></div>
            <div style={{ marginTop: 10 }}>
              {STAGES.map((s, i) => {
                const value = data.eventos[s.key] || 0;
                const prev = i > 0 ? (data.eventos[STAGES[i - 1].key] || 0) : undefined;
                return <Bar key={s.key} label={s.label} value={value} base={top} prev={prev} />;
              })}
            </div>
            {(data.eventos.PediuChamada || 0) > 0 && (
              <p style={{ fontSize: 13, opacity: 0.75, margin: '4px 0 0' }}>
                Destes, {(data.eventos.PediuChamada || 0).toLocaleString('pt-PT')} pediram uma chamada em vez de agendar.
              </p>
            )}
          </section>

          {data.passos.length > 0 && (
            <section className="work-card">
              <div className="section-heading"><h2>Onde desistem no quiz</h2><span>Por passo</span></div>
              <p style={{ fontSize: 12, opacity: 0.7, margin: '2px 0 0' }}>
                Só visitas do funil atual (11 passos); as visitas do funil antigo (mais passos) ficam de fora. Os totais em cima incluem tudo.
              </p>
              <div style={{ marginTop: 10 }}>
                {data.passos.map((p, i) => (
                  <Bar key={p.step} label={`Passo ${p.step}`} value={p.sessions}
                    base={data.passos[0]?.sessions || 1} prev={i > 0 ? data.passos[i - 1].sessions : undefined} />
                ))}
              </div>
            </section>
          )}

          <section className="work-card">
            <div className="section-heading"><h2>Até que ponto veem o vídeo</h2><span>Retenção</span></div>
            <div style={{ marginTop: 10 }}>
              {videoRows.map((v, i) => (
                <Bar key={v.label} label={v.label} value={v.value} base={play || 1} prev={i > 0 ? videoRows[i - 1].value : undefined} />
              ))}
            </div>
            <p style={{ fontSize: 13, opacity: 0.75, margin: '4px 0 0' }}>
              Passaram os 30 s (candidatura desbloqueia): {(data.eventos.VideoDesbloqueou || 0).toLocaleString('pt-PT')} de {play.toLocaleString('pt-PT')} que deram play.
            </p>
          </section>
        </>
      )}

      {data && (data.inacabadas?.length || 0) > 0 && (
        <section className="work-card">
          <div className="section-heading">
            <h2>Respostas inacabadas</h2>
            <span>{data.inacabadas!.length} {data.inacabadas!.length === 1 ? 'pessoa' : 'pessoas'} · começaram e não submeteram</span>
          </div>
          <p style={{ fontSize: 13, opacity: 0.75, margin: '2px 0 12px' }}>
            Quem respondeu a algumas perguntas mas não terminou a candidatura. Não entram como leads — só para perceber o que procuram e onde desistem.
          </p>
          <div style={{ display: 'grid', gap: 10 }}>
            {data.inacabadas!.map((r, idx) => (
              <div key={idx} style={{ border: '1px solid rgba(140,110,70,.2)', borderRadius: 10, padding: '10px 12px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'baseline', fontSize: 13.5, flexWrap: 'wrap' }}>
                  <strong>
                    {(r.respostas.find(x => /im[oó]vel/i.test(x.pergunta))?.resposta) || 'Candidatura'}
                    {(() => { const v = r.respostas.find(x => /valor|receber/i.test(x.pergunta))?.resposta; return v ? ` · ${v}` : ''; })()}
                  </strong>
                  <span style={{ opacity: 0.7, whiteSpace: 'nowrap' }}>
                    {typeof r.step === 'number' ? `Passo ${r.step} · ` : ''}{haQuanto(r.at)}
                  </span>
                </div>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', margin: '8px 0 0' }}>
                  {r.nome && <strong style={{ fontSize: 14 }}>{r.nome}</strong>}
                  {r.tel ? (
                    <>
                      <span style={{ fontSize: 14, fontVariantNumeric: 'tabular-nums' }}>+351 {formatTel(r.tel)}</span>
                      <a href={`tel:+351${r.tel}`}
                        style={{ fontSize: 12, fontWeight: 600, textDecoration: 'none', padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(140,110,70,.45)', color: 'inherit' }}>
                        Ligar
                      </a>
                      <a href={`https://wa.me/351${r.tel}?text=${encodeURIComponent(waInacabada(r))}`} target="_blank" rel="noreferrer"
                        style={{ fontSize: 12, fontWeight: 600, textDecoration: 'none', padding: '4px 10px', borderRadius: 6, background: '#25D366', color: '#fff' }}>
                        WhatsApp
                      </a>
                    </>
                  ) : (
                    <span style={{ fontSize: 12, opacity: 0.6 }}>sem telemóvel</span>
                  )}
                  <button type="button" onClick={() => apagarInacabada(r.id)} disabled={apagando === r.id}
                    title="Apagar esta resposta inacabada"
                    style={{ marginLeft: 'auto', fontSize: 12, fontWeight: 600, cursor: 'pointer', padding: '4px 10px', borderRadius: 6, border: '1px solid rgba(160,60,60,.35)', background: 'transparent', color: '#a03c3c', opacity: apagando === r.id ? 0.5 : 1 }}>
                    {apagando === r.id ? 'A apagar…' : 'Apagar'}
                  </button>
                </div>
                <details style={{ marginTop: 8 }}>
                  <summary style={{ cursor: 'pointer', fontSize: 13, opacity: 0.75 }}>Ver respostas</summary>
                  <dl style={{ margin: '10px 0 0', display: 'grid', gridTemplateColumns: 'minmax(120px,40%) 1fr', gap: '4px 12px', fontSize: 13.5 }}>
                    {r.respostas.map((x, j) => (
                      <React.Fragment key={j}>
                        <dt style={{ opacity: 0.7 }}>{x.pergunta}</dt>
                        <dd style={{ margin: 0 }}>{x.resposta}</dd>
                      </React.Fragment>
                    ))}
                  </dl>
                </details>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
