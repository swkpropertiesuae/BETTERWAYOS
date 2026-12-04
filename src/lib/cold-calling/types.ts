export type ColdCallStatus =
  | 'New'
  | 'Interested - Lead Generated'
  | 'Follow-Up Required'
  | 'Callback Later'
  | 'No Answer'
  | 'Not Interested / DNC'
  | 'Cancelled';

export const COLD_CALL_STATUSES: readonly ColdCallStatus[] = [
  'New',
  'Interested - Lead Generated',
  'Follow-Up Required',
  'Callback Later',
  'No Answer',
  'Not Interested / DNC',
  'Cancelled',
] as const;

export interface ColdCallRecord {
  id: string;
  phoneNumber: string;
  contactName: string;
  companyOrSource: string;
  listName: string;
  status: ColdCallStatus;
  /** Dedicated particular Remarks column requested by user. */
  remarks: string;
  /** Follow-up scheduling fields surfaced in the separate Follow-Up page & section. */
  followUpDate: string; // YYYY-MM-DD or ''
  followUpTime: string; // HH:mm or ''
  followUpCondition: string;
  followUpNotes: string;
  attemptCount: number;
  lastCalledAt: string;
  /** When a lead is generated from cold calling, stores the permanent BW-REF-YYYY-XXXX. */
  generatedLeadId?: string;
  generatedLeadRef?: string;
  createdByUserId: string;
  createdByName: string;
  assignedToUserId: string;
  assignedToName: string;
  createdAt: string;
  updatedAt: string;
}
