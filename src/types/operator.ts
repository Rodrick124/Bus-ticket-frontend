// What the operator pages work with. The demo (src/api/company.js) and the backend
// (src/api/live.ts) both return these shapes.
import type { IsoTime } from './domain.ts';

export type CompanyStatus = 'pending' | 'approved' | 'rejected' | 'suspended';

export const DOCUMENT_TYPES = [
  'business_registration', 'tax_certificate', 'transport_license', 'insurance', 'identity', 'other',
] as const;

export type DocumentType = (typeof DOCUMENT_TYPES)[number];

/** The backend keeps at most this many documents per company. */
export const MAX_DOCUMENTS = 10;

export interface CompanyDocument {
  id: string;
  type: DocumentType;
  name: string;
  /** In bytes. */
  size: number;
  uploadedAt: IsoTime;
}

/** The company a staff member works for, or the one a passenger applied for. */
export interface Company {
  id: string;
  name: string;
  description: string;
  email: string;
  phone: string;
  street: string;
  city: string;
  region: string;
  registrationNumber: string;
  taxId: string;
  logo: string | null;
  status: CompanyStatus;
  rejectionReason: string | null;
  suspensionReason: string | null;
  submittedAt: IsoTime | null;
  documents: CompanyDocument[];
  /** The person who applied. Only they add and remove staff accounts. */
  isOwner: boolean;
}

export type CompanyForm = Pick<Company,
  'name' | 'description' | 'email' | 'phone' | 'street' | 'city' | 'region' | 'registrationNumber'
  | 'taxId'>;

export type StationType = 'terminal' | 'agency' | 'stop';

export interface Station {
  id: string;
  name: string;
  /** Short and unique within the company, like DLA-AKWA. */
  code: string;
  type: StationType;
  city: string;
  region: string;
  address: string;
  phone: string;
  status: 'active' | 'inactive';
}

export type StationForm = Pick<Station,
  'name' | 'code' | 'type' | 'city' | 'region' | 'address' | 'phone'>;

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string;
  isOwner: boolean;
  /** The current user. Nobody removes their own account. */
  isYou: boolean;
}

export interface StaffForm {
  name: string;
  email: string;
  phone: string;
}

export interface Agent {
  id: string;
  name: string;
  email: string;
  phone: string;
  employeeId: string;
  station: { id: string; name: string } | null;
  status: 'active' | 'inactive';
  lastLoginAt: IsoTime | null;
}

export interface AgentForm {
  name: string;
  email: string;
  phone: string;
  employeeId: string;
  /** Empty for no station. */
  stationId: string;
}
