import React, { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, Lock, RefreshCw, RotateCcw } from 'lucide-react';
import {
  CLOUDFLARE_HTTP_PORTS,
  CLOUDFLARE_HTTPS_PORTS,
  CloudflarePort,
  ProxyConfig,
  SavedProfile,
  SecretType,
} from '../types/proxy';
import {
  buildFinalSecret,
  buildTelegramProxyLinks,
  generateRandomHex,
  isValidCloudflarePort,
} from '../utils/network';

interface LiveWorkerPreviewProps {
  config: ProxyConfig;
  profiles: SavedProfile[];
  onSyncConfig: (next: ProxyConfig) => void;
  onSaveProfile: (label?: string) => void;
}

export const LiveWorkerPreview: React.FC<LiveWorkerPreviewProps> = ({
  config,
  profiles,
  onSyncConfig,
  onSaveProfile,
}) => {
  const [stage, setStage] = useState<'deployer' | 'ready'>(
    config.startInDeployerMode ? 'deployer' : 'ready'
  );
  const [draft, setDraft] = useState<ProxyConfig>(config);
  const [formError, setFormError] = useState<string | null>(null);
  const [qrSvg, setQrSvg] = useState('');
  const [copiedField, setCopiedField] = useState<string | null>(null);

  const [unlockOpen, setUnlockOpen] = useState(false);
  const [unlockToken, setUnlockToken] = useState('');
  const [unlockError, setUnlockError] = useState<string | null>(null);

  useEffect(() => {
    setDraft(config);
  }, [config]);

  const finalSecret = buildFinalSecret(
    draft.secretType,
    draft.secretHex,
    draft.fakeTlsDomain
  );

  const links = buildTelegramProxyLinks(
    draft.address || '185.143.234.10',
    draft.port,
    finalSecret
  );

  useEffect(() => {
    if (stage !== 'ready') return;
    let active = true;
    QRCode.toString(links.tgUrl, {
      type: 'svg',
      margin: 1,
      width: 168,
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
  }, [links.tgUrl, stage]);

  const handleCopy = async (txt: string, key: string) => {
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedField(key);
      setTimeout(() => setCopiedField(null), 1400);
    } catch {
      // ignore
    }
  };

  const handleSubmitDeployer = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!draft.adminToken || draft.adminToken.trim().length < 4) {
      setFormError('وارد کردن توکن مدیریت (حداقل ۴ کاراکتر) الزامی است.');
      return;
    }
    if (!draft.address.trim() || /\s/.test(draft.address.trim())) {
      setFormError('لطفاً یک آدرس معتبر (IPv4، IPv6 یا دامنه بدون فاصله) وارد کنید.');
      return;
    }
    if (!isValidCloudflarePort(draft.port)) {
      setFormError('پورت انتخابی باید جزو پورت‌های مجاز کلادفلر باشد.');
      return;
    }
    if (!/^[0-9a-fA-F]{32}$/.test(draft.secretHex)) {
      setFormError('کلید پایه سکرت باید دقیقاً ۳۲ کاراکتر Hex باشد.');
      return;
    }

    onSyncConfig(draft);
    onSaveProfile(draft.proxyName);
    setStage('ready');
  };

  const handleUnlock = (e: React.FormEvent) => {
    e.preventDefault();
    setUnlockError(null);
    if (unlockToken.trim() !== draft.adminToken.trim()) {
      setUnlockError('توکن مدیریت اشتباه است.');
      return;
    }
    setUnlockOpen(false);
    setUnlockToken('');
    setStage('deployer');
  };

  const workerHost = `${(draft.cfWorkerName || 'magnus-proxy').toLowerCase()}.workers.dev`;

  return (
    <div className="space-y-4">
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-xs">
          <span className="font-semibold text-slate-900">پیش‌نمایش زنده ورکر Magnus</span>
          <span className="text-slate-300" aria-hidden="true">|</span>
          <span dir="ltr" className="font-mono text-slate-500">
            https://{workerHost}/
          </span>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
          <button
            type="button"
            onClick={() => setStage('deployer')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              stage === 'deployer'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            نمای اول: دیپلویر ورکر
          </button>
          <button
            type="button"
            onClick={() => setStage('ready')}
            className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
              stage === 'ready'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            نمای نهایی: صفحه پروکسی آماده
          </button>
        </div>
      </div>

      <div className="bg-slate-100/80 border border-slate-200 rounded-xl p-6 md:p-10 min-h-[540px] flex items-center justify-center">
        {stage === 'deployer' ? (
          <div className="w-full max-w-2xl bg-white border border-slate-200 rounded-2xl p-6 md:p-8 space-y-6">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                Magnus · دیپلویر پروکسی تلگرام
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                نمای اول ورکر کلادفلر: آدرس دلخواه، پورت کلادفلر، سکرت و در صورت نیاز توکن ساخت دیتابیس یا ویرایش ورکر را ثبت کنید.
              </p>
            </div>

            <form onSubmit={handleSubmitDeployer} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    عنوان پروکسی
                  </label>
                  <input
                    type="text"
                    value={draft.proxyName}
                    onChange={(e) => setDraft({ ...draft, proxyName: e.target.value })}
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
                    required
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    توکن مدیریت (برای ویرایش بعدی)
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={draft.adminToken}
                    onChange={(e) => setDraft({ ...draft, adminToken: e.target.value })}
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600 text-left"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    آدرس سرور (IPv4، IPv6 یا دامنه دلخواه)
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.address}
                    onChange={(e) => setDraft({ ...draft, address: e.target.value })}
                    placeholder="185.143.234.10 یا 2a01:4f8::1"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                    required
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    پورت کلادفلر (Cloudflare Port)
                  </label>
                  <select
                    dir="ltr"
                    value={draft.port}
                    onChange={(e) =>
                      setDraft({ ...draft, port: Number(e.target.value) as CloudflarePort })
                    }
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg bg-white text-left"
                  >
                    <optgroup label="HTTPS Ports">
                      {CLOUDFLARE_HTTPS_PORTS.map((p) => (
                        <option key={p} value={p}>
                          {p} (HTTPS)
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="HTTP Ports">
                      {CLOUDFLARE_HTTP_PORTS.map((p) => (
                        <option key={p} value={p}>
                          {p} (HTTP)
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    نوع سکرت
                  </label>
                  <select
                    value={draft.secretType}
                    onChange={(e) =>
                      setDraft({ ...draft, secretType: e.target.value as SecretType })
                    }
                    className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="ee">Fake-TLS (ee)</option>
                    <option value="dd">Random Padding (dd)</option>
                    <option value="standard">استاندارد</option>
                  </select>
                </div>

                {draft.secretType === 'ee' && (
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      دامنه Fake-TLS
                    </label>
                    <input
                      type="text"
                      dir="ltr"
                      value={draft.fakeTlsDomain}
                      onChange={(e) => setDraft({ ...draft, fakeTlsDomain: e.target.value })}
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                    />
                  </div>
                )}

                <div className="md:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    کلید سکرت (۳۲ کاراکتر Hex)
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      maxLength={32}
                      value={draft.secretHex}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          secretHex: e.target.value.replace(/[^0-9a-fA-F]/g, '').toLowerCase(),
                        })
                      }
                      className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                    />
                    <button
                      type="button"
                      onClick={() => setDraft({ ...draft, secretHex: generateRandomHex(16) })}
                      className="inline-flex items-center gap-1 px-3 py-2 text-xs border border-slate-200 rounded-lg hover:bg-slate-50 whitespace-nowrap cursor-pointer"
                    >
                      <RefreshCw className="w-3 h-3" />
                      تصادفی
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cloudflare Account ID
                  </label>
                  <input
                    type="text"
                    dir="ltr"
                    value={draft.cfAccountId}
                    onChange={(e) => setDraft({ ...draft, cfAccountId: e.target.value })}
                    placeholder="اختیاری (برای دیتابیس یا ورکر)"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Cloudflare API Token
                  </label>
                  <input
                    type="password"
                    dir="ltr"
                    value={draft.cfApiToken}
                    onChange={(e) => setDraft({ ...draft, cfApiToken: e.target.value })}
                    placeholder="ساخت دیتابیس KV/D1 یا ویرایش ورکر"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                  />
                </div>
              </div>

              {formError && (
                <div className="p-2.5 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
                  {formError}
                </div>
              )}

              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 transition-colors cursor-pointer"
              >
                ثبت و نمایش صفحه نهایی پروکسی
              </button>
            </form>

            {profiles.length > 0 && (
              <div className="pt-4 border-t border-slate-200 space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  بازیابی از اطلاعات ذخیره‌شده قبلی
                </div>
                <div className="space-y-1.5">
                  {profiles.slice(0, 3).map((p) => (
                    <div
                      key={p.id}
                      className="flex items-center justify-between gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-800 truncate">{p.label}</div>
                        <div dir="ltr" className="text-[11px] font-mono text-slate-500 truncate">
                          {p.config.address + ':' + p.config.port}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setDraft(p.config)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] font-medium bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap cursor-pointer"
                      >
                        <RotateCcw className="w-3 h-3" />
                        بازیابی
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          /* Final View: Simple Ready Proxy Page */
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center space-y-4">
            <div>
              <h3 className="text-lg font-bold text-slate-900">
                {draft.proxyName || 'Magnus Proxy'}
              </h3>
              <p className="text-xs text-slate-500 mt-1">
                Magnus · پورت کلادفلر <span className="font-mono tabular-nums">{draft.port}</span>
              </p>
            </div>

            <div className="flex justify-center">
              {qrSvg && (
                <div
                  className="p-3 border border-slate-200 rounded-xl bg-white"
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}
            </div>

            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 text-right text-xs">
              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="text-slate-500 font-medium">آدرس</span>
                <span dir="ltr" className="font-mono text-slate-900 truncate max-w-[190px]">
                  {links.normalizedServer}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(links.normalizedServer, 'srv')}
                  className="px-2 py-1 text-[11px] border border-slate-200 rounded-md bg-slate-50 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedField === 'srv' ? 'کپی شد' : 'کپی'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="text-slate-500 font-medium">پورت</span>
                <span dir="ltr" className="font-mono tabular-nums text-slate-900">
                  {draft.port}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(String(draft.port), 'prt')}
                  className="px-2 py-1 text-[11px] border border-slate-200 rounded-md bg-slate-50 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedField === 'prt' ? 'کپی شد' : 'کپی'}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 px-3 py-2.5">
                <span className="text-slate-500 font-medium">سکرت</span>
                <span dir="ltr" className="font-mono text-slate-900 truncate max-w-[190px]">
                  {finalSecret}
                </span>
                <button
                  type="button"
                  onClick={() => handleCopy(finalSecret, 'sec')}
                  className="px-2 py-1 text-[11px] border border-slate-200 rounded-md bg-slate-50 hover:bg-slate-100 cursor-pointer"
                >
                  {copiedField === 'sec' ? 'کپی شد' : 'کپی'}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <a
                href={links.tgUrl}
                className="block w-full py-2.5 px-4 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 transition-colors"
              >
                افزودن مستقیم به تلگرام
              </a>
              <a
                href={links.httpsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full py-2.5 px-4 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors"
              >
                باز کردن لینک t.me/proxy
              </a>
              <button
                type="button"
                onClick={() => handleCopy(links.httpsUrl, 'url')}
                className="w-full inline-flex items-center justify-center gap-1.5 py-2.5 px-4 bg-white border border-slate-200 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 transition-colors cursor-pointer"
              >
                {copiedField === 'url' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    لینک پروکسی کپی شد
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    کپی لینک پروکسی
                  </>
                )}
              </button>
            </div>

            <button
              type="button"
              onClick={() => {
                setUnlockError(null);
                setUnlockOpen(true);
              }}
              className="inline-flex items-center gap-1.5 text-xs text-slate-500 hover:text-slate-800 underline pt-1 cursor-pointer"
            >
              <Lock className="w-3 h-3" />
              ایجاد تغییر در پروکسی
            </button>

            {unlockOpen && (
              <div className="fixed inset-0 z-50 bg-slate-900/45 flex items-center justify-center p-4">
                <form
                  onSubmit={handleUnlock}
                  className="w-full max-w-sm bg-white border border-slate-200 rounded-xl p-5 text-right space-y-3"
                >
                  <h4 className="text-sm font-bold text-slate-900">
                    احراز هویت برای ویرایش پروکسی
                  </h4>
                  <p className="text-xs text-slate-500">
                    توکن مدیریت را وارد کنید تا وارد فرم ویرایش و تاریخچه توکن‌ها شوید.
                  </p>
                  <input
                    type="password"
                    dir="ltr"
                    value={unlockToken}
                    onChange={(e) => setUnlockToken(e.target.value)}
                    placeholder="Admin Token"
                    className="w-full px-3 py-2 text-xs font-mono border border-slate-200 rounded-lg text-left"
                    autoFocus
                  />
                  {unlockError && <p className="text-xs text-red-600">{unlockError}</p>}
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="submit"
                      className="flex-1 py-2 px-3 bg-sky-600 text-white text-xs font-semibold rounded-lg hover:bg-sky-700 cursor-pointer"
                    >
                      تأیید و ویرایش
                    </button>
                    <button
                      type="button"
                      onClick={() => setUnlockOpen(false)}
                      className="py-2 px-3 border border-slate-200 text-slate-700 text-xs font-medium rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      انصراف
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
