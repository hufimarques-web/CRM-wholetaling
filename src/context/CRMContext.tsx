import React, { createContext, useContext, useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
  Lead, Visit, Proposal, LeadPhase, ContactStatus, Note, CallResult, AppUser,
  DealOperation, OperationStage, DocumentChecklist, OperationNote,
  BusinessModel, MediationPhase, MediationBuyer, MediationBuyerStage
} from '../types/crm';
import { INITIAL_LEADS, INITIAL_VISITS, INITIAL_PROPOSALS, INITIAL_NOTES, INITIAL_OPERATIONS } from '../data/initialData';
import { analyzeLeadMarket } from '../data/marketData';
import { calcLeadPotentialMargin, calcProposalMargin, calcProposalSpread, calcDefaultSinal, calcProposalMultiple } from '../utils/formatters';

interface LeadDeleteImpact {
  lead: Lead;
  visitCount: number;
  proposalCount: number;
}

interface AddCallNoteParams {
  leadId: string;
  text: string;
  callResult: CallResult;
  date: string;
  nextContactDate?: string;
}

interface CRMContextType {
  // Authentication & Session
  isAuthenticated: boolean;
  currentUser: AppUser;
  setCurrentUser: (user: AppUser) => void;
  login: (user: AppUser, password: string) => Promise<void>;
  logout: () => void;

  // Navigation & Search
  activeTab: 'dashboard' | 'leads' | 'calendar' | 'proposals' | 'notes' | 'operations' | 'discarded' | 'mediacao_pipeline' | 'mediacao_gestao';
  setActiveTab: (tab: 'dashboard' | 'leads' | 'calendar' | 'proposals' | 'notes' | 'operations' | 'discarded' | 'mediacao_pipeline' | 'mediacao_gestao') => void;
  leadViewMode: 'funnel' | 'table';
  setLeadViewMode: (mode: 'funnel' | 'table') => void;
  globalSearch: string;
  setGlobalSearch: (query: string) => void;
  
  // Data States
  isLoaded: boolean;
  leads: Lead[];
  visits: Visit[];
  proposals: Proposal[];
  notes: Note[];
  operations: DealOperation[];

  // Modals & Drawer state triggers
  selectedLeadForDrawer: Lead | null;
  setSelectedLeadForDrawer: (lead: Lead | null) => void;
  isLeadFormOpen: boolean;
  setIsLeadFormOpen: (open: boolean) => void;
  editingLead: Lead | null;
  setEditingLead: (lead: Lead | null) => void;
  
  // Call Modal State
  isCallModalOpen: boolean;
  setIsCallModalOpen: (open: boolean) => void;
  callModalLeadId: string | null;
  setCallModalLeadId: (leadId: string | null) => void;
  openCallModal: (leadId: string) => void;

  // Visit Modal State
  isVisitFormOpen: boolean;
  setIsVisitFormOpen: (open: boolean) => void;
  preselectedVisitLeadId: string | null;
  setPreselectedVisitLeadId: (leadId: string | null) => void;
  editingVisit: Visit | null;
  setEditingVisit: (visit: Visit | null) => void;
  
  // Proposal Modal State
  isProposalFormOpen: boolean;
  setIsProposalFormOpen: (open: boolean) => void;
  preselectedProposalLeadId: string | null;
  setPreselectedProposalLeadId: (leadId: string | null) => void;
  editingProposal: Proposal | null;
  setEditingProposal: (proposal: Proposal | null) => void;
  viewingProposal: Proposal | null;
  setViewingProposal: (proposal: Proposal | null) => void;
  prefilledProposalData: Partial<Proposal> | null;
  setPrefilledProposalData: (data: Partial<Proposal> | null) => void;
  
  // AI Deal Assistant Modal State
  isAIModalOpen: boolean;
  setIsAIModalOpen: (open: boolean) => void;
  aiTargetLead: Lead | null;
  setAITargetLead: (lead: Lead | null) => void;
  openAIAnalysis: (lead: Lead) => void;

  // Delete confirm state
  deleteImpactModal: LeadDeleteImpact | null;
  setDeleteImpactModal: (impact: LeadDeleteImpact | null) => void;

  // Actions
  addLead: (leadData: Omit<Lead, 'id' | 'dataEntrada' | 'margemPotencial' | 'notas' | 'assignedTo'> & { notas?: Note[] }) => Lead;
  updateLead: (lead: Lead) => void;
  requestDeleteLead: (leadId: string) => void;
  confirmDeleteLead: (leadId: string) => void;
  updateLeadPhase: (leadId: string, newPhase: LeadPhase) => void;
  discardLead: (leadId: string, reason?: string) => void;
  restoreLead: (leadId: string, targetPhase?: LeadPhase) => void;
  addNoteToLead: (leadId: string, text: string) => void;
  addCallNoteToLead: (params: AddCallNoteParams) => void;

  // Notes Actions
  addNote: (noteData: Omit<Note, 'id' | 'date' | 'author' | 'assignedUser'> & { date?: string }) => Note;
  updateNote: (note: Note) => void;
  deleteNote: (noteId: string) => void;
  togglePinNote: (noteId: string) => void;

  // Visits Actions
  addVisit: (visitData: Omit<Visit, 'id' | 'nomeProprietario' | 'moradaZona' | 'concelhoFreguesia' | 'responsavel' | 'assignedUser'>) => Visit;
  updateVisit: (visit: Visit) => void;
  deleteVisit: (visitId: string) => void;
  toggleVisitRealizada: (visitId: string) => void;

  // Proposals Actions
  addProposal: (proposalData: Omit<Proposal, 'id' | 'nomeProprietario' | 'moradaConcelhoFreguesia' | 'margemPrevista' | 'spread' | 'multiploSinal' | 'assignedUser'> & { valorSinal?: number }) => Proposal;
  updateProposal: (proposal: Proposal) => void;
  deleteProposal: (proposalId: string) => void;
  acceptProposal: (proposalId: string) => void;

  // Operations Actions (Pós-Aceitação / Do CPCV à Venda)
  addOperation: (opData: Omit<DealOperation, 'id'>) => DealOperation;
  updateOperation: (op: DealOperation) => void;
  updateOperationStage: (opId: string, stage: OperationStage) => void;
  toggleChecklistDoc: (opId: string, docKey: keyof DocumentChecklist) => void;
  deleteOperation: (opId: string) => void;
  addOperationNote: (opId: string, text: string) => void;

  // Mediação & Requalificação Actions
  updateMediationPhase: (leadId: string, phase: MediationPhase) => void;
  requalifyLead: (leadId: string, modelo: BusinessModel, requalificacaoNotas?: string, extraParams?: Partial<Lead>) => void;
  
  // Mediação Buyers / Interessados Actions
  addMediationBuyer: (buyerData: Omit<MediationBuyer, 'id' | 'createdAt' | 'updatedAt'>) => Promise<MediationBuyer>;
  updateMediationBuyer: (buyer: MediationBuyer) => Promise<void>;
  updateMediationBuyerStage: (buyerId: string, leadId: string, stage: MediationBuyerStage) => Promise<void>;
  deleteMediationBuyer: (buyerId: string, leadId: string) => Promise<void>;

  // Mini CRM do Imóvel Modal Trigger
  selectedPropertyForMediation: Lead | null;
  setSelectedPropertyForMediation: (lead: Lead | null) => void;
  openPropertyMediationCRM: (lead: Lead) => void;
}

const CRMContext = createContext<CRMContextType | undefined>(undefined);

const getSafeLocalStorage = (key: string): string | null => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
};

const setSafeLocalStorage = (key: string, value: string) => {
  if (typeof window === 'undefined' || typeof localStorage === 'undefined') return;
  try {
    localStorage.setItem(key, value);
  } catch {}
};

// Separador atual: guardado no browser para o refresh manter a vista onde se estava.
const ACTIVE_TAB_KEY = 'wt_crm_active_tab';
const VALID_TABS = ['dashboard', 'leads', 'calendar', 'proposals', 'notes', 'operations', 'discarded', 'mediacao_pipeline', 'mediacao_gestao'] as const;
type TabId = typeof VALID_TABS[number];

// Fast shallow check before expensive deep JSON equality
const areEntitiesEqual = (a: any[], b: any[]): boolean => {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const itemA = a[i];
    const itemB = b[i];
    if (itemA.id !== itemB.id) return false;
    if (itemA.fase !== itemB.fase) return false;
    if (itemA.contacto !== itemB.contacto) return false;
    if (itemA.estado !== itemB.estado) return false;
    if (itemA.updatedAt && itemB.updatedAt && itemA.updatedAt !== itemB.updatedAt) return false;
  }
  return JSON.stringify(a) === JSON.stringify(b);
};

export const CRMProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // Authentication State
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  const [currentUser, setCurrentUser] = useState<AppUser>(() => {
    const saved = getSafeLocalStorage('wt_crm_current_user');
    if (saved === 'Queirós' || saved === 'Hugo') return saved;
    return 'Queirós';
  });

  const currentUserRef = useRef<AppUser>(currentUser);
  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  const login = useCallback(async (user: AppUser, password: string) => {
    const response = await fetch('/api/auth/session', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user, password }) });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Não foi possível iniciar sessão.');
    setCurrentUser(result.user);
    setIsAuthenticated(true);
  }, []);

  const logout = useCallback(async () => {
    const response = await fetch('/api/auth/session', { method: 'DELETE' });
    if (!response.ok) { window.alert('Não foi possível terminar a sessão. Tente novamente.'); return; }
    setIsAuthenticated(false);
    window.location.reload();
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' }).then(async response => {
      if (!response.ok) return;
      const result = await response.json();
      if (active) { setCurrentUser(result.user); setIsAuthenticated(true); }
    }).catch(() => {});
    return () => { active = false; };
  }, []);

  // Navigation & Search
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    const saved = getSafeLocalStorage(ACTIVE_TAB_KEY);
    return saved && (VALID_TABS as readonly string[]).includes(saved) ? (saved as TabId) : 'leads';
  });
  useEffect(() => { setSafeLocalStorage(ACTIVE_TAB_KEY, activeTab); }, [activeTab]);
  const [leadViewMode, setLeadViewMode] = useState<'funnel' | 'table'>('funnel');
  const [globalSearch, setGlobalSearch] = useState('');

  // Mini CRM do Imóvel (Mediação)
  const [selectedPropertyForMediation, setSelectedPropertyForMediation] = useState<Lead | null>(null);
  const openPropertyMediationCRM = useCallback((lead: Lead) => {
    setSelectedPropertyForMediation(lead);
  }, []);

  // Database is Single Source of Truth
  const [isLoaded, setIsLoaded] = useState<boolean>(true);
  const [leads, setLeads] = useState<Lead[]>(INITIAL_LEADS);
  const [visits, setVisits] = useState<Visit[]>(INITIAL_VISITS);
  const [proposals, setProposals] = useState<Proposal[]>(INITIAL_PROPOSALS);
  const [notes, setNotes] = useState<Note[]>(INITIAL_NOTES);
  const [operations, setOperations] = useState<DealOperation[]>(INITIAL_OPERATIONS);

  // Keep references for stable callbacks without stale closures
  const leadsRef = useRef(leads);
  useEffect(() => { leadsRef.current = leads; }, [leads]);
  const visitsRef = useRef(visits);
  useEffect(() => { visitsRef.current = visits; }, [visits]);
  const proposalsRef = useRef(proposals);
  useEffect(() => { proposalsRef.current = proposals; }, [proposals]);
  const notesRef = useRef(notes);
  useEffect(() => { notesRef.current = notes; }, [notes]);
  const operationsRef = useRef(operations);
  useEffect(() => { operationsRef.current = operations; }, [operations]);

  // Modal / Drawer Controls
  const [selectedLeadForDrawer, setSelectedLeadForDrawer] = useState<Lead | null>(null);
  const [isLeadFormOpen, setIsLeadFormOpen] = useState(false);
  const [editingLead, setEditingLead] = useState<Lead | null>(null);

  // Call Modal State
  const [isCallModalOpen, setIsCallModalOpen] = useState(false);
  const [callModalLeadId, setCallModalLeadId] = useState<string | null>(null);

  const [isVisitFormOpen, setIsVisitFormOpen] = useState(false);
  const [preselectedVisitLeadId, setPreselectedVisitLeadId] = useState<string | null>(null);
  const [editingVisit, setEditingVisit] = useState<Visit | null>(null);

  const [isProposalFormOpen, setIsProposalFormOpen] = useState(false);
  const [preselectedProposalLeadId, setPreselectedProposalLeadId] = useState<string | null>(null);
  const [editingProposal, setEditingProposal] = useState<Proposal | null>(null);
  const [viewingProposal, setViewingProposal] = useState<Proposal | null>(null);
  const [prefilledProposalData, setPrefilledProposalData] = useState<Partial<Proposal> | null>(null);

  // AI Deal Assistant
  const [isAIModalOpen, setIsAIModalOpen] = useState(false);
  const [aiTargetLead, setAITargetLead] = useState<Lead | null>(null);

  const [deleteImpactModal, setDeleteImpactModal] = useState<LeadDeleteImpact | null>(null);

  // Real-time synchronization & bootstrap directly with Prisma DB
  useEffect(() => {
    if (!isAuthenticated) {
      setLeads([]); setVisits([]); setProposals([]); setNotes([]); setOperations([]);
      setIsLoaded(false);
      return;
    }
    let isMounted = true;

    // Purge legacy local storage items to ensure every client is 100% database-driven
    if (typeof window !== 'undefined') {
      try {
        localStorage.removeItem('wt_crm_leads');
        localStorage.removeItem('wt_crm_visits');
        localStorage.removeItem('wt_crm_proposals');
        localStorage.removeItem('wt_crm_notes');
        localStorage.removeItem('wt_crm_operations');
      } catch {}
    }

    const initialSync = async () => {
      try {
        const res = await fetch(`/api/bootstrap?t=${Date.now()}`, {
          method: 'GET',
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            'Pragma': 'no-cache'
          }
        });

        if (res.status === 401) { setIsAuthenticated(false); return; }
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();

        if (isMounted && data) {
          if (Array.isArray(data.leads)) setLeads(data.leads);
          if (Array.isArray(data.visits)) setVisits(data.visits);
          if (Array.isArray(data.proposals)) setProposals(data.proposals);
          if (Array.isArray(data.notes)) setNotes(data.notes);
          if (Array.isArray(data.operations)) setOperations(data.operations);
        }
      } catch (err) {
        console.warn('Prisma initial sync warning:', err);
      } finally {
        if (isMounted) setIsLoaded(true);
      }
    };

    initialSync();

    // Multi-device synchronization with smart background pausing & fast checksum
    const pollSync = async () => {
      // Pause polling completely if tab is hidden / minimized to save battery and network
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') {
        return;
      }

      try {
        const res = await fetch(`/api/bootstrap?t=${Date.now()}`, {
          headers: {
            'Cache-Control': 'no-store, no-cache, must-revalidate, max-age=0',
            'Pragma': 'no-cache'
          }
        });
        if (res.status === 401) { setIsAuthenticated(false); return; }
        if (!res.ok) return;
        const data = await res.json();
        if (!isMounted || !data) return;

        setLeads(prev => (Array.isArray(data.leads) && !areEntitiesEqual(prev, data.leads) ? data.leads : prev));
        setProposals(prev => (Array.isArray(data.proposals) && !areEntitiesEqual(prev, data.proposals) ? data.proposals : prev));
        setVisits(prev => (Array.isArray(data.visits) && !areEntitiesEqual(prev, data.visits) ? data.visits : prev));
        setNotes(prev => (Array.isArray(data.notes) && !areEntitiesEqual(prev, data.notes) ? data.notes : prev));
        setOperations(prev => (Array.isArray(data.operations) && !areEntitiesEqual(prev, data.operations) ? data.operations : prev));
      } catch (e) {
        // Silently ignore transient network errors
      }
    };

    const intervalId = setInterval(pollSync, 8000);

    const onFocus = () => { pollSync(); };
    const onVisibility = () => {
      if (document.visibilityState === 'visible') pollSync();
    };

    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      isMounted = false;
      clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [isAuthenticated]);

  useEffect(() => {
    if (selectedLeadForDrawer) {
      const updated = leads.find(l => l.id === selectedLeadForDrawer.id);
      if (updated && (
        updated.fase !== selectedLeadForDrawer.fase ||
        updated.contacto !== selectedLeadForDrawer.contacto ||
        updated.notas?.length !== selectedLeadForDrawer.notas?.length ||
        updated.valorMinimoAbsoluto !== selectedLeadForDrawer.valorMinimoAbsoluto
      )) {
        setSelectedLeadForDrawer(updated);
      }
    }
  }, [leads, selectedLeadForDrawer]);

  const openCallModal = useCallback((leadId: string) => {
    setCallModalLeadId(leadId);
    setIsCallModalOpen(true);
  }, []);

  const openAIAnalysis = useCallback((lead: Lead) => {
    setAITargetLead(lead);
    setIsAIModalOpen(true);
  }, []);


  // LEAD ACTIONS
  const addLead = useCallback((leadData: Omit<Lead, 'id' | 'dataEntrada' | 'margemPotencial' | 'notas' | 'assignedTo'> & { notas?: Note[] }): Lead => {
    const id = 'lead-' + Date.now();
    const dataEntrada = new Date().toISOString().split('T')[0];
    
    // Automatic Aveiro parish market benchmark study
    const precoM2 = leadData.areaM2 && leadData.areaM2 > 0
      ? Math.round(leadData.valorMinimoAbsoluto / leadData.areaM2)
      : undefined;
    const margemPotencial = Math.round(leadData.valorMinimoAbsoluto * 0.30);

    const user = currentUserRef.current;
    const newLead: Lead = {
      ...leadData,
      id,
      dataEntrada,
      margemPotencial,
      assignedTo: user,
      precoM2,
      notas: leadData.notas || []
    };

    setLeads(prev => [newLead, ...prev]);

    fetch('/api/leads', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newLead)
    }).catch(err => console.warn('Prisma lead create error:', err));

    return newLead;
  }, []);

  const updateLead = useCallback((updatedLead: Lead) => {
    const precoM2 = updatedLead.areaM2 && updatedLead.areaM2 > 0
      ? Math.round(updatedLead.valorMinimoAbsoluto / updatedLead.areaM2)
      : undefined;
    const margemPotencial = Math.round(updatedLead.valorMinimoAbsoluto * 0.30);

    const finalLead: Lead = {
      ...updatedLead,
      precoM2,
      margemPotencial,
      deltaMercadoPercent: updatedLead.deltaMercadoPercent,
      etiquetaMercado: updatedLead.etiquetaMercado,
      ratingMercado: updatedLead.ratingMercado,
      mediaFreguesiaM2: updatedLead.mediaFreguesiaM2
    };

    setLeads(prev => prev.map(l => l.id === finalLead.id ? finalLead : l));

    fetch(`/api/leads/${finalLead.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(finalLead)
    }).catch(err => console.warn('Prisma lead update error:', err));
  }, []);

  const updateLeadPhase = useCallback((leadId: string, newPhase: LeadPhase) => {
    setLeads(prev => prev.map(l => l.id === leadId ? { ...l, fase: newPhase } : l));
    fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fase: newPhase })
    }).catch(err => console.warn('Prisma phase sync error:', err));
  }, []);

  // -------------------------------------------------------------
  // MEDIAÇÃO & REQUALIFICAÇÃO ACTIONS
  // -------------------------------------------------------------
  const updateMediationPhase = useCallback((leadId: string, phase: MediationPhase) => {
    const isDiscarding = phase === 'Descartado';
    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        return {
          ...l,
          mediacaoFase: phase,
          ...(isDiscarding ? { fase: 'Descartada' as LeadPhase } : {})
        };
      }
      return l;
    }));

    const updatePayload: any = { mediacaoFase: phase };
    if (isDiscarding) {
      updatePayload.fase = 'Descartada';
    }

    fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatePayload)
    }).catch(err => console.warn('Prisma mediacaoFase sync error:', err));
  }, []);

  const requalifyLead = useCallback((leadId: string, modelo: BusinessModel, requalificacaoNotas?: string, extraParams?: Partial<Lead>) => {
    const isDeactivated = modelo === 'Desativada';
    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        const updated: Lead = {
          ...l,
          ...extraParams,
          modeloNegocio: modelo,
          ...(isDeactivated ? { fase: 'Descartada' as LeadPhase } : {}),
          requalificacaoNotas: requalificacaoNotas !== undefined ? requalificacaoNotas : l.requalificacaoNotas,
          mediacaoFase: (modelo === 'Mediação' && !l.mediacaoFase) ? 'Analise_Selecao' : (extraParams?.mediacaoFase || l.mediacaoFase || 'Analise_Selecao'),
          mediacaoComissaoPercent: extraParams?.mediacaoComissaoPercent ?? l.mediacaoComissaoPercent ?? 2.8,
          mediacaoPrecoVenda: extraParams?.mediacaoPrecoVenda ?? l.mediacaoPrecoVenda ?? l.valorMinimoAbsoluto
        };
        return updated;
      }
      return l;
    }));

    const payload: any = {
      modeloNegocio: modelo,
      ...(isDeactivated ? { fase: 'Descartada' } : {}),
      ...(requalificacaoNotas !== undefined ? { requalificacaoNotas } : {}),
      ...(extraParams || {})
    };
    if (modelo === 'Mediação') {
      if (!payload.mediacaoFase) payload.mediacaoFase = 'Analise_Selecao';
      if (!payload.mediacaoComissaoPercent) payload.mediacaoComissaoPercent = 2.8;
    }

    fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).catch(err => console.warn('Prisma requalify sync error:', err));
  }, []);

  // -------------------------------------------------------------
  // MEDIAÇÃO BUYERS / INTERESSADOS CRUD
  // -------------------------------------------------------------
  const addMediationBuyer = useCallback(async (buyerData: Omit<MediationBuyer, 'id' | 'createdAt' | 'updatedAt'>): Promise<MediationBuyer> => {
    const tempId = `buyer-${Date.now()}`;
    const newBuyer: MediationBuyer = {
      ...buyerData,
      id: tempId,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    setLeads(prev => prev.map(l => {
      if (l.id === buyerData.leadId) {
        return {
          ...l,
          buyers: [newBuyer, ...(l.buyers || [])]
        };
      }
      return l;
    }));

    try {
      const res = await fetch('/api/buyers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newBuyer)
      });
      if (res.ok) {
        const saved = await res.json();
        setLeads(prev => prev.map(l => {
          if (l.id === buyerData.leadId) {
            return {
              ...l,
              buyers: (l.buyers || []).map(b => b.id === tempId ? saved : b)
            };
          }
          return l;
        }));
        return saved;
      }
    } catch (err) {
      console.warn('Prisma add buyer error:', err);
    }
    return newBuyer;
  }, []);

  const updateMediationBuyer = useCallback(async (buyer: MediationBuyer) => {
    setLeads(prev => prev.map(l => {
      if (l.id === buyer.leadId) {
        return {
          ...l,
          buyers: (l.buyers || []).map(b => b.id === buyer.id ? buyer : b)
        };
      }
      return l;
    }));

    try {
      await fetch('/api/buyers', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(buyer)
      });
    } catch (err) {
      console.warn('Prisma update buyer error:', err);
    }
  }, []);

  const updateMediationBuyerStage = useCallback(async (buyerId: string, leadId: string, stage: MediationBuyerStage) => {
    let targetBuyer: MediationBuyer | undefined;
    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        const updatedBuyers = (l.buyers || []).map(b => {
          if (b.id === buyerId) {
            targetBuyer = { ...b, fase: stage };
            return targetBuyer;
          }
          return b;
        });
        return { ...l, buyers: updatedBuyers };
      }
      return l;
    }));

    if (targetBuyer) {
      try {
        await fetch('/api/buyers', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(targetBuyer)
        });
      } catch (err) {
        console.warn('Prisma update buyer stage error:', err);
      }
    }
  }, []);

  const deleteMediationBuyer = useCallback(async (buyerId: string, leadId: string) => {
    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        return {
          ...l,
          buyers: (l.buyers || []).filter(b => b.id !== buyerId)
        };
      }
      return l;
    }));

    try {
      await fetch(`/api/buyers?id=${buyerId}`, { method: 'DELETE' });
    } catch (err) {
      console.warn('Prisma delete buyer error:', err);
    }
  }, []);

  const addNoteToLead = useCallback((leadId: string, text: string) => {
    if (!text.trim()) return;
    const user = currentUserRef.current;
    const newNote: Note = {
      id: 'note-' + Date.now(),
      author: user,
      assignedUser: user,
      date: new Date().toISOString(),
      text: text.trim(),
      type: 'general',
      leadId
    };

    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        return {
          ...l,
          notas: [newNote, ...(l.notas || [])]
        };
      }
      return l;
    }));

    const targetLead = leadsRef.current.find(l => l.id === leadId);
    setNotes(prev => [
      {
        ...newNote,
        leadTitle: targetLead ? `${targetLead.nomeProprietario} (${targetLead.freguesia})` : undefined
      },
      ...prev
    ]);

    fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newNote)
    }).catch(err => console.warn('Prisma note create error:', err));
  }, []);

  const discardLead = useCallback((leadId: string, reason?: string) => {
    if (reason && reason.trim()) {
      addNoteToLead(leadId, `Motivo de Descarte: ${reason.trim()}`);
    }
    updateLeadPhase(leadId, 'Descartada');
  }, [addNoteToLead, updateLeadPhase]);

  const restoreLead = useCallback((leadId: string, targetPhase: LeadPhase = 'Nova lead') => {
    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        return {
          ...l,
          fase: targetPhase,
          modeloNegocio: l.modeloNegocio === 'Desativada' ? 'Wholetailing' : l.modeloNegocio,
          mediacaoFase: l.modeloNegocio === 'Mediação' ? 'Analise_Selecao' : l.mediacaoFase
        };
      }
      return l;
    }));

    fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fase: targetPhase,
        mediacaoFase: 'Analise_Selecao'
      })
    }).catch(err => console.warn('Prisma restore lead sync error:', err));
  }, []);

  const addCallNoteToLead = useCallback(({ leadId, text, callResult, date, nextContactDate }: AddCallNoteParams) => {
    if (!text.trim()) return;
    const user = currentUserRef.current;
    const newNote: Note = {
      id: 'note-call-' + Date.now(),
      author: user,
      assignedUser: user,
      date: date || new Date().toISOString(),
      text: text.trim(),
      type: 'call',
      callResult,
      nextContactDate,
      leadId
    };

    let newContactStatus: ContactStatus = 'Contactado';

    setLeads(prev => prev.map(l => {
      if (l.id === leadId) {
        let cs: ContactStatus = l.contacto;
        if (callResult === 'Contactado' && l.contacto !== 'Reunião marcada') {
          cs = 'Contactado';
        } else if (callResult === 'Sem resposta' && l.contacto !== 'Reunião marcada') {
          cs = 'Sem resposta';
        } else if (callResult === 'Voltar a ligar' && l.contacto !== 'Reunião marcada') {
          cs = 'Contactado';
        }
        newContactStatus = cs;

        return {
          ...l,
          contacto: cs,
          notas: [newNote, ...(l.notas || [])]
        };
      }
      return l;
    }));

    const targetLead = leadsRef.current.find(l => l.id === leadId);
    setNotes(prev => [
      {
        ...newNote,
        leadTitle: targetLead ? `${targetLead.nomeProprietario} (${targetLead.freguesia})` : undefined
      },
      ...prev
    ]);

    fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newNote)
    }).catch(err => console.warn('Prisma call note create error:', err));

    fetch(`/api/leads/${leadId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ contacto: newContactStatus })
    }).catch(err => console.warn('Prisma lead contact status sync error:', err));
  }, []);

  // GENERAL NOTES ACTIONS
  const addNote = useCallback((noteData: Omit<Note, 'id' | 'date' | 'author' | 'assignedUser'> & { date?: string }): Note => {
    const user = currentUserRef.current;
    const newNote: Note = {
      ...noteData,
      id: 'note-' + Date.now(),
      author: user,
      assignedUser: user,
      date: noteData.date || new Date().toISOString()
    };
    setNotes(prev => [newNote, ...prev]);

    if (newNote.leadId) {
      setLeads(prev => prev.map(l => {
        if (l.id === newNote.leadId) {
          return {
            ...l,
            notas: [newNote, ...(l.notas || [])]
          };
        }
        return l;
      }));
    }

    fetch('/api/notes', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newNote)
    }).catch(err => console.warn('Prisma note create error:', err));

    return newNote;
  }, []);

  const updateNote = useCallback((updatedNote: Note) => {
    setNotes(prev => prev.map(n => n.id === updatedNote.id ? updatedNote : n));
    fetch(`/api/notes/${updatedNote.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedNote)
    }).catch(err => console.warn('Prisma note update error:', err));
  }, []);

  const deleteNote = useCallback((noteId: string) => {
    setNotes(prev => prev.filter(n => n.id !== noteId));
    fetch(`/api/notes/${noteId}`, { method: 'DELETE' }).catch(err => console.warn('Prisma note delete error:', err));
  }, []);

  const togglePinNote = useCallback((noteId: string) => {
    const target = notesRef.current.find(n => n.id === noteId);
    const newPinned = target ? !target.pinned : false;
    setNotes(prev => prev.map(n => n.id === noteId ? { ...n, pinned: newPinned } : n));
    fetch(`/api/notes/${noteId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pinned: newPinned })
    }).catch(err => console.warn('Prisma note pin toggle error:', err));
  }, []);

  const requestDeleteLead = useCallback((leadId: string) => {
    const lead = leadsRef.current.find(l => l.id === leadId);
    if (!lead) return;

    const assocVisits = visitsRef.current.filter(v => v.leadId === leadId);
    const assocProposals = proposalsRef.current.filter(p => p.leadId === leadId);

    setDeleteImpactModal({
      lead,
      visitCount: assocVisits.length,
      proposalCount: assocProposals.length
    });
  }, []);

  const confirmDeleteLead = useCallback((leadId: string) => {
    setLeads(prev => prev.filter(l => l.id !== leadId));
    setVisits(prev => prev.filter(v => v.leadId !== leadId));
    setProposals(prev => prev.filter(p => p.leadId !== leadId));
    setNotes(prev => prev.filter(n => n.leadId !== leadId));
    setOperations(prev => prev.filter(o => o.leadId !== leadId));
    setDeleteImpactModal(null);
    setSelectedLeadForDrawer(prev => (prev?.id === leadId ? null : prev));
    fetch(`/api/leads/${leadId}`, { method: 'DELETE' }).catch(err => console.warn('Prisma lead delete error:', err));
  }, []);

  // VISIT ACTIONS
  const addVisit = useCallback((visitData: Omit<Visit, 'id' | 'nomeProprietario' | 'moradaZona' | 'concelhoFreguesia' | 'responsavel' | 'assignedUser'>): Visit => {
    const lead = leadsRef.current.find(l => l.id === visitData.leadId);
    const id = 'vis-' + Date.now();
    const user = currentUserRef.current;

    const newVisit: Visit = {
      ...visitData,
      id,
      nomeProprietario: lead ? lead.nomeProprietario : 'N/A',
      concelhoFreguesia: lead ? lead.freguesia : 'N/A',
      responsavel: user,
      assignedUser: user,
      realizadaEm: visitData.estado === 'Realizada' ? new Date().toISOString() : undefined
    };

    setVisits(prev => [newVisit, ...prev]);

    fetch('/api/visits', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newVisit)
    }).catch(err => console.warn('Prisma visit create error:', err));

    if (lead) {
      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, contacto: 'Reunião marcada' as ContactStatus } : l));
      fetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ contacto: 'Reunião marcada' })
      }).catch(err => console.warn('Prisma lead meeting status sync error:', err));
    }

    return newVisit;
  }, []);

  const updateVisit = useCallback((updatedVisit: Visit) => {
    const lead = leadsRef.current.find(l => l.id === updatedVisit.leadId);
    const finalVisit: Visit = {
      ...updatedVisit,
      nomeProprietario: lead ? lead.nomeProprietario : updatedVisit.nomeProprietario,
      concelhoFreguesia: lead ? lead.freguesia : updatedVisit.concelhoFreguesia
    };

    setVisits(prev => prev.map(v => v.id === finalVisit.id ? finalVisit : v));

    fetch(`/api/visits/${finalVisit.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(finalVisit)
    }).catch(err => console.warn('Prisma visit update error:', err));
  }, []);

  const deleteVisit = useCallback((visitId: string) => {
    setVisits(prev => prev.filter(v => v.id !== visitId));
    fetch(`/api/visits/${visitId}`, { method: 'DELETE' }).catch(err => console.warn('Prisma visit delete error:', err));
  }, []);

  const toggleVisitRealizada = useCallback((visitId: string) => {
    const targetVisit = visitsRef.current.find(v => v.id === visitId);
    if (!targetVisit) return;
    const isRealizada = targetVisit.estado === 'Realizada';
    const newState = isRealizada ? 'Marcada' : 'Realizada';
    const realizadaEm = !isRealizada ? new Date().toISOString() : undefined;

    setVisits(prev => prev.map(v => {
      if (v.id === visitId) {
        return {
          ...v,
          estado: newState,
          realizadaEm
        };
      }
      return v;
    }));

    fetch(`/api/visits/${visitId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: newState, realizadaEm: realizadaEm || null })
    }).catch(err => console.warn('Prisma visit toggle error:', err));
  }, []);

  // PROPOSAL ACTIONS
  const addProposal = useCallback((proposalData: Omit<Proposal, 'id' | 'nomeProprietario' | 'moradaConcelhoFreguesia' | 'margemPrevista' | 'spread' | 'multiploSinal' | 'assignedUser'> & { valorSinal?: number }): Proposal => {
    const lead = leadsRef.current.find(l => l.id === proposalData.leadId);
    const id = 'prop-' + Date.now();
    const user = currentUserRef.current;

    const margemPrevista = calcProposalMargin(proposalData.valorRevenda, proposalData.valorProposta);
    const spread = calcProposalSpread(proposalData.valorRevenda, proposalData.valorProposta);
    
    const valorSinal = proposalData.valorSinal !== undefined && proposalData.valorSinal > 0
      ? proposalData.valorSinal
      : calcDefaultSinal(proposalData.valorProposta);
      
    const multiploSinal = calcProposalMultiple(margemPrevista, valorSinal);

    const newProposal: Proposal = {
      ...proposalData,
      id,
      nomeProprietario: lead ? lead.nomeProprietario : 'N/A',
      moradaConcelhoFreguesia: lead ? lead.freguesia : 'N/A',
      valorSinal,
      margemPrevista,
      spread,
      multiploSinal,
      assignedUser: user
    };

    setProposals(prev => [newProposal, ...prev]);

    fetch('/api/proposals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newProposal)
    }).catch(err => console.warn('Prisma proposal create error:', err));

    if (lead && lead.fase === 'Nova lead') {
      setLeads(prev => prev.map(l => l.id === lead.id ? { ...l, fase: 'Em análise' } : l));
      fetch(`/api/leads/${lead.id}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fase: 'Em análise' })
      }).catch(err => console.warn('Prisma phase sync error:', err));
    }

    return newProposal;
  }, []);

  const updateProposal = useCallback((updatedProposal: Proposal) => {
    const lead = leadsRef.current.find(l => l.id === updatedProposal.leadId);
    const margemPrevista = calcProposalMargin(updatedProposal.valorRevenda, updatedProposal.valorProposta);
    const spread = calcProposalSpread(updatedProposal.valorRevenda, updatedProposal.valorProposta);
    const valorSinal = updatedProposal.valorSinal > 0 ? updatedProposal.valorSinal : calcDefaultSinal(updatedProposal.valorProposta);
    const multiploSinal = calcProposalMultiple(margemPrevista, valorSinal);

    const finalProposal: Proposal = {
      ...updatedProposal,
      nomeProprietario: lead ? lead.nomeProprietario : updatedProposal.nomeProprietario,
      moradaConcelhoFreguesia: lead ? lead.freguesia : updatedProposal.moradaConcelhoFreguesia,
      valorSinal,
      margemPrevista,
      spread,
      multiploSinal
    };

    setProposals(prev => prev.map(p => p.id === finalProposal.id ? finalProposal : p));

    fetch(`/api/proposals/${finalProposal.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(finalProposal)
    }).catch(err => console.warn('Prisma proposal update error:', err));
  }, []);

  const deleteProposal = useCallback((proposalId: string) => {
    setProposals(prev => prev.filter(p => p.id !== proposalId));
    fetch(`/api/proposals/${proposalId}`, { method: 'DELETE' }).catch(err => console.warn('Prisma proposal delete error:', err));
  }, []);

  const acceptProposal = useCallback((proposalId: string) => {
    const prop = proposalsRef.current.find(p => p.id === proposalId);
    if (!prop) return;
    const user = currentUserRef.current;

    setProposals(prev => prev.map(p => p.id === proposalId ? { ...p, estado: 'Aceite' } : p));

    fetch(`/api/proposals/${proposalId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado: 'Aceite' })
    }).catch(err => console.warn('Prisma proposal accept error:', err));

    if (prop.leadId) {
      setLeads(prev => prev.map(l => l.id === prop.leadId ? { ...l, fase: 'CPCV a preparar' } : l));
      fetch(`/api/leads/${prop.leadId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ fase: 'CPCV a preparar' })
      }).catch(err => console.warn('Prisma phase sync error:', err));

      const noteText = `Proposta de ${prop.valorProposta} € aceite! Negócio encaminhado para formalização de CPCV.`;
      const newNote: Note = {
        id: 'note-' + Date.now(),
        author: user,
        assignedUser: user,
        date: new Date().toISOString(),
        text: noteText,
        type: 'general',
        leadId: prop.leadId
      };
      setLeads(prev => prev.map(l => l.id === prop.leadId ? { ...l, notas: [newNote, ...(l.notas || [])] } : l));
      setNotes(prev => [newNote, ...prev]);

      fetch('/api/notes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newNote)
      }).catch(err => console.warn('Prisma note create error:', err));
      
      const existingOp = operationsRef.current.find(o => o.proposalId === proposalId || o.leadId === prop.leadId);
      if (!existingOp) {
        const lead = leadsRef.current.find(l => l.id === prop.leadId);
        const newOp: DealOperation = {
          id: 'op-' + Date.now(),
          leadId: prop.leadId,
          proposalId: prop.id,
          nomeProprietario: prop.nomeProprietario,
          freguesia: lead ? lead.freguesia : 'Aveiro',
          tipoImovel: lead ? lead.tipoImovel : 'Moradia',
          areaM2: lead?.areaM2,
          valorCompraAcordado: prop.valorProposta,
          valorSinalPago: prop.valorSinal,
          valorRevendaAlvo: prop.valorRevenda,
          margemPrevista: prop.margemPrevista,
          multiploSinal: prop.multiploSinal,
          fase: 'Validacao_Facebook',
          responsavel: user,
          dataAceitacao: new Date().toISOString().split('T')[0],
          checklist: {
            anuncioCriadoFacebook: true,
            leadsInteresseRecebidas: false,
            compradorIdentificado: false,
            sinalPago10: false
          },
          historicoNotas: [
            {
              id: 'on-' + Date.now(),
              author: user,
              text: `Proposta de ${prop.valorProposta} € aceite por ${user}. Negócio colocado em validação de interesse no Facebook.`,
              date: new Date().toISOString()
            }
          ],
          notas: `Proposta aceite em ${new Date().toISOString().split('T')[0]}. Teste de interesse no Facebook em curso.`
        };
        setOperations(prev => [newOp, ...prev]);

        fetch('/api/operations', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(newOp)
        }).catch(err => console.warn('Prisma op create error:', err));
      }
    }
  }, []);

  // OPERATIONS ACTIONS (Pós-Aceitação / Do CPCV até à Venda)
  const addOperation = useCallback((opData: Omit<DealOperation, 'id'>): DealOperation => {
    const id = 'op-' + Date.now();
    const newOp: DealOperation = {
      ...opData,
      id
    };
    setOperations(prev => [newOp, ...prev]);

    fetch('/api/operations', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newOp)
    }).catch(err => console.warn('Prisma op create error:', err));

    return newOp;
  }, []);

  const updateOperation = useCallback((updatedOp: DealOperation) => {
    setOperations(prev => prev.map(o => o.id === updatedOp.id ? updatedOp : o));
    fetch(`/api/operations/${updatedOp.id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatedOp)
    }).catch(err => console.warn('Prisma op update error:', err));
  }, []);

  const updateOperationStage = useCallback((opId: string, stage: OperationStage) => {
    let updatesPayload: Partial<DealOperation> = { fase: stage };
    setOperations(prev => prev.map(o => {
      if (o.id === opId) {
        const updates: Partial<DealOperation> = { fase: stage };
        if (stage === 'CPCV_Assinado' && !o.dataAssinaturaCPCV) {
          updates.dataAssinaturaCPCV = new Date().toISOString().split('T')[0];
        }
        if (stage === 'Venda_Fechada' && !o.dataVendaFechada) {
          updates.dataVendaFechada = new Date().toISOString().split('T')[0];
          updates.lucroRealizado = o.valorVendaRealizado ? (o.valorVendaRealizado - o.valorCompraAcordado) : o.margemPrevista;
        }
        updatesPayload = updates;
        return { ...o, ...updates };
      }
      return o;
    }));

    fetch(`/api/operations/${opId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(updatesPayload)
    }).catch(err => console.warn('Prisma op stage update error:', err));
  }, []);

  const toggleChecklistDoc = useCallback((opId: string, docKey: keyof DocumentChecklist) => {
    let newChecklist: any = null;
    setOperations(prev => prev.map(o => {
      if (o.id === opId) {
        newChecklist = {
          ...o.checklist,
          [docKey]: !o.checklist[docKey]
        };
        return {
          ...o,
          checklist: newChecklist
        };
      }
      return o;
    }));

    if (newChecklist) {
      fetch(`/api/operations/${opId}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ checklist: newChecklist })
      }).catch(err => console.warn('Prisma op checklist toggle error:', err));
    }
  }, []);

  const deleteOperation = useCallback((opId: string) => {
    setOperations(prev => prev.filter(o => o.id !== opId));
    fetch(`/api/operations/${opId}`, { method: 'DELETE' }).catch(err => console.warn('Prisma op delete error:', err));
  }, []);

  const addOperationNote = useCallback((opId: string, text: string) => {
    if (!text.trim()) return;
    const user = currentUserRef.current;
    const newNote: OperationNote = {
      id: 'on-' + Date.now(),
      author: user,
      text: text.trim(),
      date: new Date().toISOString()
    };
    setOperations(prev => prev.map(o => {
      if (o.id === opId) {
        return {
          ...o,
          historicoNotas: [newNote, ...(o.historicoNotas || [])]
        };
      }
      return o;
    }));

    fetch(`/api/operations/${opId}/notes`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: text.trim(), author: user })
    }).catch(err => console.warn('Prisma op note create error:', err));
  }, []);

  const contextValue = useMemo<CRMContextType>(() => ({
    isAuthenticated,
    currentUser,
    setCurrentUser,
    login,
    logout,

    activeTab,
    setActiveTab,
    leadViewMode,
    setLeadViewMode,
    globalSearch,
    setGlobalSearch,

    isLoaded,
    leads,
    visits,
    proposals,
    notes,
    operations,

    selectedLeadForDrawer,
    setSelectedLeadForDrawer,
    isLeadFormOpen,
    setIsLeadFormOpen,
    editingLead,
    setEditingLead,

    isCallModalOpen,
    setIsCallModalOpen,
    callModalLeadId,
    setCallModalLeadId,
    openCallModal,

    isVisitFormOpen,
    setIsVisitFormOpen,
    preselectedVisitLeadId,
    setPreselectedVisitLeadId,
    editingVisit,
    setEditingVisit,

    isProposalFormOpen,
    setIsProposalFormOpen,
    preselectedProposalLeadId,
    setPreselectedProposalLeadId,
    editingProposal,
    setEditingProposal,
    viewingProposal,
    setViewingProposal,
    prefilledProposalData,
    setPrefilledProposalData,

    isAIModalOpen,
    setIsAIModalOpen,
    aiTargetLead,
    setAITargetLead,
    openAIAnalysis,

    deleteImpactModal,
    setDeleteImpactModal,

    addLead,
    updateLead,
    requestDeleteLead,
    confirmDeleteLead,
    updateLeadPhase,
    discardLead,
    restoreLead,
    addNoteToLead,
    addCallNoteToLead,

    addNote,
    updateNote,
    deleteNote,
    togglePinNote,

    addVisit,
    updateVisit,
    deleteVisit,
    toggleVisitRealizada,

    addProposal,
    updateProposal,
    deleteProposal,
    acceptProposal,

    addOperation,
    updateOperation,
    updateOperationStage,
    toggleChecklistDoc,
    deleteOperation,
    addOperationNote,

    // Mediação & Requalificação
    updateMediationPhase,
    requalifyLead,
    addMediationBuyer,
    updateMediationBuyer,
    updateMediationBuyerStage,
    deleteMediationBuyer,
    selectedPropertyForMediation,
    setSelectedPropertyForMediation,
    openPropertyMediationCRM
  }), [
    isAuthenticated,
    currentUser,
    activeTab,
    leadViewMode,
    globalSearch,
    isLoaded,
    leads,
    visits,
    proposals,
    notes,
    operations,
    selectedLeadForDrawer,
    isLeadFormOpen,
    editingLead,
    isCallModalOpen,
    callModalLeadId,
    isVisitFormOpen,
    preselectedVisitLeadId,
    editingVisit,
    isProposalFormOpen,
    preselectedProposalLeadId,
    editingProposal,
    viewingProposal,
    prefilledProposalData,
    isAIModalOpen,
    aiTargetLead,
    deleteImpactModal,
    login,
    logout,
    openCallModal,
    openAIAnalysis,
    addLead,
    updateLead,
    requestDeleteLead,
    confirmDeleteLead,
    updateLeadPhase,
    discardLead,
    restoreLead,
    addNoteToLead,
    addCallNoteToLead,
    addNote,
    updateNote,
    deleteNote,
    togglePinNote,
    addVisit,
    updateVisit,
    deleteVisit,
    toggleVisitRealizada,
    addProposal,
    updateProposal,
    deleteProposal,
    acceptProposal,
    addOperation,
    updateOperation,
    updateOperationStage,
    toggleChecklistDoc,
    deleteOperation,
    addOperationNote,
    updateMediationPhase,
    requalifyLead,
    addMediationBuyer,
    updateMediationBuyer,
    updateMediationBuyerStage,
    deleteMediationBuyer,
    selectedPropertyForMediation,
    openPropertyMediationCRM
  ]);

  return (
    <CRMContext.Provider value={contextValue}>
      {children}
    </CRMContext.Provider>
  );
};

export const useCRM = () => {
  const context = useContext(CRMContext);
  if (!context) {
    throw new Error('useCRM must be used within a CRMProvider');
  }
  return context;
};
