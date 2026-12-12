/** One thing an agent did during the day, kept next to the deals board. */
export const DAY_LOG_KINDS = [
  { key: 'BRIEFING', label: 'Briefing' },
  { key: 'PRESENTATION', label: 'Presentation' },
  { key: 'B2B_TIEUP', label: 'Corporate B2B tie-up' },
  { key: 'DOCS_COLLECTED', label: 'Documents collected' },
  { key: 'LOGIN', label: 'Case login' },
  { key: 'VISIT', label: 'Visit' },
  { key: 'CALL', label: 'Call' },
  { key: 'NEW_CONTACT', label: 'New contact' },
] as const;

export type DayLogKind = (typeof DAY_LOG_KINDS)[number]['key'];

export interface DayLogEntry {
  id: string;
  userId: string;
  userName: string;
  /** Dubai calendar day, YYYY-MM-DD. */
  date: string;
  kind: DayLogKind;
  title: string;
  contactName: string;
  contactPhone: string;
  company: string;
  /** What happened, what was agreed, what comes next. */
  context: string;
  /** Case or lead reference this belongs to, when there is one. */
  caseRef: string;
  createdAt: string;
}

export const isDayLogKind = (v: unknown): v is DayLogKind => DAY_LOG_KINDS.some((k) => k.key === v);
