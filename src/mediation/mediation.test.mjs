import test from 'node:test';
import assert from 'node:assert/strict';
import { screenBuyer, canSendMeta, screenOwner, ownerCanSend, matchBuyer, rewardEligible, CONSENT_VERSION, routeMatches, defaultQuestionSnapshot, DEFAULT_QUESTION_IDS } from './domain.mjs';
import { questionSetInput, saveQuestionSet, resolveQuestions, validateQuestionAnswers, publicQuestions } from './questions.ts';
import { saveBuyer } from './service.ts';
import { deleteOwner, saveOwner, restoreOwner, importOwners } from './owners.ts';
import { campaignInput, campaignStatus, queueBuyerEvents } from './campaigns.ts';
import { metaPayload, dispatchMeta } from './meta.ts';
import { followUp, sameFilter, laneId, pipelineGroups, ownerCsv, parseOwnerCsv } from './followup.ts';
import { funnelAvailability, funnelCandidatura, funnelMarcacao, funnelChamada } from './funnel.ts';
import { disponibilidade, horario } from './agenda.ts';

const now = new Date();
const buyer = () => ({ name:'Pessoa de teste', phone:'912345678', email:'test@example.invalid', zones:['Aveiro'], propertyTypes:['Apartamento'], budget:230000, bedrooms:2, financeStatus:'Pré-aprovado', answers:{ intent:true, area:true, budget:true, finance:true }, marketingConsent:true });
const owner = () => ({ name:'Proprietário de teste', phone:'913456789', zone:'Aveiro', propertyType:'Moradia', answers:{contact:true,authority:true,area:true,mediation:true}, marketingConsent:true });
const campaign = (id, kind='Imóvel') => ({ id, kind, published:true, enabled:true, propertyId:`property-${id}`, pixelId:id==='a'?'11111111':'22222222', tokenEnv:`META_TOKEN_${id.toUpperCase()}`, testCode:'' });
function memory() {
  const tables={buyerProfile:[],ownerLead:[],buyerAcquisition:[],metaConversion:[],adCampaign:[campaign('a'),campaign('b'),campaign('o','Angariação')],brokerageProperty:[{id:'property-a'},{id:'property-b'}],referralPartner:[],referral:[],mediationAudit:[],ownerBooking:[],questionSet:[],questionVersion:[],questionResponse:[]};
  for(const kind of ['Compradores','Angariação']) { const id=DEFAULT_QUESTION_IDS[kind],setId=id.replace('-v1','');tables.questionSet.push({id:setId,kind,name:defaultQuestionSnapshot(kind).name,active:true});tables.questionVersion.push({id,setId,version:1,snapshot:defaultQuestionSnapshot(kind)}); }
  const eq=(row,where={})=>Object.entries(where).every(([k,v])=> k==='OR'?v.some(w=>eq(row,w)): k==='buyerId_campaignId'?eq(row,v): v && typeof v==='object' && !(v instanceof Date)? Object.entries(v).every(([op,x])=>op==='in'?x.includes(row[k]):op==='lte'?row[k]<=x:op==='lt'?row[k]<x:op==='gt'?row[k]>x:op==='gte'?row[k]>=x:op==='not'?row[k]!==x:false) : row[k] instanceof Date && v instanceof Date ? +row[k]===+v : row[k]===v);
  const db={tables,$transaction:async fn=>fn(db)};
  const included=(r,opts={})=>!r?null:structuredClone({...r,...(opts.include?.set?{set:tables.questionSet.find(s=>s.id===r.setId)}:{}),...(opts.include?.versions?{versions:tables.questionVersion.filter(v=>v.setId===r.id).sort((a,b)=>b.version-a.version).slice(0,opts.include.versions.take||Infinity)}:{})});
  for(const name of Object.keys(tables)) db[name]={
    findUnique:async(opts)=>included(tables[name].find(r=>eq(r,opts.where)),opts),
    findFirst:async(opts)=>{let rows=tables[name].filter(r=>eq(r,opts.where));if(opts.orderBy?.version)rows.sort((a,b)=>b.version-a.version);if(opts.orderBy?.createdAt)rows.reverse();return included(rows[0],opts);},
    count:async(opts={})=>tables[name].filter(r=>eq(r,opts.where)).length,
    findMany:async(opts={})=>tables[name].filter(r=>eq(r,opts.where)).slice(0,opts.take||Infinity).map(r=>({...r,...(opts.include?.campaign?{campaign:tables.adCampaign.find(c=>c.id===r.campaignId)}:{})})),
    create:async({data})=>{const r={id:`${name}-${tables[name].length}`,createdAt:new Date(),updatedAt:new Date(),status:'pending',attempts:0,nextAttempt:new Date(),lockedUntil:null,...data};tables[name].push(r);return r;},
    update:async({where,data})=>{const r=tables[name].find(r=>eq(r,where));Object.assign(r,data,{updatedAt:new Date()});return structuredClone(r);},
    updateMany:async({where,data})=>{const rows=tables[name].filter(r=>eq(r,where));for(const r of rows) for(const [k,v]of Object.entries(data))r[k]=v?.increment?r[k]+v.increment:v;return{count:rows.length};},
    deleteMany:async({where})=>{const before=tables[name].length;tables[name]=tables[name].filter(r=>!eq(r,where));return {count:before-tables[name].length};},
    delete:async({where})=>{const row=tables[name].find(r=>eq(r,where));if(!row)throw Error('Missing row');await db[name].deleteMany({where});return row;},
    upsert:async({where,create,update})=>{const r=tables[name].find(r=>eq(r,where));return r?db[name].update({where,data:update}):db[name].create({data:create});}
  };
  return db;
}
test('triagem exige respostas, orçamento e financiamento; sem chamada ou consentimento não há sinal',()=>{
  const b=buyer();assert.equal(screenBuyer(b),'Elegível');assert.equal(canSendMeta(b),false);
  assert.equal(screenBuyer({...b,answers:{...b.answers,finance:false}}),'Não elegível');
  assert.equal(screenBuyer({...b,financeStatus:'Em análise'}),'Pendente');
  assert.equal(screenBuyer({...b,budget:0}),'Pendente');
  const q={...b,stage:'Qualificado',callValidatedAt:now,qualifiedAt:now,consentAt:now,consentVersion:CONSENT_VERSION};
  assert.equal(canSendMeta(q),true);assert.equal(canSendMeta({...q,marketingConsent:false}),false);assert.equal(canSendMeta({...q,stage:'Base de informação'}),false);
});
test('compradores são cruzados por zona, tipo, preço e financiamento validado',()=>{
 const b={...buyer(),callValidatedAt:now,qualifiedAt:now,stage:'Qualificado'},p={zone:'aveiro',propertyType:'Apartamento',price:220000,bedrooms:2,stage:'Em comercialização'};
 assert.equal(matchBuyer(b,p),true);assert.equal(matchBuyer(b,{...p,price:250000}),false);assert.equal(matchBuyer(b,{...p,zone:'Porto'}),false);
 assert.equal(rewardEligible({...b,stage:'CPCV',cpcvAt:now,depositConfirmed:false}),false);assert.equal(rewardEligible({...b,stage:'CPCV',cpcvAt:now,depositConfirmed:true}),true);
});
test('formulário público não aceita qualificação, etapa ou ID do cliente e deduplica por telefone',async()=>{
 const db=memory();const raw={...buyer(),campaignId:'a',validateCall:true,stage:'Qualificado',id:'injected'};
 await saveBuyer(db,raw,'public',{public:true});assert.equal(db.tables.buyerProfile[0].stage,'A contactar');assert.equal(db.tables.metaConversion.length,0);
 await saveBuyer(db,{...raw,name:'Ataque overwrite'},'public',{public:true});assert.equal(db.tables.buyerProfile.length,1);assert.equal(db.tables.buyerProfile[0].name,'Pessoa de teste');assert.equal(db.tables.buyerAcquisition.length,1);
 await saveBuyer(db,{...raw,campaignId:'b'},'public',{public:true});assert.equal(db.tables.buyerAcquisition.length,2);assert.equal(db.tables.metaConversion.length,0);
});
test('resposta negativa fica na base; não pode ser promovida apenas escolhendo etapa',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),answers:{...buyer().answers,area:false},campaignId:'a'},'public',{public:true});
 const b=db.tables.buyerProfile[0];assert.equal(b.stage,'Base de informação');
 await assert.rejects(saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo'),/Confirme/);assert.equal(db.tables.metaConversion.length,0);
});
test('chamada validada cria sinal idempotente na origem e etapas seguintes apenas no imóvel associado',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});await saveBuyer(db,{...buyer(),campaignId:'b'},'public',{public:true});
 let b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo');assert.equal(db.tables.metaConversion.length,2);
 b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),stage:'Visita',propertyId:'property-a'},'Hugo');
 assert.equal(db.tables.metaConversion.filter(e=>e.eventName==='Schedule').length,1);assert.equal(db.tables.metaConversion.find(e=>e.eventName==='Schedule').pixelId,'11111111');
 b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString()},'Hugo');assert.equal(db.tables.metaConversion.length,3);
 b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),marketingConsent:false},'Hugo');assert.ok(db.tables.metaConversion.every(e=>e.status==='cancelled'));
});
test('angariação tem perguntas e evento diferentes dos compradores',async()=>{
 const db=memory();await saveOwner(db,{...owner(),campaignId:'o',validateCall:true},'public',true);let o=db.tables.ownerLead[0];assert.equal(o.stage,'A contactar');assert.equal(db.tables.metaConversion.length,0);
 assert.equal(screenOwner({...owner(),answers:{...owner().answers,authority:false}}),'Não elegível');
 await saveOwner(db,{...o,updatedAt:o.updatedAt.toISOString(),validateCall:true},'Hugo');o=db.tables.ownerLead[0];assert.equal(ownerCanSend(o),true);assert.equal(db.tables.metaConversion[0].eventName,'QualifiedOwner');assert.equal(db.tables.metaConversion[0].campaignId,'o');
});
test('configuração não aceita tokens no lugar do nome da variável; rota nunca usa Pixel errado',()=>{
 assert.throws(()=>campaignInput({name:'Teste',slug:'teste',kind:'Angariação',headline:'Teste',tokenEnv:'EAAbigsecrettoken'}),/variável/);
 assert.equal(campaignStatus(campaign('a'),{}).configured,false);
 assert.equal(routeMatches({campaignId:'a',pixelId:'22222222'},campaign('a')),false);
});
test('payload não expõe orçamento, notas ou dados pessoais em claro',()=>{
 const b={...buyer(),id:'b',phone:'+351912345678',stage:'Qualificado',callValidatedAt:now,qualifiedAt:now,consentAt:now,consentVersion:CONSENT_VERSION,notes:'private note'};
 const payload=metaPayload({id:'event',eventName:'QualifiedLead',eventTime:now},b,{attribution:{fbc:'fb.1.123.click'}},campaign('a'));
 const text=JSON.stringify(payload);for(const value of ['912345678','test@example','230000','private note','Pré-aprovado'])assert.ok(!text.includes(value));assert.equal(payload.data[0].user_data.ph[0].length,64);assert.equal(payload.data[0].user_data.fbc,'fb.1.123.click');
});
test('envio usa token e Pixel da origem; sucesso e teste são estados distintos',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});const b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo');
 db.tables.adCampaign[0].testCode='TEST123';let calls=0;
 const fake=async(url,options)=>{calls++;assert.ok(url.endsWith('/11111111/events'));assert.equal(options.headers.Authorization,'Bearer secret-a');assert.equal(JSON.parse(options.body).test_event_code,'TEST123');return{ok:true,status:200,json:async()=>({events_received:1})};};
 await dispatchMeta(db,5,fake,{META_TOKEN_A:'secret-a',META_TOKEN_B:'secret-b'});assert.equal(calls,1);assert.equal(db.tables.metaConversion[0].status,'test_sent');
 await dispatchMeta(db,5,fake,{META_TOKEN_A:'secret-a'});assert.equal(calls,1);
});
test('falha conserva ID; evento antigo expira sem inventar uma data recente',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});const b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo');
 const ev=db.tables.metaConversion[0],id=ev.id;
 await dispatchMeta(db,5,async()=>{throw Error('private token must not be persisted')},{META_TOKEN_A:'a'});assert.equal(ev.status,'failed');assert.equal(ev.id,id);assert.ok(!ev.lastError.includes('private token'));
 ev.nextAttempt=new Date(0);ev.eventTime=new Date(Date.now()-8*86400000);
 await dispatchMeta(db,5,async()=>{assert.fail('expired event must not be sent')},{META_TOKEN_A:'a'});assert.equal(ev.status,'expired');
});
test('sem configuração, sem consentimento ou com troca de Pixel não faz pedidos',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});const b=db.tables.buyerProfile[0];await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo');
 const no=async()=>assert.fail('network must not be called');await dispatchMeta(db,5,no,{});
 db.tables.adCampaign[0].pixelId='33333333';await dispatchMeta(db,5,no,{META_TOKEN_A:'a'});assert.equal(db.tables.metaConversion[0].attempts,0);
 db.tables.adCampaign[0].pixelId='11111111';b.marketingConsent=false;await dispatchMeta(db,5,no,{META_TOKEN_A:'a'});assert.equal(db.tables.metaConversion[0].status,'cancelled');
});

test('biblioteca cria versões imutáveis; contactos anteriores conservam regras e respostas',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});
 const original=structuredClone(db.tables.buyerProfile[0]),originalVersion=structuredClone(db.tables.questionVersion[0]);
 const snapshot=defaultQuestionSnapshot('Compradores');snapshot.questions[1].passValue=false;snapshot.questions[1].label='Procura fora da região de Aveiro?';
 const v2=await saveQuestionSet(db,{...snapshot,id:'questions-buyers',baseVersionId:'questions-buyers-v1'},'Hugo');
 assert.equal(v2.version,2);assert.deepEqual(db.tables.questionVersion[0],originalVersion);assert.deepEqual(db.tables.buyerProfile[0],original);
 assert.equal(screenBuyer(original),'Elegível');assert.equal(screenBuyer({...original,questionSnapshot:v2.snapshot}),'Não elegível');
 assert.equal((await resolveQuestions(db,'Compradores')).questionVersionId,v2.id);
 assert.equal((await resolveQuestions(db,'Compradores',undefined,original)).questionVersionId,'questions-buyers-v1');
 await assert.rejects(saveQuestionSet(db,{...snapshot,id:'questions-buyers',baseVersionId:'questions-buyers-v1'},'Hugo'),/mudou/);
});
test('trocar conjunto retira validação, cancela pendentes e guarda histórico sem reinterpretar respostas',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});let b=db.tables.buyerProfile[0];
 await saveBuyer(db,{...b,updatedAt:b.updatedAt.toISOString(),validateCall:true},'Hugo');
 const second=await saveQuestionSet(db,{name:'Procura de terrenos',kind:'Compradores',requireBudget:false,requireFinance:false,questions:[{key:'land',label:'Quer comprar um terreno?',eliminatory:true,passValue:true}]},'Hugo');
 b=db.tables.buyerProfile[0];await saveBuyer(db,{id:b.id,updatedAt:b.updatedAt.toISOString(),questionVersionId:second.id},'Hugo');
 b=db.tables.buyerProfile[0];assert.equal(b.callValidatedAt,null);assert.equal(b.stage,'Novo');assert.deepEqual(b.answers,{land:null});assert.equal(db.tables.metaConversion[0].status,'cancelled');
 const history=db.tables.questionResponse;assert.equal(history.length,2);assert.equal(history[0].questionVersionId,'questions-buyers-v1');assert.equal(history[0].answers.intent,true);assert.equal(history[1].questionVersionId,second.id);
 await saveBuyer(db,{id:b.id,updatedAt:b.updatedAt.toISOString(),answers:{land:true},validateCall:true,budget:0,financeStatus:'Por confirmar'},'Hugo');
 assert.equal(db.tables.buyerProfile[0].stage,'Qualificado');assert.equal(db.tables.metaConversion.length,1,'outro conjunto não gera um sinal para a campanha antiga');
});
test('pergunta com Não aceite e pergunta informativa funcionam; critérios adicionais são configuráveis',()=>{
 const snapshot={name:'Proprietários',kind:'Angariação',version:1,questions:[{key:'exclusive',label:'Tem contrato exclusivo ativo?',eliminatory:true,passValue:false},{key:'photos',label:'Tem fotografias?',eliminatory:false,passValue:true}]};
 assert.equal(screenOwner({...owner(),questionSnapshot:snapshot,answers:{exclusive:false,photos:false}}),'Elegível');
 assert.equal(screenOwner({...owner(),questionSnapshot:snapshot,answers:{exclusive:true,photos:false}}),'Não elegível');
 assert.equal(screenOwner({...owner(),questionSnapshot:snapshot,answers:{exclusive:false}}),'Pendente');
 assert.throws(()=>validateQuestionAnswers({exclusive:false,unexpected:true},snapshot,true),/não correspondem/);
 assert.throws(()=>validateQuestionAnswers({exclusive:false},snapshot,true),/todas/);
 assert.throws(()=>questionSetInput({...snapshot,questions:[]}),/1 e 20/);
 assert.throws(()=>questionSetInput({...snapshot,questions:[snapshot.questions[0],snapshot.questions[0]]}),/diferente/);
});
test('versão de angariação não pode ser aplicada a comprador e regras não são expostas no formulário público',async()=>{
 const db=memory();await assert.rejects(resolveQuestions(db,'Compradores','questions-owners-v1'),/adequado/);
 const resolved=await resolveQuestions(db,'Angariação');const publicForm=publicQuestions(resolved);
 assert.ok(publicForm.versionId);assert.equal(publicForm.questions[0].label,resolved.questionSnapshot.questions[0].label);
 assert.equal(publicForm.questions[0].passValue,undefined);assert.equal(publicForm.questions[0].eliminatory,undefined);
});
test('cada origem guarda o seu conjunto mesmo quando o comprador responde a páginas diferentes',async()=>{
 const db=memory();await saveBuyer(db,{...buyer(),campaignId:'a'},'public',{public:true});
 const v=await saveQuestionSet(db,{name:'Compradores de terreno',kind:'Compradores',requireBudget:false,requireFinance:false,questions:[{key:'land',label:'Procura terreno?',eliminatory:true,passValue:true}]},'Hugo');
 await saveBuyer(db,{...buyer(),campaignId:'b',questionVersionId:v.id,answers:{land:true}},'public',{public:true});
 assert.equal(db.tables.buyerProfile.length,1);assert.equal(db.tables.buyerProfile[0].questionVersionId,'questions-buyers-v1');
 assert.equal(db.tables.buyerAcquisition[0].questionVersionId,'questions-buyers-v1');assert.equal(db.tables.buyerAcquisition[1].questionVersionId,v.id);assert.deepEqual(db.tables.buyerAcquisition[1].submission.answers,{land:true});
});

const funnelLead = () => ({ tipo:'Moradia', tipologia:'T3', concelho:'Ílhavo', freguesia:'Gafanha da Nazaré', dono:'Sim, só eu', nome:'Ana de Teste', tel:'912 000 111', email:'ana@example.invalid', valor:'235000', decidido:'sim', rgpd:'sim' });
const respostas = [{ pergunta:'Que imóvel quer vender?', resposta:'Moradia' }, { pergunta:'Concelho', resposta:'Ílhavo' }];
test('funil: candidatura cria angariação com respostas completas e não duplica no mesmo dia',async()=>{
  const db=memory();
  const r=await funnelCandidatura(db,funnelLead(),respostas);
  assert.equal(r.accepted,true);
  const o=db.tables.ownerLead[0];
  assert.equal(o.id,r.ref);assert.equal(o.phone,'+351912000111');assert.equal(o.zone,'Gafanha da Nazaré, Ílhavo');assert.equal(o.askingPrice,235000);
  assert.deepEqual(o.answers,{contact:true,authority:true,area:true,mediation:true});
  assert.equal(o.marketingConsent,false);assert.equal(o.consentAt,null);assert.equal(o.funnel.contactoSolicitado,true);
  assert.equal(o.funnel.origem,'Funil de angariação');assert.deepEqual(o.funnel.respostas,respostas);
  const again=await funnelCandidatura(db,{...funnelLead(),tel:'+351912000111'},respostas);
  assert.equal(again.ref,r.ref);assert.equal(again.repeated,true);assert.equal(db.tables.ownerLead.length,1);
  await assert.rejects(funnelCandidatura(db,{...funnelLead(),tel:'912000222',tipo:'Castelo'},respostas),/Tipo de imóvel/);
  // O funil deixou de pedir o telemóvel: a candidatura entra na mesma, sem número (vem depois pelo WhatsApp).
  const semTel=await funnelCandidatura(db,{...funnelLead(),nome:'Sem Telemóvel',tel:''},respostas);
  assert.equal(semTel.accepted,true);
  assert.equal(db.tables.ownerLead.find(row=>row.id===semTel.ref).phone,'');
  const db2=memory();const terr=await funnelCandidatura(db2,{tipo:'Terreno',terrenoTipo:'Urbano (para construção)',concelho:'Aveiro',freguesia:'Esgueira',dono:'Sim, só eu',nome:'Rui de Teste',tel:'913000222',valor:'90000'},[{pergunta:'Que tipo de terreno é?',resposta:'Urbano'}]);assert.equal(terr.accepted,true);const to=db2.tables.ownerLead[0];assert.equal(to.propertyType,'Terreno');assert.equal(to.marketingConsent,false);assert.deepEqual(to.answers,{contact:true,authority:true,area:true,mediation:true});
});
test('funil: marcação só no horário da equipa e uma avaliação por hora',async()=>{
  const db=memory();const {ref}=await funnelCandidatura(db,funnelLead(),respostas);
  const now=Date.parse('2026-12-10T10:00:00Z');
  assert.deepEqual(horario('2026-12-13'),[]);assert.deepEqual(horario('2026-12-25'),[]);assert.equal(horario('2026-12-12').length,3);
  await assert.rejects(funnelMarcacao(db,{ref,data:'2026-12-13',hora:'10:00'},now),/horário/);
  await assert.rejects(funnelMarcacao(db,{ref,data:'2026-12-14',hora:'10:00'},now),/horário/);
  await assert.rejects(funnelMarcacao(db,{ref:'nao-existe',data:'2026-12-14',hora:'14:30'},now),e=>e.status===404);
  const ok=await funnelMarcacao(db,{ref,data:'2026-12-14',hora:'14:30'},now);assert.equal(ok.accepted,true);
  const b=db.tables.ownerBooking[0];assert.equal(b.ownerId,ref);assert.equal(b.name,'Ana de Teste');assert.equal(b.source,'Funil');
  assert.match(db.tables.mediationAudit.at(-1).action,/2026-12-14 às 14:30/);
  assert.equal((await funnelMarcacao(db,{ref,data:'2026-12-14',hora:'14:30'},now)).repeated,true);
  assert.equal(db.tables.ownerBooking.length,1);
  const other=await funnelCandidatura(db,{...funnelLead(),tel:'913456008'},respostas);
  await assert.rejects(funnelMarcacao(db,{ref:other.ref,data:'2026-12-14',hora:'14:30'},now),e=>e.status===409);
  await assert.rejects(funnelMarcacao(db,{ref,data:'2026-12-14',hora:'16:00'},now),e=>e.status===409);
  await assert.rejects(funnelChamada(db,{ref}),e=>e.status===409);
  b.status='Cancelada';
  assert.equal((await funnelMarcacao(db,{ref,data:'2026-12-14',hora:'14:30'},now)).accepted,true);
});
test('funil: disponibilidade mostra as horas ocupadas pela agenda do CRM',async()=>{
  const db=memory();
  db.tables.ownerBooking.push({id:'x',date:'2026-12-14',time:'09:30',status:'Marcada'},{id:'y',date:'2026-12-14',time:'11:00',status:'Cancelada'});
  const {dias}=await funnelAvailability(db,'2026-12-14',Date.parse('2026-12-12T10:00:00Z'));
  assert.equal(dias.length,28);
  assert.deepEqual(dias[0].slots.slice(0,2),[{h:'09:30',livre:false},{h:'11:00',livre:true}]);
  assert.equal(dias.find(d=>d.data==='2026-12-25').fechado,true);
  await assert.rejects(funnelAvailability(db,'2027-06-01',Date.parse('2026-12-12T10:00:00Z')),/Data/);
  assert.equal(disponibilidade('2026-12-31',[],3).map(d=>d.data).join(),'2026-12-31,2027-01-01,2027-01-02');
});

test('Qamar: os três ramos ficam em acompanhamento e a autorização do proprietário fica por confirmar', async () => {
  const db = memory();
  const common = { nome:'Proprietário de Teste', tel:'912000333', concelho:'Aveiro', freguesia:'Glória',
    credito:'Não sei', motivo:'Era um investimento', prazo:'Até 3 meses', avenda:'Não', hora:'Fim do dia' };
  const ctx = { utm_source:'meta', utm_campaign:'Aveiro', videoDesbloqueado:true, segredo:'ignorar' };
  for (const tipo of ['Apartamento','Moradia','Terreno']) {
    const lead = { ...common, tipo, valor:tipo === 'Terreno' ? '5000' : '570000', tipologia:'T3',
      licenca:'Não sei', terrenoTipo:'Misto', terrenoArea:'Até 500 m²', terrenoViab:'Ainda não sei' };
    const {ref} = await funnelCandidatura(db,lead,respostas,ctx);
    assert.equal((await funnelCandidatura(db,lead,respostas,ctx)).ref,ref);
    const o = db.tables.ownerLead.find(row=>row.id === ref);
    assert.equal(o.stage,'Novo'); assert.equal(o.screening,'Pendente');
    assert.equal(o.answers.authority,null); assert.equal(o.marketingConsent,false);
    assert.equal(o.funnel.dados.hora,undefined); // 'melhor hora' saiu do funil
    assert.equal(o.funnel.dados.terrenoTipo,tipo === 'Terreno' ? 'Misto' : undefined);
    assert.equal(o.funnel.dados.licenca,undefined); // licença saiu do funil
    assert.equal(o.funnel.dados.credito,undefined); // crédito saiu do funil
    assert.equal(o.funnel.dados.ocupacao,undefined); // 'quem vive lá' saiu do funil
    assert.deepEqual(o.funnel.campanha,{utm_source:'meta',utm_campaign:'Aveiro'});
    assert.equal(o.funnel.videoDesbloqueado,true);
    assert.ok(sameFilter('Sem marcação',o,[]));
  }
  assert.equal(db.tables.ownerLead.length,3);
  assert.equal(db.tables.metaConversion.length,0);
  assert.equal(db.tables.questionResponse.length,3);
});

test('chamada pedida, registada uma única vez, sai da fila com o contacto ou a marcação', async () => {
  const db=memory();
  const {ref}=await funnelCandidatura(db,funnelLead(),respostas);
  await funnelChamada(db,{ref});
  assert.equal((await funnelChamada(db,{ref})).repeated,true);
  const o=db.tables.ownerLead[0];
  assert.equal(followUp(o,[]).callback,true);
  assert.equal(db.tables.ownerBooking.length,0);
  assert.equal(db.tables.mediationAudit.filter(a=>a.action.includes('pediu uma chamada')).length,1);
  await saveOwner(db,{id:ref,updatedAt:o.updatedAt.toISOString(),completeCallback:true},'Hugo');
  assert.equal(followUp(o,[]).callback,false);
  assert.equal(o.funnel.contactadoPor,'Hugo');
  assert.equal(o.callValidatedAt,null);
  assert.deepEqual(o.funnel.respostas,respostas);
  const normal=await saveOwner(db,owner(),'Hugo');
  await assert.rejects(funnelChamada(db,{ref:normal.id}),e=>e.status===404);
  assert.equal(sameFilter('Funil Qamar',normal,[]),false);
  await funnelMarcacao(db,{ref,data:'2026-12-14',hora:'09:30'},Date.parse('2026-12-10T09:00:00Z'));
  assert.ok(sameFilter('Com avaliação',o,db.tables.ownerBooking));
  await saveOwner(db,{id:ref,updatedAt:o.updatedAt.toISOString(),assignedTo:'Queirós'},'Hugo');
  assert.equal(db.tables.ownerBooking[0].assignedTo,'Queirós');
  db.tables.ownerBooking[0].status='Realizada';
  assert.ok(sameFilter('Realizada',o,db.tables.ownerBooking));
});

test('agenda de Lisboa rejeita dias inexistentes, o próprio dia e datas fora da janela',async()=>{
  const db=memory(), {ref}=await funnelCandidatura(db,funnelLead(),respostas);
  const now=Date.parse('2027-06-06T23:30:00Z');
  for(const data of ['2027-06-07','2027-07-06','2027-06-31']) {
    await assert.rejects(funnelMarcacao(db,{ref,data,hora:'09:30'},now));
  }
  assert.equal(db.tables.ownerBooking.length,0);
});

test('Angariação distingue o funil Qamar, outras páginas, campanhas e entrada direta', async () => {
  const {originId, originLabel, ownerMetrics, indexBookings, ownerPriority}=await import('./followup.ts');
  const incoming=[
    {id:'1',funnel:{origem:'Funil de angariação',pagina:'/angariar',chamadaEm:'2026-12-20'}},
    {id:'2',funnel:{origem:'Funil de angariação',pagina:'/outro'}},
    {id:'3',campaignId:'p1'}, {id:'4',funnel:{}},
    {id:'5',stage:'Contrato assinado',funnel:{origem:'Funil de angariação'}},
    {id:'6',funnel:{origem:'Funil de angariação'}}
  ];
  const bookings=[{ownerId:'2',status:'Marcada'},{ownerId:'3',status:'Reagendar'},{ownerId:'5',status:'Realizada'},{ownerId:'6',status:'Realizada'}];
  assert.deepEqual(incoming.map(originId),['qamar','funnel:/outro','campaign:p1','manual','qamar','qamar']);
  assert.equal(originLabel(incoming[2],[{id:'p1',name:'Campanha A'}]),'Campanha A');
  const byOwner=indexBookings(bookings);
  assert.deepEqual(ownerMetrics(incoming,byOwner),{total:6,calls:1,unbooked:1,booked:1,done:1,agreements:1,reschedule:1});
  assert.deepEqual(incoming.filter(o=>sameFilter('Funil Qamar',o,bookings)).map(o=>o.id),['1','5','6']);
  assert.deepEqual(incoming.filter(o=>sameFilter('Com avaliação',o,bookings)).map(o=>o.id),['2']);
  assert.ok(ownerPriority(incoming[0],bookings)<ownerPriority(incoming[1],bookings));
  assert.ok(sameFilter('Sem marcação',incoming[3],bookings));
  assert.ok(!sameFilter('Sem marcação',{stage:'Base de informação'},[]));
});

test('eliminar uma lead exige confirmação e uma versão atual da ficha', async () => {
  const db = memory();
  const o = await saveOwner(db, owner(), 'Hugo');
  const data = { id:o.id, updatedAt:o.updatedAt.toISOString() };
  await assert.rejects(deleteOwner(db, data, 'Hugo'), /Confirme/);
  await assert.rejects(deleteOwner(db, {...data, confirmDelete:true, updatedAt:'anterior'}, 'Hugo'), e=>e.status===409);
  await assert.rejects(deleteOwner(db, {...data, confirmDelete:true, id:'outra'}, 'Hugo'), e=>e.status===404);
  assert.equal(db.tables.ownerLead.length,1);
});

test('avaliações pendentes, imóveis, contratos e envios ativos protegem a lead', async () => {
  const db = memory();
  const o = await saveOwner(db, owner(), 'Hugo');
  const remove = () => deleteOwner(db, {id:o.id, updatedAt:o.updatedAt.toISOString(), confirmDelete:true}, 'Hugo');
  for(const status of ['Marcada','Confirmada','Reagendar']){
    db.tables.ownerBooking = [{ownerId:o.id,status}];
    await assert.rejects(remove(), /avaliação pendente/);
  }
  db.tables.ownerBooking = [];
  o.propertyId='p';
  await assert.rejects(remove(), /protegida/);
  o.propertyId=null;
  o.stage='Contrato assinado';
  await assert.rejects(remove(), /protegida/);
  o.stage='Novo';
  db.tables.metaConversion.push({ownerId:o.id,status:'processing',lockedUntil:new Date(Date.now()+60000)});
  await assert.rejects(remove(), /envio em curso/);
  assert.equal(db.tables.ownerLead.length,1);
  assert.ok(db.tables.questionResponse.length);
});

test('eliminar só a ficha selecionada preserva outros contactos, agenda e totais da campanha', async () => {
  const db = memory();
  const o = await saveOwner(db, owner(), 'Hugo');
  const other = await saveOwner(db, {...owner(), zone:'Ílhavo'}, 'Hugo');
  db.tables.ownerBooking = ['Realizada','Cancelada'].map(status => ({ownerId:o.id,status,phone:o.phone,name:o.name,zone:o.zone,notes:'Notas',date:'2026-01-05'}));
  db.tables.ownerBooking.push({ownerId:other.id,status:'Marcada',phone:other.phone});
  db.tables.metaConversion = ['sent','pending','failed'].map(status=>({ownerId:o.id,status,campaignId:'o'}));
  db.tables.metaConversion.push({ownerId:other.id,status:'pending'});
  const data={id:o.id,updatedAt:o.updatedAt.toISOString(),confirmDelete:true};
  assert.deepEqual(await deleteOwner(db,data,'Hugo'),{deleted:o.id});
  assert.deepEqual(db.tables.ownerLead.map(x=>x.id),[other.id]);
  assert.deepEqual(db.tables.questionResponse.map(x=>x.contactId),[other.id]);
  assert.deepEqual(db.tables.metaConversion.map(x=>[x.ownerId,x.status]),[[null,'sent'],[null,'cancelled'],[null,'cancelled'],[other.id,'pending']]);
  assert.deepEqual(db.tables.ownerBooking.map(x=>x.status),['Realizada','Cancelada','Marcada']);
  assert.ok(db.tables.ownerBooking.slice(0,2).every(b=>b.ownerId===null && !b.phone && !b.zone && !b.notes && b.name==='Lead eliminada' && b.date==='2026-01-05'));
  assert.equal(db.tables.ownerBooking[2].phone,other.phone);
  assert.equal(db.tables.mediationAudit.at(-1).action,'Angariação eliminada');
  await assert.rejects(deleteOwner(db,data,'Hugo'),e=>e.status===404);
});

test('cancelamento explícito com a eliminação liberta apenas as horas confirmadas da lead', async () => {
  const db = memory();
  const o = await saveOwner(db, owner(), 'Hugo');
  const first = {id:'b1',date:'2027-01-05',time:'09:30',status:'Marcada'};
  const second = {id:'b2',date:'2027-01-06',time:'11:00',status:'Reagendar'};
  db.tables.ownerBooking = [first,second].map(b=>({...b,ownerId:o.id,phone:o.phone,name:o.name,notes:'Notas'}));
  db.tables.ownerBooking.push({...first,id:'b3',ownerId:'outro',time:'16:00'});
  const data = {id:o.id,updatedAt:o.updatedAt.toISOString(),confirmDelete:true};
  const remove = cancelBookings=>deleteOwner(db,{...data,cancelBookings},'Hugo');
  for (const list of [[first],[first,first],[first,{...second,time:'15:00'}],[{...first,status:'Confirmada'},second],[first,{...second,id:'b3'}],true]) {
    await assert.rejects(remove(list),e=>e.status===409);
  }
  assert.deepEqual(db.tables.ownerBooking.map(b=>b.status),['Marcada','Reagendar','Marcada']);
  assert.equal(db.tables.ownerLead.length,1);
  await remove([second,first]);
  assert.equal(db.tables.ownerLead.length,0);
  assert.deepEqual(db.tables.ownerBooking.map(b=>b.status),['Cancelada','Cancelada','Marcada']);
  assert.ok(db.tables.ownerBooking.slice(0,2).every(b=>b.ownerId===null && !b.phone && !b.notes));
  assert.equal(db.tables.ownerBooking[2].ownerId,'outro');
  assert.match(db.tables.mediationAudit.at(-1).action,/canceladas: 2/);
});

test('quadro atribui uma única coluna a cada lead e soma só os preços da seleção',()=>{
  const owners=['Novo','Novo','Proposta enviada','Contrato assinado','Base de informação','Lixo'].map((stage,i)=>({id:String(i),stage,askingPrice:(i+1)*1000}));
  const bookings=new Map(['1','2','3'].map(id=>[id,[{ownerId:id,status:'Marcada'}]]));
  const groups=pipelineGroups(owners,bookings);
  assert.deepEqual(groups.map(g=>g.rows.length),[1,1,1,1,1]);
  assert.deepEqual(groups.map(g=>g.amount),[1000,2000,3000,4000,5000]);
  assert.equal(laneId({stage:'Visita a agendar'},[]),'visit');
  assert.equal(laneId(owners[0],[{ownerId:'0',status:'Cancelada'}]),'lead');
  assert.equal(pipelineGroups(owners.slice(0,1),bookings)[1].amount,0);
});

test('movimento comercial mantém a validação, sem criar visitas fictícias',async()=>{
  const db=memory();
  let o=await saveOwner(db,owner(),'Hugo');
  const move=(stage,validateCall=false)=>saveOwner(db,{id:o.id,updatedAt:o.updatedAt.toISOString(),stage,validateCall},'Hugo');
  o=await move('Visita a agendar');
  assert.equal(o.stage,'Visita a agendar');
  assert.equal(db.tables.ownerBooking.length,0);
  await assert.rejects(move('Proposta enviada'),/Valide/);
  o=await move('Proposta enviada',true);
  assert.equal(o.stage,'Proposta enviada');
  o=await move('Contrato assinado');
  assert.equal(o.stage,'Contrato assinado');
  assert.equal(db.tables.metaConversion.length,0);
});

test('o lixo é reversível, não reabre avaliações nem impede uma nova candidatura',async()=>{
  const db=memory();
  const {ref}=await funnelCandidatura(db,funnelLead(),respostas);
  const old=db.tables.ownerLead[0]; const initialStage=old.stage;
  const b={id:'a',date:'2027-01-05',time:'09:30',status:'Confirmada'};
  db.tables.ownerBooking.push({...b,ownerId:ref});
  const request={id:ref,updatedAt:old.updatedAt.toISOString(),confirmDelete:true};
  await assert.rejects(deleteOwner(db,request,'Hugo',true),e=>e.status===409);
  await deleteOwner(db,{...request,cancelBookings:[b]},'Hugo',true);
  assert.equal(old.stage,'Lixo');
  assert.equal(ownerCanSend(old),false);
  await assert.rejects(funnelChamada(db,{ref}),e=>e.status===404);
  await assert.rejects(saveOwner(db,{id:ref,updatedAt:old.updatedAt.toISOString()},'Hugo'),/Recupere/);
  const next=await funnelCandidatura(db,funnelLead(),respostas);
  assert.notEqual(next.ref,ref);
  await restoreOwner(db,{id:ref,updatedAt:old.updatedAt.toISOString()},'Hugo');
  assert.equal(db.tables.ownerBooking[0].status,'Cancelada');
  assert.equal(old.stage,initialStage);
  assert.ok(old.funnel.respostas.length);
  assert.ok(!old.funnel.removed);
});

test('CSV aceita vírgulas, acentos e aspas, evita fórmulas e preserva as origens existentes',async()=>{
  const db=memory();
  const first={...owner(),name:'=1+1',phone:'+351913456789',zone:'Esgueira; Aveiro',assignedTo:'Queirós',askingPrice:225000};
  const text=ownerCsv([first],[],new Map());
  assert.ok(!text.includes('"=1+1"'));
  const [row]=parseOwnerCsv(text);
  assert.equal(row.phone,first.phone);assert.equal(row.zone,first.zone);assert.equal(row.assignedTo,'Queirós');
  const result=await importOwners(db,{rows:[row,row,{...row,zone:'Ílhavo'}]},'Hugo');
  assert.deepEqual(result,{count:2,skipped:1});
  assert.equal(db.tables.ownerLead[0].marketingConsent,false);
  assert.equal(db.tables.metaConversion.length,0);
  assert.throws(()=>parseOwnerCsv('Nome;Email\nA;B'),/obrigatórias/);
});
