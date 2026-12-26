export type RoleCode =
  | 'SUPER_ADMIN'
  | 'ADMIN'
  | 'MANAGER'
  | 'BROKER'
  | 'OPERATIONS'
  | 'ACCOUNTING'
  | 'AUDITOR';

export type RequestStatus =
  | 'NEW'
  | 'VALIDATING'
  | 'NEEDS_INFO'
  | 'ASSIGNED'
  | 'IN_PROGRESS'
  | 'QUOTED'
  | 'WON'
  | 'LOST'
  | 'CANCELLED';

export type QuotationStatus =
  | 'DRAFT'
  | 'READY_FOR_REVIEW'
  | 'APPROVED_TO_SEND'
  | 'SENT'
  | 'ACCEPTED'
  | 'REJECTED'
  | 'EXPIRED';

export type EmailDraftStatus =
  | 'DRAFT'
  | 'PENDING_APPROVAL'
  | 'APPROVED'
  | 'REJECTED'
  | 'QUEUED'
  | 'SENT'
  | 'FAILED'
  | 'CANCELLED';

export type PolicyStatus =
  | 'PENDING_ISSUANCE'
  | 'ACTIVE'
  | 'EXPIRED'
  | 'CANCELLED'
  | 'RENEWAL_PENDING';

export type CommissionStatus =
  | 'PENDING'
  | 'CALCULATED'
  | 'VERIFIED'
  | 'PAYABLE'
  | 'PAID'
  | 'DISPUTED';

export interface UserAccount {
  id: string;
  email: string;
  fullName: string;
  role: RoleCode;
  roleLabel: string;
  mfaEnabled: boolean;
  status: 'ACTIVE' | 'SUSPENDED';
}

export interface CustomerRecord {
  id: string;
  customerCode: string;
  fullName: string;
  companyName?: string;
  phone: string;
  email: string;
  maskedNationalId: string;
  identifierHash: string;
  consentStatus: 'GRANTED' | 'PENDING' | 'REVOKED';
  consentVersion: string;
  source: 'GOOGLE_FORMS' | 'WEB' | 'MANUAL' | 'API';
  createdAt: string;
}

export interface IntakeExceptionRecord {
  id: string;
  externalEventId: string;
  source: 'GOOGLE_FORMS' | 'API' | 'CSV';
  rawPayload: Record<string, unknown>;
  errors: Array<{ field: string; reason: string; message: string }>;
  status: 'OPEN' | 'RESOLVED' | 'DISCARDED';
  receivedAt: string;
  resolvedBy?: string;
  resolvedAt?: string;
}

export interface InsuranceCompany {
  id: string;
  code: string;
  name: string;
  apiStatus: 'CONNECTED' | 'MANUAL_PORTAL' | 'SANDBOX';
}

export interface ProductFieldConfig {
  key: string;
  label: string;
  type: 'text' | 'number' | 'select' | 'date';
  required: boolean;
  options?: string[];
}

export interface InsuranceProduct {
  id: string;
  insurerId: string;
  productCode: string;
  productName: string;
  insuranceType: 'MOTOR' | 'FIRE_PROPERTY' | 'MARINE_CARGO' | 'LIABILITY' | 'HEALTH_GROUP';
  fields: ProductFieldConfig[];
  active: boolean;
}

export interface RequestRecord {
  id: string;
  requestNo: string;
  customerId: string;
  productId: string;
  status: RequestStatus;
  assignedTo?: string;
  source: 'GOOGLE_FORMS' | 'WEB' | 'MANUAL' | 'API';
  priority: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
  fieldValues: Record<string, string | number>;
  createdAt: string;
  updatedAt: string;
}

export interface QuotationRecord {
  id: string;
  requestId: string;
  insurerId: string;
  quoteNo: string;
  premium: number;
  sumInsured: number;
  coverageSummary: string;
  exclusionsSummary: string;
  validUntil: string;
  status: QuotationStatus;
  createdBy: string;
  createdAt: string;
}

export interface SaleRecord {
  id: string;
  requestId: string;
  quotationId: string;
  saleDate: string;
  premiumAmount: number;
  status: 'CONFIRMED' | 'CANCELLED';
  externalReference: string;
  createdBy: string;
}

export interface PolicyRecord {
  id: string;
  saleId: string;
  insurerId: string;
  policyNo: string;
  startDate: string;
  endDate: string;
  status: PolicyStatus;
  documentName?: string;
  documentSha256?: string;
  issuedAt: string;
}

export interface CommissionRule {
  id: string;
  insurerId: string;
  productId: string;
  version: number;
  ratePercent: number;
  whtPercent: number;
  effectiveFrom: string;
  approvedBy: string;
  active: boolean;
}

export interface CommissionRecord {
  id: string;
  saleId: string;
  ruleId: string;
  ruleVersion: number;
  grossAmount: number;
  ratePercent: number;
  whtAmount: number;
  netAmount: number;
  status: CommissionStatus;
  verifiedBy?: string;
  verifiedAt?: string;
  createdAt: string;
}

export interface EmailDraftRecord {
  id: string;
  entityType: 'QUOTATION' | 'POLICY' | 'GENERAL';
  entityId: string;
  version: number;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: Array<{ name: string; sha256: string; sizeKb: number }>;
  contentHash: string;
  approvedContentHash?: string;
  status: EmailDraftStatus;
  idempotencyKey?: string;
  providerMessageId?: string;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  sentAt?: string;
}

export interface EmailApprovalRecord {
  id: string;
  draftId: string;
  draftVersion: number;
  contentHash: string;
  approverId: string;
  decision: 'APPROVED' | 'REJECTED';
  reason: string;
  decidedAt: string;
}

export interface NotificationJobRecord {
  id: string;
  channel: 'LINE' | 'EMAIL' | 'SHEETS_SYNC';
  recipientRef: string;
  templateCode: string;
  messagePreview: string;
  status: 'QUEUED' | 'SENT' | 'FAILED' | 'RETRYING';
  attempts: number;
  providerResponse?: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorName: string;
  actorRole: RoleCode;
  action: string;
  entityType: string;
  entityId: string;
  beforeJson: Record<string, unknown> | null;
  afterJson: Record<string, unknown> | null;
  correlationId: string;
  createdAt: string;
}

export interface KpiMeasurement {
  kpiCode: string;
  name: string;
  formula: string;
  numerator: number;
  denominator: number;
  actualValue: number;
  unit: '%' | 'นาที' | 'ครั้ง';
  targetLabel: string;
  sampleSize: number;
  minSampleRequired: number;
  resultStatus: 'PASS' | 'BELOW_TARGET' | 'INSUFFICIENT_SAMPLE';
  period: string;
  evidenceSource: string;
}

export interface ApiErrorPayload {
  error: {
    code: string;
    message: string;
    details?: Array<{ field?: string; reason: string }>;
    correlationId: string;
  };
}
