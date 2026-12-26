import { useState } from 'react';
import { brokerApi, type WorkspaceSnapshot } from '../api/client';
import { formatDateTime, statusTextStyle, statusThaiLabel } from '../utils/format';

interface EmailApprovalGateViewProps {
  token: string;
  data: WorkspaceSnapshot;
  onRefresh: () => Promise<void>;
  onError: (err: unknown) => void;
  onNotice: (msg: string) => void;
}

export function EmailApprovalGateView({
  token,
  data,
  onRefresh,
  onError,
  onNotice,
}: EmailApprovalGateViewProps) {
  const [selectedId, setSelectedId] = useState<string>(data.emailDrafts[0]?.id || '');
  const [editMode, setEditMode] = useState(false);
  const [editSubject, setEditSubject] = useState('');
  const [editBody, setEditBody] = useState('');
  const [approvalReason, setApprovalReason] = useState('');
  const [rejectReason, setRejectReason] = useState('');

  const activeDraft =
    data.emailDrafts.find((d) => d.id === selectedId) || data.emailDrafts[0] || null;
  const draftApprovals = activeDraft
    ? data.emailApprovals.filter((a) => a.draftId === activeDraft.id)
    : [];

  function enterEditMode() {
    if (!activeDraft) return;
    setEditSubject(activeDraft.subject);
    setEditBody(activeDraft.body);
    setEditMode(true);
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!activeDraft) return;
    try {
      const res = await brokerApi.updateEmailDraft(token, activeDraft.id, {
        subject: editSubject,
        body: editBody,
        submitForApproval: true,
      });
      setEditMode(false);
      await onRefresh();
      onNotice(
        res.approvalInvalidated
          ? 'บันทึกการแก้ไขแล้ว: Content Hash เปลี่ยนแปลง ระบบยกเลิก Approval เดิมและส่งตรวจใหม่ตามกฎ Security!'
          : 'อัปเดต Draft และคำนวณ Content Hash ใหม่เรียบร้อยแล้ว',
      );
    } catch (err) {
      onError(err);
    }
  }

  async function handleApprove() {
    if (!activeDraft) return;
    try {
      await brokerApi.approveEmailDraft(token, activeDraft.id, {
        reason: approvalReason || 'ตรวจสอบผู้รับ เนื้อหา และไฟล์แนบถูกต้องแล้ว',
        expectedHash: activeDraft.contentHash,
      });
      setApprovalReason('');
      await onRefresh();
      onNotice('Admin อนุมัติ Draft พร้อมบันทึก Content Hash เรียบร้อย (พร้อมส่งผ่าน Send Gate)');
    } catch (err) {
      onError(err);
    }
  }

  async function handleReject() {
    if (!activeDraft) return;
    try {
      await brokerApi.rejectEmailDraft(token, activeDraft.id, rejectReason);
      setRejectReason('');
      await onRefresh();
      onNotice('ปฏิเสธ Draft พร้อมบันทึกเหตุผลแล้ว');
    } catch (err) {
      onError(err);
    }
  }

  async function handleSend(customKey?: string) {
    if (!activeDraft) return;
    try {
      const res = await brokerApi.sendEmailDraft(
        token,
        activeDraft.id,
        customKey || `send-${activeDraft.id}-v${activeDraft.version}`,
      );
      await onRefresh();
      if (res.status === 'IDEMPOTENT_REPLAY') {
        onNotice(String(res.message));
      } else {
        onNotice(`ส่งอีเมลสำเร็จผ่าน Send Gate (Message ID: ${res.draft.providerMessageId})`);
      }
    } catch (err) {
      onError(err);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg px-6 py-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Email Approval Gate & Send Gate (FR-011, FR-012, FR-013)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            อีเมลทุกฉบับต้องมี Admin Approval ที่ผูกกับ SHA-256 Content Hash · หากแก้ไขหลังอนุมัติ Hash จะเปลี่ยนและถูกบังคับอนุมัติใหม่ทันที
          </p>
        </div>
        <span className="text-xs font-medium text-slate-600">
          สิทธิ์ปัจจุบัน: <span className="font-mono text-slate-900">{data.actor.role}</span>
        </span>
      </div>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Draft List */}
        <div className="xl:col-span-4 bg-white border border-slate-200 rounded-lg divide-y divide-slate-100">
          <div className="px-5 py-3.5 border-b border-slate-200 text-sm font-semibold text-slate-900">
            รายการ Email Drafts ({data.emailDrafts.length})
          </div>
          {data.emailDrafts.map((d) => {
            const isSelected = activeDraft?.id === d.id;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => {
                  setSelectedId(d.id);
                  setEditMode(false);
                }}
                className={`w-full text-left px-5 py-4 transition-colors ${
                  isSelected ? 'bg-blue-50/70' : 'hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs text-slate-500">
                    {d.id} · v{d.version}
                  </span>
                  <span className={`text-xs ${statusTextStyle(d.status)}`}>
                    {statusThaiLabel(d.status)}
                  </span>
                </div>
                <div className="mt-1 text-sm font-medium text-slate-900 line-clamp-2">
                  {d.subject}
                </div>
                <div className="mt-1 text-xs text-slate-500 truncate">ถึง: {d.to.join(', ')}</div>
              </button>
            );
          })}
        </div>

        {/* Inspection & Gate Controls */}
        <div className="xl:col-span-8 space-y-6">
          {activeDraft ? (
            <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <div className="text-xs text-slate-500 font-mono">
                    {activeDraft.entityType} / {activeDraft.entityId} · Version {activeDraft.version}
                  </div>
                  <h3 className="text-base font-semibold text-slate-900 mt-1">
                    {activeDraft.subject}
                  </h3>
                  <div className="text-xs text-slate-600 mt-1">
                    ถึง: <span className="font-mono">{activeDraft.to.join(', ')}</span>
                    {activeDraft.cc.length > 0 ? ` · CC: ${activeDraft.cc.join(', ')}` : ''}
                  </div>
                </div>
                <div className="text-right">
                  <div className={`text-sm ${statusTextStyle(activeDraft.status)}`}>
                    {statusThaiLabel(activeDraft.status)}
                  </div>
                  <div className="text-xs text-slate-400 font-mono mt-0.5">
                    อัปเดต {formatDateTime(activeDraft.updatedAt)}
                  </div>
                </div>
              </div>

              {/* Hash Verification Strip */}
              <div className="bg-slate-50 border border-slate-200 rounded-md p-4 space-y-2 text-xs font-mono">
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-slate-500">Current SHA-256 Content Hash:</span>
                  <span className="text-slate-900 break-all">{activeDraft.contentHash}</span>
                </div>
                <div className="flex flex-wrap justify-between gap-2">
                  <span className="text-slate-500">Approved Hash Snapshot:</span>
                  <span
                    className={
                      activeDraft.approvedContentHash === activeDraft.contentHash
                        ? 'text-emerald-700 break-all'
                        : 'text-amber-700 break-all'
                    }
                  >
                    {activeDraft.approvedContentHash || 'ยังไม่ได้รับการอนุมัติ'}
                  </span>
                </div>
                {activeDraft.providerMessageId && (
                  <div className="flex flex-wrap justify-between gap-2">
                    <span className="text-slate-500">Provider Message ID:</span>
                    <span className="text-emerald-700">{activeDraft.providerMessageId}</span>
                  </div>
                )}
              </div>

              {/* Preview or Edit */}
              {editMode ? (
                <form onSubmit={handleSaveEdit} className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">หัวข้ออีเมล</label>
                    <input
                      type="text"
                      required
                      value={editSubject}
                      onChange={(e) => setEditSubject(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-700 mb-1">เนื้อหาอีเมล</label>
                    <textarea
                      rows={7}
                      required
                      value={editBody}
                      onChange={(e) => setEditBody(e.target.value)}
                      className="w-full px-3 py-2 text-sm border border-slate-300 rounded-md"
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setEditMode(false)}
                      className="px-3.5 py-2 text-xs font-medium text-slate-600"
                    >
                      ยกเลิก
                    </button>
                    <button
                      type="submit"
                      className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-md"
                    >
                      บันทึกเวอร์ชันใหม่ (Re-Hash & รออนุมัติใหม่)
                    </button>
                  </div>
                </form>
              ) : (
                <div className="space-y-3">
                  <div className="border border-slate-200 rounded-md p-4 bg-white text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {activeDraft.body}
                  </div>
                  {activeDraft.attachments.length > 0 && (
                    <div className="text-xs text-slate-600">
                      ไฟล์แนบ:{' '}
                      {activeDraft.attachments.map((att) => (
                        <span key={att.name} className="font-mono text-slate-800">
                          {att.name} ({att.sizeKb} KB · SHA-256 {att.sha256.slice(0, 12)}...)
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* Gate Actions */}
              {!editMode && (
                <div className="pt-4 border-t border-slate-200 space-y-4">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={approvalReason}
                        onChange={(e) => setApprovalReason(e.target.value)}
                        placeholder="หมายเหตุการอนุมัติ (Admin/Super Admin)"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={handleApprove}
                        className="px-3.5 py-2 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md whitespace-nowrap"
                      >
                        Admin Approve
                      </button>
                    </div>
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="เหตุผลการปฏิเสธ (อย่างน้อย 5 ตัวอักษร)"
                        className="flex-1 px-3 py-2 text-xs border border-slate-300 rounded-md"
                      />
                      <button
                        type="button"
                        onClick={handleReject}
                        className="px-3.5 py-2 text-xs font-medium text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md whitespace-nowrap"
                      >
                        Reject
                      </button>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="flex items-center gap-2">
                      {activeDraft.status !== 'SENT' && (
                        <button
                          type="button"
                          onClick={enterEditMode}
                          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md whitespace-nowrap"
                        >
                          แก้ไขเนื้อหา (ทดสอบ Hash Invalidation)
                        </button>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => handleSend()}
                      className="px-4 py-2 text-xs font-medium text-white bg-blue-800 hover:bg-blue-900 rounded-md whitespace-nowrap"
                    >
                      {activeDraft.status === 'SENT'
                        ? 'ทดสอบส่งซ้ำ (Idempotency Check)'
                        : 'ส่งอีเมลผ่าน Send Gate'}
                    </button>
                  </div>
                </div>
              )}

              {/* Approval Decision History */}
              {draftApprovals.length > 0 && (
                <div className="pt-4 border-t border-slate-200">
                  <h4 className="text-xs font-semibold text-slate-700 mb-2">ประวัติการพิจารณาอนุมัติ</h4>
                  <div className="space-y-2">
                    {draftApprovals.map((apr) => {
                      const approver = data.users.find((u) => u.id === apr.approverId);
                      return (
                        <div
                          key={apr.id}
                          className="text-xs flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded px-3 py-2"
                        >
                          <div>
                            <span className={statusTextStyle(apr.decision)}>
                              {statusThaiLabel(apr.decision)}
                            </span>{' '}
                            โดย {approver?.fullName || apr.approverId} (v{apr.draftVersion}) — {apr.reason}
                          </div>
                          <span className="font-mono text-slate-400">{formatDateTime(apr.decidedAt)}</span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="bg-white border border-slate-200 rounded-lg p-12 text-center text-sm text-slate-500">
              ไม่มี Email Draft ในระบบ
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
