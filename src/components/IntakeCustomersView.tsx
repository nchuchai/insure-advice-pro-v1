import { useState } from 'react';
import { brokerApi, type WorkspaceSnapshot } from '../api/client';
import type { IntakeExceptionRecord } from '../types/broker';
import { formatDateTime, statusTextStyle, statusThaiLabel } from '../utils/format';

interface IntakeCustomersViewProps {
  token: string;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onError: (err: unknown) => void;
  onNotice: (msg: string) => void;
}

export function IntakeCustomersView({
  token,
  data,
  onRefresh,
  onError,
  onNotice,
}: IntakeCustomersViewProps) {
  const [search, setSearch] = useState('');
  const [subTab, setSubTab] = useState<'customers' | 'exceptions' | 'webhook'>('customers');

  // Create customer manual state
  const [showAddCustomer, setShowAddCustomer] = useState(false);
  const [newCustomer, setNewCustomer] = useState({
    fullName: '',
    companyName: '',
    phone: '',
    email: '',
    nationalId: '',
  });

  // Google Forms Webhook Simulator state
  const [webhookForm, setWebhookForm] = useState({
    externalEventId: `gf-row-20261226-${Math.floor(100 + Math.random() * 899)}`,
    secret: 'gf-webhook-secret-2026',
    fullName: 'คุณณัฐธิดา พงศ์ไพศาล',
    companyName: 'บจก. เอเซียเฟรท',
    phone: '082-334-7890',
    email: 'natthida@asiafreight.co.th',
    nationalId: '1102000456789',
    productId: data.products[0]?.id || 'prd-motor-1',
    priority: 'HIGH',
    consentAccepted: true,
  });

  // Exception resolution state
  const [resolvingExc, setResolvingExc] = useState<IntakeExceptionRecord | null>(null);
  const [resolveForm, setResolveForm] = useState({
    fullName: '',
    phone: '',
    email: '',
    nationalId: '',
    productId: data.products[0]?.id || 'prd-motor-1',
  });

  const filteredCustomers = data.customers.filter((c) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.fullName.toLowerCase().includes(q) ||
      c.customerCode.toLowerCase().includes(q) ||
      c.phone.includes(q) ||
      c.email.toLowerCase().includes(q) ||
      (c.companyName || '').toLowerCase().includes(q)
    );
  });

  const openExceptionsCount = data.exceptions.filter((e) => e.status === 'OPEN').length;

  async function handleCreateCustomer(e: React.FormEvent) {
    e.preventDefault();
    try {
      await brokerApi.createCustomer(token, newCustomer);
      setNewCustomer({ fullName: '', companyName: '', phone: '', email: '', nationalId: '' });
      setShowAddCustomer(false);
      await onRefresh();
      onNotice('บันทึกลูกค้าใหม่สำเร็จ พร้อมเข้ารหัสและตรวจสอบข้อมูลซ้ำแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleSimulateWebhook(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await brokerApi.triggerGoogleFormWebhook(
        {
          externalEventId: webhookForm.externalEventId,
          fullName: webhookForm.fullName,
          companyName: webhookForm.companyName,
          phone: webhookForm.phone,
          email: webhookForm.email,
          nationalId: webhookForm.nationalId,
          productId: webhookForm.productId,
          priority: webhookForm.priority,
          consentAccepted: webhookForm.consentAccepted,
        },
        webhookForm.secret,
      );
      await onRefresh();
      const status = String(res.status || '');
      if (status === 'DEDUPLICATED') {
        onNotice(String(res.message));
      } else if (status === 'QUARANTINED_TO_EXCEPTION') {
        onNotice(String(res.message));
        setSubTab('exceptions');
      } else {
        onNotice(
          res.duplicateCustomerMatched
            ? 'รับ Google Form สำเร็จ · พบลูกค้าเดิมจาก HMAC Hash จึงผูกบัญชีและสร้างคำขอใหม่ให้อัตโนมัติ'
            : 'รับ Google Form สำเร็จ · สร้างข้อมูลลูกค้า คำขอ และส่งแจ้งเตือน LINE แล้ว',
        );
      }
    } catch (err) {
      onError(err);
    }
  }

  function applyWebhookPreset(preset: 'valid' | 'duplicate' | 'invalid' | 'replay') {
    if (preset === 'valid') {
      setWebhookForm({
        ...webhookForm,
        externalEventId: `gf-row-${Date.now().toString().slice(-6)}`,
        secret: 'gf-webhook-secret-2026',
        fullName: 'คุณกิตติพงษ์ รัตนโชติ',
        companyName: 'หจก. รัตนโชติขนส่ง',
        phone: '084-512-6677',
        email: 'kittipong@rattanachot.co.th',
        nationalId: '1100900334455',
        consentAccepted: true,
      });
    } else if (preset === 'duplicate') {
      setWebhookForm({
        ...webhookForm,
        externalEventId: `gf-row-dup-${Date.now().toString().slice(-5)}`,
        secret: 'gf-webhook-secret-2026',
        fullName: 'คุณธนากร สุขเกษม (ส่งคำขอใหม่)',
        companyName: 'บจก. สยามโลจิสติกส์ พาร์ทเนอร์',
        phone: '081-452-9012',
        email: 'thanakorn@siamlogistics.co.th',
        nationalId: '1100400891234',
        consentAccepted: true,
      });
    } else if (preset === 'invalid') {
      setWebhookForm({
        ...webhookForm,
        externalEventId: `gf-row-err-${Date.now().toString().slice(-5)}`,
        secret: 'gf-webhook-secret-2026',
        fullName: 'สมศักดิ์',
        companyName: '',
        phone: '081-12',
        email: 'invalid-email-format',
        nationalId: '11004',
        consentAccepted: false,
      });
    } else {
      setWebhookForm({
        ...webhookForm,
        externalEventId: 'gf-row-20261220-011',
        secret: 'gf-webhook-secret-2026',
      });
    }
  }

  function startResolve(exc: IntakeExceptionRecord) {
    const rawProductId = String(exc.rawPayload.productId || '');
    const rawProductCode = String(exc.rawPayload.productCode || '');
    const matchedProduct =
      data.products.find((p) => p.id === rawProductId || p.productCode === rawProductCode) ||
      data.products[0];

    setResolvingExc(exc);
    setResolveForm({
      fullName: String(exc.rawPayload.fullName || ''),
      phone: String(exc.rawPayload.phone || ''),
      email: String(exc.rawPayload.email || ''),
      nationalId: String(exc.rawPayload.nationalId || ''),
      productId: matchedProduct?.id || 'prd-motor-1',
    });
  }

  async function handleResolveException(e: React.FormEvent) {
    e.preventDefault();
    if (!resolvingExc) return;
    try {
      await brokerApi.resolveException(token, resolvingExc.id, resolveForm);
      setResolvingExc(null);
      await onRefresh();
      onNotice('แก้ไขข้อมูล Exception และนำเข้าสู่ระบบคำขอเรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-6">
      {/* Segmented sub-navigation + Primary action */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          <button
            type="button"
            onClick={() => setSubTab('customers')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'customers'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ทะเบียนลูกค้า ({data.customers.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('exceptions')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'exceptions'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            คิว Exception ({openExceptionsCount})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('webhook')}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
              subTab === 'webhook'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            ทดสอบ Google Forms Webhook
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowAddCustomer((v) => !v)}
          className="px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
        >
          {showAddCustomer ? 'ปิดฟอร์มเพิ่มลูกค้า' : '+ เพิ่มข้อมูลลูกค้า'}
        </button>
      </div>

      {/* Add customer inline panel */}
      {showAddCustomer && (
        <form
          onSubmit={handleCreateCustomer}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              บันทึกข้อมูลลูกค้าใหม่ (ตรวจ Duplicate ด้วย HMAC-SHA256 อัตโนมัติ)
            </h3>
            <span className="text-xs text-slate-500">FR-002 Validation · FR-003 Duplicate Check</span>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล *</label>
              <input
                type="text"
                required
                value={newCustomer.fullName}
                onChange={(e) => setNewCustomer({ ...newCustomer, fullName: e.target.value })}
                placeholder="เช่น คุณสมหญิง ใจดี"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อบริษัท (ถ้ามี)</label>
              <input
                type="text"
                value={newCustomer.companyName}
                onChange={(e) => setNewCustomer({ ...newCustomer, companyName: e.target.value })}
                placeholder="เช่น บจก. เอเซียเทรด"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                เลขบัตรประชาชน / นิติบุคคล 13 หลัก *
              </label>
              <input
                type="text"
                required
                value={newCustomer.nationalId}
                onChange={(e) => setNewCustomer({ ...newCustomer, nationalId: e.target.value })}
                placeholder="1100400891234"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์ (9-10 หลัก หรือ +66) *</label>
              <input
                type="text"
                required
                value={newCustomer.phone}
                onChange={(e) => setNewCustomer({ ...newCustomer, phone: e.target.value })}
                placeholder="081-452-9012 หรือ 02-123-4567"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล *</label>
              <input
                type="email"
                required
                value={newCustomer.email}
                onChange={(e) => setNewCustomer({ ...newCustomer, email: e.target.value })}
                placeholder="customer@company.co.th"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md transition-colors"
              >
                ตรวจสอบและบันทึกลูกค้า
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Customers Directory */}
      {subTab === 'customers' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">ทะเบียนลูกค้าและข้อมูล PDPA</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                เลขบัตรประชาชนถูก Mask เพื่อความปลอดภัย และตรวจซ้ำผ่าน HMAC-SHA256 Identifier Hash
              </p>
            </div>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหาชื่อ, รหัสลูกค้า, เบอร์โทร, อีเมล..."
              className="w-full sm:w-72 px-3 py-2 text-sm border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                  <th className="py-3 px-6">รหัสลูกค้า / ชื่อ</th>
                  <th className="py-3 px-4">ช่องทางติดต่อ</th>
                  <th className="py-3 px-4">เลขประจำตัว (Masked)</th>
                  <th className="py-3 px-4">PDPA Consent</th>
                  <th className="py-3 px-4">แหล่งที่มา</th>
                  <th className="py-3 px-6 text-right">วันที่บันทึก</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {filteredCustomers.map((cus) => (
                  <tr key={cus.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-slate-900">{cus.fullName}</div>
                      <div className="text-xs text-slate-500 mt-0.5">
                        <span className="font-mono">{cus.customerCode}</span>
                        {cus.companyName ? ` · ${cus.companyName}` : ''}
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-xs text-slate-800 tabular-nums">{cus.phone}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{cus.email}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <div className="font-mono text-xs text-slate-800 tabular-nums">
                        {cus.maskedNationalId}
                      </div>
                      <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                        HMAC: {cus.identifierHash.slice(0, 14)}...
                      </div>
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={`text-xs ${statusTextStyle(cus.consentStatus)}`}>
                        {statusThaiLabel(cus.consentStatus)}
                      </span>
                      <div className="text-[11px] text-slate-400 mt-0.5 font-mono">
                        {cus.consentVersion}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-xs text-slate-600 font-mono">{cus.source}</td>
                    <td className="py-3.5 px-6 text-right text-xs text-slate-500 font-mono tabular-nums">
                      {formatDateTime(cus.createdAt)}
                    </td>
                  </tr>
                ))}
                {filteredCustomers.length === 0 && (
                  <tr>
                    <td colSpan={6} className="py-10 text-center text-sm text-slate-500">
                      ไม่พบข้อมูลลูกค้าที่ตรงกับคำค้นหา
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* Exception Queue */}
      {subTab === 'exceptions' && (
        <section className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">
              Exception Queue — รายการข้อมูลไม่สมบูรณ์ (ห้ามทิ้งข้อมูล)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ตาม Workflow 5.1 ข้อมูลจาก Google Forms/API ที่ไม่ผ่าน Validation จะถูกเก็บไว้ที่นี่พร้อมเหตุผล เพื่อให้เจ้าหน้าที่ตรวจสอบและนำเข้าใหม่
            </p>
          </div>

          <div className="divide-y divide-slate-200">
            {data.exceptions.map((exc) => (
              <div key={exc.id} className="p-6 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="text-sm font-medium text-slate-900">
                    Event ID: <span className="font-mono">{exc.externalEventId}</span> ·{' '}
                    <span className={`text-xs ${statusTextStyle(exc.status)}`}>
                      {statusThaiLabel(exc.status)}
                    </span>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs text-slate-500 font-mono tabular-nums">
                      รับเมื่อ {formatDateTime(exc.receivedAt)}
                    </span>
                    {exc.status === 'OPEN' && (
                      <button
                        type="button"
                        onClick={() => startResolve(exc)}
                        className="px-3 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md whitespace-nowrap"
                      >
                        แก้ไขและนำเข้า
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 text-xs">
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                    <div className="font-medium text-slate-700 mb-1.5">สาเหตุที่ถูกกักกัน (Validation Errors)</div>
                    <ul className="space-y-1 text-red-700">
                      {exc.errors.map((er, idx) => (
                        <li key={idx}>
                          <span className="font-mono font-medium">{er.field}</span> ({er.reason}): {er.message}
                        </li>
                      ))}
                    </ul>
                  </div>
                  <div className="bg-slate-50 border border-slate-200 rounded-md p-3">
                    <div className="font-medium text-slate-700 mb-1.5">Raw Payload ต้นทาง</div>
                    <pre className="font-mono text-[11px] text-slate-600 overflow-x-auto">
                      {JSON.stringify(exc.rawPayload, null, 2)}
                    </pre>
                  </div>
                </div>

                {resolvingExc?.id === exc.id && (
                  <form
                    onSubmit={handleResolveException}
                    className="mt-4 p-5 bg-slate-50 border border-slate-300 rounded-lg space-y-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h4 className="text-sm font-semibold text-slate-900">
                        แก้ไขข้อมูลสำหรับ Event {resolvingExc.externalEventId}
                      </h4>
                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() =>
                            setResolveForm({
                              ...resolveForm,
                              fullName: 'คุณวรพล สุขสมบูรณ์',
                              phone: '081-999-4455',
                              email: 'woraphol.s@gmail.com',
                              nationalId: '1100400891299',
                            })
                          }
                          className="text-xs font-medium text-blue-700 hover:underline"
                        >
                          เติมตัวอย่างข้อมูลที่ถูกต้อง
                        </button>
                        <button
                          type="button"
                          onClick={() => setResolvingExc(null)}
                          className="text-xs text-slate-500 hover:text-slate-800"
                        >
                          ยกเลิก
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุล *</label>
                        <input
                          type="text"
                          required
                          value={resolveForm.fullName}
                          onChange={(e) => setResolveForm({ ...resolveForm, fullName: e.target.value })}
                          placeholder="ชื่อ-นามสกุล"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทร (9-10 หลัก หรือ +66) *</label>
                        <input
                          type="text"
                          required
                          value={resolveForm.phone}
                          onChange={(e) => setResolveForm({ ...resolveForm, phone: e.target.value })}
                          placeholder="081-999-4455"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล *</label>
                        <input
                          type="email"
                          required
                          value={resolveForm.email}
                          onChange={(e) => setResolveForm({ ...resolveForm, email: e.target.value })}
                          placeholder="name@example.com"
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">เลขบัตร 13 หลัก *</label>
                        <input
                          type="text"
                          required
                          value={resolveForm.nationalId}
                          onChange={(e) => setResolveForm({ ...resolveForm, nationalId: e.target.value })}
                          placeholder="1100400891299"
                          className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-slate-700 mb-1">ผลิตภัณฑ์ประกันภัย *</label>
                        <select
                          value={resolveForm.productId}
                          onChange={(e) => setResolveForm({ ...resolveForm, productId: e.target.value })}
                          className="w-full px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                        >
                          {data.products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.productCode} — {p.productName}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex items-end">
                        <button
                          type="submit"
                          className="w-full px-4 py-2 text-sm font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                        >
                          ยืนยันนำเข้าสู่คำขอ
                        </button>
                      </div>
                    </div>
                  </form>
                )}
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Google Forms Webhook Simulator */}
      {subTab === 'webhook' && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">
                จำลองการส่งข้อมูลจาก Google Forms Webhook (/api/v1/integrations/google-forms/webhook)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ทดสอบ Secret Verification, Idempotency (ป้องกัน Replay), Schema Validation, Exception Queue และ Duplicate Matching
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => applyWebhookPreset('valid')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                ตัวอย่างข้อมูลถูกต้อง
              </button>
              <button
                type="button"
                onClick={() => applyWebhookPreset('duplicate')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                ตัวอย่างลูกค้าซ้ำ (HMAC)
              </button>
              <button
                type="button"
                onClick={() => applyWebhookPreset('invalid')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                ตัวอย่างผิดเงื่อนไข (Exception)
              </button>
              <button
                type="button"
                onClick={() => applyWebhookPreset('replay')}
                className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md"
              >
                ตัวอย่าง Event ID ซ้ำ (Replay)
              </button>
            </div>
          </div>

          <form onSubmit={handleSimulateWebhook} className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">External Event ID (Idempotency)</label>
              <input
                type="text"
                value={webhookForm.externalEventId}
                onChange={(e) => setWebhookForm({ ...webhookForm, externalEventId: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">X-Webhook-Secret Header</label>
              <input
                type="text"
                value={webhookForm.secret}
                onChange={(e) => setWebhookForm({ ...webhookForm, secret: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ผลิตภัณฑ์ที่สนใจ</label>
              <select
                value={webhookForm.productId}
                onChange={(e) => setWebhookForm({ ...webhookForm, productId: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {data.products.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.productCode} — {p.productName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">ชื่อ-นามสกุลผู้ติดต่อ</label>
              <input
                type="text"
                value={webhookForm.fullName}
                onChange={(e) => setWebhookForm({ ...webhookForm, fullName: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
              <input
                type="text"
                value={webhookForm.phone}
                onChange={(e) => setWebhookForm({ ...webhookForm, phone: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">อีเมล</label>
              <input
                type="text"
                value={webhookForm.email}
                onChange={(e) => setWebhookForm({ ...webhookForm, email: e.target.value })}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เลขบัตรประชาชน / นิติบุคคล</label>
              <input
                type="text"
                value={webhookForm.nationalId}
                onChange={(e) => setWebhookForm({ ...webhookForm, nationalId: e.target.value })}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
              />
            </div>
            <div className="flex items-center pt-5">
              <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={webhookForm.consentAccepted}
                  onChange={(e) => setWebhookForm({ ...webhookForm, consentAccepted: e.target.checked })}
                  className="rounded border-slate-300 text-blue-800 focus:ring-blue-600"
                />
                ลูกค้ายินยอมนโยบาย PDPA
              </label>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md transition-colors"
              >
                ยิง Webhook เข้าสู่ Backend
              </button>
            </div>
          </form>
        </section>
      )}
    </div>
  );
}
