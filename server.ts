import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  // Verify Cloudflare Account ID & API Token without persisting credentials
  app.post('/api/cloudflare/verify', async (req, res) => {
    try {
      const accountId = String(req.body?.accountId || '').trim();
      const apiToken = String(req.body?.apiToken || '').trim();

      if (!/^[a-fA-F0-9]{32}$/.test(accountId)) {
        res.status(400).json({ ok: false, error: 'فرمت Account ID باید ۳۲ کاراکتر Hex باشد.' });
        return;
      }
      if (!apiToken || apiToken.length < 10) {
        res.status(400).json({ ok: false, error: 'توکن API کلادفلر معتبر نیست.' });
        return;
      }

      const subRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(accountId)}/workers/subdomain`,
        { headers: { Authorization: `Bearer ${apiToken}` } }
      );
      const subJson = (await subRes.json()) as {
        success?: boolean;
        result?: { subdomain?: string };
        errors?: Array<{ message?: string }>;
      };

      if (!subRes.ok && subRes.status !== 404) {
        const msg = subJson?.errors?.[0]?.message || 'خطا در احراز هویت با کلادفلر';
        res.status(subRes.status).json({ ok: false, error: msg });
        return;
      }

      res.json({
        ok: true,
        subdomain: subJson?.result?.subdomain || '',
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطای ارتباط با سرور کلادفلر',
      });
    }
  });

  // Deploy generated (obfuscated or readable) ES Module Worker to Cloudflare
  app.post('/api/cloudflare/deploy', async (req, res) => {
    try {
      const accountId = String(req.body?.accountId || '').trim();
      const apiToken = String(req.body?.apiToken || '').trim();
      const workerName = String(req.body?.workerName || '')
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9-]/g, '-');
      const scriptContent = String(req.body?.scriptContent || '');
      let kvNamespaceId = String(req.body?.kvNamespaceId || '').trim();
      const createKvIfMissing = Boolean(req.body?.createKvIfMissing);

      if (!/^[a-fA-F0-9]{32}$/.test(accountId)) {
        res.status(400).json({ ok: false, error: 'Account ID کلادفلر نامعتبر است.' });
        return;
      }
      if (!apiToken || apiToken.length < 10) {
        res.status(400).json({ ok: false, error: 'API Token کلادفلر نامعتبر است.' });
        return;
      }
      if (!workerName || !/^[a-z0-9][a-z0-9-]{0,62}$/.test(workerName)) {
        res.status(400).json({ ok: false, error: 'نام ورکر باید شامل حروف کوچک انگلیسی، عدد یا خط تیره باشد.' });
        return;
      }
      if (!scriptContent || scriptContent.length < 40) {
        res.status(400).json({ ok: false, error: 'محتوای اسکریپت ورکر خالی است.' });
        return;
      }

      const authHeaders = { Authorization: `Bearer ${apiToken}` };

      // 1. Auto-discover or create KV namespace if requested and not supplied
      if (!kvNamespaceId && createKvIfMissing) {
        const listRes = await fetch(
          `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces?per_page=50`,
          { headers: authHeaders }
        );
        if (listRes.ok) {
          const listJson = (await listRes.json()) as {
            result?: Array<{ id: string; title: string }>;
          };
          const existing = (listJson.result || []).find(
            (ns) => ns.title === 'tg-proxy-deployer-store'
          );
          if (existing) kvNamespaceId = existing.id;
        }
        if (!kvNamespaceId) {
          const createRes = await fetch(
            `https://api.cloudflare.com/client/v4/accounts/${accountId}/storage/kv/namespaces`,
            {
              method: 'POST',
              headers: { ...authHeaders, 'content-type': 'application/json' },
              body: JSON.stringify({ title: 'tg-proxy-deployer-store' }),
            }
          );
          if (createRes.ok) {
            const createJson = (await createRes.json()) as { result?: { id?: string } };
            if (createJson?.result?.id) {
              kvNamespaceId = createJson.result.id;
            }
          }
        }
      }

      // 2. Upload ES Module Worker script with optional PROXY_KV binding
      const metadata: {
        main_module: string;
        compatibility_date: string;
        bindings: Array<{ type: string; name: string; namespace_id: string }>;
      } = {
        main_module: 'worker.js',
        compatibility_date: '2026-01-01',
        bindings: [],
      };
      if (kvNamespaceId) {
        metadata.bindings.push({
          type: 'kv_namespace',
          name: 'PROXY_KV',
          namespace_id: kvNamespaceId,
        });
      }

      const form = new FormData();
      form.append(
        'metadata',
        new Blob([JSON.stringify(metadata)], { type: 'application/json' })
      );
      form.append(
        'worker.js',
        new Blob([scriptContent], { type: 'application/javascript+module' }),
        'worker.js'
      );

      const uploadRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}`,
        {
          method: 'PUT',
          headers: authHeaders,
          body: form,
        }
      );

      const uploadJson = (await uploadRes.json()) as {
        success?: boolean;
        errors?: Array<{ message?: string }>;
      };

      if (!uploadRes.ok || !uploadJson.success) {
        const msg = uploadJson?.errors?.[0]?.message || 'خطا در آپلود ورکر به کلادفلر';
        res.status(uploadRes.status || 400).json({ ok: false, error: msg });
        return;
      }

      // 3. Enable workers.dev subdomain & fetch URL
      await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/scripts/${encodeURIComponent(workerName)}/subdomain`,
        {
          method: 'POST',
          headers: { ...authHeaders, 'content-type': 'application/json' },
          body: JSON.stringify({ enabled: true }),
        }
      ).catch(() => null);

      let workerUrl = '';
      const subRes = await fetch(
        `https://api.cloudflare.com/client/v4/accounts/${accountId}/workers/subdomain`,
        { headers: authHeaders }
      ).catch(() => null);

      if (subRes && subRes.ok) {
        const subJson = (await subRes.json()) as { result?: { subdomain?: string } };
        if (subJson?.result?.subdomain) {
          workerUrl = `https://${workerName}.${subJson.result.subdomain}.workers.dev`;
        }
      }

      res.json({
        ok: true,
        workerName,
        kvNamespaceId,
        workerUrl,
      });
    } catch (err) {
      res.status(500).json({
        ok: false,
        error: err instanceof Error ? err.message : 'خطا در فرآیند دیپلوی',
      });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://localhost:${PORT}`);
  });
}

startServer();
