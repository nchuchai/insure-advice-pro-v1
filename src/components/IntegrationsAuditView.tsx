import { useState } from 'react';
import { brokerApi, type WorkspaceSnapshot } from '../api/client';
import { formatDateTime, statusTextStyle } from '../utils/format';

interface IntegrationsAuditViewProps {
  token: string;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onError: (err: unknown) => void;
  onNotice: (msg: string) => void;
}

export function IntegrationsAuditView({
  token,
  data,
  onRefresh,
  onError,
  onNotice,
}: IntegrationsAuditViewProps) {
  const [lineTarget, setLineTarget] = useState('LINE_GROUP_BROKERS');
  const [lineMsg, setLineMsg] = useState('');

  async function handleSendLine(e: React.FormEvent) {
    e.preventDefault();
    try {
      await brokerApi.sendLineNotification(token, lineTarget, lineMsg);
      setLineMsg('');
      await onRefresh();
      onNotice('สร้าง LINE Notification Job และบันทึกผลการส่งเรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleSyncSheets() {
    try {
      await brokerApi.syncGoogleSheets(token);
      await onRefresh();
      onNotice('ซิงค์ข้อมูลรายงานไปที่ Google Sheets (Deduplicated) เรียบร้อยแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  function handleDownloadCsv() {
    const header = ['sale_id', 'external_reference', 'sale_date', 'premium_amount', 'status'].join(',');
    const rows = data.sales.map((s) =>
      [s.id, s.externalReference, s.saleDate, s.premiumAmount, s.status].join(','),
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `insure-advice-sales-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* LINE & Google Sheets Integration Controls */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <form
          onSubmit={handleSendLine}
          className="bg-white border border-slate-200 rounded-lg p-6 space-y-4"
        >
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              LINE Notification Outbox (FR-014)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ส่งแจ้งเตือนสถานะงานผ่าน Backend Queue (ไม่เก็บ Token ฝั่ง Client)
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <select
              value={lineTarget}
              onChange={(e) => setLineTarget(e.target.value)}
              className="px-3 py-2 text-xs border border-slate-300 rounded-md"
            >
              <option value="LINE_GROUP_BROKERS">กลุ่ม Broker</option>
              <option value="LINE_GROUP_ADMIN">กลุ่ม Admin Approval</option>
              <option value="LINE_GROUP_OPS">กลุ่ม Operations</option>
            </select>
            <input
              type="text"
              required
              value={lineMsg}
              onChange={(e) => setLineMsg(e.target.value)}
              placeholder="ข้อความแจ้งเตือนงาน..."
              className="sm:col-span-2 px-3 py-2 text-sm border border-slate-300 rounded-md"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
            >
              ส่งแจ้งเตือนผ่าน LINE API
            </button>
          </div>
        </form>

        <div className="bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-4">
          <div>
            <h2 className="text-sm font-semibold text-slate-900">
              Google Sheets Reporting & Export (FR-015)
            </h2>
            <p className="text-xs text-slate-500 mt-1">
              ใช้ Google Sheets สำหรับรายงานและ Export เท่านั้น โดยยึด PostgreSQL/Backend เป็น Single Source of Truth พร้อม Deduplication ด้วย Sale ID
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleSyncSheets}
              className="px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md"
            >
              ซิงค์ไป Google Sheets ตอนนี้
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md"
            >
              ดาวน์โหลดรายงาน CSV
            </button>
          </div>
        </div>
      </div>

      {/* Notification Queue Log */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200">
          <h3 className="text-sm font-semibold text-slate-900">
            Outbox & Notification Jobs ({data.notificationJobs.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-2.5 px-6">ช่องทาง / Template</th>
                <th className="py-2.5 px-4">รายละเอียด</th>
                <th className="py-2.5 px-4">ผลตอบกลับจาก Provider</th>
                <th className="py-2.5 px-4">สถานะ</th>
                <th className="py-2.5 px-6 text-right">เวลา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs">
              {data.notificationJobs.map((job) => (
                <tr key={job.id}>
                  <td className="py-3 px-6">
                    <div className="font-mono font-semibold text-slate-900">{job.channel}</div>
                    <div className="text-slate-500 mt-0.5">{job.recipientRef}</div>
                  </td>
                  <td className="py-3 px-4 text-slate-800 max-w-md">{job.messagePreview}</td>
                  <td className="py-3 px-4 font-mono text-slate-600">
                    {job.providerResponse || '-'}
                  </td>
                  <td className="py-3 px-4">
                    <span className={statusTextStyle(job.status)}>{job.status}</span>
                  </td>
                  <td className="py-3 px-6 text-right font-mono text-slate-500 tabular-nums">
                    {formatDateTime(job.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Immutable Audit Log */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">
              Immutable Audit Log (FR-017 · ห้ามแก้ไข/ลบ)
            </h3>
            <p className="text-xs text-slate-500 mt-0.5">
              บันทึกทุกเหตุการณ์สำคัญรวมถึงการถูกปฏิเสธสิทธิ์ (ACCESS_DENIED) พร้อม Before/After JSON และ Correlation ID
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500">{data.auditLogs.length} events</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 text-xs font-medium text-slate-500 bg-slate-50/70">
                <th className="py-2.5 px-6">เหตุการณ์ (Action) / Entity</th>
                <th className="py-2.5 px-4">ผู้ดำเนินการ</th>
                <th className="py-2.5 px-4">Before / After Snapshot</th>
                <th className="py-2.5 px-4">Correlation ID</th>
                <th className="py-2.5 px-6 text-right">เวลา</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-xs align-top">
              {data.auditLogs.map((log) => (
                <tr key={log.id}>
                  <td className="py-3 px-6">
                    <div
                      className={`font-mono font-semibold ${
                        log.action.includes('DENIED') || log.action.includes('BLOCKED')
                          ? 'text-red-700'
                          : 'text-slate-900'
                      }`}
                    >
                      {log.action}
                    </div>
                    <div className="font-mono text-slate-500 mt-0.5">
                      {log.entityType} / {log.entityId}
                    </div>
                  </td>
                  <td className="py-3 px-4">
                    <div className="font-medium text-slate-900">{log.actorName}</div>
                    <div className="font-mono text-slate-500 mt-0.5">{log.actorRole}</div>
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-600 max-w-md break-all">
                    {log.beforeJson && <div>Before: {JSON.stringify(log.beforeJson)}</div>}
                    {log.afterJson && <div>After: {JSON.stringify(log.afterJson)}</div>}
                  </td>
                  <td className="py-3 px-4 font-mono text-[11px] text-slate-500">
                    {log.correlationId.slice(0, 18)}...
                  </td>
                  <td className="py-3 px-6 text-right font-mono text-slate-500 tabular-nums">
                    {formatDateTime(log.createdAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
