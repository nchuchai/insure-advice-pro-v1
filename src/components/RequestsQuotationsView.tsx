import { useState } from 'react';
import { brokerApi, type WorkspaceSnapshot } from '../api/client';
import type { RequestStatus } from '../types/broker';
import { formatShortDate, formatThb, statusTextStyle, statusThaiLabel } from '../utils/format';

interface RequestsQuotationsViewProps {
  token: string;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onError: (err: unknown) => void;
  onNotice: (msg: string) => void;
  onGoToEmail: () => void;
}

export function RequestsQuotationsView({
  token,
  data,
  onRefresh,
  onError,
  onNotice,
  onGoToEmail,
}: RequestsQuotationsViewProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | RequestStatus>('ALL');
  const [selectedRequestId, setSelectedRequestId] = useState<string>(data.requests[0]?.id || '');

  // Create request panel
  const [showNewRequest, setShowNewRequest] = useState(false);
  const [reqCustomerId, setReqCustomerId] = useState(data.customers[0]?.id || '');
  const [reqProductId, setReqProductId] = useState(data.products[0]?.id || '');
  const [reqPriority, setReqPriority] = useState<'NORMAL' | 'HIGH' | 'URGENT'>('NORMAL');
  const [fieldValues, setFieldValues] = useState<Record<string, string>>({});

  // Product Config panel
  const [showNewProduct, setShowNewProduct] = useState(false);
  const [newProduct, setNewProduct] = useState({
    insurerId: data.insurers[0]?.id || '',
    productCode: '',
    productName: '',
    insuranceType: 'MOTOR' as const,
    customFieldLabel: 'ทุนประกันภัยที่ต้องการ (บาท)',
  });

  // Add Quotation panel
  const [showAddQuote, setShowAddQuote] = useState(false);
  const [quoteForm, setQuoteForm] = useState({
    insurerId: data.insurers[0]?.id || '',
    premium: '',
    sumInsured: '',
    coverageSummary: '',
    exclusionsSummary: '',
    validUntil: '2027-02-15',
  });

  const brokers = data.users.filter((u) => u.role === 'BROKER');
  const filteredRequests = data.requests.filter((r) =>
    statusFilter === 'ALL' ? true : r.status === statusFilter,
  );
  const activeRequest =
    data.requests.find((r) => r.id === selectedRequestId) || filteredRequests[0] || null;
  const activeCustomer = activeRequest
    ? data.customers.find((c) => c.id === activeRequest.customerId)
    : null;
  const activeProduct = activeRequest
    ? data.products.find((p) => p.id === activeRequest.productId)
    : null;
  const requestQuotations = activeRequest
    ? data.quotations.filter((q) => q.requestId === activeRequest.id)
    : [];

  const selectedProductConfig = data.products.find((p) => p.id === reqProductId);

  async function handleCreateRequest(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await brokerApi.createRequest(token, {
        customerId: reqCustomerId,
        productId: reqProductId,
        priority: reqPriority,
        fieldValues,
      });
      setShowNewRequest(false);
      setFieldValues({});
      setSelectedRequestId(res.request.id);
      await onRefresh();
      onNotice(`สร้างคำขอ ${res.request.requestNo} สำเร็จ`);
    } catch (err) {
      onError(err);
    }
  }

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    try {
      await brokerApi.createProduct(token, {
        insurerId: newProduct.insurerId,
        productCode: newProduct.productCode,
        productName: newProduct.productName,
        insuranceType: newProduct.insuranceType,
        fields: [
          {
            key: 'custom_risk_detail',
            label: newProduct.customFieldLabel || 'รายละเอียดความเสี่ยงภัย',
            type: 'text',
            required: true,
          },
        ],
      });
      setShowNewProduct(false);
      setNewProduct({ ...newProduct, productCode: '', productName: '' });
      await onRefresh();
      onNotice('เพิ่มการตั้งค่าผลิตภัณฑ์ประกันภัย (Product Config) สำเร็จ');
    } catch (err) {
      onError(err);
    }
  }

  async function handleAssignBroker(requestId: string, brokerId: string) {
    if (!brokerId) return;
    try {
      await brokerApi.assignRequest(token, requestId, brokerId);
      await onRefresh();
      onNotice('มอบหมายผู้รับผิดชอบและส่งแจ้งเตือน LINE สำเร็จ');
    } catch (err) {
      onError(err);
    }
  }

  async function handleAddQuotation(e: React.FormEvent) {
    e.preventDefault();
    if (!activeRequest) return;
    try {
      await brokerApi.createQuotation(token, activeRequest.id, {
        insurerId: quoteForm.insurerId,
        premium: Number(quoteForm.premium),
        sumInsured: Number(quoteForm.sumInsured),
        coverageSummary: quoteForm.coverageSummary,
        exclusionsSummary: quoteForm.exclusionsSummary,
        validUntil: quoteForm.validUntil,
      });
      setShowAddQuote(false);
      setQuoteForm({
        ...quoteForm,
        premium: '',
        sumInsured: '',
        coverageSummary: '',
        exclusionsSummary: '',
      });
      await onRefresh();
      onNotice('บันทึกใบเสนอราคาเรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleCreateEmailFromQuote(quoteId: string) {
    if (!activeRequest || !activeCustomer || !activeProduct) return;
    const q = data.quotations.find((item) => item.id === quoteId);
    if (!q) return;
    const insurer = data.insurers.find((ins) => ins.id === q.insurerId);
    try {
      await brokerApi.createEmailDraft(token, {
        entityType: 'QUOTATION',
        entityId: q.id,
        to: [activeCustomer.email],
        cc: ['manager@insureadvice.co.th'],
        subject: `นำส่งใบเสนอราคา ${activeProduct.productName} (${q.quoteNo}) — ${activeCustomer.fullName}`,
        body: `เรียน ${activeCustomer.fullName}\n\nขออนุญาตนำส่งรายละเอียดใบเสนอราคาเลขที่ ${q.quoteNo} จาก ${insurer?.name || 'บริษัทประกันภัย'}:\n- เบี้ยประกันภัย: ${formatThb(q.premium)} บาท\n- ทุนประกันภัย: ${formatThb(q.sumInsured)} บาท\n- ความคุ้มครองหลัก: ${q.coverageSummary}\n- ข้อยกเว้นสำคัญ: ${q.exclusionsSummary}\n- ยืนราคาถึงวันที่: ${q.validUntil}\n\nหากท่านตกลงทำประกันภัย กรุณาแจ้งยืนยันเพื่อดำเนินการออกกรมธรรม์ครับ`,
        attachmentName: `${q.quoteNo}_proposal.pdf`,
        submitForApproval: true,
      });
      await onRefresh();
      onNotice('สร้าง Email Draft และส่งเข้าคิว Admin Approval Gate แล้ว');
      onGoToEmail();
    } catch (err) {
      onError(err);
    }
  }

  async function handleConfirmSale(quoteId: string) {
    try {
      await brokerApi.createSale(token, { quotationId: quoteId });
      await onRefresh();
      onNotice('บันทึกการตอบรับและปิดการขาย (Sale Confirmed) สำเร็จ สามารถออกกรมธรรม์ในเมนูถัดไปได้');
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-6">
      {/* Filter bar & Actions */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
          {(
            [
              ['ALL', 'ทั้งหมด'],
              ['NEW', 'รับเรื่องใหม่'],
              ['ASSIGNED', 'มอบหมายแล้ว'],
              ['IN_PROGRESS', 'กำลังดำเนินการ'],
              ['QUOTED', 'เสนอราคาแล้ว'],
              ['WON', 'ปิดการขาย'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              onClick={() => setStatusFilter(val)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                statusFilter === val
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowNewProduct((v) => !v)}
            className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg whitespace-nowrap"
          >
            ตั้งค่าผลิตภัณฑ์ ({data.products.length})
          </button>
          <button
            type="button"
            onClick={() => setShowNewRequest((v) => !v)}
            className="px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-lg whitespace-nowrap"
          >
            + สร้างคำขอใบเสนอราคา
          </button>
        </div>
      </div>

      {/* Product Config Drawer */}
      {showNewProduct && (
        <form
          onSubmit={handleCreateProduct}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              ตั้งค่าผลิตภัณฑ์ประกันภัยแยกประเภท (FR-006 Product Configuration — เฉพาะ Admin/Super Admin)
            </h3>
            <button
              type="button"
              onClick={() => setShowNewProduct(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              ปิด
            </button>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <select
              value={newProduct.insurerId}
              onChange={(e) => setNewProduct({ ...newProduct, insurerId: e.target.value })}
              className="px-3 py-2 text-sm border border-slate-300 rounded-md"
            >
              {data.insurers.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.name}
                </option>
              ))}
            </select>
            <input
              type="text"
              required
              value={newProduct.productCode}
              onChange={(e) => setNewProduct({ ...newProduct, productCode: e.target.value })}
              placeholder="รหัส เช่น HEALTH-GRP"
              className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-md"
            />
            <input
              type="text"
              required
              value={newProduct.productName}
              onChange={(e) => setNewProduct({ ...newProduct, productName: e.target.value })}
              placeholder="ชื่อผลิตภัณฑ์ประกันภัย"
              className="px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <input
              type="text"
              required
              value={newProduct.customFieldLabel}
              onChange={(e) => setNewProduct({ ...newProduct, customFieldLabel: e.target.value })}
              placeholder="ชื่อฟิลด์บังคับกรอกเฉพาะประเภท"
              className="px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              บันทึก Product Config
            </button>
          </div>
        </form>
      )}

      {/* Create Request with Dynamic Fields from Product Config */}
      {showNewRequest && (
        <form
          onSubmit={handleCreateRequest}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">
              สร้างคำขอใบเสนอราคาใหม่ (ฟิลด์ข้อมูลปรับเปลี่ยนตาม Product Configuration อัตโนมัติ)
            </h3>
            <button
              type="button"
              onClick={() => setShowNewRequest(false)}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              ปิด
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เลือกลูกค้า *</label>
              <select
                value={reqCustomerId}
                onChange={(e) => setReqCustomerId(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                {data.customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.customerCode} — {c.fullName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">เลือกผลิตภัณฑ์ประกันภัย *</label>
              <select
                value={reqProductId}
                onChange={(e) => {
                  setReqProductId(e.target.value);
                  setFieldValues({});
                }}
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
              <label className="block text-xs font-medium text-slate-700 mb-1">ระดับความเร่งด่วน</label>
              <select
                value={reqPriority}
                onChange={(e) => setReqPriority(e.target.value as 'NORMAL' | 'HIGH' | 'URGENT')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
              >
                <option value="NORMAL">NORMAL</option>
                <option value="HIGH">HIGH</option>
                <option value="URGENT">URGENT</option>
              </select>
            </div>
          </div>

          {selectedProductConfig && (
            <div className="pt-3 border-t border-slate-200 grid grid-cols-1 md:grid-cols-2 gap-4">
              {selectedProductConfig.fields.map((field) => (
                <div key={field.key}>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    {field.label} {field.required ? '*' : ''}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      required={field.required}
                      value={fieldValues[field.key] || ''}
                      onChange={(e) => setFieldValues({ ...fieldValues, [field.key]: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    >
                      <option value="">-- กรุณาเลือก --</option>
                      {(field.options || []).map((opt) => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <input
                      type={field.type === 'number' ? 'number' : 'text'}
                      required={field.required}
                      value={fieldValues[field.key] || ''}
                      onChange={(e) => setFieldValues({ ...fieldValues, [field.key]: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              บันทึกคำขอใบเสนอราคา
            </button>
          </div>
        </form>
      )}

      {/* Split Workspace: Request List (Left) + Detail & Quotation Comparison (Right) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-slate-900">
              รายการคำขอ ({filteredRequests.length})
            </h2>
            {data.actor.role === 'BROKER' && (
              <span className="text-[11px] text-amber-700 font-medium">
                Data Scope: แสดงเฉพาะเคสที่รับผิดชอบ
              </span>
            )}
          </div>
          <div className="divide-y divide-slate-100">
            {filteredRequests.map((req) => {
              const cus = data.customers.find((c) => c.id === req.customerId);
              const prd = data.products.find((p) => p.id === req.productId);
              const broker = data.users.find((u) => u.id === req.assignedTo);
              const isSelected = activeRequest?.id === req.id;

              return (
                <button
                  key={req.id}
                  type="button"
                  onClick={() => setSelectedRequestId(req.id)}
                  className={`w-full text-left px-5 py-4 transition-colors ${
                    isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-slate-900">
                      {req.requestNo}
                    </span>
                    <span className={`text-xs ${statusTextStyle(req.status)}`}>
                      {statusThaiLabel(req.status)}
                    </span>
                  </div>
                  <div className="mt-1 text-sm font-medium text-slate-900 truncate">
                    {cus?.fullName}
                  </div>
                  <div className="mt-0.5 text-xs text-slate-500 truncate">
                    {prd?.productCode} · Priority: {req.priority} · ผู้ดูแล:{' '}
                    {broker ? broker.fullName.split(' ')[0] : 'ยังไม่มอบหมาย'}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Detail & Comparison */}
        <div className="xl:col-span-7 space-y-6">
          {activeRequest ? (
            <>
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div>
                    <div className="text-xs text-slate-500 font-mono">
                      {activeRequest.requestNo} · {activeProduct?.productCode} · {activeRequest.source}
                    </div>
                    <h3 className="text-lg font-semibold text-slate-900 mt-1">
                      {activeCustomer?.fullName}
                    </h3>
                    <div className="text-xs text-slate-500 mt-0.5">
                      {activeProduct?.productName}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      aria-label="มอบหมาย Broker"
                      value={activeRequest.assignedTo || ''}
                      onChange={(e) => handleAssignBroker(activeRequest.id, e.target.value)}
                      className="px-3 py-1.5 text-xs border border-slate-300 rounded-md bg-white"
                    >
                      <option value="">-- มอบหมาย Broker --</option>
                      {brokers.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.fullName}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  {Object.entries(activeRequest.fieldValues).map(([k, v]) => {
                    const label = activeProduct?.fields.find((f) => f.key === k)?.label || k;
                    return (
                      <div key={k} className="bg-slate-50 border border-slate-200 rounded-md px-3 py-2">
                        <div className="text-slate-500">{label}</div>
                        <div className="font-medium text-slate-900 mt-0.5">
                          {typeof v === 'number' ? formatThb(v) : String(v)}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Quotations & Comparison */}
              <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      ใบเสนอราคาและตารางเปรียบเทียบ ({requestQuotations.length})
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      บันทึกข้อมูลข้อเสนอจากบริษัทประกัน เปรียบเทียบความคุ้มครอง/ข้อยกเว้น และส่งออกผ่าน Approval Gate
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAddQuote((v) => !v)}
                    className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                  >
                    + บันทึกใบเสนอราคา
                  </button>
                </div>

                {showAddQuote && (
                  <form
                    onSubmit={handleAddQuotation}
                    className="p-4 bg-slate-50 border border-slate-200 rounded-lg grid grid-cols-1 sm:grid-cols-2 gap-3"
                  >
                    <select
                      value={quoteForm.insurerId}
                      onChange={(e) => setQuoteForm({ ...quoteForm, insurerId: e.target.value })}
                      className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    >
                      {data.insurers.map((ins) => (
                        <option key={ins.id} value={ins.id}>
                          {ins.name}
                        </option>
                      ))}
                    </select>
                    <input
                      type="date"
                      value={quoteForm.validUntil}
                      onChange={(e) => setQuoteForm({ ...quoteForm, validUntil: e.target.value })}
                      className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      value={quoteForm.premium}
                      onChange={(e) => setQuoteForm({ ...quoteForm, premium: e.target.value })}
                      placeholder="เบี้ยประกันรวม (บาท)"
                      className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="number"
                      required
                      min={1}
                      value={quoteForm.sumInsured}
                      onChange={(e) => setQuoteForm({ ...quoteForm, sumInsured: e.target.value })}
                      placeholder="ทุนประกันภัย (บาท)"
                      className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      required
                      value={quoteForm.coverageSummary}
                      onChange={(e) => setQuoteForm({ ...quoteForm, coverageSummary: e.target.value })}
                      placeholder="สรุปความคุ้มครองหลัก"
                      className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    />
                    <input
                      type="text"
                      value={quoteForm.exclusionsSummary}
                      onChange={(e) => setQuoteForm({ ...quoteForm, exclusionsSummary: e.target.value })}
                      placeholder="ข้อยกเว้น / ความเสียหายส่วนแรก"
                      className="sm:col-span-2 px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
                    />
                    <div className="sm:col-span-2 flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setShowAddQuote(false)}
                        className="px-3 py-1.5 text-xs text-slate-600"
                      >
                        ยกเลิก
                      </button>
                      <button
                        type="submit"
                        className="px-4 py-1.5 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md"
                      >
                        บันทึกข้อเสนอ
                      </button>
                    </div>
                  </form>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                        <th className="py-2.5 pr-4">บริษัท / เลขใบเสนอราคา</th>
                        <th className="py-2.5 px-3 text-right">เบี้ยประกัน</th>
                        <th className="py-2.5 px-3">ความคุ้มครอง & ข้อยกเว้น</th>
                        <th className="py-2.5 pl-3 text-right">การดำเนินการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {requestQuotations.map((q) => {
                        const ins = data.insurers.find((i) => i.id === q.insurerId);
                        const hasSale = data.sales.some((s) => s.quotationId === q.id);
                        return (
                          <tr key={q.id} className="align-top">
                            <td className="py-3.5 pr-4">
                              <div className="font-medium text-slate-900">{ins?.name}</div>
                              <div className="font-mono text-slate-500 mt-0.5">{q.quoteNo}</div>
                              <div className={`mt-1 ${statusTextStyle(q.status)}`}>
                                {statusThaiLabel(q.status)} · หมดอายุ {formatShortDate(q.validUntil)}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 text-right font-mono tabular-nums">
                              <div className="font-semibold text-slate-900">฿{formatThb(q.premium)}</div>
                              <div className="text-slate-500 mt-0.5">
                                ทุน ฿{formatThb(q.sumInsured)}
                              </div>
                            </td>
                            <td className="py-3.5 px-3 max-w-xs">
                              <div className="text-slate-800">{q.coverageSummary}</div>
                              <div className="text-slate-500 mt-1">
                                ข้อยกเว้น: {q.exclusionsSummary}
                              </div>
                            </td>
                            <td className="py-3.5 pl-3 text-right space-y-1.5">
                              <div>
                                <button
                                  type="button"
                                  onClick={() => handleCreateEmailFromQuote(q.id)}
                                  className="px-2.5 py-1 text-xs font-medium text-blue-800 bg-blue-50 hover:bg-blue-100 rounded whitespace-nowrap"
                                >
                                  ร่างอีเมลส่งลูกค้า
                                </button>
                              </div>
                              {!hasSale && (
                                <div>
                                  <button
                                    type="button"
                                    onClick={() => handleConfirmSale(q.id)}
                                    className="px-2.5 py-1 text-xs font-medium text-emerald-800 bg-emerald-50 hover:bg-emerald-100 rounded whitespace-nowrap"
                                  >
                                    ลูกค้าตอบรับ (ปิดการขาย)
                                  </button>
                                </div>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                      {requestQuotations.length === 0 && (
                        <tr>
                          <td colSpan={4} className="py-8 text-center text-slate-500">
                            ยังไม่มีใบเสนอราคาสำหรับคำขอนี้ กด &quot;+ บันทึกใบเสนอราคา&quot; เพื่อเพิ่มข้อเสนอ
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
              เลือกคำขอจากรายการด้านซ้ายเพื่อดูรายละเอียดและเปรียบเทียบใบเสนอราคา
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
