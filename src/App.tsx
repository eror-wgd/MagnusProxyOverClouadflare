import { useEffect, useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import { CodeInspectorPanel } from './components/CodeInspectorPanel';
import { ConfiguratorPanel } from './components/ConfiguratorPanel';
import { LiveWorkerPreview } from './components/LiveWorkerPreview';
import { SavedVaultPanel } from './components/SavedVaultPanel';
import { ProxyConfig, SavedProfile } from './types/proxy';
import { generateRandomHex, generateXorKey, isValidCloudflarePort } from './utils/network';
import { generateWorkerBundle } from './utils/workerGenerator';

type ActiveSection = 'preview' | 'configure' | 'code' | 'vault';

const STORAGE_CONFIG_KEY = 'magnus_active_config_v2';
const STORAGE_VAULT_KEY = 'magnus_saved_profiles_v2';

function createDefaultConfig(): ProxyConfig {
  return {
    proxyName: 'Magnus Proxy',
    address: '185.143.234.10',
    port: 443,
    secretType: 'ee',
    secretHex: generateRandomHex(16),
    fakeTlsDomain: 'cloudflare.com',
    adminToken: generateRandomHex(6),
    cfAccountId: '',
    cfApiToken: '',
    cfWorkerName: 'magnus-proxy',
    cfKvNamespaceId: '',
    startInDeployerMode: true,
    xorKey: generateXorKey(24),
    obfuscationMode: 'cf-safe',
  };
}

export default function App() {
  const [section, setSection] = useState<ActiveSection>('preview');

  const [config, setConfig] = useState<ProxyConfig>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_CONFIG_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        const merged = { ...createDefaultConfig(), ...parsed };
        if (!isValidCloudflarePort(merged.port)) {
          merged.port = 443;
        }
        return merged;
      }
    } catch {
      // ignore
    }
    return createDefaultConfig();
  });

  const [profiles, setProfiles] = useState<SavedProfile[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_VAULT_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore
    }
    return [];
  });

  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_CONFIG_KEY, JSON.stringify(config));
    } catch {
      // ignore
    }
  }, [config]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_VAULT_KEY, JSON.stringify(profiles));
    } catch {
      // ignore
    }
  }, [profiles]);

  const bundle = useMemo(() => generateWorkerBundle(config), [config]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 2600);
  };

  const handleSaveProfile = (label?: string, deployedUrl?: string) => {
    const newEntry: SavedProfile = {
      id: `${Date.now()}-${Math.random().toString(16).slice(2, 6)}`,
      savedAt: new Date().toISOString(),
      label: label || config.proxyName || 'Magnus Proxy',
      config: { ...config },
      deployedUrl,
    };
    setProfiles((prev) => [newEntry, ...prev].slice(0, 30));
    showNotice('تنظیمات و توکن‌ها در لیست اطلاعات قبلی ذخیره شد.');
  };

  const handleLoadProfile = (loaded: ProxyConfig) => {
    const merged = { ...createDefaultConfig(), ...loaded };
    if (!isValidCloudflarePort(merged.port)) merged.port = 443;
    setConfig(merged);
    setSection('configure');
    showNotice('پیکربندی و توکن‌های انتخاب‌شده بارگذاری شد.');
  };

  const handleDeleteProfile = (id: string) => {
    setProfiles((prev) => prev.filter((item) => item.id !== id));
  };

  const handleImportProfiles = (imported: SavedProfile[]) => {
    setProfiles((prev) => {
      const ids = new Set(prev.map((p) => p.id));
      const merged = [...imported.filter((p) => !ids.has(p.id)), ...prev];
      return merged.slice(0, 40);
    });
    showNotice(`${imported.length} مورد با موفقیت بازیابی شد.`);
  };

  const handleClearVault = () => {
    setProfiles([]);
    showNotice('تمامی موارد ذخیره‌شده پاک شد.');
  };

  const handleDownloadObfuscated = () => {
    const blob = new Blob([bundle.obfuscatedCode], {
      type: 'application/javascript;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'worker-obfuscated.js';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const navItems: Array<{ id: ActiveSection; label: string }> = [
    { id: 'preview', label: 'پیش‌نمایش دیپلویر ورکر' },
    { id: 'configure', label: 'پیکربندی و دیپلوی کلادفلر' },
    { id: 'code', label: 'فایل‌های ورکر (XOR/Base64)' },
    { id: 'vault', label: 'اطلاعات ذخیره‌شده' },
  ];

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setSection('preview')}
            className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Magnus · ماگنوس
          </button>

          <nav className="hidden md:flex items-center gap-6 h-full">
            {navItems.map((item) => {
              const active = section === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`h-full inline-flex items-center text-sm font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'border-sky-600 text-slate-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <button
              type="button"
              onClick={handleDownloadObfuscated}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg hover:bg-sky-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              دانلود نسخه مبهم‌سازی‌شده
            </button>
          </div>
        </div>

        <div className="md:hidden border-t border-slate-200 px-4 py-2 flex items-center gap-2 overflow-x-auto">
          {navItems.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setSection(item.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 cursor-pointer ${
                section === item.id
                  ? 'bg-sky-50 text-sky-700 font-semibold'
                  : 'text-slate-600'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {notice && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium px-4 py-2.5 rounded-lg">
            {notice}
          </div>
        )}

        {section === 'preview' && (
          <LiveWorkerPreview
            config={config}
            profiles={profiles}
            onSyncConfig={setConfig}
            onSaveProfile={(lbl) => handleSaveProfile(lbl)}
          />
        )}

        {section === 'configure' && (
          <ConfiguratorPanel
            config={config}
            bundle={bundle}
            onChange={setConfig}
            onSaveProfile={handleSaveProfile}
            onGoToCode={() => setSection('code')}
            onGoToPreview={() => setSection('preview')}
          />
        )}

        {section === 'code' && (
          <CodeInspectorPanel
            config={config}
            bundle={bundle}
            onUpdateXorKey={(xorKey) => setConfig((prev) => ({ ...prev, xorKey }))}
          />
        )}

        {section === 'vault' && (
          <SavedVaultPanel
            profiles={profiles}
            onLoadProfile={handleLoadProfile}
            onDeleteProfile={handleDeleteProfile}
            onImportProfiles={handleImportProfiles}
            onClearAll={handleClearVault}
          />
        )}
      </main>
    </div>
  );
}
