import type {
  ApiErrorPayload,
  AuditLogRecord,
  CommissionRecord,
  CommissionRule,
  CustomerRecord,
  EmailApprovalRecord,
  EmailDraftRecord,
  InsuranceCompany,
  InsuranceProduct,
  IntakeExceptionRecord,
  KpiMeasurement,
  NotificationJobRecord,
  PolicyRecord,
  QuotationRecord,
  RequestRecord,
  SaleRecord,
  UserAccount,
} from '../types/broker';

export interface WorkspaceSnapshot {
  actor: UserAccount;
  users: UserAccount[];
  insurers: InsuranceCompany[];
  products: InsuranceProduct[];
  customers: CustomerRecord[];
  exceptions: IntakeExceptionRecord[];
  requests: RequestRecord[];
  quotations: QuotationRecord[];
  sales: SaleRecord[];
  policies: PolicyRecord[];
  commissionRules: CommissionRule[];
  commissions: CommissionRecord[];
  emailDrafts: EmailDraftRecord[];
  emailApprovals: EmailApprovalRecord[];
  notificationJobs: NotificationJobRecord[];
  auditLogs: AuditLogRecord[];
  kpis: KpiMeasurement[];
}

export class ApiRequestError extends Error {
  code: string;
  correlationId: string;
  details?: Array<{ field?: string; reason: string }>;
  status: number;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.error.message);
    this.status = status;
    this.code = payload.error.code;
    this.correlationId = payload.error.correlationId;
    this.details = payload.error.details;
  }
}

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');

async function requestJson<T>(
  url: string,
  options: RequestInit = {},
  token?: string | null,
): Promise<T> {
  const targetUrl = url.startsWith('/') ? `${API_BASE_URL}${url}` : url;
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(targetUrl, { ...options, headers });
  const data = await res.json();
  if (!res.ok) {
    if (data && data.error) {
      throw new ApiRequestError(res.status, data as ApiErrorPayload);
    }
    throw new Error(data?.message || `Request failed (${res.status})`);
  }
  return data as T;
}

export const brokerApi = {
  login: (email: string, password: string) =>
    requestJson<{ accessToken: string; user: UserAccount }>('/api/v1/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    }),

  submitPublicIntake: (payload: {
    fullName: string;
    phone: string;
    email: string;
    nationalId: string;
    productCode: string;
    consentAccepted: boolean;
  }) =>
    requestJson<{ status: string; customerCode: string; requestNo: string }>('/api/v1/public/intake', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  getDemoUsers: () => requestJson<{ users: UserAccount[] }>('/api/v1/auth/users'),

  switchRole: (userId: string) =>
    requestJson<{ accessToken: string; user: UserAccount }>('/api/v1/auth/switch-role', {
      method: 'POST',
      body: JSON.stringify({ userId }),
    }),

  getWorkspace: (token: string) => requestJson<WorkspaceSnapshot>('/api/v1/workspace', {}, token),

  resetDemo: (token: string) =>
    requestJson<{ status: string; message: string }>('/api/v1/admin/reset-demo', { method: 'POST' }, token),

  triggerGoogleFormWebhook: (
    payload: Record<string, unknown>,
    secret = 'gf-webhook-secret-2026',
  ) =>
    requestJson<Record<string, unknown>>('/api/v1/integrations/google-forms/webhook', {
      method: 'POST',
      headers: { 'X-Webhook-Secret': secret },
      body: JSON.stringify(payload),
    }),

  createCustomer: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ customer: CustomerRecord }>(
      '/api/v1/customers',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  resolveException: (token: string, exceptionId: string, payload: Record<string, unknown>) =>
    requestJson<Record<string, unknown>>(
      `/api/v1/exceptions/${exceptionId}/resolve`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  createProduct: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ product: InsuranceProduct }>(
      '/api/v1/products',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  createRequest: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ request: RequestRecord }>(
      '/api/v1/requests',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  assignRequest: (token: string, requestId: string, brokerId: string) =>
    requestJson<{ request: RequestRecord }>(
      `/api/v1/requests/${requestId}/assign`,
      { method: 'PATCH', body: JSON.stringify({ brokerId }) },
      token,
    ),

  createQuotation: (token: string, requestId: string, payload: Record<string, unknown>) =>
    requestJson<{ quotation: QuotationRecord; request: RequestRecord }>(
      `/api/v1/requests/${requestId}/quotations`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  createSale: (token: string, payload: { quotationId: string; externalReference?: string }) =>
    requestJson<{ sale: SaleRecord }>(
      '/api/v1/sales',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  createPolicy: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ policy: PolicyRecord }>(
      '/api/v1/policies',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  createCommissionRule: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ rule: CommissionRule }>(
      '/api/v1/commissions/rules',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  calculateCommission: (token: string, saleId: string) =>
    requestJson<{ commission: CommissionRecord }>(
      '/api/v1/commissions/calculate',
      { method: 'POST', body: JSON.stringify({ saleId }) },
      token,
    ),

  verifyCommission: (token: string, commissionId: string) =>
    requestJson<{ commission: CommissionRecord }>(
      `/api/v1/commissions/${commissionId}/verify`,
      { method: 'POST' },
      token,
    ),

  createEmailDraft: (token: string, payload: Record<string, unknown>) =>
    requestJson<{ draft: EmailDraftRecord }>(
      '/api/v1/email-drafts',
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  updateEmailDraft: (token: string, draftId: string, payload: Record<string, unknown>) =>
    requestJson<{ draft: EmailDraftRecord; approvalInvalidated: boolean }>(
      `/api/v1/email-drafts/${draftId}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      token,
    ),

  approveEmailDraft: (token: string, draftId: string, payload: { reason?: string; expectedHash?: string }) =>
    requestJson<{ draft: EmailDraftRecord }>(
      `/api/v1/email-drafts/${draftId}/approve`,
      { method: 'POST', body: JSON.stringify(payload) },
      token,
    ),

  rejectEmailDraft: (token: string, draftId: string, reason: string) =>
    requestJson<{ draft: EmailDraftRecord }>(
      `/api/v1/email-drafts/${draftId}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      token,
    ),

  sendEmailDraft: (token: string, draftId: string, idempotencyKey?: string) =>
    requestJson<{ draft: EmailDraftRecord; status?: string; message?: string }>(
      `/api/v1/email-drafts/${draftId}/send`,
      { method: 'POST', body: JSON.stringify({ idempotencyKey }) },
      token,
    ),

  sendLineNotification: (token: string, recipientRef: string, message: string) =>
    requestJson<{ job: NotificationJobRecord }>(
      '/api/v1/notifications/line',
      { method: 'POST', body: JSON.stringify({ recipientRef, message }) },
      token,
    ),

  syncGoogleSheets: (token: string) =>
    requestJson<{ job: NotificationJobRecord }>('/api/v1/integrations/google-sheets/sync', { method: 'POST' }, token),
};
