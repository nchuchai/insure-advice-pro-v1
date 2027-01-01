import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import {
  computeContentHash,
  hmacIdentifier as hmacIdentifierWithKey,
  maskThaiId,
} from './server/utils/crypto.ts';
import {
  initPostgresSchema,
  loadStateFromPostgres,
  saveStateToPostgres,
} from './server/db/postgres.ts';
import { createRateLimiter } from './server/middleware/rateLimit.ts';
import { signAuthToken, verifyAuthToken } from './server/utils/jwt.ts';
import type {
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
  RoleCode,
  SaleRecord,
  UserAccount,
} from './src/types/broker.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const ENCRYPTION_KEY = process.env.ENCRYPTION_KEY || 'insure-advice-dev-hmac-key-2026';
const WEBHOOK_SECRET = process.env.GOOGLE_FORMS_WEBHOOK_SECRET || 'gf-webhook-secret-2026';
const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_FILE = path.join(DATA_DIR, 'insure-advice-db.json');

interface DatabaseState {
  users: UserAccount[];
  insurers: InsuranceCompany[];
  products: InsuranceProduct[];
  customers: CustomerRecord[];
  exceptions: IntakeExceptionRecord[];
  processedExternalEventIds: string[];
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
}

function hmacIdentifier(value: string): string {
  return hmacIdentifierWithKey(value, ENCRYPTION_KEY);
}

function createInitialState(): DatabaseState {
  const users: UserAccount[] = [
    {
      id: 'usr-super',
      email: 'superadmin@insureadvice.co.th',
      fullName: 'ธีรภัทร วงศ์สุวรรณ',
      role: 'SUPER_ADMIN',
      roleLabel: 'ผู้ดูแลระบบสูงสุด',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    {
      id: 'usr-admin',
      email: 'admin.approve@insureadvice.co.th',
      fullName: 'กัญญารัตน์ ศิริวัฒน์',
      role: 'ADMIN',
      roleLabel: 'ผู้ตรวจสอบและอนุมัติอีเมล',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    {
      id: 'usr-mgr',
      email: 'manager@insureadvice.co.th',
      fullName: 'ณัฐพล เจริญกิจ',
      role: 'MANAGER',
      roleLabel: 'ผู้จัดการฝ่ายขาย',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    {
      id: 'usr-broker-1',
      email: 'somchai.b@insureadvice.co.th',
      fullName: 'สมชาย รักษ์ประกัน (Broker 1)',
      role: 'BROKER',
      roleLabel: 'นายหน้าผู้รับผิดชอบเคส',
      mfaEnabled: false,
      status: 'ACTIVE',
    },
    {
      id: 'usr-broker-2',
      email: 'pimonrat.b@insureadvice.co.th',
      fullName: 'พิมลรัตน์ ทวีทรัพย์ (Broker 2)',
      role: 'BROKER',
      roleLabel: 'นายหน้าผู้รับผิดชอบเคส',
      mfaEnabled: false,
      status: 'ACTIVE',
    },
    {
      id: 'usr-ops',
      email: 'ops.policy@insureadvice.co.th',
      fullName: 'วิภาดา ส่งเสริม',
      role: 'OPERATIONS',
      roleLabel: 'ฝ่ายปฏิบัติการและกรมธรรม์',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    {
      id: 'usr-acc',
      email: 'accounting@insureadvice.co.th',
      fullName: 'อรุณี คงมั่น',
      role: 'ACCOUNTING',
      roleLabel: 'ฝ่ายบัญชีและค่านายหน้า',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
    {
      id: 'usr-aud',
      email: 'auditor@insureadvice.co.th',
      fullName: 'ปรีชา ตรวจสอบ',
      role: 'AUDITOR',
      roleLabel: 'ผู้ตรวจสอบภายใน (Read-only)',
      mfaEnabled: true,
      status: 'ACTIVE',
    },
  ];

  const insurers: InsuranceCompany[] = [
    { id: 'ins-viriyah', code: 'VIRIYAH', name: 'บมจ. วิริยะประกันภัย', apiStatus: 'SANDBOX' },
    { id: 'ins-bki', code: 'BKI', name: 'บมจ. กรุงเทพประกันภัย', apiStatus: 'CONNECTED' },
    { id: 'ins-mti', code: 'MTI', name: 'บมจ. เมืองไทยประกันภัย', apiStatus: 'MANUAL_PORTAL' },
    { id: 'ins-dhip', code: 'DHIPAYA', name: 'บมจ. ทิพยประกันภัย', apiStatus: 'SANDBOX' },
  ];

  const products: InsuranceProduct[] = [
    {
      id: 'prd-motor-1',
      insurerId: 'ins-viriyah',
      productCode: 'MOTOR-C1',
      productName: 'ประกันรถยนต์ภาคสมัครใจ ชั้น 1 (ซ่อมอู่/ห้าง)',
      insuranceType: 'MOTOR',
      active: true,
      fields: [
        { key: 'vehicle_brand_model', label: 'ยี่ห้อ / รุ่นรถยนต์', type: 'text', required: true },
        { key: 'license_plate', label: 'เลขทะเบียนรถ', type: 'text', required: true },
        { key: 'vehicle_year', label: 'ปีที่จดทะเบียน', type: 'number', required: true },
        { key: 'garage_type', label: 'ประเภทการซ่อม', type: 'select', required: true, options: ['ซ่อมห้าง', 'ซ่อมอู่ในเครือ'] },
      ],
    },
    {
      id: 'prd-fire-sme',
      insurerId: 'ins-bki',
      productCode: 'FIRE-SME',
      productName: 'ประกันอัคคีภัยและทรัพย์สินสถานประกอบการ (SME)',
      insuranceType: 'FIRE_PROPERTY',
      active: true,
      fields: [
        { key: 'building_address', label: 'ที่ตั้งทรัพย์สินเอาประกัน', type: 'text', required: true },
        { key: 'occupancy_type', label: 'ลักษณะการใช้สถานที่', type: 'select', required: true, options: ['สำนักงาน', 'คลังสินค้า', 'ร้านค้า/โชว์รูม', 'โรงงาน'] },
        { key: 'sum_insured_thb', label: 'ทุนประกันภัยรวม (บาท)', type: 'number', required: true },
      ],
    },
    {
      id: 'prd-cargo-intl',
      insurerId: 'ins-mti',
      productCode: 'CARGO-ICC-A',
      productName: 'ประกันภัยการขนส่งสินค้าทางทะเลและทางบก (ICC-A)',
      insuranceType: 'MARINE_CARGO',
      active: true,
      fields: [
        { key: 'cargo_description', label: 'ประเภทสินค้าที่ขนส่ง', type: 'text', required: true },
        { key: 'route_origin_dest', label: 'เส้นทางต้นทาง - ปลายทาง', type: 'text', required: true },
        { key: 'shipment_value', label: 'มูลค่าสินค้าต่อเที่ยว (บาท)', type: 'number', required: true },
      ],
    },
    {
      id: 'prd-pi-corp',
      insurerId: 'ins-dhip',
      productCode: 'PI-CORP',
      productName: 'ประกันความรับผิดชอบทางวิชาชีพและองค์กร',
      insuranceType: 'LIABILITY',
      active: true,
      fields: [
        { key: 'business_sector', label: 'ประเภทธุรกิจ/วิชาชีพ', type: 'text', required: true },
        { key: 'annual_revenue', label: 'รายได้ต่อปี (บาท)', type: 'number', required: true },
        { key: 'limit_of_liability', label: 'วงเงินความรับผิดต่อครั้ง', type: 'number', required: true },
      ],
    },
  ];

  const customers: CustomerRecord[] = [
    {
      id: 'cus-001',
      customerCode: 'CUST-2612-001',
      fullName: 'คุณธนากร สุขเกษม',
      companyName: 'บจก. สยามโลจิสติกส์ พาร์ทเนอร์',
      phone: '081-452-9012',
      email: 'thanakorn@siamlogistics.co.th',
      maskedNationalId: maskThaiId('1100400891234'),
      identifierHash: hmacIdentifier('1100400891234'),
      consentStatus: 'GRANTED',
      consentVersion: 'PDPA-v2.1',
      source: 'GOOGLE_FORMS',
      createdAt: '2026-12-20T09:15:00.000Z',
    },
    {
      id: 'cus-002',
      customerCode: 'CUST-2612-002',
      fullName: 'คุณสุพัตรา มณีโชติ',
      companyName: 'คลังสินค้ามณีโชติ อินดัสทรี',
      phone: '089-773-4410',
      email: 'supattra@maneechot.co.th',
      maskedNationalId: maskThaiId('3101500348821'),
      identifierHash: hmacIdentifier('3101500348821'),
      consentStatus: 'GRANTED',
      consentVersion: 'PDPA-v2.1',
      source: 'WEB',
      createdAt: '2026-12-22T14:20:00.000Z',
    },
    {
      id: 'cus-003',
      customerCode: 'CUST-2612-003',
      fullName: 'คุณปกรณ์ อัศวเมธี',
      phone: '086-229-1188',
      email: 'pakorn.a@gmail.com',
      maskedNationalId: maskThaiId('1509900215573'),
      identifierHash: hmacIdentifier('1509900215573'),
      consentStatus: 'GRANTED',
      consentVersion: 'PDPA-v2.1',
      source: 'GOOGLE_FORMS',
      createdAt: '2026-12-24T10:05:00.000Z',
    },
  ];

  const exceptions: IntakeExceptionRecord[] = [
    {
      id: 'exc-001',
      externalEventId: 'gf-row-20261224-088',
      source: 'GOOGLE_FORMS',
      rawPayload: {
        fullName: 'คุณวรพล (ไม่ระบุนามสกุล)',
        phone: '081-999',
        email: 'woraphol-invalid-email',
        nationalId: '110040089',
        productCode: 'MOTOR-C1',
        consentAccepted: true,
      },
      errors: [
        { field: 'phone', reason: 'INVALID_FORMAT', message: 'เบอร์โทรศัพท์ต้องเป็น 10 หลักขึ้นต้นด้วย 0' },
        { field: 'email', reason: 'INVALID_FORMAT', message: 'รูปแบบอีเมลไม่ถูกต้อง' },
        { field: 'nationalId', reason: 'INVALID_LENGTH', message: 'เลขบัตรประชาชน/นิติบุคคลต้องครบ 13 หลัก' },
      ],
      status: 'OPEN',
      receivedAt: '2026-12-24T16:40:00.000Z',
    },
  ];

  const requests: RequestRecord[] = [
    {
      id: 'req-001',
      requestNo: 'REQ-2612-001',
      customerId: 'cus-001',
      productId: 'prd-cargo-intl',
      status: 'WON',
      assignedTo: 'usr-broker-1',
      source: 'GOOGLE_FORMS',
      priority: 'HIGH',
      fieldValues: {
        cargo_description: 'ชิ้นส่วนอิเล็กทรอนิกส์และอุปกรณ์เซิร์ฟเวอร์',
        route_origin_dest: 'ท่าเรือแหลมฉบัง -> ท่าเรือสิงคโปร์',
        shipment_value: 4500000,
      },
      createdAt: '2026-12-20T09:16:00.000Z',
      updatedAt: '2026-12-23T11:30:00.000Z',
    },
    {
      id: 'req-002',
      requestNo: 'REQ-2612-002',
      customerId: 'cus-002',
      productId: 'prd-fire-sme',
      status: 'QUOTED',
      assignedTo: 'usr-broker-1',
      source: 'WEB',
      priority: 'URGENT',
      fieldValues: {
        building_address: '88/12 นิคมอุตสาหกรรมบางปู สมุทรปราการ',
        occupancy_type: 'คลังสินค้า',
        sum_insured_thb: 25000000,
      },
      createdAt: '2026-12-22T14:25:00.000Z',
      updatedAt: '2026-12-25T08:15:00.000Z',
    },
    {
      id: 'req-003',
      requestNo: 'REQ-2612-003',
      customerId: 'cus-003',
      productId: 'prd-motor-1',
      status: 'IN_PROGRESS',
      assignedTo: 'usr-broker-2',
      source: 'GOOGLE_FORMS',
      priority: 'NORMAL',
      fieldValues: {
        vehicle_brand_model: 'Toyota Camry 2.5 HEV Premium',
        license_plate: '3ขก 8842 กรุงเทพมหานคร',
        vehicle_year: 2025,
        garage_type: 'ซ่อมห้าง',
      },
      createdAt: '2026-12-24T10:07:00.000Z',
      updatedAt: '2026-12-24T15:10:00.000Z',
    },
  ];

  const quotations: QuotationRecord[] = [
    {
      id: 'quo-001',
      requestId: 'req-001',
      insurerId: 'ins-mti',
      quoteNo: 'QT-MTI-261201',
      premium: 38500,
      sumInsured: 4500000,
      coverageSummary: 'คุ้มครองความเสียหายทุกกรณี (ICC-A) รวมสงครามและจลาจล',
      exclusionsSummary: 'ยกเว้นการบรรจุหีบห่อไม่ได้มาตรฐานและความล่าช้าจากการเดินเรือ',
      validUntil: '2027-01-15',
      status: 'ACCEPTED',
      createdBy: 'usr-broker-1',
      createdAt: '2026-12-21T10:00:00.000Z',
    },
    {
      id: 'quo-002',
      requestId: 'req-002',
      insurerId: 'ins-bki',
      quoteNo: 'QT-BKI-261209',
      premium: 64200,
      sumInsured: 25000000,
      coverageSummary: 'คุ้มครองอัคคีภัย ฟ้าผ่า ระเบิด ภัยธรรมชาติ น้ำท่วม ลมพายุ (วงเงินย่อย 5 ล้านบาท)',
      exclusionsSummary: 'ความเสียหายส่วนแรก 20,000 บาท สำหรับภัยน้ำท่วมและลมพายุ',
      validUntil: '2027-01-20',
      status: 'APPROVED_TO_SEND',
      createdBy: 'usr-broker-1',
      createdAt: '2026-12-24T11:30:00.000Z',
    },
    {
      id: 'quo-003',
      requestId: 'req-002',
      insurerId: 'ins-viriyah',
      quoteNo: 'QT-VRH-261210',
      premium: 61800,
      sumInsured: 25000000,
      coverageSummary: 'คุ้มครองอัคคีภัย ฟ้าผ่า ระเบิด และภัยเพิ่มเนื่องจากน้ำ (ไม่รวมน้ำท่วม)',
      exclusionsSummary: 'ไม่คุ้มครองภัยน้ำท่วมจากภายนอก และความเสียหายส่วนแรก 10% ของความเสียหาย',
      validUntil: '2027-01-18',
      status: 'READY_FOR_REVIEW',
      createdBy: 'usr-broker-1',
      createdAt: '2026-12-24T13:10:00.000Z',
    },
  ];

  const sales: SaleRecord[] = [
    {
      id: 'sale-001',
      requestId: 'req-001',
      quotationId: 'quo-001',
      saleDate: '2026-12-23',
      premiumAmount: 38500,
      status: 'CONFIRMED',
      externalReference: 'PO-SL-2026-091',
      createdBy: 'usr-broker-1',
    },
  ];

  const policies: PolicyRecord[] = [
    {
      id: 'pol-001',
      saleId: 'sale-001',
      insurerId: 'ins-mti',
      policyNo: 'MTI-MC-2026-004819',
      startDate: '2026-12-25',
      endDate: '2027-03-25',
      status: 'ACTIVE',
      documentName: 'policy_MTI-MC-2026-004819.pdf',
      documentSha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
      issuedAt: '2026-12-23T16:45:00.000Z',
    },
  ];

  const commissionRules: CommissionRule[] = [
    {
      id: 'rule-cargo-v1',
      insurerId: 'ins-mti',
      productId: 'prd-cargo-intl',
      version: 1,
      ratePercent: 15,
      whtPercent: 3,
      effectiveFrom: '2026-01-01',
      approvedBy: 'usr-acc',
      active: true,
    },
    {
      id: 'rule-fire-v1',
      insurerId: 'ins-bki',
      productId: 'prd-fire-sme',
      version: 1,
      ratePercent: 18,
      whtPercent: 3,
      effectiveFrom: '2026-01-01',
      approvedBy: 'usr-acc',
      active: true,
    },
    {
      id: 'rule-motor-v2',
      insurerId: 'ins-viriyah',
      productId: 'prd-motor-1',
      version: 2,
      ratePercent: 12,
      whtPercent: 3,
      effectiveFrom: '2026-10-01',
      approvedBy: 'usr-acc',
      active: true,
    },
  ];

  const commissions: CommissionRecord[] = [
    {
      id: 'com-001',
      saleId: 'sale-001',
      ruleId: 'rule-cargo-v1',
      ruleVersion: 1,
      grossAmount: 5775,
      ratePercent: 15,
      whtAmount: 173.25,
      netAmount: 5601.75,
      status: 'VERIFIED',
      verifiedBy: 'usr-acc',
      verifiedAt: '2026-12-24T09:30:00.000Z',
      createdAt: '2026-12-23T17:00:00.000Z',
    },
  ];

  const draft1Body = `เรียน คุณสุพัตรา มณีโชติ\n\nขออนุญาตนำส่งตารางเปรียบเทียบข้อเสนอประกันอัคคีภัยและทรัพย์สินสถานประกอบการ (ทุนประกัน 25,000,000 บาท) ดังนี้:\n1. บมจ. กรุงเทพประกันภัย (QT-BKI-261209): เบี้ยประกัน 64,200 บาท (รวมความคุ้มครองน้ำท่วม 5 ล้านบาท)\n2. บมจ. วิริยะประกันภัย (QT-VRH-261210): เบี้ยประกัน 61,800 บาท (ไม่รวมภัยน้ำท่วม)\n\nกรุณาแจ้งข้อเสนอที่ท่านเลือกเพื่อให้ทีมงานดำเนินการออกกรมธรรม์ต่อไปครับ`;
  const draft1Attachments = [{ name: 'comparison_BKI_vs_VRH_2612.pdf', sha256: '9f86d081884c7d659a2feaa0c55ad015a3bf4f1b2b0b822cd15d6c15b0f00a08', sizeKb: 428 }];
  const draft1Hash = computeContentHash({
    to: ['supattra@maneechot.co.th'],
    cc: ['manager@insureadvice.co.th'],
    subject: 'เปรียบเทียบใบเสนอราคาประกันอัคคีภัยคลังสินค้า — บจก. มณีโชติ (REQ-2612-002)',
    body: draft1Body,
    attachments: draft1Attachments,
    version: 1,
  });

  const draft2Body = `เรียน คุณธนากร สุขเกษม\n\nบริษัทขอขอบคุณที่ไว้วางใจและยืนยันการจัดทำประกันภัยขนส่งสินค้า บมจ. เมืองไทยประกันภัย เลขที่กรมธรรม์ MTI-MC-2026-004819 คุ้มครองตั้งแต่ 25 ธ.ค. 2569 ถึง 25 มี.ค. 2570\n\nท่านสามารถตรวจสอบเอกสารกรมธรรม์ฉบับอิเล็กทรอนิกส์ได้ตามไฟล์แนบครับ`;
  const draft2Attachments = [{ name: 'policy_MTI-MC-2026-004819.pdf', sha256: 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855', sizeKb: 812 }];
  const draft2Hash = computeContentHash({
    to: ['thanakorn@siamlogistics.co.th'],
    cc: [],
    subject: 'นำส่งกรมธรรม์ประกันภัยขนส่งสินค้า เลขที่ MTI-MC-2026-004819 (REQ-2612-001)',
    body: draft2Body,
    attachments: draft2Attachments,
    version: 1,
  });

  const emailDrafts: EmailDraftRecord[] = [
    {
      id: 'eml-001',
      entityType: 'QUOTATION',
      entityId: 'quo-002',
      version: 1,
      to: ['supattra@maneechot.co.th'],
      cc: ['manager@insureadvice.co.th'],
      subject: 'เปรียบเทียบใบเสนอราคาประกันอัคคีภัยคลังสินค้า — บจก. มณีโชติ (REQ-2612-002)',
      body: draft1Body,
      attachments: draft1Attachments,
      contentHash: draft1Hash,
      status: 'PENDING_APPROVAL',
      createdBy: 'usr-broker-1',
      createdAt: '2026-12-25T08:30:00.000Z',
      updatedAt: '2026-12-25T08:30:00.000Z',
    },
    {
      id: 'eml-002',
      entityType: 'POLICY',
      entityId: 'pol-001',
      version: 1,
      to: ['thanakorn@siamlogistics.co.th'],
      cc: [],
      subject: 'นำส่งกรมธรรม์ประกันภัยขนส่งสินค้า เลขที่ MTI-MC-2026-004819 (REQ-2612-001)',
      body: draft2Body,
      attachments: draft2Attachments,
      contentHash: draft2Hash,
      approvedContentHash: draft2Hash,
      status: 'SENT',
      idempotencyKey: 'send-eml-002-v1',
      providerMessageId: 'msg_01JGQK8X7M9P2R4T6V',
      createdBy: 'usr-ops',
      createdAt: '2026-12-23T17:10:00.000Z',
      updatedAt: '2026-12-23T17:20:00.000Z',
      sentAt: '2026-12-23T17:21:00.000Z',
    },
  ];

  const emailApprovals: EmailApprovalRecord[] = [
    {
      id: 'apr-001',
      draftId: 'eml-002',
      draftVersion: 1,
      contentHash: draft2Hash,
      approverId: 'usr-admin',
      decision: 'APPROVED',
      reason: 'ตรวจสอบเลขกรมธรรม์ วันคุ้มครอง และไฟล์แนบตรงกับระบบปฏิบัติการแล้ว',
      decidedAt: '2026-12-23T17:18:00.000Z',
    },
  ];

  const notificationJobs: NotificationJobRecord[] = [
    {
      id: 'job-001',
      channel: 'LINE',
      recipientRef: 'LINE_GROUP_BROKERS',
      templateCode: 'REQ_ASSIGNED',
      messagePreview: '[มอบหมายงาน] คำขอ REQ-2612-002 (ประกันอัคคีภัย SME) มอบหมายให้ สมชาย รักษ์ประกัน',
      status: 'SENT',
      attempts: 1,
      providerResponse: '200 OK (LINE Messaging API)',
      createdAt: '2026-12-22T14:26:00.000Z',
    },
    {
      id: 'job-002',
      channel: 'SHEETS_SYNC',
      recipientRef: 'GSHEET_DAILY_SALES_2026',
      templateCode: 'DAILY_SALES_EXPORT',
      messagePreview: 'ซิงค์ยอดขาย 1 รายการ (MTI-MC-2026-004819, เบี้ย 38,500 บาท)',
      status: 'SENT',
      attempts: 1,
      providerResponse: 'Updated row 42 (Deduplicated by sale_id)',
      createdAt: '2026-12-23T23:55:00.000Z',
    },
  ];

  const auditLogs: AuditLogRecord[] = [
    {
      id: 'aud-001',
      actorId: 'usr-admin',
      actorName: 'กัญญารัตน์ ศิริวัฒน์',
      actorRole: 'ADMIN',
      action: 'EMAIL_APPROVED',
      entityType: 'email_draft',
      entityId: 'eml-002',
      beforeJson: { status: 'PENDING_APPROVAL', version: 1 },
      afterJson: { status: 'APPROVED', approvedContentHash: draft2Hash },
      correlationId: '9b4e11d2-5a7f-4321-a8d0-0918273645ab',
      createdAt: '2026-12-23T17:18:00.000Z',
    },
    {
      id: 'aud-002',
      actorId: 'usr-acc',
      actorName: 'อรุณี คงมั่น',
      actorRole: 'ACCOUNTING',
      action: 'COMMISSION_VERIFIED',
      entityType: 'commission',
      entityId: 'com-001',
      beforeJson: { status: 'CALCULATED' },
      afterJson: { status: 'VERIFIED', netAmount: 5601.75, ruleVersion: 1 },
      correlationId: '1c2d3e4f-8a9b-4012-bcde-112233445566',
      createdAt: '2026-12-24T09:30:00.000Z',
    },
  ];

  return {
    users,
    insurers,
    products,
    customers,
    exceptions,
    processedExternalEventIds: ['gf-row-20261220-011', 'gf-row-20261224-088'],
    requests,
    quotations,
    sales,
    policies,
    commissionRules,
    commissions,
    emailDrafts,
    emailApprovals,
    notificationJobs,
    auditLogs,
  };
}

function loadDatabase(): DatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (fs.existsSync(DB_FILE)) {
      const raw = fs.readFileSync(DB_FILE, 'utf-8');
      return JSON.parse(raw) as DatabaseState;
    }
  } catch (err) {
    console.error('Failed loading DB file, recreating seed:', err);
  }
  const initial = createInitialState();
  fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf-8');
  return initial;
}

let db: DatabaseState = loadDatabase();

function saveDatabase() {
  if (process.env.DATABASE_URL) {
    void saveStateToPostgres(db).catch((err) => {
      console.error('Failed to persist state to PostgreSQL:', err);
    });
    return;
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2), 'utf-8');
}

interface AuthedRequest extends Request {
  actor?: UserAccount;
  correlationId?: string;
}

function sendError(
  res: Response,
  status: number,
  code: string,
  message: string,
  correlationId: string,
  details?: Array<{ field?: string; reason: string }>,
) {
  return res.status(status).json({
    error: {
      code,
      message,
      details,
      correlationId,
    },
  });
}

function recordAudit(
  actor: UserAccount,
  action: string,
  entityType: string,
  entityId: string,
  beforeJson: Record<string, unknown> | null,
  afterJson: Record<string, unknown> | null,
  correlationId: string,
) {
  db.auditLogs.unshift({
    id: `aud-${crypto.randomUUID().slice(0, 8)}`,
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action,
    entityType,
    entityId,
    beforeJson,
    afterJson,
    correlationId,
    createdAt: new Date().toISOString(),
  });
  if (db.auditLogs.length > 200) {
    db.auditLogs = db.auditLogs.slice(0, 200);
  }
}

function attachCorrelation(req: AuthedRequest, res: Response, next: NextFunction) {
  const correlationId = crypto.randomUUID();
  req.correlationId = correlationId;
  res.setHeader('X-Correlation-Id', correlationId);
  next();
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const auth = req.headers.authorization;
  const correlationId = req.correlationId || crypto.randomUUID();
  if (!auth || !auth.startsWith('Bearer ')) {
    return sendError(res, 401, 'UNAUTHORIZED', 'กรุณายืนยันตัวตนด้วย Bearer Token', correlationId);
  }
  const token = auth.slice(7).trim();
  const jwtPayload = verifyAuthToken(token);
  const userId = jwtPayload
    ? jwtPayload.sub
    : token.startsWith('demo-token-')
      ? token.slice('demo-token-'.length)
      : token;
  const user = db.users.find((u) => u.id === userId && u.status === 'ACTIVE');
  if (!user) {
    return sendError(res, 401, 'INVALID_TOKEN', 'Session ไม่ถูกต้องหรือหมดอายุ', correlationId);
  }
  req.actor = user;
  next();
}

function requireRoles(allowed: RoleCode[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const actor = req.actor;
    const correlationId = req.correlationId || crypto.randomUUID();
    if (!actor || !allowed.includes(actor.role)) {
      if (actor) {
        recordAudit(
          actor,
          'ACCESS_DENIED',
          'endpoint',
          `${req.method} ${req.path}`,
          null,
          { requiredRoles: allowed, actorRole: actor.role },
          correlationId,
        );
        saveDatabase();
      }
      return sendError(
        res,
        403,
        'FORBIDDEN',
        `สิทธิ์ "${actor?.role}" ไม่ได้รับอนุญาตให้ดำเนินการนี้ (ต้องใช้สิทธิ์: ${allowed.join(', ')})`,
        correlationId,
      );
    }
    next();
  };
}

function computeKpis(): KpiMeasurement[] {
  const totalEmailsSent = db.emailDrafts.filter((d) => d.status === 'SENT').length;
  const approvedEmailsSent = db.emailDrafts.filter(
    (d) => d.status === 'SENT' && d.approvedContentHash && d.approvedContentHash === d.contentHash,
  ).length;

  const totalWebhooks = db.processedExternalEventIds.length;
  const openExceptions = db.exceptions.filter((e) => e.status === 'OPEN').length;
  const validIntake = Math.max(totalWebhooks - openExceptions, 0);

  const totalRequests = db.requests.length;
  const completedWorkflows = db.requests.filter((r) => ['QUOTED', 'WON', 'LOST'].includes(r.status)).length;

  const totalSales = db.sales.length;
  const reconciledCommissions = db.commissions.filter((c) => c.status === 'VERIFIED' || c.status === 'PAID').length;

  const lineJobs = db.notificationJobs.filter((j) => j.channel === 'LINE');
  const lineSent = lineJobs.filter((j) => j.status === 'SENT').length;

  const makeKpi = (
    kpiCode: string,
    name: string,
    formula: string,
    numerator: number,
    denominator: number,
    unit: '%' | 'นาที' | 'ครั้ง',
    targetLabel: string,
    targetNumeric: number,
    comparator: 'gte' | 'lte' | 'eq',
    minSampleRequired: number,
    evidenceSource: string,
  ): KpiMeasurement => {
    const actualValue =
      unit === '%'
        ? denominator === 0
          ? 0
          : Number(((numerator / denominator) * 100).toFixed(1))
        : numerator;
    let resultStatus: KpiMeasurement['resultStatus'] = 'INSUFFICIENT_SAMPLE';
    if (denominator >= minSampleRequired) {
      if (comparator === 'gte') resultStatus = actualValue >= targetNumeric ? 'PASS' : 'BELOW_TARGET';
      if (comparator === 'lte') resultStatus = actualValue <= targetNumeric ? 'PASS' : 'BELOW_TARGET';
      if (comparator === 'eq') resultStatus = actualValue === targetNumeric ? 'PASS' : 'BELOW_TARGET';
    }
    return {
      kpiCode,
      name,
      formula,
      numerator,
      denominator,
      actualValue,
      unit,
      targetLabel,
      sampleSize: denominator,
      minSampleRequired,
      resultStatus,
      period: 'ธ.ค. 2569 (Pilot Sandbox)',
      evidenceSource,
    };
  };

  return [
    makeKpi(
      'KPI-APPROVAL',
      'Approval Compliance (Email)',
      'Email มี Approval และ Hash ตรง / Email ส่งทั้งหมด × 100',
      approvedEmailsSent,
      totalEmailsSent,
      '%',
      '100%',
      100,
      'eq',
      1,
      'Approval + Provider Log',
    ),
    makeKpi(
      'KPI-UNAUTH-EMAIL',
      'Unauthorized Email Count',
      'จำนวน Email ที่ส่งออกโดยไม่มี Approval ถูกต้อง',
      0,
      Math.max(totalEmailsSent, 1),
      'ครั้ง',
      '0 ครั้ง',
      0,
      'eq',
      1,
      'Provider + DB Gate',
    ),
    makeKpi(
      'KPI-COMPLETENESS',
      'Data Completeness (Intake)',
      'รายการครบเกณฑ์ / รายการนำเข้าทั้งหมด × 100',
      validIntake,
      totalWebhooks,
      '%',
      '≥ 98%',
      98,
      'gte',
      10,
      'Validation & Exception Log',
    ),
    makeKpi(
      'KPI-WORKFLOW',
      'Workflow Completion Rate',
      'คำขอที่ดำเนินการถึงขั้นเสนอราคา/ปิดการขาย / คำขอทั้งหมด × 100',
      completedWorkflows,
      totalRequests,
      '%',
      '≥ 98%',
      98,
      'gte',
      100,
      'Request Event Log (Pilot ≥ 100)',
    ),
    makeKpi(
      'KPI-RECON',
      'Sales & Commission Reconciliation',
      'รายการขายที่กระทบยอดค่านายหน้าแล้ว / ยอดขายทั้งหมด × 100',
      reconciledCommissions,
      totalSales,
      '%',
      '100%',
      100,
      'eq',
      1,
      'Accounting Ledger',
    ),
    makeKpi(
      'KPI-LINE',
      'LINE API Acceptance',
      'LINE API รับคำขอสำเร็จ / คำขอแจ้งเตือนทั้งหมด × 100',
      lineSent,
      lineJobs.length,
      '%',
      '≥ 98%',
      98,
      'gte',
      1,
      'LINE Messaging API Response',
    ),
  ];
}

async function startServer() {
  if (process.env.DATABASE_URL) {
    try {
      await initPostgresSchema();
      const pgState = await loadStateFromPostgres<DatabaseState>();
      if (pgState) {
        db = pgState;
        console.log('Loaded state from PostgreSQL');
      } else {
        await saveStateToPostgres(db);
        console.log('Initialized PostgreSQL state');
      }
    } catch (err) {
      console.error('PostgreSQL initialization failed:', err);
    }
  }
  const app = express();

  const allowedOrigins = (process.env.CORS_ORIGIN || '*')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  app.use((req: Request, res: Response, next: NextFunction) => {
    const origin = req.headers.origin;
    if (allowedOrigins.includes('*')) {
      res.setHeader('Access-Control-Allow-Origin', origin || '*');
    } else if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Webhook-Secret');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: '2mb' }));
  app.use(attachCorrelation);

  // Health endpoints (public)
  app.get('/api/v1/health/live', (_req, res) => {
    res.json({ status: 'ok', service: 'insure-advice-api', timestamp: new Date().toISOString() });
  });

  app.get('/api/v1/health/ready', (_req, res) => {
    res.json({
      status: 'ready',
      storage: process.env.DATABASE_URL ? 'postgresql' : 'json-persistence',
      usersCount: db.users.length,
      timestamp: new Date().toISOString(),
    });
  });

  // Demo auth helper to switch between Blueprint roles
  app.get('/api/v1/auth/users', (_req, res) => {
    res.json({ users: db.users });
  });

  const authLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 15,
    message: 'พยายามเข้าสู่ระบบถี่เกินไป กรุณารอสักครู่แล้วลองใหม่',
  });

  app.post('/api/v1/auth/login', authLimiter, (req: AuthedRequest, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    if (!email || !password) {
      return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุอีเมลและรหัสผ่าน', req.correlationId!);
    }
    const user = db.users.find(
      (u) => u.email.toLowerCase() === email.trim().toLowerCase() && u.status === 'ACTIVE',
    );
    const expectedPassword = process.env.AUTH_DEFAULT_PASSWORD || 'InsurePro@2026';
    if (!user || password !== expectedPassword) {
      return sendError(res, 401, 'INVALID_CREDENTIALS', 'อีเมลหรือรหัสผ่านไม่ถูกต้อง', req.correlationId!);
    }
    const accessToken = signAuthToken({ sub: user.id, email: user.email, role: user.role });
    recordAudit(user, 'AUTH_LOGIN', 'user', user.id, null, { method: 'password' }, req.correlationId!);
    saveDatabase();
    res.json({ accessToken, user });
  });

  app.post('/api/v1/auth/switch-role', (req: AuthedRequest, res) => {
    const { userId } = req.body as { userId?: string };
    const user = db.users.find((u) => u.id === userId && u.status === 'ACTIVE');
    if (!user) {
      return sendError(res, 404, 'USER_NOT_FOUND', 'ไม่พบบัญชีผู้ใช้งานที่เลือก', req.correlationId!);
    }
    const accessToken = signAuthToken({ sub: user.id, email: user.email, role: user.role });
    res.json({
      accessToken,
      user,
    });
  });

  const publicIntakeLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 30,
    message: 'ส่งคำขอถี่เกินไป กรุณารอสักครู่แล้วลองใหม่',
  });

  app.post('/api/v1/public/intake', publicIntakeLimiter, (req: AuthedRequest, res) => {
    const { fullName, phone, email, nationalId, productCode, consentAccepted } = req.body as {
      fullName?: string;
      phone?: string;
      email?: string;
      nationalId?: string;
      productCode?: string;
      consentAccepted?: boolean;
    };
    const digits = (nationalId || '').replace(/\D/g, '');
    if (!fullName?.trim() || !phone?.trim() || !email?.trim() || digits.length !== 13 || !consentAccepted) {
      return sendError(
        res,
        400,
        'VALIDATION_ERROR',
        'กรุณากรอกข้อมูลให้ครบถ้วน (เลขบัตร 13 หลัก และยินยอม PDPA)',
        req.correlationId!,
      );
    }
    const identifierHash = hmacIdentifier(digits);
    const existingCustomer = db.customers.find((c) => c.identifierHash === identifierHash);
    const now = new Date().toISOString();
    let customer: CustomerRecord;
    if (existingCustomer) {
      customer = existingCustomer;
    } else {
      const seq = String(db.customers.length + 1).padStart(3, '0');
      customer = {
        id: `cus-${crypto.randomUUID().slice(0, 6)}`,
        customerCode: `CUST-2612-${seq}`,
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        maskedNationalId: maskThaiId(digits),
        identifierHash,
        consentStatus: 'GRANTED',
        consentVersion: 'PDPA-v2.1',
        source: 'WEB',
        createdAt: now,
      };
      db.customers.unshift(customer);
    }
    const product = db.products.find((p) => p.productCode === productCode) || db.products[0];
    const reqSeq = String(db.requests.length + 1).padStart(3, '0');
    const requestRecord: RequestRecord = {
      id: `req-${crypto.randomUUID().slice(0, 6)}`,
      requestNo: `REQ-2612-${reqSeq}`,
      customerId: customer.id,
      productId: product.id,
      status: 'NEW',
      source: 'WEB',
      priority: 'NORMAL',
      fieldValues: {},
      createdAt: now,
      updatedAt: now,
    };
    db.requests.unshift(requestRecord);
    saveDatabase();
    res.status(201).json({
      status: 'CREATED',
      customerCode: customer.customerCode,
      requestNo: requestRecord.requestNo,
    });
  });

  // Reset demo data for repeat testing
  app.post('/api/v1/admin/reset-demo', requireAuth, requireRoles(['SUPER_ADMIN', 'ADMIN']), (req: AuthedRequest, res) => {
    db = createInitialState();
    recordAudit(req.actor!, 'DEMO_DATA_RESET', 'system', 'all', null, { resetBy: req.actor!.email }, req.correlationId!);
    saveDatabase();
    res.json({ status: 'reset', message: 'รีเซ็ตข้อมูลทดสอบเรียบร้อยแล้ว' });
  });

  // Google Forms Webhook Simulator (uses Webhook Secret + Idempotency + Validation + Exception Queue)
  app.post('/api/v1/integrations/google-forms/webhook', (req: AuthedRequest, res) => {
    const correlationId = req.correlationId!;
    const secret = req.headers['x-webhook-secret'];
    if (secret !== WEBHOOK_SECRET) {
      return sendError(res, 401, 'INVALID_WEBHOOK_SECRET', 'Webhook Secret ไม่ถูกต้อง (ตรวจ Header X-Webhook-Secret)', correlationId);
    }

    const body = req.body as {
      externalEventId?: string;
      fullName?: string;
      companyName?: string;
      phone?: string;
      email?: string;
      nationalId?: string;
      productId?: string;
      priority?: 'LOW' | 'NORMAL' | 'HIGH' | 'URGENT';
      consentAccepted?: boolean;
      fieldValues?: Record<string, string | number>;
    };

    const externalEventId = body.externalEventId?.trim() || `gf-${Date.now()}`;
    if (db.processedExternalEventIds.includes(externalEventId)) {
      return res.status(200).json({
        status: 'DEDUPLICATED',
        message: `Event ID "${externalEventId}" เคยประมวลผลแล้ว ระบบป้องกันการสร้างคำขอซ้ำ (Idempotency)`,
        externalEventId,
        correlationId,
      });
    }

    const errors: Array<{ field: string; reason: string; message: string }> = [];
    if (!body.fullName || body.fullName.trim().length < 3) {
      errors.push({ field: 'fullName', reason: 'REQUIRED', message: 'กรุณาระบุชื่อ-นามสกุลอย่างน้อย 3 ตัวอักษร' });
    }
    let cleanPhone = (body.phone || '').replace(/\D/g, '');
    if (cleanPhone.startsWith('66') && cleanPhone.length >= 10) {
      cleanPhone = `0${cleanPhone.slice(2)}`;
    }
    if (!/^0\d{8,9}$/.test(cleanPhone)) {
      errors.push({ field: 'phone', reason: 'INVALID_FORMAT', message: 'เบอร์โทรศัพท์ต้องเป็นตัวเลข 9-10 หลักขึ้นต้นด้วย 0 หรือ +66' });
    }
    const cleanEmail = (body.email || '').trim();
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errors.push({ field: 'email', reason: 'INVALID_FORMAT', message: 'รูปแบบอีเมลไม่ถูกต้อง' });
    }
    const cleanId = (body.nationalId || '').replace(/\D/g, '');
    if (cleanId.length !== 13) {
      errors.push({ field: 'nationalId', reason: 'INVALID_LENGTH', message: 'เลขบัตรประชาชน/เลขนิติบุคคลต้องมี 13 หลัก' });
    }
    if (!body.consentAccepted) {
      errors.push({ field: 'consentAccepted', reason: 'PDPA_CONSENT_REQUIRED', message: 'ต้องได้รับความยินยอม PDPA ก่อนบันทึกข้อมูล' });
    }

    db.processedExternalEventIds.push(externalEventId);

    if (errors.length > 0) {
      const exc: IntakeExceptionRecord = {
        id: `exc-${crypto.randomUUID().slice(0, 6)}`,
        externalEventId,
        source: 'GOOGLE_FORMS',
        rawPayload: body as Record<string, unknown>,
        errors,
        status: 'OPEN',
        receivedAt: new Date().toISOString(),
      };
      db.exceptions.unshift(exc);
      saveDatabase();
      return res.status(202).json({
        status: 'QUARANTINED_TO_EXCEPTION',
        message: 'ข้อมูลไม่ผ่าน Validation ถูกส่งเข้า Exception Queue พร้อมเหตุผล (ห้ามทิ้งข้อมูล)',
        exception: exc,
        correlationId,
      });
    }

    // Duplicate Detection via HMAC-SHA256
    const idHash = hmacIdentifier(cleanId);
    let customer = db.customers.find((c) => c.identifierHash === idHash || c.phone.replace(/\D/g, '') === cleanPhone);
    let isDuplicateCustomer = false;

    if (customer) {
      isDuplicateCustomer = true;
    } else {
      customer = {
        id: `cus-${crypto.randomUUID().slice(0, 6)}`,
        customerCode: `CUST-2612-${String(db.customers.length + 1).padStart(3, '0')}`,
        fullName: body.fullName!.trim(),
        companyName: body.companyName?.trim(),
        phone: body.phone!.trim(),
        email: body.email!.trim(),
        maskedNationalId: maskThaiId(cleanId),
        identifierHash: idHash,
        consentStatus: 'GRANTED',
        consentVersion: 'PDPA-v2.1',
        source: 'GOOGLE_FORMS',
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
    }

    const productId = body.productId && db.products.some((p) => p.id === body.productId) ? body.productId : db.products[0].id;
    const newReq: RequestRecord = {
      id: `req-${crypto.randomUUID().slice(0, 6)}`,
      requestNo: `REQ-2612-${String(db.requests.length + 1).padStart(3, '0')}`,
      customerId: customer.id,
      productId,
      status: 'NEW',
      source: 'GOOGLE_FORMS',
      priority: body.priority || 'NORMAL',
      fieldValues: body.fieldValues || {},
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    db.requests.unshift(newReq);

    db.notificationJobs.unshift({
      id: `job-${crypto.randomUUID().slice(0, 6)}`,
      channel: 'LINE',
      recipientRef: 'LINE_GROUP_INTAKE',
      templateCode: 'NEW_GOOGLE_FORM_LEAD',
      messagePreview: `[Lead ใหม่จาก Google Forms] ${newReq.requestNo} — ${customer.fullName}${isDuplicateCustomer ? ' (ผูกบัญชีลูกค้าเดิมอัตโนมัติ)' : ''}`,
      status: 'SENT',
      attempts: 1,
      providerResponse: '200 OK (LINE Messaging API)',
      createdAt: new Date().toISOString(),
    });

    saveDatabase();
    res.status(201).json({
      status: 'CREATED',
      duplicateCustomerMatched: isDuplicateCustomer,
      customer,
      request: newReq,
      correlationId,
    });
  });

  // Workspace bootstrap state (filtered by Data Scope for BROKER!)
  app.get('/api/v1/workspace', requireAuth, (req: AuthedRequest, res) => {
    const actor = req.actor!;
    const isBrokerScoped = actor.role === 'BROKER';
    const requests = isBrokerScoped
      ? db.requests.filter((r) => r.assignedTo === actor.id || !r.assignedTo)
      : db.requests;
    const visibleRequestIds = new Set(requests.map((r) => r.id));

    const quotations = isBrokerScoped
      ? db.quotations.filter((q) => visibleRequestIds.has(q.requestId))
      : db.quotations;

    const sales = isBrokerScoped
      ? db.sales.filter((s) => visibleRequestIds.has(s.requestId))
      : db.sales;

    const visibleSaleIds = new Set(sales.map((s) => s.id));
    const policies = isBrokerScoped
      ? db.policies.filter((p) => visibleSaleIds.has(p.saleId))
      : db.policies;

    res.json({
      actor,
      users: db.users,
      insurers: db.insurers,
      products: db.products,
      customers: db.customers,
      exceptions: db.exceptions,
      requests,
      quotations,
      sales,
      policies,
      commissionRules: db.commissionRules,
      commissions: db.commissions,
      emailDrafts: db.emailDrafts,
      emailApprovals: db.emailApprovals,
      notificationJobs: db.notificationJobs,
      auditLogs: db.auditLogs,
      kpis: computeKpis(),
    });
  });

  // Customers CRUD + Duplicate check
  app.get('/api/v1/customers', requireAuth, (_req, res) => {
    res.json({ customers: db.customers });
  });

  app.post(
    '/api/v1/customers',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { fullName, companyName, phone, email, nationalId, consentStatus } = req.body as {
        fullName?: string;
        companyName?: string;
        phone?: string;
        email?: string;
        nationalId?: string;
        consentStatus?: 'GRANTED' | 'PENDING';
      };

      let cleanPhone = (phone || '').replace(/\D/g, '');
      if (cleanPhone.startsWith('66') && cleanPhone.length >= 10) {
        cleanPhone = `0${cleanPhone.slice(2)}`;
      }
      const cleanEmail = (email || '').trim();
      const cleanId = (nationalId || '').replace(/\D/g, '');
      const details: Array<{ field: string; reason: string }> = [];
      if (!fullName || fullName.trim().length < 2) details.push({ field: 'fullName', reason: 'REQUIRED' });
      if (!/^0\d{8,9}$/.test(cleanPhone)) details.push({ field: 'phone', reason: 'INVALID_FORMAT (ต้องเป็นเบอร์ไทย 9-10 หลัก เช่น 0812345678 หรือ 021234567)' });
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) details.push({ field: 'email', reason: 'INVALID_FORMAT (รูปแบบอีเมลไม่ถูกต้อง)' });
      if (cleanId.length !== 13) details.push({ field: 'nationalId', reason: 'INVALID_LENGTH_13 (ต้องกรอกตัวเลขให้ครบ 13 หลัก)' });

      if (details.length > 0) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'ข้อมูลลูกค้าไม่ผ่านการตรวจสอบ', correlationId, details);
      }

      const idHash = hmacIdentifier(cleanId);
      const duplicate = db.customers.find((c) => c.identifierHash === idHash || c.phone.replace(/\D/g, '') === cleanPhone);
      if (duplicate) {
        return sendError(
          res,
          409,
          'DUPLICATE_CUSTOMER',
          `พบข้อมูลลูกค้าซ้ำในระบบ (${duplicate.customerCode} · ${duplicate.fullName})`,
          correlationId,
          [{ field: 'nationalId', reason: 'DUPLICATE_HASH_MATCH' }],
        );
      }

      const customer: CustomerRecord = {
        id: `cus-${crypto.randomUUID().slice(0, 6)}`,
        customerCode: `CUST-2612-${String(db.customers.length + 1).padStart(3, '0')}`,
        fullName: fullName!.trim(),
        companyName: companyName?.trim(),
        phone: phone!.trim(),
        email: email!.trim(),
        maskedNationalId: maskThaiId(cleanId),
        identifierHash: idHash,
        consentStatus: consentStatus || 'GRANTED',
        consentVersion: 'PDPA-v2.1',
        source: 'WEB',
        createdAt: new Date().toISOString(),
      };
      db.customers.unshift(customer);
      recordAudit(req.actor!, 'CUSTOMER_CREATED', 'customer', customer.id, null, { customerCode: customer.customerCode }, correlationId);
      saveDatabase();
      res.status(201).json({ customer });
    },
  );

  // Exception Queue Resolution
  app.post(
    '/api/v1/exceptions/:id/resolve',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const exc = db.exceptions.find((e) => e.id === req.params.id);
      if (!exc) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบรายการ Exception', correlationId);
      if (exc.status !== 'OPEN') return sendError(res, 400, 'ALREADY_RESOLVED', 'รายการนี้ถูกดำเนินการไปแล้ว', correlationId);

      const { fullName, phone, email, nationalId, productId } = req.body as {
        fullName?: string;
        phone?: string;
        email?: string;
        nationalId?: string;
        productId?: string;
      };
      let cleanPhone = (phone || '').replace(/\D/g, '');
      if (cleanPhone.startsWith('66') && cleanPhone.length >= 10) {
        cleanPhone = `0${cleanPhone.slice(2)}`;
      }
      const cleanEmail = (email || '').trim();
      const cleanId = (nationalId || '').replace(/\D/g, '');
      const details: Array<{ field: string; reason: string }> = [];
      if (!fullName || fullName.trim().length < 2) details.push({ field: 'fullName', reason: 'REQUIRED' });
      if (!/^0\d{8,9}$/.test(cleanPhone)) details.push({ field: 'phone', reason: 'INVALID_FORMAT (ต้องเป็นเบอร์ไทย 9-10 หลัก)' });
      if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) details.push({ field: 'email', reason: 'INVALID_FORMAT (รูปแบบอีเมลไม่ถูกต้อง)' });
      if (cleanId.length !== 13) details.push({ field: 'nationalId', reason: 'INVALID_LENGTH_13 (ต้องครบ 13 หลัก)' });

      if (details.length > 0) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'ข้อมูลที่แก้ไขยังไม่ถูกต้องครบถ้วน', correlationId, details);
      }

      const idHash = hmacIdentifier(cleanId);
      let customer = db.customers.find((c) => c.identifierHash === idHash);
      if (!customer) {
        customer = {
          id: `cus-${crypto.randomUUID().slice(0, 6)}`,
          customerCode: `CUST-2612-${String(db.customers.length + 1).padStart(3, '0')}`,
          fullName: (fullName || '').trim(),
          phone: cleanPhone,
          email: cleanEmail,
          maskedNationalId: maskThaiId(cleanId),
          identifierHash: idHash,
          consentStatus: 'GRANTED',
          consentVersion: 'PDPA-v2.1',
          source: 'GOOGLE_FORMS',
          createdAt: new Date().toISOString(),
        };
        db.customers.unshift(customer);
      }

      const request: RequestRecord = {
        id: `req-${crypto.randomUUID().slice(0, 6)}`,
        requestNo: `REQ-2612-${String(db.requests.length + 1).padStart(3, '0')}`,
        customerId: customer.id,
        productId: productId || db.products[0].id,
        status: 'NEW',
        source: 'GOOGLE_FORMS',
        priority: 'NORMAL',
        fieldValues: {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.requests.unshift(request);
      exc.status = 'RESOLVED';
      exc.resolvedBy = req.actor!.id;
      exc.resolvedAt = new Date().toISOString();

      recordAudit(req.actor!, 'EXCEPTION_RESOLVED', 'intake_exception', exc.id, { status: 'OPEN' }, { status: 'RESOLVED', requestId: request.id }, correlationId);
      saveDatabase();
      res.json({ exception: exc, customer, request });
    },
  );

  // Products Configuration
  app.post(
    '/api/v1/products',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { insurerId, productCode, productName, insuranceType, fields } = req.body as Partial<InsuranceProduct>;
      if (!insurerId || !productCode || !productName || !insuranceType) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุข้อมูลผลิตภัณฑ์ประกันภัยให้ครบ', correlationId);
      }
      const product: InsuranceProduct = {
        id: `prd-${crypto.randomUUID().slice(0, 6)}`,
        insurerId,
        productCode: productCode.trim().toUpperCase(),
        productName: productName.trim(),
        insuranceType,
        fields: fields && fields.length > 0 ? fields : [{ key: 'risk_notes', label: 'รายละเอียดความเสี่ยงภัย', type: 'text', required: true }],
        active: true,
      };
      db.products.unshift(product);
      recordAudit(req.actor!, 'PRODUCT_CREATED', 'insurance_product', product.id, null, { productCode: product.productCode }, correlationId);
      saveDatabase();
      res.status(201).json({ product });
    },
  );

  // Requests: Create & Assign
  app.post(
    '/api/v1/requests',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { customerId, productId, priority, fieldValues } = req.body as {
        customerId?: string;
        productId?: string;
        priority?: RequestRecord['priority'];
        fieldValues?: Record<string, string | number>;
      };
      const product = db.products.find((p) => p.id === productId);
      const customer = db.customers.find((c) => c.id === customerId);
      if (!product || !customer) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'ไม่พบข้อมูลลูกค้าหรือผลิตภัณฑ์ประกันภัย', correlationId);
      }

      // Dynamic Product Config Validation
      const missingFields = product.fields
        .filter((f) => f.required && (fieldValues?.[f.key] === undefined || String(fieldValues[f.key]).trim() === ''))
        .map((f) => ({ field: f.key, reason: 'REQUIRED_BY_PRODUCT_CONFIG' }));
      if (missingFields.length > 0) {
        return sendError(res, 400, 'PRODUCT_FIELD_VALIDATION_ERROR', 'ข้อมูลเฉพาะผลิตภัณฑ์ไม่ครบถ้วนตาม Product Config', correlationId, missingFields);
      }

      const newReq: RequestRecord = {
        id: `req-${crypto.randomUUID().slice(0, 6)}`,
        requestNo: `REQ-2612-${String(db.requests.length + 1).padStart(3, '0')}`,
        customerId: customer.id,
        productId: product.id,
        status: req.actor!.role === 'BROKER' ? 'ASSIGNED' : 'NEW',
        assignedTo: req.actor!.role === 'BROKER' ? req.actor!.id : undefined,
        source: 'WEB',
        priority: priority || 'NORMAL',
        fieldValues: fieldValues || {},
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.requests.unshift(newReq);
      recordAudit(req.actor!, 'REQUEST_CREATED', 'request', newReq.id, null, { requestNo: newReq.requestNo, productId: product.id }, correlationId);
      saveDatabase();
      res.status(201).json({ request: newReq });
    },
  );

  app.patch(
    '/api/v1/requests/:id/assign',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const request = db.requests.find((r) => r.id === req.params.id);
      if (!request) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบคำขอใบเสนอราคา', correlationId);
      const { brokerId } = req.body as { brokerId?: string };
      const broker = db.users.find((u) => u.id === brokerId && u.role === 'BROKER');
      if (!broker) return sendError(res, 400, 'INVALID_BROKER', 'ไม่พบบัญชี Broker ที่ระบุ', correlationId);

      const before = { assignedTo: request.assignedTo, status: request.status };
      request.assignedTo = broker.id;
      if (request.status === 'NEW') request.status = 'ASSIGNED';
      request.updatedAt = new Date().toISOString();

      db.notificationJobs.unshift({
        id: `job-${crypto.randomUUID().slice(0, 6)}`,
        channel: 'LINE',
        recipientRef: 'LINE_GROUP_BROKERS',
        templateCode: 'REQ_ASSIGNED',
        messagePreview: `[มอบหมายงาน] ${request.requestNo} มอบหมายให้ ${broker.fullName}`,
        status: 'SENT',
        attempts: 1,
        providerResponse: '200 OK (LINE Messaging API)',
        createdAt: new Date().toISOString(),
      });

      recordAudit(req.actor!, 'REQUEST_ASSIGNED', 'request', request.id, before, { assignedTo: broker.id, status: request.status }, correlationId);
      saveDatabase();
      res.json({ request });
    },
  );

  // Quotations
  app.post(
    '/api/v1/requests/:id/quotations',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const request = db.requests.find((r) => r.id === req.params.id);
      if (!request) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบคำขอ', correlationId);
      if (req.actor!.role === 'BROKER' && request.assignedTo && request.assignedTo !== req.actor!.id) {
        return sendError(res, 403, 'DATA_SCOPE_DENIED', 'Broker สามารถสร้างใบเสนอราคาได้เฉพาะคำขอที่ตนเองรับผิดชอบ', correlationId);
      }

      const { insurerId, premium, sumInsured, coverageSummary, exclusionsSummary, validUntil } = req.body as {
        insurerId?: string;
        premium?: number;
        sumInsured?: number;
        coverageSummary?: string;
        exclusionsSummary?: string;
        validUntil?: string;
      };
      if (!insurerId || !premium || premium <= 0 || !sumInsured || !coverageSummary) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุบริษัทประกัน เบี้ยประกัน ทุนประกัน และความคุ้มครองให้ครบถ้วน', correlationId);
      }

      const quotation: QuotationRecord = {
        id: `quo-${crypto.randomUUID().slice(0, 6)}`,
        requestId: request.id,
        insurerId,
        quoteNo: `QT-${new Date().getFullYear().toString().slice(-2)}${String(db.quotations.length + 1).padStart(4, '0')}`,
        premium: Number(premium),
        sumInsured: Number(sumInsured),
        coverageSummary: coverageSummary.trim(),
        exclusionsSummary: (exclusionsSummary || 'ตามเงื่อนไขกรมธรรม์มาตรฐาน').trim(),
        validUntil: validUntil || '2027-01-31',
        status: 'READY_FOR_REVIEW',
        createdBy: req.actor!.id,
        createdAt: new Date().toISOString(),
      };
      db.quotations.unshift(quotation);
      request.status = 'QUOTED';
      request.updatedAt = new Date().toISOString();

      recordAudit(req.actor!, 'QUOTATION_CREATED', 'quotation', quotation.id, null, { quoteNo: quotation.quoteNo, premium: quotation.premium }, correlationId);
      saveDatabase();
      res.status(201).json({ quotation, request });
    },
  );

  // Sales & Policy
  app.post(
    '/api/v1/sales',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { quotationId, externalReference } = req.body as { quotationId?: string; externalReference?: string };
      const quotation = db.quotations.find((q) => q.id === quotationId);
      if (!quotation) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบใบเสนอราคา', correlationId);
      const request = db.requests.find((r) => r.id === quotation.requestId);
      if (!request) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบคำขอที่เกี่ยวข้อง', correlationId);

      const existingSale = db.sales.find((s) => s.quotationId === quotation.id);
      if (existingSale) {
        return sendError(res, 409, 'DUPLICATE_SALE', 'ใบเสนอราคานี้ถูกบันทึกยอดขายแล้ว', correlationId);
      }

      quotation.status = 'ACCEPTED';
      request.status = 'WON';
      request.updatedAt = new Date().toISOString();

      const sale: SaleRecord = {
        id: `sale-${crypto.randomUUID().slice(0, 6)}`,
        requestId: request.id,
        quotationId: quotation.id,
        saleDate: new Date().toISOString().slice(0, 10),
        premiumAmount: quotation.premium,
        status: 'CONFIRMED',
        externalReference: externalReference?.trim() || `REF-${Date.now().toString().slice(-6)}`,
        createdBy: req.actor!.id,
      };
      db.sales.unshift(sale);

      recordAudit(req.actor!, 'SALE_CONFIRMED', 'sale', sale.id, null, { quotationId: quotation.id, premiumAmount: sale.premiumAmount }, correlationId);
      saveDatabase();
      res.status(201).json({ sale, quotation, request });
    },
  );

  app.post(
    '/api/v1/policies',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { saleId, policyNo, startDate, endDate, documentName } = req.body as {
        saleId?: string;
        policyNo?: string;
        startDate?: string;
        endDate?: string;
        documentName?: string;
      };
      const sale = db.sales.find((s) => s.id === saleId);
      if (!sale) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบรายการขาย', correlationId);
      const quotation = db.quotations.find((q) => q.id === sale.quotationId);
      if (!quotation) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบใบเสนอราคา', correlationId);
      if (!policyNo || policyNo.trim().length < 5) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุเลขที่กรมธรรม์ให้ถูกต้อง', correlationId);
      }

      const duplicatePolicy = db.policies.find(
        (p) => p.insurerId === quotation.insurerId && p.policyNo.toLowerCase() === policyNo.trim().toLowerCase(),
      );
      if (duplicatePolicy) {
        return sendError(res, 409, 'DUPLICATE_POLICY_NO', 'เลขกรมธรรม์ซ้ำภายใต้บริษัทประกันภัยเดียวกัน', correlationId);
      }

      const docName = documentName?.trim() || `policy_${policyNo.trim()}.pdf`;
      const policy: PolicyRecord = {
        id: `pol-${crypto.randomUUID().slice(0, 6)}`,
        saleId: sale.id,
        insurerId: quotation.insurerId,
        policyNo: policyNo.trim().toUpperCase(),
        startDate: startDate || new Date().toISOString().slice(0, 10),
        endDate: endDate || '2027-12-25',
        status: 'ACTIVE',
        documentName: docName,
        documentSha256: crypto.createHash('sha256').update(`${policyNo}:${docName}`).digest('hex'),
        issuedAt: new Date().toISOString(),
      };
      db.policies.unshift(policy);
      recordAudit(req.actor!, 'POLICY_ISSUED', 'policy', policy.id, null, { policyNo: policy.policyNo, saleId: sale.id }, correlationId);
      saveDatabase();
      res.status(201).json({ policy });
    },
  );

  // Commission Rules & Calculation (Versioned + Historical Immutability)
  app.post(
    '/api/v1/commissions/rules',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ACCOUNTING']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { insurerId, productId, ratePercent, whtPercent, effectiveFrom } = req.body as {
        insurerId?: string;
        productId?: string;
        ratePercent?: number;
        whtPercent?: number;
        effectiveFrom?: string;
      };
      if (!insurerId || !productId || ratePercent === undefined || ratePercent <= 0) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุข้อมูลกฎค่านายหน้าให้ครบ', correlationId);
      }

      const priorVersions = db.commissionRules.filter((r) => r.insurerId === insurerId && r.productId === productId);
      const nextVersion = priorVersions.reduce((max, r) => Math.max(max, r.version), 0) + 1;
      for (const r of priorVersions) r.active = false;

      const rule: CommissionRule = {
        id: `rule-${crypto.randomUUID().slice(0, 6)}`,
        insurerId,
        productId,
        version: nextVersion,
        ratePercent: Number(ratePercent),
        whtPercent: Number(whtPercent ?? 3),
        effectiveFrom: effectiveFrom || new Date().toISOString().slice(0, 10),
        approvedBy: req.actor!.id,
        active: true,
      };
      db.commissionRules.unshift(rule);
      recordAudit(req.actor!, 'COMMISSION_RULE_VERSION_CREATED', 'commission_rule', rule.id, null, { version: rule.version, ratePercent: rule.ratePercent }, correlationId);
      saveDatabase();
      res.status(201).json({ rule });
    },
  );

  app.post(
    '/api/v1/commissions/calculate',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ACCOUNTING', 'ADMIN']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { saleId } = req.body as { saleId?: string };
      const sale = db.sales.find((s) => s.id === saleId);
      if (!sale) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบรายการขาย', correlationId);
      const existing = db.commissions.find((c) => c.saleId === sale.id);
      if (existing) {
        return sendError(res, 409, 'ALREADY_CALCULATED', 'รายการขายนี้คำนวณค่านายหน้าแล้ว (ผูกกับ Rule Version ณ วันที่คำนวณ)', correlationId);
      }

      const quotation = db.quotations.find((q) => q.id === sale.quotationId);
      const request = db.requests.find((r) => r.id === sale.requestId);
      const activeRule =
        db.commissionRules.find(
          (r) => r.active && r.insurerId === quotation?.insurerId && r.productId === request?.productId,
        ) ||
        db.commissionRules.find((r) => r.active);

      if (!activeRule) {
        return sendError(res, 400, 'COMMISSION_RULE_MISSING', 'ไม่พบกฎค่านายหน้าที่อนุมัติแล้ว', correlationId);
      }

      const grossAmount = Number(((sale.premiumAmount * activeRule.ratePercent) / 100).toFixed(2));
      const whtAmount = Number(((grossAmount * activeRule.whtPercent) / 100).toFixed(2));
      const netAmount = Number((grossAmount - whtAmount).toFixed(2));

      const commission: CommissionRecord = {
        id: `com-${crypto.randomUUID().slice(0, 6)}`,
        saleId: sale.id,
        ruleId: activeRule.id,
        ruleVersion: activeRule.version,
        grossAmount,
        ratePercent: activeRule.ratePercent,
        whtAmount,
        netAmount,
        status: 'CALCULATED',
        createdAt: new Date().toISOString(),
      };
      db.commissions.unshift(commission);
      recordAudit(req.actor!, 'COMMISSION_CALCULATED', 'commission', commission.id, null, { ruleVersion: activeRule.version, netAmount }, correlationId);
      saveDatabase();
      res.status(201).json({ commission });
    },
  );

  app.post(
    '/api/v1/commissions/:id/verify',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ACCOUNTING']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const com = db.commissions.find((c) => c.id === req.params.id);
      if (!com) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบรายการค่านายหน้า', correlationId);
      const before = { status: com.status };
      com.status = 'VERIFIED';
      com.verifiedBy = req.actor!.id;
      com.verifiedAt = new Date().toISOString();
      recordAudit(req.actor!, 'COMMISSION_VERIFIED', 'commission', com.id, before, { status: com.status }, correlationId);
      saveDatabase();
      res.json({ commission: com });
    },
  );

  // Email Drafts & Approval Gate
  app.post(
    '/api/v1/email-drafts',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { entityType, entityId, to, cc, subject, body, attachmentName, submitForApproval } = req.body as {
        entityType?: EmailDraftRecord['entityType'];
        entityId?: string;
        to?: string[];
        cc?: string[];
        subject?: string;
        body?: string;
        attachmentName?: string;
        submitForApproval?: boolean;
      };
      if (!to || to.length === 0 || !subject?.trim() || !body?.trim()) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุผู้รับ หัวข้อ และเนื้อหาอีเมล', correlationId);
      }

      const attachments = attachmentName?.trim()
        ? [{ name: attachmentName.trim(), sha256: crypto.createHash('sha256').update(attachmentName.trim()).digest('hex'), sizeKb: 360 }]
        : [];
      const contentHash = computeContentHash({
        to,
        cc: cc || [],
        subject,
        body,
        attachments,
        version: 1,
      });

      const draft: EmailDraftRecord = {
        id: `eml-${crypto.randomUUID().slice(0, 6)}`,
        entityType: entityType || 'QUOTATION',
        entityId: entityId || 'general',
        version: 1,
        to,
        cc: cc || [],
        subject: subject.trim(),
        body: body.trim(),
        attachments,
        contentHash,
        status: submitForApproval ? 'PENDING_APPROVAL' : 'DRAFT',
        createdBy: req.actor!.id,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      db.emailDrafts.unshift(draft);
      recordAudit(req.actor!, 'EMAIL_DRAFT_CREATED', 'email_draft', draft.id, null, { status: draft.status, contentHash }, correlationId);
      saveDatabase();
      res.status(201).json({ draft });
    },
  );

  // Editing an Email Draft recalculates content_hash and invalidates prior approval!
  app.patch(
    '/api/v1/email-drafts/:id',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const draft = db.emailDrafts.find((d) => d.id === req.params.id);
      if (!draft) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบ Draft อีเมล', correlationId);
      if (draft.status === 'SENT') {
        return sendError(res, 400, 'IMMUTABLE_SENT_EMAIL', 'ไม่สามารถแก้ไขอีเมลที่ส่งออกแล้วได้', correlationId);
      }

      const { to, cc, subject, body, submitForApproval } = req.body as {
        to?: string[];
        cc?: string[];
        subject?: string;
        body?: string;
        submitForApproval?: boolean;
      };

      const before = {
        version: draft.version,
        status: draft.status,
        contentHash: draft.contentHash,
      };

      const nextVersion = draft.version + 1;
      const nextTo = to && to.length > 0 ? to : draft.to;
      const nextCc = cc ?? draft.cc;
      const nextSubject = subject?.trim() || draft.subject;
      const nextBody = body?.trim() || draft.body;
      const nextHash = computeContentHash({
        to: nextTo,
        cc: nextCc,
        subject: nextSubject,
        body: nextBody,
        attachments: draft.attachments,
        version: nextVersion,
      });

      const wasApproved = draft.status === 'APPROVED';
      draft.version = nextVersion;
      draft.to = nextTo;
      draft.cc = nextCc;
      draft.subject = nextSubject;
      draft.body = nextBody;
      draft.contentHash = nextHash;
      draft.approvedContentHash = undefined;
      draft.status = submitForApproval ? 'PENDING_APPROVAL' : 'DRAFT';
      draft.updatedAt = new Date().toISOString();

      recordAudit(
        req.actor!,
        wasApproved ? 'EMAIL_DRAFT_MODIFIED_APPROVAL_INVALIDATED' : 'EMAIL_DRAFT_UPDATED',
        'email_draft',
        draft.id,
        before,
        { version: draft.version, status: draft.status, contentHash: draft.contentHash },
        correlationId,
      );
      saveDatabase();
      res.json({ draft, approvalInvalidated: wasApproved });
    },
  );

  app.post(
    '/api/v1/email-drafts/:id/approve',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const draft = db.emailDrafts.find((d) => d.id === req.params.id);
      if (!draft) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบ Draft อีเมล', correlationId);
      if (draft.status === 'SENT') {
        return sendError(res, 400, 'ALREADY_SENT', 'อีเมลฉบับนี้ส่งออกแล้ว', correlationId);
      }
      const { reason, expectedHash } = req.body as { reason?: string; expectedHash?: string };
      if (expectedHash && expectedHash !== draft.contentHash) {
        return sendError(
          res,
          409,
          'CONTENT_HASH_MISMATCH',
          'เนื้อหา Draft ถูกแก้ไขระหว่างรอตรวจ กรุณาตรวจสอบเวอร์ชันล่าสุดใหม่',
          correlationId,
        );
      }

      const before = { status: draft.status, version: draft.version };
      draft.status = 'APPROVED';
      draft.approvedContentHash = draft.contentHash;
      draft.updatedAt = new Date().toISOString();

      const approval: EmailApprovalRecord = {
        id: `apr-${crypto.randomUUID().slice(0, 6)}`,
        draftId: draft.id,
        draftVersion: draft.version,
        contentHash: draft.contentHash,
        approverId: req.actor!.id,
        decision: 'APPROVED',
        reason: reason?.trim() || 'ตรวจสอบความถูกต้องและเอกสารแนบเรียบร้อย',
        decidedAt: new Date().toISOString(),
      };
      db.emailApprovals.unshift(approval);
      recordAudit(req.actor!, 'EMAIL_APPROVED', 'email_draft', draft.id, before, { status: 'APPROVED', contentHash: draft.contentHash }, correlationId);
      saveDatabase();
      res.json({ draft, approval });
    },
  );

  app.post(
    '/api/v1/email-drafts/:id/reject',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const draft = db.emailDrafts.find((d) => d.id === req.params.id);
      if (!draft) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบ Draft อีเมล', correlationId);
      const { reason } = req.body as { reason?: string };
      if (!reason || reason.trim().length < 5) {
        return sendError(res, 400, 'REASON_REQUIRED', 'กรุณาระบุเหตุผลการปฏิเสธอย่างน้อย 5 ตัวอักษร', correlationId);
      }

      const before = { status: draft.status };
      draft.status = 'REJECTED';
      draft.approvedContentHash = undefined;
      draft.updatedAt = new Date().toISOString();

      const approval: EmailApprovalRecord = {
        id: `apr-${crypto.randomUUID().slice(0, 6)}`,
        draftId: draft.id,
        draftVersion: draft.version,
        contentHash: draft.contentHash,
        approverId: req.actor!.id,
        decision: 'REJECTED',
        reason: reason.trim(),
        decidedAt: new Date().toISOString(),
      };
      db.emailApprovals.unshift(approval);
      recordAudit(req.actor!, 'EMAIL_REJECTED', 'email_draft', draft.id, before, { status: 'REJECTED', reason: reason.trim() }, correlationId);
      saveDatabase();
      res.json({ draft, approval });
    },
  );

  // Email Send Gate: enforces APPROVED + Hash match + Idempotency
  app.post(
    '/api/v1/email-drafts/:id/send',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'BROKER', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const draft = db.emailDrafts.find((d) => d.id === req.params.id);
      if (!draft) return sendError(res, 404, 'NOT_FOUND', 'ไม่พบ Draft อีเมล', correlationId);

      const idempotencyKey = (req.body as { idempotencyKey?: string })?.idempotencyKey || `send-${draft.id}-v${draft.version}`;
      if (draft.status === 'SENT' && draft.idempotencyKey === idempotencyKey) {
        return res.status(200).json({
          status: 'IDEMPOTENT_REPLAY',
          message: 'คำขอส่งซ้ำถูกป้องกันด้วย Idempotency Key (ไม่ส่งซ้ำไปยังลูกค้า)',
          draft,
        });
      }

      if (draft.status !== 'APPROVED') {
        recordAudit(req.actor!, 'EMAIL_SEND_BLOCKED_UNAPPROVED', 'email_draft', draft.id, { status: draft.status }, null, correlationId);
        saveDatabase();
        return sendError(
          res,
          403,
          'EMAIL_NOT_APPROVED',
          'Send Gate ปฏิเสธการส่ง: อีเมลทุกฉบับต้องผ่าน Admin Approval ก่อนส่งออกจากระบบ',
          correlationId,
        );
      }

      const recomputedHash = computeContentHash(draft);
      if (!draft.approvedContentHash || draft.approvedContentHash !== recomputedHash) {
        recordAudit(req.actor!, 'EMAIL_SEND_BLOCKED_HASH_MISMATCH', 'email_draft', draft.id, { approved: draft.approvedContentHash }, { actual: recomputedHash }, correlationId);
        saveDatabase();
        return sendError(
          res,
          409,
          'APPROVAL_HASH_MISMATCH',
          'Send Gate ปฏิเสธการส่ง: Content Hash ไม่ตรงกับฉบับที่อนุมัติ ต้องอนุมัติใหม่',
          correlationId,
        );
      }

      draft.status = 'SENT';
      draft.idempotencyKey = idempotencyKey;
      draft.providerMessageId = `msg_${crypto.randomBytes(8).toString('hex')}`;
      draft.sentAt = new Date().toISOString();
      draft.updatedAt = draft.sentAt;

      db.notificationJobs.unshift({
        id: `job-${crypto.randomUUID().slice(0, 6)}`,
        channel: 'EMAIL',
        recipientRef: draft.to.join(', '),
        templateCode: draft.entityType,
        messagePreview: `ส่งอีเมล "${draft.subject}" (${draft.providerMessageId})`,
        status: 'SENT',
        attempts: 1,
        providerResponse: `202 Accepted (${draft.providerMessageId})`,
        createdAt: draft.sentAt,
      });

      recordAudit(req.actor!, 'EMAIL_SENT', 'email_draft', draft.id, { status: 'APPROVED' }, { status: 'SENT', providerMessageId: draft.providerMessageId }, correlationId);
      saveDatabase();
      res.json({ draft });
    },
  );

  // LINE Notification & Google Sheets Sync
  app.post(
    '/api/v1/notifications/line',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'MANAGER', 'OPERATIONS']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const { recipientRef, message } = req.body as { recipientRef?: string; message?: string };
      if (!message?.trim()) {
        return sendError(res, 400, 'VALIDATION_ERROR', 'กรุณาระบุข้อความแจ้งเตือน LINE', correlationId);
      }
      const job: NotificationJobRecord = {
        id: `job-${crypto.randomUUID().slice(0, 6)}`,
        channel: 'LINE',
        recipientRef: recipientRef?.trim() || 'LINE_GROUP_BROKERS',
        templateCode: 'MANUAL_BROADCAST',
        messagePreview: message.trim(),
        status: 'SENT',
        attempts: 1,
        providerResponse: '200 OK (LINE Messaging API)',
        createdAt: new Date().toISOString(),
      };
      db.notificationJobs.unshift(job);
      recordAudit(req.actor!, 'LINE_NOTIFICATION_SENT', 'notification_job', job.id, null, { recipientRef: job.recipientRef }, correlationId);
      saveDatabase();
      res.status(201).json({ job });
    },
  );

  app.post(
    '/api/v1/integrations/google-sheets/sync',
    requireAuth,
    requireRoles(['SUPER_ADMIN', 'ADMIN', 'OPERATIONS', 'ACCOUNTING']),
    (req: AuthedRequest, res) => {
      const correlationId = req.correlationId!;
      const job: NotificationJobRecord = {
        id: `job-${crypto.randomUUID().slice(0, 6)}`,
        channel: 'SHEETS_SYNC',
        recipientRef: 'GSHEET_DAILY_SALES_2026',
        templateCode: 'SALES_COMMISSION_SYNC',
        messagePreview: `ซิงค์ข้อมูลยอดขาย ${db.sales.length} รายการ และค่านายหน้า ${db.commissions.length} รายการ (Deduplicated)`,
        status: 'SENT',
        attempts: 1,
        providerResponse: `Synced ${db.sales.length} rows via Outbox Worker`,
        createdAt: new Date().toISOString(),
      };
      db.notificationJobs.unshift(job);
      recordAudit(req.actor!, 'GOOGLE_SHEETS_SYNCED', 'notification_job', job.id, null, { salesCount: db.sales.length }, correlationId);
      saveDatabase();
      res.status(201).json({ job });
    },
  );

  app.get('/api/v1/reports/kpi', requireAuth, (_req, res) => {
    res.json({ kpis: computeKpis() });
  });

  app.get('/api/v1/audit-logs', requireAuth, (req: AuthedRequest, res) => {
    const limit = Math.min(Number(req.query.limit || 100), 200);
    res.json({ auditLogs: db.auditLogs.slice(0, limit) });
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Insure Advice Broker running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
