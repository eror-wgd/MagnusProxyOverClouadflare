import React, { useRef, useState } from 'react';
import { Check, Copy, Download, Eye, EyeOff, RotateCcw, Search, Trash2, Upload } from 'lucide-react';
import { ProxyConfig, SavedProfile } from '../types/proxy';
import { buildFinalSecret, buildTelegramProxyLinks, maskSecretValue } from '../utils/network';

interface SavedVaultPanelProps {
  profiles: SavedProfile[];
  onLoadProfile: (config: ProxyConfig) => void;
  onDeleteProfile: (id: string) => void;
  onImportProfiles: (imported: SavedProfile[]) => void;
  onClearAll: () => void;
}

export const SavedVaultPanel: React.FC<SavedVaultPanelProps> = ({
  profiles,
  onLoadProfile,
  onDeleteProfile,
  onImportProfiles,
  onClearAll,
}) => {
  const [search, setSearch] = useState('');
  const [revealedId, setRevealedId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const filtered = profiles.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.label.toLowerCase().includes(q) ||
      p.config.ipv4Address.toLowerCase().includes(q) ||
      p.config.ipv6Address.toLowerCase().includes(q) ||
      p.config.cfAccountId.toLowerCase().includes(q) ||
      p.config.cfWorkerName.toLowerCase().includes(q)
    );
  });

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(profiles, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tg-proxy-vault-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setImportError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text);
      if (!Array.isArray(parsed)) {
        throw new Error('ساختار فایل JSON معتبر نیست.');
      }
      const valid = parsed.filter((item) => item && item.id && item.config);
      onImportProfiles(valid);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : 'خطا در خواندن فایل.');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCopyProxy = async (p: SavedProfile) => {
    const server = p.config.ipv4Address || p.config.ipv6Address;
    const secret = buildFinalSecret(
      p.config.secretType,
      p.config.secretHex,
      p.config.fakeTlsDomain
    );
    const { httpsUrl } = buildTelegramProxyLinks(server, p.config.port, secret);
    try {
      await navigator.clipboard.writeText(httpsUrl);
      setCopiedId(p.id);
      setTimeout(() => setCopiedId(null), 1400);
    } catch {
      // ignore
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            اطلاعات و توکن‌های ذخیره‌شده قبلی
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            ذخیره‌سازی خودکار توکن‌ها، کلیدهای سکرت، آدرس‌های IPv4/IPv6 و تنظیمات ورکر در مرورگر
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="application/json"
            onChange={handleImportFile}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" />
            بازیابی فایل JSON
          </button>
          <button
            type="button"
            disabled={profiles.length === 0}
            onClick={handleExport}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 disabled:opacity-50 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            خروجی JSON
          </button>
          {profiles.length > 0 && (
            <button
              type="button"
              onClick={onClearAll}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-red-200 text-red-700 rounded-lg hover:bg-red-50 whitespace-nowrap cursor-pointer"
            >
              <Trash2 className="w-3.5 h-3.5" />
              پاک کردن همه
            </button>
          )}
        </div>
      </div>

      {importError && (
        <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs text-red-700">
          {importError}
        </div>
      )}

      {profiles.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="w-4 h-4 text-slate-400 absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="جستجو بر اساس نام، IP یا Account ID..."
            className="w-full pr-9 pl-3 py-2 text-xs border border-slate-200 rounded-lg focus:outline-none focus:border-sky-600"
          />
        </div>
      )}

      {profiles.length === 0 ? (
        <div className="py-12 text-center border border-dashed border-slate-200 rounded-xl space-y-2">
          <p className="text-sm font-medium text-slate-700">
            هنوز پیکربندی یا توکنی ذخیره نشده است
          </p>
          <p className="text-xs text-slate-500">
            در بخش پیکربندی روی «ذخیره در لیست قبلی» کلیک کنید تا توکن‌ها و تنظیمات برای استفاده‌های بعدی نگهداری شوند.
          </p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-8 text-center text-xs text-slate-500">
          موردی با عبارت جستجو شده یافت نشد.
        </div>
      ) : (
        <div className="overflow-x-auto border border-slate-200 rounded-xl">
          <table className="w-full text-right text-xs">
            <thead className="bg-slate-50 text-slate-600 border-b border-slate-200">
              <tr>
                <th className="py-2.5 px-3 font-semibold">عنوان / ورکر</th>
                <th className="py-2.5 px-3 font-semibold">آدرس (IPv4 / IPv6)</th>
                <th className="py-2.5 px-3 font-semibold">پورت</th>
                <th className="py-2.5 px-3 font-semibold">توکن‌ها (CF / Admin)</th>
                <th className="py-2.5 px-3 font-semibold">تاریخ</th>
                <th className="py-2.5 px-3 font-semibold text-left">عملیات</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((item) => {
                const isRevealed = revealedId === item.id;
                const addrDisplay =
                  item.config.addressMode === 'dual'
                    ? `${item.config.ipv4Address || '—'} · ${item.config.ipv6Address || '—'}`
                    : item.config.addressMode === 'ipv6'
                    ? item.config.ipv6Address
                    : item.config.ipv4Address;

                return (
                  <tr key={item.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3 px-3">
                      <div className="font-semibold text-slate-900">{item.label}</div>
                      <div className="text-[11px] text-slate-500 font-mono">
                        {item.config.cfWorkerName || 'tg-proxy-deployer'}
                        {item.deployedUrl ? ` · ${item.deployedUrl}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700" dir="ltr">
                      <div className="truncate max-w-[200px]">{addrDisplay || '—'}</div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-800">
                      {item.config.port}
                    </td>
                    <td className="py-3 px-3 font-mono text-[11px] text-slate-600" dir="ltr">
                      <div className="flex items-center justify-end gap-2">
                        <span>
                          CF:{' '}
                          {isRevealed
                            ? item.config.cfApiToken || '—'
                            : maskSecretValue(item.config.cfApiToken)}
                        </span>
                        <span>·</span>
                        <span>
                          ADM:{' '}
                          {isRevealed
                            ? item.config.adminToken || '—'
                            : maskSecretValue(item.config.adminToken, 2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setRevealedId(isRevealed ? null : item.id)}
                          aria-label="نمایش توکن‌ها"
                          className="text-slate-400 hover:text-slate-700 cursor-pointer"
                        >
                          {isRevealed ? (
                            <EyeOff className="w-3.5 h-3.5" />
                          ) : (
                            <Eye className="w-3.5 h-3.5" />
                          )}
                        </button>
                      </div>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                      {new Date(item.savedAt).toLocaleDateString('fa-IR')}
                    </td>
                    <td className="py-3 px-3">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          type="button"
                          onClick={() => onLoadProfile(item.config)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-sky-700 bg-sky-50 border border-sky-200 rounded-md hover:bg-sky-100 whitespace-nowrap cursor-pointer"
                        >
                          <RotateCcw className="w-3 h-3" />
                          بارگذاری
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCopyProxy(item)}
                          title="کپی لینک پروکسی"
                          className="p-1.5 text-slate-600 border border-slate-200 rounded-md hover:bg-slate-100 cursor-pointer"
                        >
                          {copiedId === item.id ? (
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                          ) : (
                            <Copy className="w-3.5 h-3.5" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProfile(item.id)}
                          title="حذف"
                          className="p-1.5 text-red-600 border border-slate-200 rounded-md hover:bg-red-50 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
