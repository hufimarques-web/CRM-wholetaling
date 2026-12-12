// Agenda de avaliações no imóvel.
// O funil de angariação (Next.js) lê as horas livres daqui e marca aqui.
// Mudar o horário da equipa: SEMANA, SABADO e FERIADOS.

export type AgendaSlot = { h: string; livre: boolean };
export type AgendaDia = { data: string; fechado: boolean; slots: AgendaSlot[] };

export const DIAS_A_MOSTRAR = 28;
export const BOOKING_STATES = ['Marcada', 'Confirmada', 'Realizada', 'Reagendar', 'Cancelada'];

const SEMANA = ['09:30', '11:00', '14:30', '16:00', '17:30'];
const SABADO = ['10:00', '11:30', '15:00'];

// Feriados nacionais (agenda fechada).
const FERIADOS = new Set([
  '2026-12-08', '2026-12-25', '2027-01-01', '2027-03-26', '2027-03-28', '2027-04-25',
  '2027-05-01', '2027-05-27', '2027-06-10', '2027-08-15', '2027-10-05', '2027-11-01',
  '2027-12-01', '2027-12-08', '2027-12-25',
]);

export const isoDia = /^\d{4}-\d{2}-\d{2}$/;
export const isoHora = /^\d{2}:\d{2}$/;

const parse = (data: string) => { const [y, m, d] = data.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const key = (d: Date) => d.toISOString().slice(0, 10);

export function horario(data: string): string[] {
  if (!isoDia.test(data)) return [];
  const dow = parse(data).getUTCDay();
  if (dow === 0 || FERIADOS.has(data)) return [];
  return dow === 6 ? SABADO : SEMANA;
}

/** Horas livres a partir de `desde`, tendo em conta as avaliações já marcadas. */
export function disponibilidade(desde: string, ocupadas: { date: string; time: string }[], dias = DIAS_A_MOSTRAR): AgendaDia[] {
  const busy = new Set(ocupadas.map(b => `${b.date} ${b.time}`));
  const out: AgendaDia[] = [];
  const d = parse(desde);
  for (let i = 0; i < dias; i++) {
    const data = key(d), horas = horario(data);
    out.push({ data, fechado: horas.length === 0, slots: horas.map(h => ({ h, livre: !busy.has(`${data} ${h}`) })) });
    d.setUTCDate(d.getUTCDate() + 1);
  }
  return out;
}

/** Último dia da janela que começa em `desde`. */
export function ate(desde: string, dias = DIAS_A_MOSTRAR) {
  const d = parse(desde);
  d.setUTCDate(d.getUTCDate() + dias - 1);
  return key(d);
}
