import { useState, type FormEvent } from 'react';
import { CheckCircle2, ShieldCheck } from 'lucide-react';
import { ApiRequestError, brokerApi } from '../api/client';

const PRODUCT_OPTIONS = [
  { code: 'MOTOR-C1', label: 'ประกันรถยนต์ภาคสมัครใจ ชั้น 1 (MOTOR-C1)' },
  { code: 'MOTOR-C2P', label: 'ประกันรถยนต์ ชั้น 2+ (MOTOR-C2P)' },
  { code: 'HEALTH-STD', label: 'ประกันสุขภาพมาตรฐาน (HEALTH-STD)' },
  { code: 'FIRE-HOME', label: 'ประกันอัคคีภัยที่อยู่อาศัย (FIRE-HOME)' },
];

export function PublicIntakeView() {
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [nationalId, setNationalId] = useState('');
  const [productCode, setProductCode] = useState('MOTOR-C1');
  const [consentAccepted, setConsentAccepted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = useState<{ customerCode: string; requestNo: string } | null>(
    null,
  );

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const digits = nationalId.replace(/\D/g, '');
    if (digits.length !== 13) {
      setErrorMsg('กรุณากรอกเลขบัตรประชาชน / นิติบุคคล 13 หลักให้ครบถ้วน');
      return;
    }
    if (!consentAccepted) {
      setErrorMsg('กรุณากดยินยอมนโยบายคุ้มครองข้อมูลส่วนบุคคล (PDPA) ก่อนส่งข้อมูล');
      return;
    }

    setSubmitting(true);
    try {
      const res = await brokerApi.submitPublicIntake({
        fullName: fullName.trim(),
        phone: phone.trim(),
        email: email.trim(),
        nationalId: digits,
        productCode,
        consentAccepted,
      });
      setSubmittedRef({ customerCode: res.customerCode, requestNo: res.requestNo });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMsg(err.message);
      } else if (err instanceof Error) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg('ไม่สามารถส่งข้อมูลได้ กรุณาลองใหม่อีกครั้ง');
      }
    } finally {
      setSubmitting(false);
    }
  }

  if (submittedRef) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center space-y-4">
          <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
            <CheckCircle2 className="w-8 h-8" />
          </div>
          <h1 className="text-xl font-bold text-slate-900">ส่งข้อมูลเรียบร้อยแล้ว</h1>
          <p className="text-sm text-slate-600">
            เจ้าหน้าที่ได้รับคำขอของคุณแล้ว และจะติดต่อกลับพร้อมใบเสนอราคาโดยเร็วที่สุด
          </p>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-1">
            <div>
              รหัสคำขอ: <span className="font-mono font-semibold">{submittedRef.requestNo}</span>
            </div>
            <div>
              รหัสลูกค้า: <span className="font-mono font-semibold">{submittedRef.customerCode}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setSubmittedRef(null);
              setFullName('');
              setPhone('');
              setEmail('');
              setNationalId('');
              setConsentAccepted(false);
            }}
            className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold rounded-xl transition-colors"
          >
            ส่งคำขอเพิ่มเติม
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center p-4">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center space-y-2">
          <img src="/logo.png" alt="Insure Advice Broker" className="h-14 mx-auto object-contain" />
          <h1 className="text-xl font-bold text-slate-900">ขอใบเสนอราคาประกันภัย</h1>
          <p className="text-xs text-slate-500">
            กรอกข้อมูลเพื่อให้เจ้าหน้าที่ติดต่อกลับและจัดทำใบเสนอราคา
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 space-y-4">
          {errorMsg && (
            <div role="alert" className="px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {errorMsg}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="intake-name" className="block text-sm font-medium text-slate-700">
                ชื่อ-นามสกุล <span className="text-red-500">*</span>
              </label>
              <input
                id="intake-name"
                type="text"
                required
                placeholder="เช่น คุณสมชาย ใจดี"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="intake-phone" className="block text-sm font-medium text-slate-700">
                เบอร์โทรศัพท์ <span className="text-red-500">*</span>
              </label>
              <input
                id="intake-phone"
                type="tel"
                required
                placeholder="08x-xxx-xxxx"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="intake-email" className="block text-sm font-medium text-slate-700">
                อีเมล <span className="text-red-500">*</span>
              </label>
              <input
                id="intake-email"
                type="email"
                required
                placeholder="name@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="intake-nid" className="block text-sm font-medium text-slate-700">
                เลขบัตรประชาชน / นิติบุคคล (13 หลัก) <span className="text-red-500">*</span>
              </label>
              <input
                id="intake-nid"
                type="text"
                required
                maxLength={17}
                placeholder="13 หลัก"
                value={nationalId}
                onChange={(e) => setNationalId(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>

            <div className="space-y-1">
              <label htmlFor="intake-product" className="block text-sm font-medium text-slate-700">
                ผลิตภัณฑ์ที่สนใจ <span className="text-red-500">*</span>
              </label>
              <select
                id="intake-product"
                value={productCode}
                onChange={(e) => setProductCode(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm text-slate-900 bg-white border border-slate-300 rounded-xl focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {PRODUCT_OPTIONS.map((p) => (
                  <option key={p.code} value={p.code}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-slate-50 border border-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={consentAccepted}
                onChange={(e) => setConsentAccepted(e.target.checked)}
                className="mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
              />
              <span className="text-xs text-slate-600 leading-relaxed">
                ข้าพเจ้ายินยอมให้ Insure Advice Broker เก็บรวบรวมและใช้ข้อมูลส่วนบุคคลเพื่อจัดทำใบเสนอราคาตามนโยบาย PDPA
              </span>
            </label>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-semibold rounded-xl shadow-sm transition-colors flex items-center justify-center gap-2"
            >
              <ShieldCheck className="w-4 h-4" />
              {submitting ? 'กำลังส่งข้อมูล...' : 'ส่งข้อมูลขอใบเสนอราคา'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
