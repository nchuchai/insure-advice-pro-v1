import { useState } from 'react';
import { brokerApi, type WorkspaceSnapshot } from '../api/client';
import { formatShortDate, formatThb, statusTextStyle, statusThaiLabel } from '../utils/format';

interface SalesCommissionViewProps {
  token: string;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onError: (err: unknown) => void;
  onNotice: (msg: string) => void;
}

export function SalesCommissionView({
  token,
  data,
  onRefresh,
  onError,
  onNotice,
}: SalesCommissionViewProps) {
  const [policySaleId, setPolicySaleId] = useState('');
  const [policyNo, setPolicyNo] = useState('');
  const [startDate, setStartDate] = useState('2026-12-26');
  const [endDate, setEndDate] = useState('2027-12-26');

  const [showNewRule, setShowNewRule] = useState(false);
  const [ruleForm, setRuleForm] = useState({
    insurerId: data.insurers[0]?.id || '',
    productId: data.products[0]?.id || '',
    ratePercent: '16',
    whtPercent: '3',
    effectiveFrom: '2026-12-26',
  });

  async function handleIssuePolicy(e: React.FormEvent) {
    e.preventDefault();
    if (!policySaleId) return;
    try {
      await brokerApi.createPolicy(token, {
        saleId: policySaleId,
        policyNo,
        startDate,
        endDate,
      });
      setPolicySaleId('');
      setPolicyNo('');
      await onRefresh();
      onNotice('ออกเลขที่กรมธรรม์และบันทึก Hash เอกสารเรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleCalculateCommission(saleId: string) {
    try {
      await brokerApi.calculateCommission(token, saleId);
      await onRefresh();
      onNotice('คำนวณค่านายหน้าตามกฎ Version ล่าสุดเรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleVerifyCommission(commissionId: string) {
    try {
      await brokerApi.verifyCommission(token, commissionId);
      await onRefresh();
      onNotice('ฝ่ายบัญชีตรวจสอบยอดค่านายหน้า (Verified) เรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleCreateRule(e: React.FormEvent) {
    e.preventDefault();
    try {
      const res = await brokerApi.createCommissionRule(token, {
        insurerId: ruleForm.insurerId,
        productId: ruleForm.productId,
        ratePercent: Number(ruleForm.ratePercent),
        whtPercent: Number(ruleForm.whtPercent),
        effectiveFrom: ruleForm.effectiveFrom,
      });
      setShowNewRule(false);
      await onRefresh();
      onNotice(
        `สร้าง Commission Rule Version ${res.rule.version} สำเร็จ (รายการค่านายหน้าเดิมยังคงใช้ Version เดิมไม่เปลี่ยนแปลงย้อนหลัง)`,
      );
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-6">
      {/* Sales & Policy Section */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              ยอดขาย กรมธรรม์ และค่านายหน้า (FR-008, FR-009, FR-010)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ตรวจสอบความสอดคล้องของยอดขาย เลขกรมธรรม์ (ห้ามซ้ำภายใต้บริษัทเดียวกัน) และการคำนวณค่านายหน้าแบบ Versioned
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 px-6">รายการขาย / อ้างอิง</th>
                <th className="py-3 px-4 text-right">เบี้ยประกัน</th>
                <th className="py-3 px-4">กรมธรรม์</th>
                <th className="py-3 px-4">ค่านายหน้า (สุทธิหลังหัก 3%)</th>
                <th className="py-3 px-6 text-right">ดำเนินการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {data.sales.map((sale) => {
                const quote = data.quotations.find((q) => q.id === sale.quotationId);
                const req = data.requests.find((r) => r.id === sale.requestId);
                const cus = data.customers.find((c) => c.id === req?.customerId);
                const policy = data.policies.find((p) => p.saleId === sale.id);
                const commission = data.commissions.find((c) => c.saleId === sale.id);

                return (
                  <tr key={sale.id} className="align-top hover:bg-slate-50/70">
                    <td className="py-3.5 px-6">
                      <div className="font-medium text-slate-900">{cus?.fullName || '-'}</div>
                      <div className="text-xs text-slate-500 font-mono mt-0.5">
                        {sale.externalReference} · {quote?.quoteNo} · {formatShortDate(sale.saleDate)}
                      </div>
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                      ฿{formatThb(sale.premiumAmount)}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {policy ? (
                        <div>
                          <div className="font-mono font-medium text-slate-900">{policy.policyNo}</div>
                          <div className="text-slate-500 mt-0.5">
                            {formatShortDate(policy.startDate)} – {formatShortDate(policy.endDate)}
                          </div>
                          <div className={`mt-0.5 ${statusTextStyle(policy.status)}`}>
                            {statusThaiLabel(policy.status)}
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setPolicySaleId(sale.id)}
                          className="text-blue-700 font-medium hover:underline"
                        >
                          + ออกเลขกรมธรรม์ (Operations)
                        </button>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-xs">
                      {commission ? (
                        <div>
                          <div className="font-mono font-semibold text-slate-900 tabular-nums">
                            ฿{formatThb(commission.netAmount)}
                          </div>
                          <div className="text-slate-500 font-mono mt-0.5">
                            Rate {commission.ratePercent}% (Rule v{commission.ruleVersion}) · WHT ฿
                            {formatThb(commission.whtAmount)}
                          </div>
                          <div className={`mt-0.5 ${statusTextStyle(commission.status)}`}>
                            {statusThaiLabel(commission.status)}
                          </div>
                        </div>
                      ) : (
                        <span className="text-slate-400">ยังไม่คำนวณค่านายหน้า</span>
                      )}
                    </td>
                    <td className="py-3.5 px-6 text-right space-y-1.5">
                      {!commission && (
                        <div>
                          <button
                            type="button"
                            onClick={() => handleCalculateCommission(sale.id)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
                          >
                            คำนวณค่านายหน้า
                          </button>
                        </div>
                      )}
                      {commission && commission.status === 'CALCULATED' && (
                        <div>
                          <button
                            type="button"
                            onClick={() => handleVerifyCommission(commission.id)}
                            className="px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                          >
                            Accounting Verify
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Inline Issue Policy Form */}
        {policySaleId && (
          <form
            onSubmit={handleIssuePolicy}
            className="m-6 p-5 bg-slate-50 border border-slate-300 rounded-lg space-y-3"
          >
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-semibold text-slate-900">
                บันทึกการออกกรมธรรม์ (สิทธิ์ Operations / Admin)
              </h4>
              <button
                type="button"
                onClick={() => setPolicySaleId('')}
                className="text-xs text-slate-500 hover:text-slate-800"
              >
                ยกเลิก
              </button>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
              <input
                type="text"
                required
                value={policyNo}
                onChange={(e) => setPolicyNo(e.target.value)}
                placeholder="เลขที่กรมธรรม์ เช่น BKI-FR-2026-8812"
                className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
              <input
                type="date"
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
              <input
                type="date"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
              />
              <button
                type="submit"
                className="px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md"
              >
                บันทึกกรมธรรม์
              </button>
            </div>
          </form>
        )}
      </section>

      {/* Versioned Commission Rules */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              ตารางกฎค่านายหน้าแบบ Versioned (ห้ามแก้ไขผลย้อนหลัง)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              การสร้างกฎ Version ใหม่จะไม่กระทบรายการขายเดิมที่คำนวณและผูกกับ Rule Version ก่อนหน้าไปแล้ว
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowNewRule((v) => !v)}
            className="px-3.5 py-1.5 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md whitespace-nowrap"
          >
            + ออกกฎ Version ใหม่ (Accounting)
          </button>
        </div>

        {showNewRule && (
          <form
            onSubmit={handleCreateRule}
            className="p-6 border-b border-slate-200 bg-slate-50 grid grid-cols-1 md:grid-cols-5 gap-3"
          >
            <select
              value={ruleForm.insurerId}
              onChange={(e) => setRuleForm({ ...ruleForm, insurerId: e.target.value })}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {data.insurers.map((ins) => (
                <option key={ins.id} value={ins.id}>
                  {ins.name}
                </option>
              ))}
            </select>
            <select
              value={ruleForm.productId}
              onChange={(e) => setRuleForm({ ...ruleForm, productId: e.target.value })}
              className="px-3 py-2 text-sm bg-white border border-slate-300 rounded-md"
            >
              {data.products.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.productCode}
                </option>
              ))}
            </select>
            <input
              type="number"
              step="0.5"
              required
              value={ruleForm.ratePercent}
              onChange={(e) => setRuleForm({ ...ruleForm, ratePercent: e.target.value })}
              placeholder="Rate (%)"
              className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
            />
            <input
              type="date"
              value={ruleForm.effectiveFrom}
              onChange={(e) => setRuleForm({ ...ruleForm, effectiveFrom: e.target.value })}
              className="px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md"
            />
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md"
            >
              บันทึก Rule Version ใหม่
            </button>
          </form>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                <th className="py-3 px-6">บริษัทประกัน / ผลิตภัณฑ์</th>
                <th className="py-3 px-4 text-right">Version</th>
                <th className="py-3 px-4 text-right">อัตราค่านายหน้า</th>
                <th className="py-3 px-4 text-right">หัก ณ ที่จ่าย</th>
                <th className="py-3 px-4">วันที่มีผล</th>
                <th className="py-3 px-6">สถานะ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.commissionRules.map((rule) => {
                const ins = data.insurers.find((i) => i.id === rule.insurerId);
                const prd = data.products.find((p) => p.id === rule.productId);
                return (
                  <tr key={rule.id}>
                    <td className="py-3 px-6">
                      <span className="font-medium text-slate-900">{ins?.name}</span> ·{' '}
                      <span className="font-mono text-slate-600">{prd?.productCode}</span>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold text-slate-900">
                      v{rule.version}
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-900">
                      {rule.ratePercent}%
                    </td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-slate-600">
                      {rule.whtPercent}%
                    </td>
                    <td className="py-3 px-4 font-mono text-slate-600">
                      {formatShortDate(rule.effectiveFrom)}
                    </td>
                    <td className="py-3 px-6">
                      <span className={rule.active ? 'text-emerald-700 font-medium' : 'text-slate-400'}>
                        {rule.active ? 'ใช้งานอยู่ (Active)' : 'เวอร์ชันเก่า (Archived)'}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
