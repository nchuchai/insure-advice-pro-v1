import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  CheckSquare,
  FileSpreadsheet,
  Inbox,
  LogOut,
  Menu,
  RotateCcw,
  ShieldCheck,
  Users,
  X,
} from 'lucide-react';
import { ApiRequestError, brokerApi, type WorkspaceSnapshot } from './api/client';
import { LoginView } from './components/LoginView';
import { OverviewKpiView } from './components/OverviewKpiView';
import { PublicIntakeView } from './components/PublicIntakeView';
import type { UserAccount } from './types/broker';

const EmailApprovalGateView = lazy(() =>
  import('./components/EmailApprovalGateView').then((m) => ({ default: m.EmailApprovalGateView })),
);
const IntakeCustomersView = lazy(() =>
  import('./components/IntakeCustomersView').then((m) => ({ default: m.IntakeCustomersView })),
);
const IntegrationsAuditView = lazy(() =>
  import('./components/IntegrationsAuditView').then((m) => ({ default: m.IntegrationsAuditView })),
);
const RequestsQuotationsView = lazy(() =>
  import('./components/RequestsQuotationsView').then((m) => ({ default: m.RequestsQuotationsView })),
);
const SalesCommissionView = lazy(() =>
  import('./components/SalesCommissionView').then((m) => ({ default: m.SalesCommissionView })),
);

type NavKey = 'overview' | 'intake' | 'requests' | 'email' | 'sales' | 'audit';

const NAV_ITEMS: Array<{ key: NavKey; label: string; icon: typeof BarChart3 }> = [
  { key: 'overview', label: 'ภาพรวมและ KPI', icon: BarChart3 },
  { key: 'intake', label: 'ลูกค้า & Exception', icon: Users },
  { key: 'requests', label: 'คำขอ & ใบเสนอราคา', icon: Inbox },
  { key: 'email', label: 'Email Approval Gate', icon: CheckSquare },
  { key: 'sales', label: 'ยอดขาย กรมธรรม์ & ค่านายหน้า', icon: FileSpreadsheet },
  { key: 'audit', label: 'LINE / Sheets & Audit', icon: ShieldCheck },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavKey>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [demoUsers, setDemoUsers] = useState<UserAccount[]>([]);
  const [token, setToken] = useState<string>(
    () => localStorage.getItem('insure_advice_token') || '',
  );
  const [workspace, setWorkspace] = useState<WorkspaceSnapshot | null>(null);
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('insure_advice_token')));

  const [notice, setNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<{
    code: string;
    message: string;
    details?: Array<{ field?: string; reason: string }>;
    correlationId?: string;
  } | null>(null);

  const handleError = useCallback((err: unknown) => {
    setNotice(null);
    if (err instanceof ApiRequestError) {
      setErrorBanner({
        code: err.code,
        message: err.message,
        details: err.details,
        correlationId: err.correlationId,
      });
    } else if (err instanceof Error) {
      setErrorBanner({ code: 'CLIENT_ERROR', message: err.message });
    } else {
      setErrorBanner({ code: 'UNKNOWN_ERROR', message: 'เกิดข้อผิดพลาดที่ไม่ทราบสาเหตุ' });
    }
  }, []);

  const handleNotice = useCallback((msg: string) => {
    setErrorBanner(null);
    setNotice(msg);
  }, []);

  const loadWorkspace = useCallback(
    async (activeToken: string) => {
      try {
        const snap = await brokerApi.getWorkspace(activeToken);
        setWorkspace(snap);
        setDemoUsers(snap.users);
      } catch (err) {
        handleError(err);
      } finally {
        setLoading(false);
      }
    },
    [handleError],
  );

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    loadWorkspace(token);
  }, [loadWorkspace, token]);

  function handleLoginSuccess(newToken: string) {
    localStorage.setItem('insure_advice_token', newToken);
    setErrorBanner(null);
    setToken(newToken);
  }

  function handleLogout() {
    localStorage.removeItem('insure_advice_token');
    setToken('');
    setWorkspace(null);
    setNotice(null);
    setErrorBanner(null);
  }

  async function handleSwitchRole(userId: string) {
    try {
      setErrorBanner(null);
      const res = await brokerApi.switchRole(userId);
      localStorage.setItem('insure_advice_token', res.accessToken);
      setToken(res.accessToken);
      await loadWorkspace(res.accessToken);
      setNotice(`สลับผู้ใช้งานเป็น ${res.user.fullName} (สิทธิ์: ${res.user.role}) แล้ว`);
    } catch (err) {
      handleError(err);
    }
  }

  async function handleResetDemo() {
    try {
      const res = await brokerApi.resetDemo(token);
      await loadWorkspace(token);
      handleNotice(res.message);
    } catch (err) {
      handleError(err);
    }
  }

  const activeNav = NAV_ITEMS.find((item) => item.key === activeTab)!;

  if (typeof window !== 'undefined' && window.location.pathname === '/intake') {
    return <PublicIntakeView />;
  }

  if (!token) {
    return <LoginView onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-blue-950 text-white border-r border-blue-900">
        <div className="h-16 px-4 flex items-center border-b border-blue-900">
          <div className="bg-white/95 px-2.5 py-1 rounded-lg">
            <img src="/logo.png" alt="Insure Advice Broker" className="h-8 object-contain" />
          </div>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="เมนูหลัก">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-blue-800 text-white'
                    : 'text-blue-100 hover:bg-blue-900 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* RBAC Role Switcher for Testing */}
        <div className="p-4 border-t border-blue-900 bg-blue-900/50 space-y-2.5">
          <label
            htmlFor="role-switcher"
            className="block text-xs font-semibold text-blue-100"
          >
            ทดสอบสิทธิ์ผู้ใช้งาน (RBAC)
          </label>
          <select
            id="role-switcher"
            value={workspace?.actor.id || ''}
            onChange={(e) => handleSwitchRole(e.target.value)}
            className="w-full px-2.5 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md focus:outline-none focus:ring-2 focus:ring-blue-600"
          >
            {demoUsers.map((u) => (
              <option key={u.id} value={u.id}>
                [{u.role}] {u.fullName}
              </option>
            ))}
          </select>
          {workspace && (
            <div className="text-[11px] text-slate-500 leading-relaxed">
              <div>{workspace.actor.roleLabel}</div>
              <div className="font-mono mt-0.5">
                MFA: {workspace.actor.mfaEnabled ? 'Enabled' : 'Disabled'} · Token Active
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-72 max-w-full bg-blue-950 text-white h-full flex flex-col border-r border-blue-900 z-10">
            <div className="h-16 px-4 flex items-center justify-between border-b border-blue-900">
              <div className="bg-white/95 px-2.5 py-1 rounded-lg">
                <img src="/logo.png" alt="Insure Advice Broker" className="h-8 object-contain" />
              </div>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-2 text-blue-200 hover:text-white"
                aria-label="ปิดเมนู"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-4 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.key);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md ${
                      isActive ? 'bg-blue-800 text-white' : 'text-blue-100 hover:bg-blue-900 hover:text-white'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
            <div className="p-4 border-t border-blue-900 bg-blue-900/50">
              <select
                aria-label="สลับบทบาทผู้ใช้งาน"
                value={workspace?.actor.id || ''}
                onChange={(e) => handleSwitchRole(e.target.value)}
                className="w-full px-2.5 py-2 text-xs text-slate-900 bg-white border border-slate-300 rounded-md"
              >
                {demoUsers.map((u) => (
                  <option key={u.id} value={u.id}>
                    [{u.role}] {u.fullName}
                  </option>
                ))}
              </select>
            </div>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on Left, Active Context & 1 Action on Right */}
        <header className="h-16 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900"
              aria-label="เปิดเมนู"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="text-sm text-slate-500 truncate">
              <span>Insure Advice Broker</span>
              <span className="mx-2 text-slate-300">/</span>
              <span className="font-semibold text-slate-900">{activeNav.label}</span>
            </div>
          </div>

          <div className="flex items-center gap-4 shrink-0">
            {workspace && (
              <div className="hidden md:block text-xs text-slate-600 whitespace-nowrap">
                {workspace.actor.fullName} ·{' '}
                <span className="font-mono font-semibold text-slate-900">
                  {workspace.actor.role}
                </span>
              </div>
            )}
            {import.meta.env.DEV && (
              <button
                type="button"
                onClick={handleResetDemo}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                รีเซ็ตข้อมูลทดสอบ
              </button>
            )}
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              ออกจากระบบ
            </button>
          </div>
        </header>

        {/* Main Viewport */}
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto space-y-6">
          {/* Structured API Error / RBAC Alert */}
          {errorBanner && (
            <div
              role="alert"
              className="bg-red-50 border border-red-200 rounded-lg px-5 py-3.5 flex items-start justify-between gap-4"
            >
              <div className="text-sm text-red-900">
                <div className="font-semibold">
                  <span className="font-mono">{errorBanner.code}</span> — {errorBanner.message}
                </div>
                {errorBanner.details && errorBanner.details.length > 0 && (
                  <ul className="mt-1.5 space-y-0.5 text-xs text-red-800">
                    {errorBanner.details.map((d, idx) => (
                      <li key={idx}>
                        {d.field ? <span className="font-mono font-semibold">{d.field}: </span> : null}
                        <span>{d.reason}</span>
                      </li>
                    ))}
                  </ul>
                )}
                {errorBanner.correlationId && (
                  <div className="text-xs font-mono text-red-700 mt-1">
                    Correlation ID: {errorBanner.correlationId}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => setErrorBanner(null)}
                className="text-xs font-medium text-red-700 hover:text-red-900 shrink-0"
              >
                ปิด
              </button>
            </div>
          )}

          {/* Action Notice */}
          {notice && (
            <div
              role="status"
              className="bg-emerald-50 border border-emerald-200 rounded-lg px-5 py-3 flex items-center justify-between gap-4"
            >
              <span className="text-sm text-emerald-900">{notice}</span>
              <button
                type="button"
                onClick={() => setNotice(null)}
                className="text-xs font-medium text-emerald-700 hover:text-emerald-900 shrink-0"
              >
                ปิด
              </button>
            </div>
          )}

          {loading || !workspace ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div key={i} className="h-28 bg-white border border-slate-200 rounded-lg animate-pulse" />
                ))}
              </div>
              <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
            </div>
          ) : (
            <Suspense
              fallback={
                <div className="h-64 bg-white border border-slate-200 rounded-lg animate-pulse" />
              }
            >
              {activeTab === 'overview' && (
                <OverviewKpiView data={workspace} onNavigate={(tab) => setActiveTab(tab)} />
              )}
              {activeTab === 'intake' && (
                <IntakeCustomersView
                  token={token}
                  data={workspace}
                  onRefresh={() => loadWorkspace(token)}
                  onError={handleError}
                  onNotice={handleNotice}
                />
              )}
              {activeTab === 'requests' && (
                <RequestsQuotationsView
                  token={token}
                  data={workspace}
                  onRefresh={() => loadWorkspace(token)}
                  onError={handleError}
                  onNotice={handleNotice}
                  onGoToEmail={() => setActiveTab('email')}
                />
              )}
              {activeTab === 'email' && (
                <EmailApprovalGateView
                  token={token}
                  data={workspace}
                  onRefresh={() => loadWorkspace(token)}
                  onError={handleError}
                  onNotice={handleNotice}
                />
              )}
              {activeTab === 'sales' && (
                <SalesCommissionView
                  token={token}
                  data={workspace}
                  onRefresh={() => loadWorkspace(token)}
                  onError={handleError}
                  onNotice={handleNotice}
                />
              )}
              {activeTab === 'audit' && (
                <IntegrationsAuditView
                  token={token}
                  data={workspace}
                  onRefresh={() => loadWorkspace(token)}
                  onError={handleError}
                  onNotice={handleNotice}
                />
              )}
            </Suspense>
          )}
        </main>
      </div>
    </div>
  );
}
