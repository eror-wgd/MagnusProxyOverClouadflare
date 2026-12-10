import React, { useState } from 'react';
import { Check, Copy, Download, KeyRound } from 'lucide-react';
import { GeneratedWorkerBundle, ProxyConfig } from '../types/proxy';
import { generateXorKey } from '../utils/network';
import { xorBase64Decode, xorBase64Encode } from '../utils/xorObfuscator';

interface CodeInspectorPanelProps {
  config: ProxyConfig;
  bundle: GeneratedWorkerBundle;
  onUpdateXorKey: (nextKey: string) => void;
}

type CodeTab = 'obfuscated' | 'readable' | 'wrangler';

export const CodeInspectorPanel: React.FC<CodeInspectorPanelProps> = ({
  config,
  bundle,
  onUpdateXorKey,
}) => {
  const [activeTab, setActiveTab] = useState<CodeTab>('obfuscated');
  const [copied, setCopied] = useState(false);

  // Interactive XOR/Base64 Sandbox
  const [testInput, setTestInput] = useState('tg://proxy?server=185.143.234.10&port=443');
  const testEncoded = xorBase64Encode(testInput, config.xorKey);
  const testDecoded = xorBase64Decode(testEncoded, config.xorKey);

  const currentContent =
    activeTab === 'obfuscated'
      ? bundle.obfuscatedCode
      : activeTab === 'readable'
      ? bundle.readableCode
      : bundle.wranglerToml;

  const currentFilename =
    activeTab === 'obfuscated'
      ? 'worker-obfuscated.js'
      : activeTab === 'readable'
      ? 'worker.js'
      : 'wrangler.toml';

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(currentContent);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleDownload = () => {
    const blob = new Blob([currentContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = currentFilename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
            <button
              type="button"
              onClick={() => setActiveTab('obfuscated')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'obfuscated'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              نسخه مبهم‌سازی‌شده (XOR + Base64)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('readable')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'readable'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              نسخه خوانا (worker.js)
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('wrangler')}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                activeTab === 'wrangler'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              wrangler.toml
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onUpdateXorKey(generateXorKey(24))}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap cursor-pointer"
            >
              <KeyRound className="w-3.5 h-3.5" />
              تغییر کلید XOR
            </button>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 text-slate-700 whitespace-nowrap cursor-pointer"
            >
              {copied ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-600" />
                  کپی شد
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  کپی کد
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold bg-sky-600 text-white rounded-lg hover:bg-sky-700 whitespace-nowrap cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              دانلود {currentFilename}
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-500">
          <span>
            حجم نسخه خوانا:{' '}
            <strong className="font-mono tabular-nums text-slate-800">
              {(bundle.stats.readableBytes / 1024).toFixed(1)} KB
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            حجم نسخه مبهم:{' '}
            <strong className="font-mono tabular-nums text-slate-800">
              {(bundle.stats.obfuscatedBytes / 1024).toFixed(1)} KB
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            بلوک‌های رمزگذاری XOR/Base64:{' '}
            <strong className="font-mono tabular-nums text-slate-800">
              {bundle.stats.encryptedChunks}
            </strong>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            حالت:{' '}
            <strong className="text-slate-800">
              {config.obfuscationMode === 'cf-safe'
                ? 'CF-Safe (بدون eval، سازگار با کلادفلر)'
                : 'Full-Envelope XOR'}
            </strong>
          </span>
        </div>

        <div className="border border-slate-800 rounded-xl bg-slate-950 text-slate-100 overflow-hidden">
          <pre
            dir="ltr"
            className="p-4 text-xs font-mono leading-relaxed overflow-auto max-h-[460px] code-scroll text-left"
          >
            <code>{currentContent}</code>
          </pre>
        </div>
      </div>

      {/* Live XOR / Base64 Verification Box */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            بررسی و راستی‌آزمایی رمزگذاری XOR / Base64
          </h3>
          <p className="text-xs text-slate-500 mt-1">
            کلید XOR فعلی با طول <span className="font-mono tabular-nums">{bundle.stats.xorKeyLength}</span> بایت رشته‌ها را به فرمت Base64 رمزگذاری می‌کند.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              ورودی تست (متن خام)
            </label>
            <input
              type="text"
              dir="ltr"
              value={testInput}
              onChange={(e) => setTestInput(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-200 rounded-lg text-left"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              خروجی XOR + Base64
            </label>
            <input
              type="text"
              dir="ltr"
              readOnly
              value={testEncoded}
              className="w-full px-3 py-2 font-mono bg-slate-50 border border-slate-200 rounded-lg text-slate-700 text-left"
            />
          </div>
          <div>
            <label className="block font-semibold text-slate-700 mb-1.5">
              رمزگشایی مجدد در ورکر
            </label>
            <input
              type="text"
              dir="ltr"
              readOnly
              value={testDecoded}
              className="w-full px-3 py-2 font-mono bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-900 text-left"
            />
          </div>
        </div>
      </div>
    </div>
  );
};
