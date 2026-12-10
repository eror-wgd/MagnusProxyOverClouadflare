import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  AddressMode,
  GeneratedWorkerBundle,
  ObfuscationMode,
  ProxyConfig,
  SecretType,
} from '../types/proxy';
import {
  buildFinalSecret,
  buildTelegramProxyLinks,
  detectAddressKind,
  generateRandomHex,
  generateXorKey,
  isValidIPv6,
} from '../utils/network';

interface ConfiguratorPanelProps {
  config: ProxyConfig;
  bundle: GeneratedWorkerBundle;
  onChange: (next: ProxyConfig) => void;
  onSaveProfile: (label?: string, deployedUrl?: string) => void;
  onGoToCode: () => void;
}

export const ConfiguratorPanel: React.FC<ConfiguratorPanelProps> = ({
  config,
  bundle,
  onChange,
  onSaveProfile,
  onGoToCode,
}) => {
  const [showAdminToken, setShowAdminToken] = useState(false);
  const [showCfToken, setShowCfToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [previewStack, setPreviewStack] = useState<'ipv4' | 'ipv6'>('ipv4');
  const [qrSvg, setQrSvg] = useState<string>('');

  const [verifyLoading, setVerifyLoading] = useState(false);
  const [verifyResult, setVerifyResult] = useState<{
    ok: boolean;
    message: string;
  } | null>(null);

  const [deployLoading, setDeployLoading] = useState(false);
  const [createKvIfMissing, setCreateKvIfMissing] = useState(true);
  const [deployResult, setDeployResult] = useState<{
    ok: boolean;
    message: string;
    workerUrl?: string;
    kvId?: string;
  } | null>(null);

  const finalSecret = buildFinalSecret(
    config.secretType,
    config.secretHex,
    config.fakeTlsDomain
  );

  const activeServer =
    config.addressMode === 'ipv6'
      ? config.ipv6Address
      : config.addressMode === 'dual' && previewStack === 'ipv6'
      ? config.ipv6Address
      : config.ipv4Address;

  const links = buildTelegramProxyLinks(
    activeServer || '127.0.0.1',
    config.port || 443,
    finalSecret
  );

  useEffect(() => {
    if (config.addressMode === 'ipv6') setPreviewStack('ipv6');
    else if (config.addressMode === 'ipv4') setPreviewStack('ipv4');
  }, [config.addressMode]);

  useEffect(() => {
    let active = true;
    QRCode.toString(links.tgUrl, {
      type: 'svg',
      margin: 1,
      width: 152,
      color: { dark: '#0f172a', light: '#ffffff' },
    })
      .then((svg) => {
        if (active) setQrSvg(svg);
      })
      .catch(() => {
        if (active) setQrSvg('');
      });
    return () => {
      active = false;
    };
  }, [links.tgUrl]);

  const updateField = <K extends keyof ProxyConfig>(key: K, value: ProxyConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleCopy = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleDownload = (content: string, filename: string) => {
    const blob = new Blob([content], { type: 'application/javascript;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const ipv4Kind = detectAddressKind(config.ipv4Address);
  const ipv4Valid = ipv4Kind === 'ipv4' || ipv4Kind === 'domain';
  const ipv6Valid = isValidIPv6(config.ipv6Address);
  const secretValid = /^[0-9a-fA-F]{32}$/.test(config.secretHex);

  const handleVerifyToken = async () => {
    setVerifyLoading(true);
    setVerifyResult(null);
    try {
      const res = await fetch('/api/cloudflare/verify', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          accountId: config.cfAccountId,
          apiToken: config.cfApiToken,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setVerifyResult({ ok: false, message: data.error || 'توکن یا Account ID نامعتبر است.' });
      } else {
        setVerifyResult({
          ok: true,
          message: data.subdomain
            ? `اتصال تأیید شد · زیردامنه: ${data.subdomain}.workers.dev`
            : 'اتصال با حساب کلادفلر برقرار شد.',
        });
      }
    } catch {
      setVerifyResult({ ok: false, message: 'خطا در برقراری ارتباط با سرور.' });
    } finally {
      setVerifyLoading(false);
    }
  };

  const handleDirectDeploy = async () => {
    setDeployLoading(true);
    setDeployResult(null);
    try {
      const res = await fetch('/api/cloudflare/deploy', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          accountId: config.cfAccountId,
          apiToken: config.cfApiToken,
          workerName: config.cfWorkerName || 'tg-proxy-deployer',
          scriptContent: bundle.obfuscatedCode,
          kvNamespaceId: config.cfKvNamespaceId,
          createKvIfMissing,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setDeployResult({
          ok: false,
          message: data.error || 'دیپلوی ورکر ناموفق بود.',
        });
      } else {
        if (data.kvNamespaceId && data.kvNamespaceId !== config.cfKvNamespaceId) {
          onChange({ ...config, cfKvNamespaceId: data.kvNamespaceId });
        }
        onSaveProfile(config.proxyName || config.cfWorkerName, data.workerUrl);
        setDeployResult({
          ok: true,
          message: 'نسخه مبهم‌سازی‌شده ورکر با موفقیت روی کلادفلر دیپلوی شد و اطلاعات ذخیره گردید.',
          workerUrl: data.workerUrl,
          kvId: data.kvNamespaceId,
        });
      }
    } catch {
      setDeployResult({ ok: false, message: 'خطای شبکه هنگام دیپلوی به کلادفلر.' });
    } finally {
      setDeployLoading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      {/* Main Configuration Column */}
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Section 01 */}
        <div>
          <div className="flex items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ۰۱. مشخصات ورکر و امنیت دسترسی
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                تعیین عنوان پروکسی، توکن مدیریت جهت ویرایش بعدی و نحوه نمایش اولیه ورکر
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSaveProfile()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              ذخیره در لیست قبلی
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                عنوان پروکسی
              </label>
              <input
                type="text"
                value={config.proxyName}
                onChange={(e) => updateField('proxyName', e.target.value)}
                placeholder="مثلاً: پروکسی پرسرعت کلادفلر"
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                توکن دسترسی مدیریت (Admin Token)
              </label>
              <div className="flex items-center gap-2">
                <div className="relative flex-1">
                  <input
                    type={showAdminToken ? 'text' : 'password'}
                    dir="ltr"
                    value={config.adminToken}
                    onChange={(e) => updateField('adminToken', e.target.value)}
                    placeholder="حداقل ۴ کاراکتر"
                    className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminToken((v) => !v)}
                    aria-label="نمایش یا مخفی کردن توکن مدیریت"
                    className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                  >
                    {showAdminToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => updateField('adminToken', generateRandomHex(8))}
                  title="تولید توکن تصادفی"
                  className="px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  تولید
                </button>
              </div>
            </div>

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نمای شروع ورکر پس از دیپلوی
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => updateField('startInDeployerMode', true)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    config.startInDeployerMode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  نمای اول: فرم دیپلویر (دریافت اطلاعات و سپس قفل صفحه)
                </button>
                <button
                  type="button"
                  onClick={() => updateField('startInDeployerMode', false)}
                  className={`px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                    !config.startInDeployerMode
                      ? 'bg-white text-slate-900 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  نمای آماده: انتشار مستقیم صفحه پروکسی با مقادیر فعلی
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Section 02 */}
        <div className="pt-6 border-t border-slate-200">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            ۰۲. آدرس سرور (IPv4 و IPv6) و پورت
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            پشتیبانی از IPv4، IPv6 یا هر دو به صورت هم‌زمان (Dual-Stack) برای اتصال تلگرام
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                حالت آدرس‌دهی
              </label>
              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                {(
                  [
                    { id: 'ipv4', label: 'IPv4 / دامنه' },
                    { id: 'ipv6', label: 'IPv6' },
                    { id: 'dual', label: 'هر دو (IPv4 + IPv6)' },
                  ] as Array<{ id: AddressMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => updateField('addressMode', m.id)}
                    className={`flex-1 px-3 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      config.addressMode === m.id
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {(config.addressMode === 'ipv4' || config.addressMode === 'dual') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    آدرس IPv4 یا دامنه
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.ipv4Address}
                    onChange={(e) => updateField('ipv4Address', e.target.value)}
                    placeholder="185.143.234.10"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                  />
                  <p
                    className={`text-xs mt-1 ${
                      !config.ipv4Address
                        ? 'text-slate-400'
                        : ipv4Valid
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {!config.ipv4Address
                      ? 'آدرس IPv4 یا دامنه سرور را وارد کنید'
                      : ipv4Valid
                      ? `معتبر (${ipv4Kind === 'ipv4' ? 'IPv4' : 'دامنه'})`
                      : 'فرمت IPv4 یا دامنه صحیح نیست'}
                  </p>
                </div>
              )}

              {(config.addressMode === 'ipv6' || config.addressMode === 'dual') && (
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    آدرس IPv6
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={config.ipv6Address}
                    onChange={(e) => updateField('ipv6Address', e.target.value)}
                    placeholder="2a01:4f8:c012:abcd::1"
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                  />
                  <p
                    className={`text-xs mt-1 ${
                      !config.ipv6Address
                        ? 'text-slate-400'
                        : ipv6Valid
                        ? 'text-emerald-700'
                        : 'text-red-600'
                    }`}
                  >
                    {!config.ipv6Address
                      ? 'آدرس IPv6 با یا بدون براکت پشتیبانی می‌شود'
                      : ipv6Valid
                      ? 'فرمت IPv6 معتبر است'
                      : 'فرمت آدرس IPv6 نامعتبر است'}
                  </p>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  پورت (Port)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={65535}
                    dir="ltr"
                    value={config.port}
                    onChange={(e) => updateField('port', Number(e.target.value) || 443)}
                    className="w-full px-3 py-2 text-sm font-mono tabular-nums border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                  />
                  {[443, 8443, 8888].map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => updateField('port', p)}
                      className={`px-2.5 py-2 text-xs font-mono tabular-nums border rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        config.port === p
                          ? 'border-sky-600 bg-sky-50 text-sky-700 font-semibold'
                          : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Section 03 */}
        <div className="pt-6 border-t border-slate-200">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            ۰۳. مقدار سکرت تلگرام (MTProto Secret)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            ساخت سکرت ۳۲ کاراکتری استاندارد، Random Padding (dd) یا Fake-TLS (ee)
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نوع پروتکل سکرت
              </label>
              <select
                value={config.secretType}
                onChange={(e) => updateField('secretType', e.target.value as SecretType)}
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-sky-600"
              >
                <option value="ee">Fake-TLS (پیشوند ee — پیشنهادی)</option>
                <option value="dd">Random Padding (پیشوند dd)</option>
                <option value="standard">استاندارد (۳۲ کاراکتر Hex)</option>
              </select>
            </div>

            {config.secretType === 'ee' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  دامنه Fake-TLS (SNI)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.fakeTlsDomain}
                  onChange={(e) => updateField('fakeTlsDomain', e.target.value)}
                  placeholder="cloudflare.com"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                />
              </div>
            )}

            <div className="md:col-span-2">
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                کلید پایه سکرت (۳۲ کاراکتر Hex)
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  maxLength={32}
                  value={config.secretHex}
                  onChange={(e) =>
                    updateField(
                      'secretHex',
                      e.target.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase()
                    )
                  }
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                />
                <button
                  type="button"
                  onClick={() => updateField('secretHex', generateRandomHex(16))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  تولید سکرت جدید
                </button>
              </div>
              {!secretValid && (
                <p className="text-xs text-red-600 mt-1">
                  کلید پایه باید دقیقاً ۳۲ کاراکتر هگزادسیمال (0-9 و a-f) باشد.
                </p>
              )}
              <div className="mt-2 p-2.5 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-3">
                <span className="text-xs text-slate-500 whitespace-nowrap">سکرت نهایی:</span>
                <code dir="ltr" className="text-xs font-mono text-slate-800 truncate flex-1 text-left">
                  {finalSecret}
                </code>
                <button
                  type="button"
                  onClick={() => handleCopy(finalSecret, 'finalSecret')}
                  className="text-xs text-sky-700 hover:text-sky-800 font-medium whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedKey === 'finalSecret' ? 'کپی شد' : 'کپی'}
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Section 04 */}
        <div className="pt-6 border-t border-slate-200">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            ۰۴. توکن‌ها و دسترسی‌های کلادفلر (Cloudflare Credentials)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            برای دیپلوی مستقیم از اینجا یا ذخیره‌سازی پایدار تنظیمات در KV کلادفلر توسط خود ورکر
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cloudflare Account ID
              </label>
              <input
                type="text"
                dir="ltr"
                value={config.cfAccountId}
                onChange={(e) => updateField('cfAccountId', e.target.value)}
                placeholder="32-character Account ID"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Cloudflare API Token
              </label>
              <div className="relative">
                <input
                  type={showCfToken ? 'text' : 'password'}
                  dir="ltr"
                  value={config.cfApiToken}
                  onChange={(e) => updateField('cfApiToken', e.target.value)}
                  placeholder="API Token with Workers & KV Edit"
                  className="w-full pl-9 pr-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                />
                <button
                  type="button"
                  onClick={() => setShowCfToken((v) => !v)}
                  aria-label="نمایش یا مخفی کردن توکن کلادفلر"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  {showCfToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                نام ورکر (Worker Script Name)
              </label>
              <input
                type="text"
                dir="ltr"
                value={config.cfWorkerName}
                onChange={(e) => updateField('cfWorkerName', e.target.value)}
                placeholder="tg-proxy-deployer"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                KV Namespace ID (اختیاری)
              </label>
              <input
                type="text"
                dir="ltr"
                value={config.cfKvNamespaceId}
                onChange={(e) => updateField('cfKvNamespaceId', e.target.value)}
                placeholder="در صورت خالی بودن خودکار ایجاد می‌شود"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
              />
            </div>
          </div>

          <div className="mt-4 p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600 space-y-1.5">
            <div className="font-semibold text-slate-800">
              دسترسی‌های مورد نیاز برای API Token کلادفلر:
            </div>
            <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono text-[11px]" dir="ltr">
              <span>Account · Workers Scripts · Edit</span>
              <span>·</span>
              <span>Account · Workers KV Storage · Edit</span>
              <span>·</span>
              <span>Account · Account Settings · Read</span>
            </div>
          </div>

          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={createKvIfMissing}
                onChange={(e) => setCreateKvIfMissing(e.target.checked)}
                className="rounded border-slate-300 text-sky-600 focus:ring-sky-600"
              />
              ایجاد و اتصال خودکار KV Namespace هنگام دیپلوی
            </label>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={verifyLoading || !config.cfAccountId || !config.cfApiToken}
                onClick={handleVerifyToken}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg text-slate-700 hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                {verifyLoading ? 'در حال بررسی...' : 'بررسی توکن'}
              </button>

              <button
                type="button"
                disabled={deployLoading || !config.cfAccountId || !config.cfApiToken}
                onClick={handleDirectDeploy}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Rocket className="w-3.5 h-3.5" />
                {deployLoading ? 'در حال دیپلوی...' : 'دیپلوی مستقیم نسخه مبهم به کلادفلر'}
              </button>
            </div>
          </div>

          {verifyResult && (
            <div
              className={`mt-3 p-3 rounded-lg border text-xs ${
                verifyResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              {verifyResult.message}
            </div>
          )}

          {deployResult && (
            <div
              className={`mt-3 p-3 rounded-lg border text-xs space-y-2 ${
                deployResult.ok
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                  : 'bg-red-50 border-red-200 text-red-700'
              }`}
            >
              <div>{deployResult.message}</div>
              {deployResult.workerUrl && (
                <div className="flex items-center gap-2 font-mono" dir="ltr">
                  <a
                    href={deployResult.workerUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline font-semibold inline-flex items-center gap-1"
                  >
                    {deployResult.workerUrl}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Section 05 */}
        <div className="pt-6 border-t border-slate-200">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            ۰۵. موتور مبهم‌سازی (XOR + Base64)
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            رمزگذاری رشته‌ها، قالب‌های HTML و مسیرهای ورکر با کلید XOR و Base64
          </p>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                حالت مبهم‌سازی
              </label>
              <select
                value={config.obfuscationMode}
                onChange={(e) =>
                  updateField('obfuscationMode', e.target.value as ObfuscationMode)
                }
                className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-sky-600"
              >
                <option value="cf-safe">
                  CF-Safe XOR/Base64 (سازگار ۱۰۰٪ با کلادفلر ورکر - بدون eval)
                </option>
                <option value="full-xor">
                  Full-Envelope XOR/Base64 (بسته یکپارچه - نیازمند unsafe-eval)
                </option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                کلید رمزگذاری XOR
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  dir="ltr"
                  value={config.xorKey}
                  onChange={(e) => updateField('xorKey', e.target.value)}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                />
                <button
                  type="button"
                  onClick={() => updateField('xorKey', generateXorKey(24))}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <KeyRound className="w-3.5 h-3.5" />
                  کلید جدید
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Side Output Summary Column */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">خروجی آماده پروکسی و فایل ورکر</h3>
          <p className="text-xs text-slate-500 mt-1">
            {config.addressMode === 'dual'
              ? 'پشتیبانی هم‌زمان IPv4 و IPv6'
              : config.addressMode === 'ipv6'
              ? 'حالت IPv6'
              : 'حالت IPv4 / دامنه'}{' '}
            · پورت <span className="font-mono tabular-nums">{config.port}</span>
          </p>
        </div>

        {config.addressMode === 'dual' && (
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setPreviewStack('ipv4')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                previewStack === 'ipv4'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              IPv4
            </button>
            <button
              type="button"
              onClick={() => setPreviewStack('ipv6')}
              className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                previewStack === 'ipv6'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              IPv6
            </button>
          </div>
        )}

        <div className="flex justify-center py-2">
          {qrSvg ? (
            <div
              className="p-3 border border-slate-200 rounded-xl bg-white"
              dangerouslySetInnerHTML={{ __html: qrSvg }}
            />
          ) : (
            <div className="w-40 h-40 border border-slate-200 rounded-xl flex items-center justify-center text-xs text-slate-400">
              در حال تولید QR...
            </div>
          )}
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">آدرس سرور</span>
            <span dir="ltr" className="font-mono text-slate-900 truncate max-w-[190px]">
              {links.normalizedServer || '—'}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">حجم نسخه مبهم (XOR/B64)</span>
            <span className="font-mono tabular-nums text-slate-900">
              {(bundle.stats.obfuscatedBytes / 1024).toFixed(1)} KB
            </span>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-slate-500">تعداد بلوک‌های رمزگذاری‌شده</span>
            <span className="font-mono tabular-nums text-slate-900">
              {bundle.stats.encryptedChunks}
            </span>
          </div>
        </div>

        <div className="border-t border-slate-200 pt-4 space-y-2">
          <a
            href={links.tgUrl}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors"
          >
            افزودن مستقیم به تلگرام
          </a>

          <button
            type="button"
            onClick={() => handleCopy(links.httpsUrl, 'httpsLink')}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
          >
            {copiedKey === 'httpsLink' ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                لینک کپی شد
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                کپی لینک پروکسی (t.me)
              </>
            )}
          </button>

          <div className="grid grid-cols-2 gap-2 pt-1">
            <button
              type="button"
              onClick={() => handleDownload(bundle.obfuscatedCode, 'worker-obfuscated.js')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              نسخه مبهم
            </button>
            <button
              type="button"
              onClick={() => handleDownload(bundle.readableCode, 'worker.js')}
              className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-medium text-slate-700 bg-slate-50 border border-slate-200 rounded-lg hover:bg-slate-100 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              نسخه خوانا
            </button>
          </div>

          <button
            type="button"
            onClick={onGoToCode}
            className="w-full text-center text-xs text-sky-700 hover:underline pt-1 cursor-pointer"
          >
            مشاهده کد ورکر و بررسی رمزگشایی XOR/Base64
          </button>
        </div>
      </aside>
    </div>
  );
};
