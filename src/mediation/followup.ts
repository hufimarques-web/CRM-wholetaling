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

export const pipeline = [
  { id:'lead', title:'Leads', stage:'Em contacto', hint:'Contactar e qualificar' },
  { id:'visit', title:'Visita', stage:'Visita a agendar', hint:'Avaliar o imóvel' },
  { id:'offer', title:'Proposta enviada', stage:'Proposta enviada', hint:'Acompanhar a decisão' },
  { id:'won', title:'Fechado', stage:'Contrato assinado', hint:'Contrato assinado' },
  { id:'bank', title:'Sem enquadramento', stage:'Base de informação', hint:'Fora do funil ativo' },
];

export function laneId(o:any, bookings:Booking[]) {
  if (o.stage === 'Lixo') return 'trash';
  if (o.stage === 'Base de informação') return 'bank';
  if (o.stage === 'Contrato assinado') return 'won';
  if (o.stage === 'Proposta enviada') return 'offer';
  if (o.stage === 'Visita a agendar' || o.stage === 'Reunião marcada') return 'visit';
  const {booking} = followUp(o, bookings);
  if (booking && ['Marcada','Confirmada','Reagendar'].includes(booking.status)) return 'visit';
  if (booking?.status === 'Realizada' && o.stage !== 'Em contacto') return 'visit';
  return 'lead';
}

export function pipelineGroups(rows:any[], byOwner:Map<string,Booking[]>) {
  const groups = pipeline.map(p=>({...p,rows:[] as any[],amount:0}));
  for (const o of rows) {
    const id = laneId(o,byOwner.get(o.id)||[]);
    const group = groups.find(g=>g.id===id);
    if (!group) continue;
    group.rows.push(o);
    group.amount += Number(o.askingPrice)||0;
  }
  return groups;
}

export const ownerCsvHeader = ['Nome','Telemóvel','Localidade','Tipo de imóvel','Preço','Email','Responsável'];
const csvCell = (value:unknown) => {
  const raw = String(value ?? '');
  const safe = /^[\s]*[=+@-]/.test(raw) ? "'" + raw : raw;
  return '"' + safe.replace(/"/g,'""') + '"';
};
export function ownerCsv(rows:any[], campaigns:any[], byOwner:Map<string,Booking[]>) {
  const header = [...ownerCsvHeader,'Origem','Etapa','Funil','Acompanhamento','Avaliação','Entrada'];
  return '\uFEFF' + [header, ...rows.map(o=>{
    const bookings = byOwner.get(o.id)||[];
    const {state,booking} = followUp(o,bookings);
    return [o.name,o.phone,o.zone,o.propertyType,String(o.askingPrice||0).replace('.',','),o.email,
      o.assignedTo==='Queirós'?'André':o.assignedTo,originLabel(o,campaigns),o.stage,
      pipeline.find(p=>p.id===laneId(o,bookings))?.title,state,
      booking ? booking.date+' '+booking.time : '',o.createdAt?.slice(0,10)];
  })].map(row=>row.map(csvCell).join(';')).join('\r\n');
}

export function parseOwnerCsv(input:string) {
  const text=input.replace(/^\uFEFF/,'').trim();
  const separator = text.split(/\r?\n/,1)[0].includes(';')?';':',';
  const rows:string[][]=[];
  let field='',row:string[]=[],quoted=false;
  for(let i=0;i<=text.length;i++) {
    const ch=i<text.length?text[i]:'\n';
    if(ch==='"') {
      if(quoted && text[i+1]==='"'){field+='"';i++;}
      else quoted=!quoted;
    } else if(!quoted && (ch===separator || ch==='\n')){
      row.push(field.trim());field='';
      if(ch==='\n'){if(row.some(Boolean))rows.push(row);row=[];}
    } else if(ch!=='\r')field+=ch;
  }
  if(quoted)throw Error('Há aspas por fechar no CSV.');
  const norm=(value:string)=>value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim();
  const names=(rows.shift()||[]).map(norm);
  const fields=ownerCsvHeader.map(label=>names.indexOf(norm(label)));
  if(fields.slice(0,4).includes(-1))throw Error('Faltam colunas obrigatórias. Use o modelo CSV.');
  if(!rows.length || rows.length>50)throw Error('O CSV deve ter entre 1 e 50 contactos.');
  return rows.map((row,index)=>{
    const line='Linha '+(index+2);
    if(row.length!==names.length)throw Error(line+' com número incorreto de colunas.');
    const [name,phoneValue,zone,type,price,email,agent]=fields.map(i=>row[i]||'');
    const phone=phoneValue.replace(/^'(?=\+)/,'');
    const propertyType=['Apartamento','Moradia','Terreno','Prédio'].find(v=>norm(v)===norm(type));
    const askingPrice=Number(price.replace(/[\s€]/g,'').replace(/\.(?=\d{3}(?:\.|,|$))/g,'').replace(',','.'));
    if(!name||!phone||!zone||!propertyType||!Number.isFinite(askingPrice)||askingPrice<0)throw Error(line+' com dados em falta ou inválidos.');
    if(agent && !['andre','queiros','hugo'].includes(norm(agent)))throw Error(line+' com responsável desconhecido.');
    return {name,phone,zone,propertyType,askingPrice,email,assignedTo:['andre','queiros'].includes(norm(agent))?'Queirós':'Hugo'};
  });
}
