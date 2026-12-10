// Magnus (MagnusProxyOverClouadflare) — Cloudflare Worker Deployer & Telegram Proxy
const cfAllowedPorts = [443,2053,2083,2087,2096,8443,80,8080,8880,2052,2082,2086,2095];

function strToHex(s) {
  return Array.from(new TextEncoder().encode(s), b => b.toString(16).padStart(2, '0')).join('');
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': "application/json; charset=utf-8" }
  });
}

function injectScript(html, marker, payload) {
  const tag = '<script>' + marker + JSON.stringify(payload) + '<\/script>';
  return html.replace("</body>", tag + "</body>");
}

async function cfKvRead(env) {
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN || !env.CF_KV_ID) return null;
  try {
    const r = await fetch("https://api.cloudflare.com/client/v4" + '/accounts/' + env.CF_ACCOUNT_ID + '/storage/kv/namespaces/' + env.CF_KV_ID + '/values/' + "magnus_proxy_state_v1", {
      headers: { 'Authorization': 'Bearer ' + env.CF_API_TOKEN }
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function cfKvWrite(accId, token, kvId, state) {
  if (!accId || !token) return kvId || '';
  let targetKv = kvId;
  try {
    if (!targetKv) {
      const listRes = await fetch("https://api.cloudflare.com/client/v4" + '/accounts/' + accId + '/storage/kv/namespaces?per_page=50', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (listRes.ok) {
        const listJson = await listRes.json();
        const found = (listJson.result || []).find(n => n.title === "magnus-proxy-kv");
        if (found) targetKv = found.id;
      }
      if (!targetKv) {
        const createRes = await fetch("https://api.cloudflare.com/client/v4" + '/accounts/' + accId + '/storage/kv/namespaces', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify({ title: "magnus-proxy-kv" })
        });
        if (createRes.ok) {
          const cJson = await createRes.json();
          targetKv = cJson.result && cJson.result.id ? cJson.result.id : '';
        }
      }
    }
    if (targetKv) {
      await fetch("https://api.cloudflare.com/client/v4" + '/accounts/' + accId + '/storage/kv/namespaces/' + targetKv + '/values/' + "magnus_proxy_state_v1", {
        method: 'PUT',
        headers: { 'Authorization': 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(state)
      });
    }
  } catch {}
  return targetKv || '';
}

async function loadState(env) {
  if (env.PROXY_KV) {
    const raw = await env.PROXY_KV.get("magnus_proxy_state_v1");
    if (raw) { try { return JSON.parse(raw); } catch {} }
  }
  const fromApi = await cfKvRead(env);
  if (fromApi) return fromApi;
  try {
    const cached = await caches.default.match(new Request("https://magnus-proxy.internal/state-v1"));
    if (cached) return await cached.json();
  } catch {}
  const seed = JSON.parse("{\"configured\":false,\"proxyName\":\"Magnus Proxy\",\"address\":\"\",\"port\":443,\"secretType\":\"ee\",\"secretHex\":\"\",\"fakeTlsDomain\":\"cloudflare.com\",\"secret\":\"ee00000000000000000000000000000000636c6f7564666c6172652e636f6d\",\"cfAccountId\":\"\",\"cfWorkerName\":\"magnus-proxy\",\"cfKvNamespaceId\":\"\"}");
  return {
    configured: false,
    proxy: {
      name: seed.proxyName,
      address: seed.address,
      port: seed.port,
      secretType: seed.secretType,
      secretHex: seed.secretHex,
      fakeTlsDomain: seed.fakeTlsDomain,
      secret: seed.secret
    },
    credentials: {
      cfAccountId: seed.cfAccountId || '',
      cfWorkerName: seed.cfWorkerName || '',
      cfKvNamespaceId: seed.cfKvNamespaceId || ''
    },
    history: []
  };
}

async function saveState(env, state, rawCfToken) {
  const jsonStr = JSON.stringify(state);
  if (env.PROXY_KV) {
    await env.PROXY_KV.put("magnus_proxy_state_v1", jsonStr);
  }
  const accId = (state.credentials && state.credentials.cfAccountId) || env.CF_ACCOUNT_ID || '';
  const tok = rawCfToken || env.CF_API_TOKEN || '';
  const kvId = (state.credentials && state.credentials.cfKvNamespaceId) || env.CF_KV_ID || '';
  const resolvedKv = await cfKvWrite(accId, tok, kvId, state);
  if (resolvedKv && state.credentials) {
    state.credentials.cfKvNamespaceId = resolvedKv;
  }
  try {
    await caches.default.put(
      new Request("https://magnus-proxy.internal/state-v1"),
      new Response(JSON.stringify(state), { headers: { 'content-type': "application/json; charset=utf-8", 'cache-control': 'max-age=31536000' } })
    );
  } catch {}
  return resolvedKv;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const state = await loadState(env);

    if (url.pathname === "/api/status" && request.method === 'GET') {
      return jsonRes({ configured: state.configured, proxy: state.proxy });
    }

    if (url.pathname === "/api/setup" && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));

      let address = String(body.address || '').trim();
      if (address.startsWith('[') && address.endsWith(']')) {
        address = address.slice(1, -1).trim();
      }
      if (!address || /\s/.test(address)) {
        return jsonRes({ ok: false, error: "آدرس سرور نمی‌تواند خالی باشد." }, 400);
      }

      const port = Number(body.port);
      if (!cfAllowedPorts.includes(port)) {
        return jsonRes({ ok: false, error: "پورت انتخاب‌شده جزو پورت‌های مجاز کلادفلر نیست." }, 400);
      }

      const secretType = ['standard', 'dd', 'ee'].includes(body.secretType) ? body.secretType : 'ee';
      const secretHex = String(body.secretHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (secretHex.length !== 32) {
        return jsonRes({ ok: false, error: "مقدار کلید پایه سکرت باید ۳۲ کاراکتر Hex معتبر باشد." }, 400);
      }
      const fakeTlsDomain = String(body.fakeTlsDomain || 'cloudflare.com').trim().toLowerCase();
      let finalSecret = secretHex;
      if (secretType === 'dd') finalSecret = 'dd' + secretHex;
      else if (secretType === 'ee') finalSecret = 'ee' + secretHex + strToHex(fakeTlsDomain || 'cloudflare.com');

      const prevHistory = Array.isArray(state.history) ? state.history.slice(0, 14) : [];
      if (state.proxy && state.proxy.address) {
        prevHistory.unshift({
          id: String(Date.now()),
          savedAt: new Date().toISOString(),
          name: state.proxy.name,
          address: state.proxy.address,
          port: state.proxy.port,
          secretType: state.proxy.secretType,
          secretHex: state.proxy.secretHex,
          fakeTlsDomain: state.proxy.fakeTlsDomain,
          secret: state.proxy.secret,
          cfAccountId: (state.credentials && state.credentials.cfAccountId) || '',
          cfKvNamespaceId: (state.credentials && state.credentials.cfKvNamespaceId) || '',
          cfWorkerName: (state.credentials && state.credentials.cfWorkerName) || ''
        });
      }

      const rawCfToken = String(body.cfApiToken || '').trim();
      const nextState = {
        configured: true,
        proxy: {
          name: String(body.proxyName || 'Magnus Proxy').trim(),
          address,
          port,
          secretType,
          secretHex,
          fakeTlsDomain,
          secret: finalSecret
        },
        credentials: {
          cfAccountId: String(body.cfAccountId || '').trim(),
          cfWorkerName: String(body.cfWorkerName || '').trim(),
          cfKvNamespaceId: String(body.cfKvNamespaceId || '').trim()
        },
        history: prevHistory
      };

      const resolvedKv = await saveState(env, nextState, rawCfToken);
      return jsonRes({ ok: true, kvNamespaceId: resolvedKv });
    }

    const isEdit = url.searchParams.get('edit') === '1';
    if (!state.configured || isEdit) {
      const seed = JSON.parse("{\"configured\":false,\"proxyName\":\"Magnus Proxy\",\"address\":\"\",\"port\":443,\"secretType\":\"ee\",\"secretHex\":\"\",\"fakeTlsDomain\":\"cloudflare.com\",\"secret\":\"ee00000000000000000000000000000000636c6f7564666c6172652e636f6d\",\"cfAccountId\":\"\",\"cfWorkerName\":\"magnus-proxy\",\"cfKvNamespaceId\":\"\"}");
      const initPayload = {
        isEditing: Boolean(state.configured && isEdit),
        name: (state.proxy && state.proxy.name) || seed.proxyName,
        address: (state.proxy && state.proxy.address) || seed.address,
        port: (state.proxy && state.proxy.port) || seed.port,
        secretType: (state.proxy && state.proxy.secretType) || seed.secretType,
        secretHex: (state.proxy && state.proxy.secretHex) || seed.secretHex,
        fakeTlsDomain: (state.proxy && state.proxy.fakeTlsDomain) || seed.fakeTlsDomain,
        cfAccountId: (state.credentials && state.credentials.cfAccountId) || seed.cfAccountId,
        cfWorkerName: (state.credentials && state.credentials.cfWorkerName) || seed.cfWorkerName,
        cfKvNamespaceId: (state.credentials && state.credentials.cfKvNamespaceId) || seed.cfKvNamespaceId,
        history: state.history || []
      };
      const html = injectScript("<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\"/>\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>\n<title>Magnus · دیپلویر پروکسی تلگرام</title>\n<style>\n  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;--ok:#16a34a;--err:#dc2626;}\n  *{box-sizing:border-box}\n  body{margin:0;font-family:system-ui,-apple-system,\"Segoe UI\",Tahoma,sans-serif;background:var(--bg);color:var(--text);line-height:1.6;padding:24px 16px}\n  .wrap{max-width:740px;margin:0 auto}\n  .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:24px}\n  h1{margin:0 0 6px;font-size:20px;font-weight:700}\n  .sub{margin:0 0 20px;color:var(--muted);font-size:13px}\n  .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}\n  @media(max-width:640px){.grid{grid-template-columns:1fr}}\n  .full{grid-column:1/-1}\n  label{display:block;font-size:12px;font-weight:600;margin-bottom:6px;color:#334155}\n  input,select{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font-size:13px;background:#fff;color:var(--text);outline:none;transition:border-color .15s}\n  input:focus,select:focus{border-color:var(--accent)}\n  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;direction:ltr;text-align:left}\n  .row{display:flex;gap:8px;align-items:center}\n  .btn{border:1px solid var(--border);background:#fff;color:var(--text);padding:9px 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap;text-decoration:none}\n  .btn:hover{background:#f8fafc}\n  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}\n  .btn-primary:hover{background:var(--accent-hover)}\n  .section-title{font-size:13px;font-weight:700;margin:18px 0 10px;padding-top:16px;border-top:1px solid var(--border);color:#1e293b}\n  .hint{font-size:11px;color:var(--muted);margin-top:4px}\n  .token-links{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}\n  .token-link{display:inline-flex;align-items:center;gap:6px;padding:7px 11px;border:1px solid #bae6fd;background:#f0f9ff;color:#0369a1;border-radius:8px;font-size:11px;font-weight:600;text-decoration:none}\n  .token-link:hover{background:#e0f2fe}\n  .msg{padding:10px 12px;border-radius:9px;font-size:13px;margin-top:14px;display:none}\n  .msg.err{display:block;background:#fef2f2;border:1px solid #fecaca;color:var(--err)}\n  .msg.ok{display:block;background:#f0fdf4;border:1px solid #bbf7d0;color:var(--ok)}\n  .hist-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}\n  .hist-item{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font-size:12px;background:#f8fafc}\n  .hist-meta{color:var(--muted);font-size:11px;margin-top:2px}\n</style>\n</head>\n<body>\n<div class=\"wrap\">\n  <div class=\"card\">\n    <div style=\"display:flex;justify-content:space-between;align-items:flex-start;gap:12px\">\n      <div>\n        <h1 id=\"pageTitle\">Magnus · دیپلویر پروکسی تلگرام</h1>\n        <p class=\"sub\">آدرس، پورت کلادفلر، سکرت و در صورت نیاز توکن ساخت دیتابیس یا خواندن/ویرایش ورکر را وارد کنید.</p>\n      </div>\n      <a href=\"/\" class=\"btn\" id=\"cancelEditBtn\" style=\"display:none\">بازگشت به صفحه پروکسی</a>\n    </div>\n\n    <form id=\"deployForm\">\n      <div class=\"grid\">\n        <div class=\"full\">\n          <label for=\"proxyName\">عنوان پروکسی</label>\n          <input id=\"proxyName\" type=\"text\" placeholder=\"Magnus Proxy\" required />\n        </div>\n\n        <div>\n          <label for=\"address\">آدرس سرور (IPv4، IPv6 یا دامنه دلخواه)</label>\n          <input id=\"address\" type=\"text\" class=\"mono\" placeholder=\"185.143.234.10 یا 2a01:4f8::1\" required />\n          <div class=\"hint\">هر مقدار معتبری از IPv4، IPv6 یا دامنه قابل ثبت است.</div>\n        </div>\n\n        <div>\n          <label for=\"port\">پورت کلادفلر (Cloudflare Port)</label>\n          <select id=\"port\" class=\"mono\" required>\n            <optgroup label=\"HTTPS Ports (پیشنهادی)\">\n              <option value=\"443\">443 (HTTPS)</option><option value=\"2053\">2053 (HTTPS)</option><option value=\"2083\">2083 (HTTPS)</option><option value=\"2087\">2087 (HTTPS)</option><option value=\"2096\">2096 (HTTPS)</option><option value=\"8443\">8443 (HTTPS)</option>\n            </optgroup>\n            <optgroup label=\"HTTP Ports\">\n              <option value=\"80\">80 (HTTP)</option><option value=\"8080\">8080 (HTTP)</option><option value=\"8880\">8880 (HTTP)</option><option value=\"2052\">2052 (HTTP)</option><option value=\"2082\">2082 (HTTP)</option><option value=\"2086\">2086 (HTTP)</option><option value=\"2095\">2095 (HTTP)</option>\n            </optgroup>\n          </select>\n          <div class=\"hint\">انتخاب منحصراً از پورت‌های کلادفلر</div>\n        </div>\n\n        <div>\n          <label for=\"secretType\">نوع سکرت (MTProto Secret)</label>\n          <select id=\"secretType\">\n            <option value=\"ee\">Fake-TLS (پیشنهادی - پیشوند ee)</option>\n            <option value=\"dd\">Random Padding (پیشوند dd)</option>\n            <option value=\"standard\">استاندارد (۳۲ کاراکتر Hex)</option>\n          </select>\n        </div>\n\n        <div id=\"tlsDomainWrap\">\n          <label for=\"fakeTlsDomain\">دامنه Fake-TLS</label>\n          <input id=\"fakeTlsDomain\" type=\"text\" class=\"mono\" value=\"cloudflare.com\" placeholder=\"cloudflare.com\" />\n        </div>\n\n        <div class=\"full\">\n          <label for=\"secretHex\">کلید پایه سکرت (۳۲ کاراکتر Hex)</label>\n          <div class=\"row\">\n            <input id=\"secretHex\" type=\"text\" class=\"mono\" maxlength=\"32\" required />\n            <button type=\"button\" class=\"btn\" id=\"genSecretBtn\">تولید تصادفی</button>\n          </div>\n          <div class=\"hint mono\" id=\"finalSecretPreview\"></div>\n        </div>\n\n        <div class=\"full section-title\">توکن ساخت دیتابیس و خواندن/ویرایش ورکر کلادفلر</div>\n\n        <div class=\"full\">\n          <div class=\"hint\" style=\"margin-top:0\">با کلیک روی هر لینک، صفحه ساخت توکن کلادفلر با دسترسی‌های آماده باز می‌شود و فقط باید تولید توکن را تأیید کنید:</div>\n          <div class=\"token-links\">\n            <a id=\"linkFullTok\" class=\"token-link\" href=\"https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22workers_kv_storage%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=*&name=Magnus+Proxy+Full+Token+%28Worker+%2B+DB%29\" target=\"_blank\" rel=\"noopener noreferrer\">ساخت خودکار توکن کامل (ورکر + دیتابیس)</a>\n            <a id=\"linkDbTok\" class=\"token-link\" href=\"https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_kv_storage%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22d1%22%2C%22type%22%3A%22edit%22%7D%5D&accountId=*&name=Magnus+Database+Token+%28KV+%2B+D1%29\" target=\"_blank\" rel=\"noopener noreferrer\">ساخت خودکار توکن دیتابیس (KV / D1)</a>\n            <a id=\"linkWorkerTok\" class=\"token-link\" href=\"https://dash.cloudflare.com/profile/api-tokens?permissionGroupKeys=%5B%7B%22key%22%3A%22workers_scripts%22%2C%22type%22%3A%22edit%22%7D%2C%7B%22key%22%3A%22account_settings%22%2C%22type%22%3A%22read%22%7D%5D&accountId=*&name=Magnus+Worker+Token+%28Read+%2B+Edit%29\" target=\"_blank\" rel=\"noopener noreferrer\">ساخت خودکار توکن خواندن و ویرایش ورکر</a>\n          </div>\n        </div>\n\n        <div>\n          <label for=\"cfAccountId\">Cloudflare Account ID</label>\n          <input id=\"cfAccountId\" type=\"text\" class=\"mono\" placeholder=\"اختیاری - ۳۲ کاراکتر\" />\n        </div>\n        <div>\n          <label for=\"cfApiToken\">Cloudflare API Token</label>\n          <input id=\"cfApiToken\" type=\"password\" class=\"mono\" placeholder=\"توکن ساخته‌شده را اینجا وارد کنید\" />\n        </div>\n        <div>\n          <label for=\"cfWorkerName\">نام ورکر (Worker Name)</label>\n          <input id=\"cfWorkerName\" type=\"text\" class=\"mono\" placeholder=\"magnus-proxy\" />\n        </div>\n        <div>\n          <label for=\"cfKvNamespaceId\">شناسه دیتابیس KV (اختیاری)</label>\n          <input id=\"cfKvNamespaceId\" type=\"text\" class=\"mono\" placeholder=\"در صورت خالی بودن خودکار ساخته می‌شود\" />\n        </div>\n      </div>\n\n      <div id=\"statusMsg\" class=\"msg\"></div>\n\n      <div class=\"row\" style=\"margin-top:18px;justify-content:space-between\">\n        <button type=\"submit\" class=\"btn btn-primary\" id=\"saveBtn\">ثبت و نمایش صفحه نهایی پروکسی</button>\n        <span class=\"hint\">توکن‌ها و تنظیمات قبلی ذخیره می‌شوند.</span>\n      </div>\n    </form>\n\n    <div id=\"historySection\" style=\"display:none\">\n      <div class=\"section-title\">اطلاعات و توکن‌های ذخیره‌شده قبلی</div>\n      <div class=\"hist-list\" id=\"historyList\"></div>\n    </div>\n  </div>\n</div>\n\n<script>\n(function(){\n  var init = window.__DEPLOYER_INIT__ || {};\n  var form = document.getElementById('deployForm');\n  var statusMsg = document.getElementById('statusMsg');\n\n  function hexRand(n){\n    var a = new Uint8Array(n);\n    crypto.getRandomValues(a);\n    return Array.from(a, function(b){return b.toString(16).padStart(2,'0')}).join('');\n  }\n  function strToHex(s){\n    var b = new TextEncoder().encode(s);\n    return Array.from(b, function(x){return x.toString(16).padStart(2,'0')}).join('');\n  }\n  function updateSecretPreview(){\n    var st = document.getElementById('secretType').value;\n    var base = (document.getElementById('secretHex').value || '').replace(/[^0-9a-fA-F]/g,'').toLowerCase().slice(0,32);\n    var dom = (document.getElementById('fakeTlsDomain').value || 'cloudflare.com').trim().toLowerCase();\n    document.getElementById('tlsDomainWrap').style.display = st === 'ee' ? 'block' : 'none';\n    var fin = base;\n    if(st === 'dd') fin = 'dd' + base;\n    else if(st === 'ee') fin = 'ee' + base + strToHex(dom);\n    document.getElementById('finalSecretPreview').textContent = fin ? ('Secret: ' + fin) : '';\n  }\n\n  document.getElementById('genSecretBtn').addEventListener('click', function(){\n    document.getElementById('secretHex').value = hexRand(16);\n    updateSecretPreview();\n  });\n  document.getElementById('secretType').addEventListener('change', updateSecretPreview);\n  document.getElementById('secretHex').addEventListener('input', updateSecretPreview);\n  document.getElementById('fakeTlsDomain').addEventListener('input', updateSecretPreview);\n\n  function fillFields(d){\n    if(!d) return;\n    if(d.name) document.getElementById('proxyName').value = d.name;\n    if(d.address !== undefined) document.getElementById('address').value = d.address;\n    if(d.port) document.getElementById('port').value = String(d.port);\n    if(d.secretType) document.getElementById('secretType').value = d.secretType;\n    if(d.fakeTlsDomain) document.getElementById('fakeTlsDomain').value = d.fakeTlsDomain;\n    if(d.secretHex) document.getElementById('secretHex').value = d.secretHex;\n    else if(d.secret){\n      var s = d.secret;\n      if(s.startsWith('ee') && s.length >= 34) document.getElementById('secretHex').value = s.slice(2, 34);\n      else if(s.startsWith('dd') && s.length >= 34) document.getElementById('secretHex').value = s.slice(2, 34);\n      else document.getElementById('secretHex').value = s.slice(0, 32);\n    }\n    if(d.cfAccountId !== undefined) document.getElementById('cfAccountId').value = d.cfAccountId;\n    if(d.cfApiToken !== undefined) document.getElementById('cfApiToken').value = d.cfApiToken;\n    if(d.cfWorkerName !== undefined) document.getElementById('cfWorkerName').value = d.cfWorkerName;\n    if(d.cfKvNamespaceId !== undefined) document.getElementById('cfKvNamespaceId').value = d.cfKvNamespaceId;\n    updateSecretPreview();\n  }\n\n  fillFields(init);\n  if(!document.getElementById('secretHex').value){\n    document.getElementById('secretHex').value = hexRand(16);\n  }\n  updateSecretPreview();\n\n  if(init.isEditing){\n    document.getElementById('pageTitle').textContent = 'Magnus · ویرایش تنظیمات پروکسی';\n    document.getElementById('cancelEditBtn').style.display = 'inline-block';\n  }\n\n  var localVault = [];\n  try{ localVault = JSON.parse(localStorage.getItem('magnus_proxy_vault') || '[]'); }catch(e){}\n  var combinedHistory = [];\n  var seen = {};\n  (init.history || []).concat(localVault).forEach(function(item){\n    var k = (item.address || '') + '|' + (item.port || '') + '|' + (item.secret || item.secretHex || '');\n    if(!seen[k]){ seen[k] = true; combinedHistory.push(item); }\n  });\n\n  if(combinedHistory.length > 0){\n    document.getElementById('historySection').style.display = 'block';\n    var hl = document.getElementById('historyList');\n    combinedHistory.slice(0, 8).forEach(function(item){\n      var row = document.createElement('div');\n      row.className = 'hist-item';\n      var info = document.createElement('div');\n      var title = document.createElement('strong');\n      title.textContent = item.name || 'Magnus Proxy';\n      var meta = document.createElement('div');\n      meta.className = 'hist-meta mono';\n      meta.textContent = (item.address || '') + ':' + item.port + (item.cfAccountId ? (' · CF:' + item.cfAccountId.slice(0,8) + '...') : '');\n      info.appendChild(title);\n      info.appendChild(meta);\n      var btn = document.createElement('button');\n      btn.type = 'button';\n      btn.className = 'btn';\n      btn.textContent = 'بازیابی';\n      btn.addEventListener('click', function(){ fillFields(item); });\n      row.appendChild(info);\n      row.appendChild(btn);\n      hl.appendChild(row);\n    });\n  }\n\n  form.addEventListener('submit', async function(e){\n    e.preventDefault();\n    statusMsg.className = 'msg';\n    statusMsg.textContent = '';\n    var btn = document.getElementById('saveBtn');\n    btn.disabled = true;\n    btn.textContent = 'در حال ثبت و ذخیره...';\n\n    var payload = {\n      proxyName: document.getElementById('proxyName').value.trim(),\n      address: document.getElementById('address').value.trim(),\n      port: Number(document.getElementById('port').value),\n      secretType: document.getElementById('secretType').value,\n      fakeTlsDomain: document.getElementById('fakeTlsDomain').value.trim(),\n      secretHex: document.getElementById('secretHex').value.trim(),\n      cfAccountId: document.getElementById('cfAccountId').value.trim(),\n      cfApiToken: document.getElementById('cfApiToken').value.trim(),\n      cfWorkerName: document.getElementById('cfWorkerName').value.trim(),\n      cfKvNamespaceId: document.getElementById('cfKvNamespaceId').value.trim()\n    };\n\n    try{\n      var res = await fetch('/api/setup', {\n        method: 'POST',\n        headers: {'content-type':'application/json'},\n        body: JSON.stringify(payload)\n      });\n      var data = await res.json();\n      if(!res.ok || !data.ok){\n        throw new Error(data.error || 'خطا در ثبت اطلاعات');\n      }\n      try{\n        var vaultItem = {\n          id: String(Date.now()),\n          savedAt: new Date().toISOString(),\n          name: payload.proxyName,\n          address: payload.address,\n          port: payload.port,\n          secretType: payload.secretType,\n          fakeTlsDomain: payload.fakeTlsDomain,\n          secretHex: payload.secretHex,\n          cfAccountId: payload.cfAccountId,\n          cfApiToken: payload.cfApiToken,\n          cfWorkerName: payload.cfWorkerName,\n          cfKvNamespaceId: (data.kvNamespaceId || payload.cfKvNamespaceId)\n        };\n        localVault.unshift(vaultItem);\n        localStorage.setItem('magnus_proxy_vault', JSON.stringify(localVault.slice(0, 12)));\n      }catch(err){}\n      statusMsg.className = 'msg ok';\n      statusMsg.textContent = 'ثبت شد! در حال انتقال به صفحه پروکسی آماده...';\n      setTimeout(function(){ location.href = '/'; }, 450);\n    }catch(err){\n      statusMsg.className = 'msg err';\n      statusMsg.textContent = err.message || 'خطا در برقراری ارتباط';\n      btn.disabled = false;\n      btn.textContent = 'ثبت و نمایش صفحه نهایی پروکسی';\n    }\n  });\n})();\n</script>\n</body>\n</html>", "window.__DEPLOYER_INIT__=", initPayload);
      return new Response(html, { headers: { 'content-type': "text/html; charset=utf-8" } });
    }

    const html = injectScript("<!doctype html>\n<html lang=\"fa\" dir=\"rtl\">\n<head>\n<meta charset=\"utf-8\"/>\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"/>\n<title>Magnus · پروکسی آماده تلگرام</title>\n<style>\n  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;}\n  *{box-sizing:border-box}\n  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,\"Segoe UI\",Tahoma,sans-serif;background:var(--bg);color:var(--text);padding:20px 16px}\n  .card{width:100%;max-width:420px;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px;text-align:center}\n  h1{margin:0 0 6px;font-size:19px;font-weight:700}\n  .sub{margin:0 0 18px;font-size:12px;color:var(--muted)}\n  .qr-box{display:inline-flex;padding:12px;border:1px solid var(--border);border-radius:12px;background:#fff;margin-bottom:16px}\n  .kv-list{text-align:right;border:1px solid var(--border);border-radius:11px;overflow:hidden;margin-bottom:16px}\n  .kv-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border);font-size:12px}\n  .kv-row:last-child{border-bottom:0}\n  .kv-label{color:var(--muted);font-weight:600;white-space:nowrap}\n  .kv-val{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;direction:ltr;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px;font-size:12px}\n  .copy-mini{border:1px solid var(--border);background:#f8fafc;color:var(--text);padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;white-space:nowrap}\n  .actions{display:flex;flex-direction:column;gap:8px}\n  .btn{display:block;width:100%;text-decoration:none;border:1px solid var(--border);background:#fff;color:var(--text);padding:11px 14px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer}\n  .btn:hover{background:#f8fafc}\n  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}\n  .btn-primary:hover{background:var(--accent-hover)}\n  .edit-link{display:inline-block;margin-top:16px;color:var(--muted);font-size:12px;text-decoration:underline}\n</style>\n</head>\n<body>\n<div class=\"card\">\n  <h1 id=\"proxyTitle\">Magnus Proxy</h1>\n  <p class=\"sub\" id=\"addrSummary\"></p>\n\n  <div class=\"qr-box\" id=\"qrContainer\"></div>\n\n  <div class=\"kv-list\">\n    <div class=\"kv-row\">\n      <span class=\"kv-label\">آدرس</span>\n      <span class=\"kv-val\" id=\"valServer\"></span>\n      <button type=\"button\" class=\"copy-mini\" data-copy=\"server\">کپی</button>\n    </div>\n    <div class=\"kv-row\">\n      <span class=\"kv-label\">پورت</span>\n      <span class=\"kv-val\" id=\"valPort\"></span>\n      <button type=\"button\" class=\"copy-mini\" data-copy=\"port\">کپی</button>\n    </div>\n    <div class=\"kv-row\">\n      <span class=\"kv-label\">سکرت</span>\n      <span class=\"kv-val\" id=\"valSecret\"></span>\n      <button type=\"button\" class=\"copy-mini\" data-copy=\"secret\">کپی</button>\n    </div>\n  </div>\n\n  <div class=\"actions\">\n    <a id=\"tgDirectBtn\" class=\"btn btn-primary\" href=\"#\">افزودن مستقیم به تلگرام</a>\n    <a id=\"tmeLinkBtn\" class=\"btn\" href=\"#\" target=\"_blank\" rel=\"noopener\">باز کردن لینک t.me/proxy</a>\n    <button id=\"copyUrlBtn\" type=\"button\" class=\"btn\">کپی لینک پروکسی</button>\n  </div>\n\n  <a class=\"edit-link\" href=\"/?edit=1\">ایجاد تغییر در پروکسی</a>\n</div>\n\n<script>\n(function(){\n  \nfunction renderQrSvg(text, size) {\n  size = size || 176;\n  var bytes = [];\n  for (var i = 0; i < text.length; i++) {\n    var c = text.charCodeAt(i);\n    if (c < 128) bytes.push(c);\n    else if (c < 2048) bytes.push(192 | (c >> 6), 128 | (c & 63));\n    else bytes.push(224 | (c >> 12), 128 | ((c >> 6) & 63), 128 | (c & 63));\n  }\n  // Version capacities (ECC-L byte mode) and EC codewords/blocks for V1..V10\n  var VDATA = [\n    null,\n    [17, 7, 1, 19, 0, []],\n    [32, 10, 1, 34, 0, []],\n    [53, 15, 1, 55, 0, []],\n    [78, 20, 1, 80, 0, []],\n    [106, 26, 1, 108, 0, []],\n    [134, 18, 2, 68, 0, [6, 34]],\n    [154, 20, 2, 78, 0, [6, 22, 38]],\n    [192, 24, 2, 97, 0, [6, 24, 42]],\n    [230, 30, 2, 116, 0, [6, 26, 46]],\n    [271, 18, 2, 68, 2, [6, 28, 50]]\n  ];\n  var ver = 1;\n  while (ver <= 10 && bytes.length > VDATA[ver][0]) ver++;\n  if (ver > 10) return '';\n  var spec = VDATA[ver];\n  var ecPerBlock = spec[1], b1Count = spec[2], b1Data = spec[3], b2Count = spec[4], align = spec[5];\n  var b2Data = b1Data + 1;\n  var totalData = b1Count * b1Data + b2Count * b2Data;\n  var modCount = ver * 4 + 17;\n\n  // GF(256) tables\n  var EXP = new Uint8Array(512), LOG = new Uint8Array(256), x = 1;\n  for (var i = 0; i < 255; i++) {\n    EXP[i] = x; EXP[i + 255] = x; LOG[x] = i;\n    x = (x << 1) ^ (x & 128 ? 0x11d : 0);\n  }\n  function gfMul(a, b) { return a && b ? EXP[LOG[a] + LOG[b]] : 0; }\n  function rsPoly(deg) {\n    var p = [1];\n    for (var i = 0; i < deg; i++) {\n      var np = new Array(p.length + 1).fill(0);\n      var r = EXP[i];\n      for (var j = 0; j < p.length; j++) {\n        np[j] ^= p[j];\n        np[j + 1] ^= gfMul(p[j], r);\n      }\n      p = np;\n    }\n    return p;\n  }\n  function rsCompute(data, ecLen) {\n    var gen = rsPoly(ecLen);\n    var res = new Array(ecLen).fill(0);\n    for (var i = 0; i < data.length; i++) {\n      var factor = data[i] ^ res[0];\n      res.shift();\n      res.push(0);\n      if (factor) {\n        for (var j = 0; j < ecLen; j++) res[j] ^= gfMul(gen[j + 1], factor);\n      }\n    }\n    return res;\n  }\n\n  // Bit buffer\n  var bits = [];\n  function pushBits(val, len) {\n    for (var i = len - 1; i >= 0; i--) bits.push((val >> i) & 1);\n  }\n  pushBits(4, 4); // Byte mode\n  pushBits(bytes.length, ver < 10 ? 8 : 16);\n  for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);\n  var maxBits = totalData * 8;\n  for (var i = 0; i < 4 && bits.length < maxBits; i++) bits.push(0);\n  while (bits.length % 8 !== 0) bits.push(0);\n  var padBytes = [0xec, 0x11], pi = 0;\n  while (bits.length < maxBits) { pushBits(padBytes[pi % 2], 8); pi++; }\n\n  var codewords = [];\n  for (var i = 0; i < bits.length; i += 8) {\n    var b = 0;\n    for (var j = 0; j < 8; j++) b = (b << 1) | bits[i + j];\n    codewords.push(b);\n  }\n\n  // Split into blocks and compute RS ECC\n  var dataBlocks = [], ecBlocks = [], offset = 0;\n  for (var b = 0; b < b1Count + b2Count; b++) {\n    var len = b < b1Count ? b1Data : b2Data;\n    var blk = codewords.slice(offset, offset + len);\n    offset += len;\n    dataBlocks.push(blk);\n    ecBlocks.push(rsCompute(blk, ecPerBlock));\n  }\n  var finalBytes = [];\n  var maxLen = Math.max(b1Data, b2Count ? b2Data : b1Data);\n  for (var i = 0; i < maxLen; i++) {\n    for (var b = 0; b < dataBlocks.length; b++) {\n      if (i < dataBlocks[b].length) finalBytes.push(dataBlocks[b][i]);\n    }\n  }\n  for (var i = 0; i < ecPerBlock; i++) {\n    for (var b = 0; b < ecBlocks.length; b++) finalBytes.push(ecBlocks[b][i]);\n  }\n\n  // Build matrix\n  var grid = [], isFunc = [];\n  for (var r = 0; r < modCount; r++) {\n    grid.push(new Int8Array(modCount));\n    isFunc.push(new Uint8Array(modCount));\n  }\n  function setFunc(r, c, val) {\n    if (r >= 0 && r < modCount && c >= 0 && c < modCount) {\n      grid[r][c] = val ? 1 : 0;\n      isFunc[r][c] = 1;\n    }\n  }\n  function drawFinder(top, left) {\n    for (var r = -1; r <= 7; r++) {\n      for (var c = -1; c <= 7; c++) {\n        var dist = Math.max(Math.abs(r - 3), Math.abs(c - 3));\n        setFunc(top + r, left + c, dist !== 2 && dist !== 4);\n      }\n    }\n  }\n  drawFinder(0, 0);\n  drawFinder(0, modCount - 7);\n  drawFinder(modCount - 7, 0);\n  for (var i = 8; i < modCount - 8; i++) {\n    setFunc(6, i, i % 2 === 0);\n    setFunc(i, 6, i % 2 === 0);\n  }\n  setFunc(modCount - 8, 8, 1);\n\n  for (var i = 0; i < align.length; i++) {\n    for (var j = 0; j < align.length; j++) {\n      var ar = align[i], ac = align[j];\n      if (isFunc[ar][ac]) continue;\n      for (var dr = -2; dr <= 2; dr++) {\n        for (var dc = -2; dc <= 2; dc++) {\n          setFunc(ar + dr, ac + dc, Math.max(Math.abs(dr), Math.abs(dc)) !== 1);\n        }\n      }\n    }\n  }\n\n  // Reserve format & version areas\n  for (var i = 0; i < 9; i++) {\n    if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0); }\n  }\n  for (var i = 0; i < 8; i++) {\n    setFunc(8, modCount - 1 - i, 0);\n    setFunc(modCount - 1 - i, 8, 0);\n  }\n  if (ver >= 7) {\n    for (var i = 0; i < 6; i++) {\n      for (var j = 0; j < 3; j++) {\n        setFunc(i, modCount - 11 + j, 0);\n        setFunc(modCount - 11 + j, i, 0);\n      }\n    }\n  }\n\n  // Place data bits\n  var bitIdx = 0, totalBits = finalBytes.length * 8;\n  for (var col = modCount - 1; col >= 1; col -= 2) {\n    if (col === 6) col = 5;\n    for (var vert = 0; vert < modCount; vert++) {\n      for (var j = 0; j < 2; j++) {\n        var c = col - j;\n        var upward = ((col + 1) & 2) === 0;\n        var r = upward ? modCount - 1 - vert : vert;\n        if (!isFunc[r][c]) {\n          var bit = 0;\n          if (bitIdx < totalBits) {\n            bit = (finalBytes[bitIdx >> 3] >> (7 - (bitIdx & 7))) & 1;\n            bitIdx++;\n          }\n          grid[r][c] = bit;\n        }\n      }\n    }\n  }\n\n  // Evaluate mask 0..7\n  function applyMask(m, copy) {\n    for (var r = 0; r < modCount; r++) {\n      for (var c = 0; c < modCount; c++) {\n        var v = grid[r][c];\n        if (!isFunc[r][c]) {\n          var inv = false;\n          if (m === 0) inv = (r + c) % 2 === 0;\n          else if (m === 1) inv = r % 2 === 0;\n          else if (m === 2) inv = c % 3 === 0;\n          else if (m === 3) inv = (r + c) % 3 === 0;\n          else if (m === 4) inv = (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0;\n          else if (m === 5) inv = ((r * c) % 2) + ((r * c) % 3) === 0;\n          else if (m === 6) inv = (((r * c) % 2) + ((r * c) % 3)) % 2 === 0;\n          else inv = (((r + c) % 2) + ((r * c) % 3)) % 2 === 0;\n          if (inv) v ^= 1;\n        }\n        copy[r][c] = v;\n      }\n    }\n    // Format info for ECC-L (01) + mask m\n    var data = (1 << 3) | m;\n    var rem = data;\n    for (var i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >> 9) * 0x537);\n    var fmt = ((data << 10) | rem) ^ 0x5412;\n    for (var i = 0; i <= 5; i++) copy[8][i] = (fmt >> i) & 1;\n    copy[8][7] = (fmt >> 6) & 1;\n    copy[8][8] = (fmt >> 7) & 1;\n    copy[7][8] = (fmt >> 8) & 1;\n    for (var i = 9; i < 15; i++) copy[14 - i][8] = (fmt >> i) & 1;\n    for (var i = 0; i < 8; i++) copy[8][modCount - 1 - i] = (fmt >> i) & 1;\n    for (var i = 8; i < 15; i++) copy[modCount - 15 + i][8] = (fmt >> i) & 1;\n    copy[modCount - 8][8] = 1;\n    if (ver >= 7) {\n      var vrem = ver;\n      for (var i = 0; i < 12; i++) vrem = (vrem << 1) ^ ((vrem >> 11) * 0x1f25);\n      var vbits = (ver << 12) | vrem;\n      for (var i = 0; i < 18; i++) {\n        var vb = (vbits >> i) & 1;\n        copy[Math.floor(i / 3)][modCount - 11 + (i % 3)] = vb;\n        copy[modCount - 11 + (i % 3)][Math.floor(i / 3)] = vb;\n      }\n    }\n  }\n  function penalty(mat) {\n    var score = 0;\n    for (var r = 0; r < modCount; r++) {\n      var runR = 0, prevR = -1, runC = 0, prevC = -1;\n      for (var c = 0; c < modCount; c++) {\n        if (mat[r][c] === prevR) runR++; else { if (runR >= 5) score += 3 + (runR - 5); prevR = mat[r][c]; runR = 1; }\n        if (mat[c][r] === prevC) runC++; else { if (runC >= 5) score += 3 + (runC - 5); prevC = mat[c][r]; runC = 1; }\n      }\n      if (runR >= 5) score += 3 + (runR - 5);\n      if (runC >= 5) score += 3 + (runC - 5);\n    }\n    for (var r = 0; r < modCount - 1; r++) {\n      for (var c = 0; c < modCount - 1; c++) {\n        var s = mat[r][c] + mat[r + 1][c] + mat[r][c + 1] + mat[r + 1][c + 1];\n        if (s === 0 || s === 4) score += 3;\n      }\n    }\n    return score;\n  }\n\n  var bestMask = 0, bestScore = 1e9, bestMat = null;\n  for (var m = 0; m < 8; m++) {\n    var mat = [];\n    for (var r = 0; r < modCount; r++) mat.push(new Int8Array(modCount));\n    applyMask(m, mat);\n    var sc = penalty(mat);\n    if (sc < bestScore) { bestScore = sc; bestMask = m; bestMat = mat; }\n  }\n\n  var q = 2, vb = modCount + q * 2;\n  var paths = [];\n  for (var r = 0; r < modCount; r++) {\n    for (var c = 0; c < modCount; c++) {\n      if (bestMat[r][c]) paths.push('M' + (c + q) + ',' + (r + q) + 'h1v1h-1z');\n    }\n  }\n  return '<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 ' + vb + ' ' + vb + '\" width=\"' + size + '\" height=\"' + size + '\" shape-rendering=\"crispEdges\"><rect width=\"100%\" height=\"100%\" fill=\"#ffffff\"/><path d=\"' + paths.join('') + '\" fill=\"#0f172a\"/></svg>';\n}\n\n  var p = window.__PROXY_PUBLIC__ || {};\n  document.getElementById('proxyTitle').textContent = p.name || 'Magnus Proxy';\n\n  var srv = p.address || '';\n  var q = 'server=' + encodeURIComponent(srv) + '&port=' + encodeURIComponent(String(p.port || 443)) + '&secret=' + encodeURIComponent(p.secret || '');\n  var tgUrl = 'tg://proxy?' + q;\n  var httpsUrl = 'https://t.me/proxy?' + q;\n\n  document.getElementById('addrSummary').textContent = 'Magnus · پورت کلادفلر ' + (p.port || 443);\n  document.getElementById('valServer').textContent = srv;\n  document.getElementById('valPort').textContent = String(p.port || 443);\n  document.getElementById('valSecret').textContent = p.secret || '';\n  document.getElementById('tgDirectBtn').href = tgUrl;\n  document.getElementById('tmeLinkBtn').href = httpsUrl;\n  document.getElementById('qrContainer').innerHTML = renderQrSvg(tgUrl, 168);\n\n  function copyTxt(val, btn){\n    navigator.clipboard.writeText(val).then(function(){\n      var prev = btn.textContent;\n      btn.textContent = 'کپی شد';\n      setTimeout(function(){ btn.textContent = prev; }, 1400);\n    });\n  }\n\n  document.querySelectorAll('[data-copy]').forEach(function(btn){\n    btn.addEventListener('click', function(){\n      var k = btn.getAttribute('data-copy');\n      if(k === 'server') copyTxt(srv, btn);\n      else if(k === 'port') copyTxt(String(p.port), btn);\n      else copyTxt(p.secret || '', btn);\n    });\n  });\n\n  document.getElementById('copyUrlBtn').addEventListener('click', function(){\n    copyTxt(httpsUrl, this);\n  });\n})();\n</script>\n</body>\n</html>", "window.__PROXY_PUBLIC__=", state.proxy);
    return new Response(html, { headers: { 'content-type': "text/html; charset=utf-8" } });
  }
};
