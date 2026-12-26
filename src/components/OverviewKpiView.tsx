import type { WorkspaceSnapshot } from '../api/client';
import { formatDateTime, formatThb, statusTextStyle, statusThaiLabel } from '../utils/format';

interface OverviewKpiViewProps {
  data: WorkspaceSnapshot;
  onNavigate: (tab: 'intake' | 'requests' | 'email' | 'sales' | 'audit') => void;
}

export function OverviewKpiView({ data, onNavigate }: OverviewKpiViewProps) {
  const totalPremium = data.sales
    .filter((s) => s.status === 'CONFIRMED')
    .reduce((sum, s) => sum + s.premiumAmount, 0);
  const totalNetCommission = data.commissions.reduce((sum, c) => sum + c.netAmount, 0);
  const activePolicies = data.policies.filter((p) => p.status === 'ACTIVE').length;
  const pendingEmails = data.emailDrafts.filter((d) => d.status === 'PENDING_APPROVAL').length;
  const openExceptions = data.exceptions.filter((e) => e.status === 'OPEN').length;

  return (
    <div className="space-y-8">
      {/* Top 4-column metric strip */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">เบี้ยประกันรับรวม (Confirmed Sales)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
            ฿{formatThb(totalPremium)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            จาก {data.sales.length} รายการขาย · {data.requests.length} คำขอทั้งหมด
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">กรมธรรม์มีผลคุ้มครอง (Active Policies)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
            {activePolicies}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            ออกกรมธรรม์แล้ว {data.policies.length} ฉบับ · เอกสารแนบ SHA-256 ครบ
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">ค่านายหน้าสุทธิ (Net Commission)</p>
          <p className="mt-2 text-2xl font-semibold text-slate-900 tabular-nums font-mono">
            ฿{formatThb(totalNetCommission)}
          </p>
          <p className="mt-2 text-xs text-slate-500 tabular-nums">
            หัก ณ ที่จ่ายแล้ว · กฎค่านายหน้าใช้งาน {data.commissionRules.filter((r) => r.active).length} กฎ
          </p>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <p className="text-xs font-medium text-slate-500">คิวงานตรวจสอบเร่งด่วน</p>
          <div className="mt-2 flex items-baseline gap-4">
            <button
              type="button"
              onClick={() => onNavigate('email')}
              className="text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span className="text-2xl font-semibold text-amber-700 tabular-nums font-mono">
                {pendingEmails}
              </span>
              <span className="ml-1.5 text-xs text-slate-600">อีเมลรออนุมัติ</span>
            </button>
            <span className="text-slate-300">/</span>
            <button
              type="button"
              onClick={() => onNavigate('intake')}
              className="text-left hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 rounded"
            >
              <span className="text-2xl font-semibold text-red-700 tabular-nums font-mono">
                {openExceptions}
              </span>
              <span className="ml-1.5 text-xs text-slate-600">Exception ค้าง</span>
            </button>
          </div>
          <p className="mt-2 text-xs text-slate-500">คลิกตัวเลขเพื่อเปิดหน้าตรวจสอบทันที</p>
        </div>
      </section>

      {/* Blueprint KPI Scorecard */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              ตัวชี้วัดคุณภาพระบบ (MVP Pilot KPI Scorecard)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              แสดงตัวตั้ง (Numerator), ตัวหาร (Denominator), ค่าจริง, เป้าหมาย และขนาดตัวอย่าง — หากตัวอย่างไม่ถึงเกณฑ์จะระบุสถานะ INSUFFICIENT SAMPLE
            </p>
          </div>
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            รอบวัดผล: ธ.ค. 2569 (Sandbox)
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-3 px-6">ตัวชี้วัด / สูตรคำนวณ</th>
                <th className="py-3 px-4 text-right">Numerator / Denominator</th>
                <th className="py-3 px-4 text-right">ค่าจริง</th>
                <th className="py-3 px-4 text-right">เป้าหมาย</th>
                <th className="py-3 px-4 text-right">เกณฑ์ตัวอย่าง</th>
                <th className="py-3 px-4">ผลการประเมิน</th>
                <th className="py-3 px-6">แหล่งหลักฐาน</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {data.kpis.map((kpi) => (
                <tr key={kpi.kpiCode} className="hover:bg-slate-50/70 transition-colors">
                  <td className="py-3.5 px-6">
                    <div className="font-medium text-slate-900">{kpi.name}</div>
                    <div className="text-xs text-slate-500 mt-0.5">
                      <span className="font-mono">{kpi.kpiCode}</span> · {kpi.formula}
                    </div>
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-700">
                    {kpi.numerator} / {kpi.denominator}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums font-semibold text-slate-900">
                    {kpi.actualValue} {kpi.unit}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-600">
                    {kpi.targetLabel}
                  </td>
                  <td className="py-3.5 px-4 text-right font-mono tabular-nums text-xs text-slate-500">
                    {kpi.sampleSize} / {kpi.minSampleRequired}
                  </td>
                  <td className="py-3.5 px-4">
                    <span className={`text-xs ${statusTextStyle(kpi.resultStatus)}`}>
                      {statusThaiLabel(kpi.resultStatus)}
                    </span>
                  </td>
                  <td className="py-3.5 px-6 text-xs text-slate-600">{kpi.evidenceSource}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Operational Snapshots */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">คำขอใบเสนอราคาล่าสุด</h3>
            <button
              type="button"
              onClick={() => onNavigate('requests')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              จัดการคำขอทั้งหมด
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.requests.slice(0, 5).map((req) => {
              const customer = data.customers.find((c) => c.id === req.customerId);
              const product = data.products.find((p) => p.id === req.productId);
              return (
                <div key={req.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-sm font-medium text-slate-900 truncate">
                      {customer?.fullName || 'ไม่ระบุลูกค้า'}
                    </div>
                    <div className="text-xs text-slate-500 truncate mt-0.5">
                      <span className="font-mono">{req.requestNo}</span> · {product?.productCode} ·{' '}
                      {req.source}
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <div className={`text-xs ${statusTextStyle(req.status)}`}>
                      {statusThaiLabel(req.status)}
                    </div>
                    <div className="text-xs text-slate-400 font-mono tabular-nums mt-0.5">
                      {formatDateTime(req.updatedAt)}
                    </div>
                  </div>
                </div>
              );
            })}
            {data.requests.length === 0 && (
              <div className="px-6 py-8 text-center text-sm text-slate-500">
                ยังไม่มีคำขอในขอบเขตสิทธิ์ของผู้ใช้นี้
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-900">ประวัติ Audit Log ล่าสุด</h3>
            <button
              type="button"
              onClick={() => onNavigate('audit')}
              className="text-xs font-medium text-blue-700 hover:underline whitespace-nowrap"
            >
              ดู Audit Log ทั้งหมด
            </button>
          </div>
          <div className="divide-y divide-slate-100">
            {data.auditLogs.slice(0, 5).map((log) => (
              <div key={log.id} className="px-6 py-3.5 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="text-sm font-medium text-slate-900 truncate font-mono">
                    {log.action}
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">
                    {log.actorName} ({log.actorRole}) · {log.entityType}/{log.entityId}
                  </div>
                </div>
                <div className="text-right shrink-0 text-xs text-slate-400 font-mono tabular-nums">
                  {formatDateTime(log.createdAt)}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
