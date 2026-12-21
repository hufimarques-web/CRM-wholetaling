import { randomUUID } from 'node:crypto';
import { InputError, str, attribution } from './validation';
import { normalizePhone, OWNER_QUESTIONS, OWNER_STAGES, PROPERTY_TYPES, screenOwner, ownerCanSend, CONSENT_VERSION } from './domain.mjs';
import { resolveQuestions, validateQuestionAnswers, recordQuestionResponse } from './questions';

export async function saveOwner(db: any, raw: any, actor: string, isPublic = false) {
  return ownerTransaction(db, tx => saveOwnerInTransaction(tx, raw, actor, isPublic));
}

export async function ownerTransaction(db: any, write: (tx: any) => Promise<any>) {
  for (let attempt = 0; attempt < 3; attempt++) try {
    return await db.$transaction(write, { isolationLevel: 'Serializable', timeout: 15000 });
  } catch (e: any) { if (e.code === 'P2034' && attempt < 2) continue; throw e; }
}

// Só a entrada autenticada do funil pode definir os dados originais da candidatura.
export async function saveOwnerInTransaction(tx: any, raw: any, actor: string, isPublic = false, funnel?: object) {
  const old = !isPublic && raw.id ? await tx.ownerLead.findUnique({ where: { id: str(raw.id, 120, true) } }) : null;
  if (raw.id && !isPublic && !old) throw new InputError('Angariação não encontrada.', 404);
  if (old && raw.updatedAt !== old.updatedAt.toISOString()) throw new InputError('Esta angariação mudou. Atualize a lista.', 409);
  const b = { ...old, ...raw }, phone = normalizePhone(str(b.phone, 30, true));
  if (!phone) throw new InputError('Indique um telefone válido.');
  const questions = await resolveQuestions(tx, 'Angariação', raw.questionVersionId, old);
  const switched = old && !!old.questionVersionId && questions.questionVersionId !== old.questionVersionId;
  const answers = validateQuestionAnswers(raw.answers ?? (switched ? {} : old?.answers), questions.questionSnapshot, isPublic);
  if (!PROPERTY_TYPES.includes(b.propertyType)) throw new InputError('Escolha o tipo de imóvel.');
  const price = Number(b.askingPrice || 0);
  if (!Number.isFinite(price) || price < 0 || (!funnel && !old?.funnel?.origem && price > 100000000)) throw new InputError('Preço inválido.');
  const campaignId = old?.campaignId || str(raw.campaignId, 120) || null;
  const campaign = campaignId ? await tx.adCampaign.findUnique({ where: { id: campaignId } }) : null;
  if (campaignId && (!campaign || campaign.kind !== 'Angariação' || (isPublic && !campaign.published))) throw new InputError('Página de angariação indisponível.');
  if (isPublic && await tx.ownerLead.findFirst({ where: { phone, campaignId } })) return { accepted: true };
  const email = str(b.email, 254);
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new InputError('Email inválido.');
  const values = { ...questions, name: str(b.name, 160, true), phone, email, zone: str(b.zone, 230, true), propertyType: b.propertyType, askingPrice: price, answers,
    notes: isPublic ? '' : str(b.notes, 10000), assignedTo: !isPublic && b.assignedTo === 'Queirós' ? 'Queirós' : 'Hugo',
    campaignId, marketingConsent: b.marketingConsent === true, attribution: b.marketingConsent === true ? attribution(b.attribution) : {} };
  const screening = screenOwner(values), now = new Date();
  const changed = old && (switched || questions.questionSnapshot.questions.some(q => old.answers[q.key] !== answers[q.key]) || old.zone !== values.zone || old.propertyType !== values.propertyType);
  let callValidatedAt = changed ? null : old?.callValidatedAt || null;
  if (!isPublic && raw.validateCall === true) { if (screening !== 'Elegível') throw new InputError('Confirme todas as perguntas antes de validar a chamada.'); callValidatedAt = now; }
  if (screening !== 'Elegível' || raw.revokeValidation === true) callValidatedAt = null;
  let stage = !isPublic && OWNER_STAGES.includes(b.stage) ? b.stage : 'Novo';
  if (screening === 'Não elegível' || (!isPublic && (raw.archive || stage === 'Base de informação'))) stage = 'Base de informação';
  else if (!callValidatedAt) stage = screening === 'Elegível' ? 'A contactar' : 'Novo';
  else if (['Novo', 'A contactar'].includes(stage)) stage = 'Qualificado';
  if (!isPublic && ['Reunião marcada', 'Contrato assinado'].includes(raw.stage) && !callValidatedAt) throw new InputError('Valide primeiro a chamada.');
  const contactDone = !isPublic && old?.funnel?.origem && raw.completeCallback === true && !old.funnel.contactadoEm;
  const saved = await tx.ownerLead[old ? 'update' : 'create']({ ...(old ? { where: { id: old.id } } : {}), data: { ...values, ...(contactDone ? { funnel: { ...old.funnel, contactadoEm: now.toISOString(), contactadoPor: actor } } : {}), ...(funnel && !old ? { funnel } : {}), ...(!old ? { id: randomUUID() } : {}), screening, stage, callValidatedAt,
    qualifiedAt: callValidatedAt ? old?.qualifiedAt || now : old?.qualifiedAt || null,
    consentAt: values.marketingConsent ? old?.consentAt || now : null, consentVersion: values.marketingConsent ? CONSENT_VERSION : null } });
  if (old && (old.assignedTo !== saved.assignedTo || old.name !== saved.name || old.zone !== saved.zone || old.phone !== saved.phone)) {
    await tx.ownerBooking.updateMany({
      where: { ownerId: saved.id, status: { in: ['Marcada', 'Confirmada', 'Reagendar'] } },
      data: { name: saved.name, phone: saved.phone, zone: saved.zone, ...(old.assignedTo !== saved.assignedTo ? { assignedTo: saved.assignedTo } : {}) },
    });
  }
  await recordQuestionResponse(tx, saved, old, 'Angariação', actor);
  if (switched) await tx.metaConversion.updateMany({ where: { ownerId: saved.id, status: { in: ['pending', 'failed', 'processing'] } }, data: { status: 'cancelled', lockedUntil: null, lastError: 'Conjunto de perguntas alterado.' } });
  if (!ownerCanSend(saved)) await tx.metaConversion.updateMany({ where: { ownerId: saved.id, status: { in: ['pending', 'failed', 'processing'] } }, data: { status: 'cancelled', lockedUntil: null } });
  else if (campaign?.pixelId && !isPublic) {
    const stages = ['QualifiedOwner', ...(stage === 'Reunião marcada' ? ['OwnerMeeting'] : stage === 'Contrato assinado' ? ['ListingAgreement'] : [])];
    for (const name of stages) { const id = `owner:${saved.id}:${name}:v1`; await tx.metaConversion.upsert({ where: { id }, create: { id, ownerId: saved.id, campaignId: campaign.id, pixelId: campaign.pixelId, eventName: name, eventTime: name === 'QualifiedOwner' ? saved.qualifiedAt : now }, update: {} }); }
  }
  await tx.mediationAudit.create({ data: { entityId: saved.id, actor, action: `Angariação: ${stage}${contactDone ? '; contacto realizado' : ''}${raw.validateCall ? '; chamada validada' : ''}` } });
  return isPublic ? { accepted: true } : saved;
}

// Operação exclusiva da equipa. Nunca executar a partir dos formulários públicos.
export async function deleteOwner(db: any, raw: any, actor: string) {
  const id = str(raw?.id, 120, true);
  if (!actor || raw?.confirmDelete !== true) throw new InputError('Confirme a eliminação da lead.');
  return ownerTransaction(db, async tx => {
    const owner = await tx.ownerLead.findUnique({ where: { id } });
    if (!owner) throw new InputError('Esta lead já não existe. Atualize a lista.', 404);
    if (owner.updatedAt.toISOString() !== raw.updatedAt) throw new InputError('A ficha foi alterada. Feche e volte a abrir a ficha antes de eliminar.', 409);
    if (owner.propertyId || owner.stage === 'Contrato assinado') throw new InputError('Uma angariação com contrato assinado ou imóvel associado está protegida.', 409);
    const open = await tx.ownerBooking.findFirst({
      where: { ownerId: id, status: { in: ['Marcada', 'Confirmada', 'Reagendar'] } },
    });
    if (open) throw new InputError('Há uma avaliação pendente. Atualize o seu estado na agenda antes de eliminar a lead.', 409);
    const sending = await tx.metaConversion.findFirst({
      where: { ownerId: id, status: 'processing', lockedUntil: { gt: new Date() } },
    });
    if (sending) throw new InputError('Há um envio em curso. Aguarde um momento e tente de novo.', 409);

    // Preservar os totais das campanhas e as datas das avaliações já encerradas.
    await tx.metaConversion.updateMany({
      where: { ownerId: id, status: { in: ['pending', 'failed', 'processing'] } },
      data: { status: 'cancelled', lockedUntil: null, lastError: 'Lead eliminada.' },
    });
    await tx.metaConversion.updateMany({ where: { ownerId: id }, data: { ownerId: null } });
    await tx.ownerBooking.updateMany({
      where: { ownerId: id, status: { in: ['Realizada', 'Cancelada'] } },
      data: { ownerId: null, name: 'Lead eliminada', phone: '', zone: '', notes: '' },
    });
    await tx.questionResponse.deleteMany({ where: { contactId: id, kind: 'Angariação' } });
    await tx.ownerLead.delete({ where: { id } });
    await tx.mediationAudit.create({ data: { entityId: id, actor, action: 'Angariação eliminada' } });
    return { deleted: id };
  });
}
