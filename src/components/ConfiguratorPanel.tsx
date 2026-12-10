import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  RefreshCw,
  Rocket,
  Save,
  ShieldCheck,
} from 'lucide-react';
import {
  CLOUDFLARE_HTTP_PORTS,
  CLOUDFLARE_HTTPS_PORTS,
  CloudflarePort,
  GeneratedWorkerBundle,
  ProxyConfig,
  SecretType,
} from '../types/proxy';
import {
  buildCloudflareTokenUrl,
  buildFinalSecret,
  buildTelegramProxyLinks,
  detectAddressKind,
  generateRandomHex,
} from '../utils/network';

interface ConfiguratorPanelProps {
  config: ProxyConfig;
  bundle: GeneratedWorkerBundle;
  onChange: (next: ProxyConfig) => void;
  onSaveProfile: (label?: string, deployedUrl?: string) => void;
  onGoToCode: () => void;
  onGoToPreview: () => void;
}

export const ConfiguratorPanel: React.FC<ConfiguratorPanelProps> = ({
  config,
  bundle,
  onChange,
  onSaveProfile,
  onGoToCode,
  onGoToPreview,
}) => {
  const [showCfToken, setShowCfToken] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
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

  const links = buildTelegramProxyLinks(
    config.address || '185.143.234.10',
    config.port,
    finalSecret
  );

  useEffect(() => {
    let active = true;
    QRCode.toString(links.tgUrl, {
      type: 'svg',
      margin: 1,
      width: 148,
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
      // ignore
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

  const addrKind = detectAddressKind(config.address);
  const addrKindLabel =
    addrKind === 'ipv4'
      ? 'تشخیص خودکار: آدرس IPv4'
      : addrKind === 'ipv6'
      ? 'تشخیص خودکار: آدرس IPv6'
      : addrKind === 'domain'
      ? 'تشخیص خودکار: دامنه (Hostname)'
      : addrKind === 'custom'
      ? 'مقدار دلخواه وارد شده'
      : 'لطفاً یک آدرس IPv4، IPv6 یا دامنه وارد کنید';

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
          workerName: config.cfWorkerName || 'magnus-proxy',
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
          message: 'نسخه مبهم‌سازی‌شده ورکر Magnus با موفقیت روی کلادفلر دیپلوی شد.',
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
      <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        {/* Section 01: Proxy Address, Port & Secret */}
        <div>
          <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ۰۱. مشخصات پروکسی (آدرس، پورت کلادفلر و سکرت)
              </h2>
              <p className="text-xs text-slate-500 mt-1">
                آدرس دلخواه (IPv4، IPv6 یا دامنه) وارد کنید و پورت را از میان پورت‌های کلادفلر انتخاب نمایید.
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

          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  عنوان پروکسی
                </label>
                <input
                  type="text"
                  value={config.proxyName}
                  onChange={(e) => updateField('proxyName', e.target.value)}
                  placeholder="Magnus Proxy"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  آدرس سرور (Address)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={config.address}
                  onChange={(e) => updateField('address', e.target.value)}
                  placeholder="185.143.234.10 یا 2a01:4f8::1"
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                />
                <p className={`text-xs mt-1 ${addrKind === 'empty' ? 'text-red-600' : 'text-slate-500'}`}>
                  {addrKindLabel}
                </p>
              </div>
            </div>

            {/* Cloudflare Ports */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-slate-700">
                  پورت کلادفلر
                </label>
                <span className="text-xs font-mono tabular-nums text-sky-700 font-semibold">
                  پورت انتخابی: {config.port}
                </span>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-500">
                  پورت‌های HTTPS کلادفلر:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CLOUDFLARE_HTTPS_PORTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => updateField('port', p as CloudflarePort)}
                      className={`px-3 py-1.5 text-xs font-mono tabular-nums border rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        config.port === p
                          ? 'border-sky-600 bg-sky-600 text-white font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-medium text-slate-500">
                  پورت‌های HTTP کلادفلر:
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CLOUDFLARE_HTTP_PORTS.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => updateField('port', p as CloudflarePort)}
                      className={`px-3 py-1.5 text-xs font-mono tabular-nums border rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                        config.port === p
                          ? 'border-sky-600 bg-sky-600 text-white font-semibold'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {p}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Secret */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  نوع سکرت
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
        </div>

        {/* Section 02: Auto-Token Links & Cloudflare Credentials */}
        <div className="pt-6 border-t border-slate-200">
          <h2 className="text-base font-bold text-slate-900 mb-1">
            ۰۲. ساخت خودکار توکن‌های کلادفلر و دیپلوی
          </h2>
          <p className="text-xs text-slate-500 mb-4">
            روی لینک هر توکن کلیک کنید تا صفحه کلادفلر با دسترسی‌های مورد نیاز باز شود؛ فقط کافیست تولید توکن را تأیید کنید.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 mb-5">
            <a
              href={buildCloudflareTokenUrl('full', config.cfAccountId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 p-3 border border-sky-200 bg-sky-50/70 rounded-xl hover:bg-sky-100/80 transition-colors"
            >
              <div>
                <div className="text-xs font-bold text-sky-900">توکن کامل (پیشنهادی)</div>
                <div className="text-[11px] text-sky-700 mt-0.5">ورکر + دیتابیس KV و D1</div>
              </div>
              <ExternalLink className="w-4 h-4 text-sky-700 shrink-0" />
            </a>

            <a
              href={buildCloudflareTokenUrl('database', config.cfAccountId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 p-3 border border-slate-200 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">توکن ساخت دیتابیس</div>
                <div className="text-[11px] text-slate-600 mt-0.5">دسترسی KV و D1 Edit</div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-600 shrink-0" />
            </a>

            <a
              href={buildCloudflareTokenUrl('worker', config.cfAccountId)}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between gap-2 p-3 border border-slate-200 bg-slate-50 rounded-xl hover:bg-slate-100 transition-colors"
            >
              <div>
                <div className="text-xs font-bold text-slate-900">توکن ورکر</div>
                <div className="text-[11px] text-slate-600 mt-0.5">خواندن و ویرایش ورکر</div>
              </div>
              <ExternalLink className="w-4 h-4 text-slate-600 shrink-0" />
            </a>
          </div>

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
                  placeholder="توکن تولیدشده را وارد کنید"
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
                placeholder="magnus-proxy"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                شناسه دیتابیس KV (اختیاری)
              </label>
              <input
                type="text"
                dir="ltr"
                value={config.cfKvNamespaceId}
                onChange={(e) => updateField('cfKvNamespaceId', e.target.value)}
                placeholder="در صورت خالی بودن خودکار ساخته می‌شود"
                className="w-full px-3 py-2 text-sm font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
              />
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
              ساخت خودکار دیتابیس KV در صورت خالی بودن شناسه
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
                {deployLoading ? 'در حال دیپلوی...' : 'دیپلوی نسخه مبهم روی کلادفلر'}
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
      </div>

      {/* Side Summary Column */}
      <aside className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">خروجی آماده Magnus</h3>
          <p className="text-xs text-slate-500 mt-1">
            پورت کلادفلر <span className="font-mono tabular-nums">{config.port}</span> ·{' '}
            <span className="font-mono">{config.cfWorkerName || 'magnus-proxy'}</span>
          </p>
        </div>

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
            <span className="text-slate-500">آدرس</span>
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
            <span className="text-slate-500">بلوک‌های رمزگذاری‌شده</span>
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
                کپی لینک پروکسی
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

          <div className="flex items-center justify-between pt-1 text-xs">
            <button
              type="button"
              onClick={onGoToPreview}
              className="text-sky-700 hover:underline cursor-pointer"
            >
              تست پیش‌نمایش ورکر
            </button>
            <button
              type="button"
              onClick={onGoToCode}
              className="text-sky-700 hover:underline cursor-pointer"
            >
              مشاهده کد و رمزگشایی
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
};
