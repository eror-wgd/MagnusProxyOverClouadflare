import {
  CLOUDFLARE_ALL_PORTS,
  CLOUDFLARE_HTTP_PORTS,
  CLOUDFLARE_HTTPS_PORTS,
  GeneratedWorkerBundle,
  ProxyConfig,
} from '../types/proxy';
import { buildFinalSecret, isValidIPv6, stripIPv6Brackets } from './network';
import { WORKER_INLINE_QR_JS } from './workerQrInline';
import { createCfSafeObfuscatedBundle, createFullXorEnvelope } from './xorObfuscator';

function buildDeployerHtml(): string {
  const httpsOptions = CLOUDFLARE_HTTPS_PORTS.map(
    (p) => `<option value="${p}">${p} (HTTPS)</option>`
  ).join('');
  const httpOptions = CLOUDFLARE_HTTP_PORTS.map(
    (p) => `<option value="${p}">${p} (HTTP)</option>`
  ).join('');

  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Magnus · دیپلویر پروکسی تلگرام</title>
<style>
  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;--ok:#16a34a;--err:#dc2626;}
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:var(--bg);color:var(--text);line-height:1.6;padding:24px 16px}
  .wrap{max-width:740px;margin:0 auto}
  .card{background:var(--card);border:1px solid var(--border);border-radius:14px;padding:24px}
  h1{margin:0 0 6px;font-size:20px;font-weight:700}
  .sub{margin:0 0 20px;color:var(--muted);font-size:13px}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:14px}
  @media(max-width:640px){.grid{grid-template-columns:1fr}}
  .full{grid-column:1/-1}
  label{display:block;font-size:12px;font-weight:600;margin-bottom:6px;color:#334155}
  input,select{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font-size:13px;background:#fff;color:var(--text);outline:none;transition:border-color .15s}
  input:focus,select:focus{border-color:var(--accent)}
  .mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;direction:ltr;text-align:left}
  .row{display:flex;gap:8px;align-items:center}
  .btn{border:1px solid var(--border);background:#fff;color:var(--text);padding:9px 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer;white-space:nowrap}
  .btn:hover{background:#f8fafc}
  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}
  .btn-primary:hover{background:var(--accent-hover)}
  .section-title{font-size:13px;font-weight:700;margin:18px 0 10px;padding-top:16px;border-top:1px solid var(--border);color:#1e293b}
  .hint{font-size:11px;color:var(--muted);margin-top:4px}
  .msg{padding:10px 12px;border-radius:9px;font-size:13px;margin-top:14px;display:none}
  .msg.err{display:block;background:#fef2f2;border:1px solid #fecaca;color:var(--err)}
  .msg.ok{display:block;background:#f0fdf4;border:1px solid #bbf7d0;color:var(--ok)}
  .hist-list{display:flex;flex-direction:column;gap:8px;margin-top:8px}
  .hist-item{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font-size:12px;background:#f8fafc}
  .hist-meta{color:var(--muted);font-size:11px;margin-top:2px}
</style>
</head>
<body>
<div class="wrap">
  <div class="card">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px">
      <div>
        <h1 id="pageTitle">Magnus · راه‌اندازی دیپلویر پروکسی تلگرام</h1>
        <p class="sub">آدرس، پورت کلادفلر، سکرت و در صورت نیاز توکن ساخت دیتابیس یا خواندن/ویرایش ورکر را وارد کنید.</p>
      </div>
      <button type="button" class="btn" id="cancelEditBtn" style="display:none">بازگشت به صفحه پروکسی</button>
    </div>

    <form id="deployForm">
      <div class="grid">
        <div>
          <label for="proxyName">عنوان پروکسی</label>
          <input id="proxyName" type="text" placeholder="Magnus Proxy" required />
        </div>
        <div>
          <label for="adminToken">توکن مدیریت (برای ویرایش بعدی پروکسی)</label>
          <input id="adminToken" type="password" class="mono" placeholder="حداقل ۴ کاراکتر" required />
        </div>

        <div class="full section-title">مشخصات پروکسی (آدرس دلخواه و پورت کلادفلر)</div>

        <div>
          <label for="address">آدرس سرور (IPv4، IPv6 یا دامنه دلخواه)</label>
          <input id="address" type="text" class="mono" placeholder="185.143.234.10 یا 2a01:4f8::1 یا domain.com" required />
          <div class="hint" id="addrHint">هر مقدار معتبری از IPv4، IPv6 یا دامنه قابل ثبت است.</div>
        </div>

        <div>
          <label for="port">پورت کلادفلر (Cloudflare Port)</label>
          <select id="port" class="mono" required>
            <optgroup label="HTTPS Ports (پیشنهادی)">
              ${httpsOptions}
            </optgroup>
            <optgroup label="HTTP Ports">
              ${httpOptions}
            </optgroup>
          </select>
          <div class="hint">فقط پورت‌های رسمی پشتیبانی‌شده کلادفلر</div>
        </div>

        <div>
          <label for="secretType">نوع سکرت (MTProto Secret)</label>
          <select id="secretType">
            <option value="ee">Fake-TLS (پیشنهادی - پیشوند ee)</option>
            <option value="dd">Random Padding (پیشوند dd)</option>
            <option value="standard">استاندارد (۳۲ کاراکتر Hex)</option>
          </select>
        </div>

        <div id="tlsDomainWrap">
          <label for="fakeTlsDomain">دامنه Fake-TLS</label>
          <input id="fakeTlsDomain" type="text" class="mono" value="cloudflare.com" placeholder="cloudflare.com" />
        </div>

        <div class="full">
          <label for="secretHex">کلید پایه سکرت (۳۲ کاراکتر Hex)</label>
          <div class="row">
            <input id="secretHex" type="text" class="mono" maxlength="32" required />
            <button type="button" class="btn" id="genSecretBtn">تولید تصادفی</button>
          </div>
          <div class="hint mono" id="finalSecretPreview"></div>
        </div>

        <div class="full section-title">توکن ساخت دیتابیس و دسترسی خواندن/ویرایش ورکر (اختیاری)</div>

        <div>
          <label for="cfAccountId">Cloudflare Account ID</label>
          <input id="cfAccountId" type="text" class="mono" placeholder="برای ساخت دیتابیس KV یا ویرایش ورکر" />
        </div>
        <div>
          <label for="cfApiToken">Cloudflare API Token</label>
          <input id="cfApiToken" type="password" class="mono" placeholder="KV:Edit / D1:Edit / Workers Scripts:Edit" />
        </div>
        <div>
          <label for="cfWorkerName">نام ورکر (Worker Name)</label>
          <input id="cfWorkerName" type="text" class="mono" placeholder="magnus-proxy" />
        </div>
        <div>
          <label for="cfKvNamespaceId">شناسه دیتابیس KV / D1 (اختیاری)</label>
          <input id="cfKvNamespaceId" type="text" class="mono" placeholder="در صورت نیاز با توکن بالا خودکار ساخته می‌شود" />
        </div>
      </div>

      <div id="statusMsg" class="msg"></div>

      <div class="row" style="margin-top:18px;justify-content:space-between">
        <button type="submit" class="btn btn-primary" id="saveBtn">ثبت و نمایش صفحه نهایی پروکسی</button>
        <span class="hint">توکن‌ها و تنظیمات قبلی در تاریخچه نگهداری می‌شوند.</span>
      </div>
    </form>

    <div id="historySection" style="display:none">
      <div class="section-title">اطلاعات و توکن‌های ذخیره‌شده قبلی</div>
      <div class="hist-list" id="historyList"></div>
    </div>
  </div>
</div>

<script>
(function(){
  var init = window.__DEPLOYER_INIT__ || {};
  var editSessionToken = init.editSessionToken || '';
  var form = document.getElementById('deployForm');
  var statusMsg = document.getElementById('statusMsg');

  function hexRand(n){
    var a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return Array.from(a, function(b){return b.toString(16).padStart(2,'0')}).join('');
  }
  function strToHex(s){
    var b = new TextEncoder().encode(s);
    return Array.from(b, function(x){return x.toString(16).padStart(2,'0')}).join('');
  }
  function updateSecretPreview(){
    var st = document.getElementById('secretType').value;
    var base = (document.getElementById('secretHex').value || '').replace(/[^0-9a-fA-F]/g,'').toLowerCase().slice(0,32);
    var dom = (document.getElementById('fakeTlsDomain').value || 'cloudflare.com').trim().toLowerCase();
    document.getElementById('tlsDomainWrap').style.display = st === 'ee' ? 'block' : 'none';
    var fin = base;
    if(st === 'dd') fin = 'dd' + base;
    else if(st === 'ee') fin = 'ee' + base + strToHex(dom);
    document.getElementById('finalSecretPreview').textContent = fin ? ('Secret: ' + fin) : '';
  }

  document.getElementById('genSecretBtn').addEventListener('click', function(){
    document.getElementById('secretHex').value = hexRand(16);
    updateSecretPreview();
  });
  document.getElementById('secretType').addEventListener('change', updateSecretPreview);
  document.getElementById('secretHex').addEventListener('input', updateSecretPreview);
  document.getElementById('fakeTlsDomain').addEventListener('input', updateSecretPreview);

  function fillFields(d){
    if(!d) return;
    if(d.name) document.getElementById('proxyName').value = d.name;
    if(d.address !== undefined) document.getElementById('address').value = d.address;
    if(d.port) document.getElementById('port').value = String(d.port);
    if(d.secretType) document.getElementById('secretType').value = d.secretType;
    if(d.fakeTlsDomain) document.getElementById('fakeTlsDomain').value = d.fakeTlsDomain;
    if(d.secretHex) document.getElementById('secretHex').value = d.secretHex;
    else if(d.secret){
      var s = d.secret;
      if(s.startsWith('ee') && s.length >= 34) document.getElementById('secretHex').value = s.slice(2, 34);
      else if(s.startsWith('dd') && s.length >= 34) document.getElementById('secretHex').value = s.slice(2, 34);
      else document.getElementById('secretHex').value = s.slice(0, 32);
    }
    if(d.cfAccountId !== undefined) document.getElementById('cfAccountId').value = d.cfAccountId;
    if(d.cfApiToken !== undefined) document.getElementById('cfApiToken').value = d.cfApiToken;
    if(d.cfWorkerName !== undefined) document.getElementById('cfWorkerName').value = d.cfWorkerName;
    if(d.cfKvNamespaceId !== undefined) document.getElementById('cfKvNamespaceId').value = d.cfKvNamespaceId;
    if(d.adminToken) document.getElementById('adminToken').value = d.adminToken;
    updateSecretPreview();
  }

  fillFields(init);
  if(!document.getElementById('secretHex').value){
    document.getElementById('secretHex').value = hexRand(16);
  }
  updateSecretPreview();

  if(init.isEditing){
    document.getElementById('pageTitle').textContent = 'Magnus · ویرایش تنظیمات پروکسی';
    var admInput = document.getElementById('adminToken');
    admInput.required = false;
    admInput.placeholder = 'برای حفظ توکن فعلی خالی بگذارید';
    document.getElementById('cancelEditBtn').style.display = 'inline-block';
    document.getElementById('cancelEditBtn').addEventListener('click', function(){
      location.href = '/';
    });
  }

  var localVault = [];
  try{ localVault = JSON.parse(localStorage.getItem('magnus_proxy_vault') || '[]'); }catch(e){}
  var combinedHistory = [];
  var seen = {};
  (init.history || []).concat(localVault).forEach(function(item){
    var k = (item.address || '') + '|' + (item.port || '') + '|' + (item.secret || item.secretHex || '');
    if(!seen[k]){ seen[k] = true; combinedHistory.push(item); }
  });

  if(combinedHistory.length > 0){
    document.getElementById('historySection').style.display = 'block';
    var hl = document.getElementById('historyList');
    combinedHistory.slice(0, 8).forEach(function(item){
      var row = document.createElement('div');
      row.className = 'hist-item';
      var info = document.createElement('div');
      var title = document.createElement('strong');
      title.textContent = item.name || 'Magnus Proxy';
      var meta = document.createElement('div');
      meta.className = 'hist-meta mono';
      meta.textContent = (item.address || '') + ':' + item.port + (item.cfAccountId ? (' · CF:' + item.cfAccountId.slice(0,8) + '...') : '');
      info.appendChild(title);
      info.appendChild(meta);
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'btn';
      btn.textContent = 'بازیابی';
      btn.addEventListener('click', function(){ fillFields(item); });
      row.appendChild(info);
      row.appendChild(btn);
      hl.appendChild(row);
    });
  }

  form.addEventListener('submit', async function(e){
    e.preventDefault();
    statusMsg.className = 'msg';
    statusMsg.textContent = '';
    var btn = document.getElementById('saveBtn');
    btn.disabled = true;
    btn.textContent = 'در حال ثبت و ذخیره...';

    var payload = {
      proxyName: document.getElementById('proxyName').value.trim(),
      adminToken: document.getElementById('adminToken').value,
      editSessionToken: editSessionToken,
      address: document.getElementById('address').value.trim(),
      port: Number(document.getElementById('port').value),
      secretType: document.getElementById('secretType').value,
      fakeTlsDomain: document.getElementById('fakeTlsDomain').value.trim(),
      secretHex: document.getElementById('secretHex').value.trim(),
      cfAccountId: document.getElementById('cfAccountId').value.trim(),
      cfApiToken: document.getElementById('cfApiToken').value.trim(),
      cfWorkerName: document.getElementById('cfWorkerName').value.trim(),
      cfKvNamespaceId: document.getElementById('cfKvNamespaceId').value.trim()
    };

    try{
      var res = await fetch('/api/setup', {
        method: 'POST',
        headers: {'content-type':'application/json'},
        body: JSON.stringify(payload)
      });
      var data = await res.json();
      if(!res.ok || !data.ok){
        throw new Error(data.error || 'خطا در ثبت اطلاعات');
      }
      try{
        var vaultItem = {
          id: String(Date.now()),
          savedAt: new Date().toISOString(),
          name: payload.proxyName,
          address: payload.address,
          port: payload.port,
          secretType: payload.secretType,
          fakeTlsDomain: payload.fakeTlsDomain,
          secretHex: payload.secretHex,
          cfAccountId: payload.cfAccountId,
          cfApiToken: payload.cfApiToken,
          cfWorkerName: payload.cfWorkerName,
          cfKvNamespaceId: (data.kvNamespaceId || payload.cfKvNamespaceId)
        };
        localVault.unshift(vaultItem);
        localStorage.setItem('magnus_proxy_vault', JSON.stringify(localVault.slice(0, 12)));
      }catch(err){}
      statusMsg.className = 'msg ok';
      statusMsg.textContent = 'ثبت شد! در حال انتقال به صفحه پروکسی آماده...';
      setTimeout(function(){ location.href = '/'; }, 450);
    }catch(err){
      statusMsg.className = 'msg err';
      statusMsg.textContent = err.message || 'خطا در برقراری ارتباط';
      btn.disabled = false;
      btn.textContent = 'ثبت و نمایش صفحه نهایی پروکسی';
    }
  });
})();
</script>
</body>
</html>`;
}

function buildReadyHtml(): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>Magnus · پروکسی آماده تلگرام</title>
<style>
  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:var(--bg);color:var(--text);padding:20px 16px}
  .card{width:100%;max-width:420px;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px;text-align:center}
  h1{margin:0 0 6px;font-size:19px;font-weight:700}
  .sub{margin:0 0 18px;font-size:12px;color:var(--muted)}
  .qr-box{display:inline-flex;padding:12px;border:1px solid var(--border);border-radius:12px;background:#fff;margin-bottom:16px}
  .kv-list{text-align:right;border:1px solid var(--border);border-radius:11px;overflow:hidden;margin-bottom:16px}
  .kv-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border);font-size:12px}
  .kv-row:last-child{border-bottom:0}
  .kv-label{color:var(--muted);font-weight:600;white-space:nowrap}
  .kv-val{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;direction:ltr;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:210px;font-size:12px}
  .copy-mini{border:1px solid var(--border);background:#f8fafc;color:var(--text);padding:4px 8px;border-radius:6px;font-size:11px;cursor:pointer;white-space:nowrap}
  .actions{display:flex;flex-direction:column;gap:8px}
  .btn{display:block;width:100%;text-decoration:none;border:1px solid var(--border);background:#fff;color:var(--text);padding:11px 14px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer}
  .btn:hover{background:#f8fafc}
  .btn-primary{background:var(--accent);border-color:var(--accent);color:#fff}
  .btn-primary:hover{background:var(--accent-hover)}
  .edit-link{margin-top:16px;background:none;border:0;color:var(--muted);font-size:12px;cursor:pointer;text-decoration:underline}
  .modal-bg{position:fixed;inset:0;background:rgba(15,23,42,.45);display:none;align-items:center;justify-content:center;padding:16px}
  .modal-bg.open{display:flex}
  .modal{width:100%;max-width:360px;background:#fff;border-radius:14px;padding:20px;border:1px solid var(--border);text-align:right}
  .modal h2{margin:0 0 8px;font-size:15px}
  .modal input{width:100%;padding:10px 12px;border:1px solid var(--border);border-radius:9px;font-size:13px;margin:10px 0;direction:ltr}
  .err{color:#dc2626;font-size:12px;margin-bottom:8px;display:none}
</style>
</head>
<body>
<div class="card">
  <h1 id="proxyTitle">Magnus Proxy</h1>
  <p class="sub" id="addrSummary"></p>

  <div class="qr-box" id="qrContainer"></div>

  <div class="kv-list">
    <div class="kv-row">
      <span class="kv-label">آدرس</span>
      <span class="kv-val" id="valServer"></span>
      <button type="button" class="copy-mini" data-copy="server">کپی</button>
    </div>
    <div class="kv-row">
      <span class="kv-label">پورت</span>
      <span class="kv-val" id="valPort"></span>
      <button type="button" class="copy-mini" data-copy="port">کپی</button>
    </div>
    <div class="kv-row">
      <span class="kv-label">سکرت</span>
      <span class="kv-val" id="valSecret"></span>
      <button type="button" class="copy-mini" data-copy="secret">کپی</button>
    </div>
  </div>

  <div class="actions">
    <a id="tgDirectBtn" class="btn btn-primary" href="#">افزودن مستقیم به تلگرام</a>
    <a id="tmeLinkBtn" class="btn" href="#" target="_blank" rel="noopener">باز کردن لینک t.me/proxy</a>
    <button id="copyUrlBtn" type="button" class="btn">کپی لینک پروکسی</button>
  </div>

  <button type="button" class="edit-link" id="openEditBtn">ایجاد تغییر در پروکسی</button>
</div>

<div class="modal-bg" id="unlockModal">
  <div class="modal">
    <h2>احراز هویت برای ویرایش پروکسی</h2>
    <p style="margin:0;font-size:12px;color:#64748b">توکن مدیریت را وارد کنید تا وارد صفحه ویرایش و تاریخچه توکن‌ها شوید.</p>
    <input type="password" id="unlockTokenInput" placeholder="Admin Token" />
    <div class="err" id="unlockErr"></div>
    <div style="display:flex;gap:8px">
      <button type="button" class="btn btn-primary" id="confirmUnlockBtn">تأیید و ویرایش</button>
      <button type="button" class="btn" id="closeModalBtn">انصراف</button>
    </div>
  </div>
</div>

<script>
(function(){
  ${WORKER_INLINE_QR_JS}
  var p = window.__PROXY_PUBLIC__ || {};
  document.getElementById('proxyTitle').textContent = p.name || 'Magnus Proxy';

  var srv = p.address || '';
  var q = 'server=' + encodeURIComponent(srv) + '&port=' + encodeURIComponent(String(p.port || 443)) + '&secret=' + encodeURIComponent(p.secret || '');
  var tgUrl = 'tg://proxy?' + q;
  var httpsUrl = 'https://t.me/proxy?' + q;

  document.getElementById('addrSummary').textContent = 'Magnus · پورت کلادفلر ' + (p.port || 443);
  document.getElementById('valServer').textContent = srv;
  document.getElementById('valPort').textContent = String(p.port || 443);
  document.getElementById('valSecret').textContent = p.secret || '';
  document.getElementById('tgDirectBtn').href = tgUrl;
  document.getElementById('tmeLinkBtn').href = httpsUrl;
  document.getElementById('qrContainer').innerHTML = renderQrSvg(tgUrl, 168);

  function copyTxt(val, btn){
    navigator.clipboard.writeText(val).then(function(){
      var prev = btn.textContent;
      btn.textContent = 'کپی شد';
      setTimeout(function(){ btn.textContent = prev; }, 1400);
    });
  }

  document.querySelectorAll('[data-copy]').forEach(function(btn){
    btn.addEventListener('click', function(){
      var k = btn.getAttribute('data-copy');
      if(k === 'server') copyTxt(srv, btn);
      else if(k === 'port') copyTxt(String(p.port), btn);
      else copyTxt(p.secret || '', btn);
    });
  });

  document.getElementById('copyUrlBtn').addEventListener('click', function(){
    copyTxt(httpsUrl, this);
  });

  var modal = document.getElementById('unlockModal');
  document.getElementById('openEditBtn').addEventListener('click', function(){
    modal.classList.add('open');
    document.getElementById('unlockTokenInput').focus();
  });
  document.getElementById('closeModalBtn').addEventListener('click', function(){
    modal.classList.remove('open');
  });
  document.getElementById('confirmUnlockBtn').addEventListener('click', async function(){
    var tok = document.getElementById('unlockTokenInput').value;
    var errEl = document.getElementById('unlockErr');
    errEl.style.display = 'none';
    try{
      var res = await fetch('/api/unlock', {
        method:'POST',
        headers:{'content-type':'application/json'},
        body: JSON.stringify({ adminToken: tok })
      });
      var data = await res.json();
      if(!res.ok || !data.ok) throw new Error(data.error || 'توکن نامعتبر است');
      location.href = '/?edit=' + encodeURIComponent(data.editSessionToken);
    }catch(e){
      errEl.textContent = e.message;
      errEl.style.display = 'block';
    }
  });
})();
</script>
</body>
</html>`;
}

export function generateWorkerBundle(config: ProxyConfig): GeneratedWorkerBundle {
  const normalizedAddress = isValidIPv6(config.address)
    ? stripIPv6Brackets(config.address)
    : config.address.trim();

  const finalSecret = buildFinalSecret(
    config.secretType,
    config.secretHex,
    config.fakeTlsDomain
  );

  const seedObj = {
    configured: !config.startInDeployerMode,
    proxyName: config.proxyName || 'Magnus Proxy',
    address: normalizedAddress,
    port: Number(config.port) || 443,
    secretType: config.secretType,
    secretHex: config.secretHex,
    fakeTlsDomain: config.fakeTlsDomain.trim() || 'cloudflare.com',
    secret: finalSecret,
    cfAccountId: config.cfAccountId.trim(),
    cfWorkerName: config.cfWorkerName.trim() || 'magnus-proxy',
    cfKvNamespaceId: config.cfKvNamespaceId.trim(),
  };

  const strings: Record<string, string> = {
    DEPLOYER_HTML: buildDeployerHtml(),
    READY_HTML: buildReadyHtml(),
    SEED_JSON: JSON.stringify(seedObj),
    DEFAULT_ADMIN: config.adminToken || '',
    CACHE_URL: 'https://magnus-proxy.internal/state-v1',
    KV_KEY: 'magnus_proxy_state_v1',
    CF_API_BASE: 'https://api.cloudflare.com/client/v4',
    KV_TITLE: 'magnus-proxy-kv',
    ROUTE_SETUP: '/api/setup',
    ROUTE_UNLOCK: '/api/unlock',
    ROUTE_STATUS: '/api/status',
    CT_HTML: 'text/html; charset=utf-8',
    CT_JSON: 'application/json; charset=utf-8',
    ERR_INVALID_ADDR: 'آدرس سرور نمی‌تواند خالی باشد.',
    ERR_INVALID_PORT: 'پورت انتخاب‌شده جزو پورت‌های مجاز کلادفلر نیست.',
    ERR_INVALID_SECRET: 'مقدار کلید پایه سکرت باید ۳۲ کاراکتر Hex معتبر باشد.',
    ERR_ADMIN_REQ: 'وارد کردن توکن مدیریت (حداقل ۴ کاراکتر) الزامی است.',
    ERR_UNAUTHORIZED: 'توکن مدیریت اشتباه است.',
    SEED_MARKER: 'window.__DEPLOYER_INIT__=',
    PUBLIC_MARKER: 'window.__PROXY_PUBLIC__=',
    BODY_CLOSE: '</body>',
  };

  const cfPortsLiteral = JSON.stringify([...CLOUDFLARE_ALL_PORTS]);

  const buildWorkerLogic = (
    S: (key: string) => string,
    id: (name: string) => string
  ): string => {
    const fnSha = id('sha256Hex');
    const fnXorEnc = id('xorEnc');
    const fnXorDec = id('xorDec');
    const fnHexUtf8 = id('strToHex');
    const fnLoadState = id('loadState');
    const fnSaveState = id('saveState');
    const fnCfKvRead = id('cfKvRead');
    const fnCfKvWrite = id('cfKvWrite');
    const fnInject = id('injectScript');
    const fnJson = id('jsonRes');
    const cfPortsVar = id('cfAllowedPorts');

    return `
const ${cfPortsVar} = ${cfPortsLiteral};

async function ${fnSha}(txt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

function ${fnXorEnc}(plain, key) {
  if (!plain) return '';
  const tb = new TextEncoder().encode(plain);
  const kb = new TextEncoder().encode(key || 'magnus');
  const out = new Uint8Array(tb.length);
  for (let i = 0; i < tb.length; i++) out[i] = tb[i] ^ kb[i % kb.length];
  let bin = '';
  for (let i = 0; i < out.length; i++) bin += String.fromCharCode(out[i]);
  return btoa(bin);
}

function ${fnXorDec}(b64, key) {
  if (!b64) return '';
  try {
    const bin = atob(b64);
    const kb = new TextEncoder().encode(key || 'magnus');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) ^ kb[i % kb.length];
    return new TextDecoder().decode(out);
  } catch {
    return '';
  }
}

function ${fnHexUtf8}(s) {
  return Array.from(new TextEncoder().encode(s), b => b.toString(16).padStart(2, '0')).join('');
}

function ${fnJson}(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': ${S('CT_JSON')} }
  });
}

function ${fnInject}(html, marker, payload) {
  const tag = '<script>' + marker + JSON.stringify(payload) + '<\\/script>';
  return html.replace(${S('BODY_CLOSE')}, tag + ${S('BODY_CLOSE')});
}

async function ${fnCfKvRead}(env) {
  if (!env.CF_ACCOUNT_ID || !env.CF_API_TOKEN || !env.CF_KV_ID) return null;
  try {
    const r = await fetch(${S('CF_API_BASE')} + '/accounts/' + env.CF_ACCOUNT_ID + '/storage/kv/namespaces/' + env.CF_KV_ID + '/values/' + ${S('KV_KEY')}, {
      headers: { 'Authorization': 'Bearer ' + env.CF_API_TOKEN }
    });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

async function ${fnCfKvWrite}(accId, token, kvId, state) {
  if (!accId || !token) return kvId || '';
  let targetKv = kvId;
  try {
    if (!targetKv) {
      const listRes = await fetch(${S('CF_API_BASE')} + '/accounts/' + accId + '/storage/kv/namespaces?per_page=50', {
        headers: { 'Authorization': 'Bearer ' + token }
      });
      if (listRes.ok) {
        const listJson = await listRes.json();
        const found = (listJson.result || []).find(n => n.title === ${S('KV_TITLE')});
        if (found) targetKv = found.id;
      }
      if (!targetKv) {
        const createRes = await fetch(${S('CF_API_BASE')} + '/accounts/' + accId + '/storage/kv/namespaces', {
          method: 'POST',
          headers: { 'Authorization': 'Bearer ' + token, 'content-type': 'application/json' },
          body: JSON.stringify({ title: ${S('KV_TITLE')} })
        });
        if (createRes.ok) {
          const cJson = await createRes.json();
          targetKv = cJson.result && cJson.result.id ? cJson.result.id : '';
        }
      }
    }
    if (targetKv) {
      await fetch(${S('CF_API_BASE')} + '/accounts/' + accId + '/storage/kv/namespaces/' + targetKv + '/values/' + ${S('KV_KEY')}, {
        method: 'PUT',
        headers: { 'Authorization': 'Bearer ' + token, 'content-type': 'application/json' },
        body: JSON.stringify(state)
      });
    }
  } catch {}
  return targetKv || '';
}

async function ${fnLoadState}(env) {
  if (env.PROXY_KV) {
    const raw = await env.PROXY_KV.get(${S('KV_KEY')});
    if (raw) { try { return JSON.parse(raw); } catch {} }
  }
  const fromApi = await ${fnCfKvRead}(env);
  if (fromApi) return fromApi;
  try {
    const cached = await caches.default.match(new Request(${S('CACHE_URL')}));
    if (cached) return await cached.json();
  } catch {}
  const seed = JSON.parse(${S('SEED_JSON')});
  const defAdmin = ${S('DEFAULT_ADMIN')};
  const adminHash = defAdmin ? await ${fnSha}(defAdmin) : '';
  return {
    configured: Boolean(seed.configured),
    adminTokenHash: adminHash,
    unlockSalt: 'v1',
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
      cfKvNamespaceId: seed.cfKvNamespaceId || '',
      cfApiTokenEnc: ''
    },
    history: []
  };
}

async function ${fnSaveState}(env, state, rawCfToken) {
  const jsonStr = JSON.stringify(state);
  if (env.PROXY_KV) {
    await env.PROXY_KV.put(${S('KV_KEY')}, jsonStr);
  }
  const accId = (state.credentials && state.credentials.cfAccountId) || env.CF_ACCOUNT_ID || '';
  const tok = rawCfToken || env.CF_API_TOKEN || '';
  const kvId = (state.credentials && state.credentials.cfKvNamespaceId) || env.CF_KV_ID || '';
  const resolvedKv = await ${fnCfKvWrite}(accId, tok, kvId, state);
  if (resolvedKv && state.credentials) {
    state.credentials.cfKvNamespaceId = resolvedKv;
  }
  try {
    await caches.default.put(
      new Request(${S('CACHE_URL')}),
      new Response(JSON.stringify(state), { headers: { 'content-type': ${S('CT_JSON')}, 'cache-control': 'max-age=31536000' } })
    );
  } catch {}
  return resolvedKv;
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const state = await ${fnLoadState}(env);

    if (url.pathname === ${S('ROUTE_STATUS')} && request.method === 'GET') {
      return ${fnJson}({ configured: state.configured, proxy: state.proxy });
    }

    if (url.pathname === ${S('ROUTE_UNLOCK')} && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const tok = String(body.adminToken || '');
      const hash = await ${fnSha}(tok);
      if (!state.adminTokenHash || hash !== state.adminTokenHash) {
        return ${fnJson}({ ok: false, error: ${S('ERR_UNAUTHORIZED')} }, 403);
      }
      const session = await ${fnSha}(state.adminTokenHash + ':' + (state.unlockSalt || 'v1'));
      const decryptedCf = (state.credentials && state.credentials.cfApiTokenEnc)
        ? ${fnXorDec}(state.credentials.cfApiTokenEnc, tok)
        : '';
      return ${fnJson}({ ok: true, editSessionToken: session, cfApiToken: decryptedCf });
    }

    if (url.pathname === ${S('ROUTE_SETUP')} && request.method === 'POST') {
      const body = await request.json().catch(() => ({}));
      const adminToken = String(body.adminToken || '').trim();
      const editSession = String(body.editSessionToken || '');
      if (state.configured) {
        const expectedSession = await ${fnSha}(state.adminTokenHash + ':' + (state.unlockSalt || 'v1'));
        const directHash = adminToken ? await ${fnSha}(adminToken) : '';
        const okAuth = (directHash && directHash === state.adminTokenHash) ||
                       (editSession && editSession === expectedSession);
        if (!okAuth) {
          return ${fnJson}({ ok: false, error: ${S('ERR_UNAUTHORIZED')} }, 403);
        }
      }

      if (!state.configured && (!adminToken || adminToken.length < 4)) {
        return ${fnJson}({ ok: false, error: ${S('ERR_ADMIN_REQ')} }, 400);
      }
      if (adminToken && adminToken.length < 4) {
        return ${fnJson}({ ok: false, error: ${S('ERR_ADMIN_REQ')} }, 400);
      }

      let address = String(body.address || '').trim();
      if (address.startsWith('[') && address.endsWith(']')) {
        address = address.slice(1, -1).trim();
      }
      if (!address || /\\s/.test(address)) {
        return ${fnJson}({ ok: false, error: ${S('ERR_INVALID_ADDR')} }, 400);
      }

      const port = Number(body.port);
      if (!${cfPortsVar}.includes(port)) {
        return ${fnJson}({ ok: false, error: ${S('ERR_INVALID_PORT')} }, 400);
      }

      const secretType = ['standard', 'dd', 'ee'].includes(body.secretType) ? body.secretType : 'ee';
      const secretHex = String(body.secretHex || '').replace(/[^0-9a-fA-F]/g, '').toLowerCase();
      if (secretHex.length !== 32) {
        return ${fnJson}({ ok: false, error: ${S('ERR_INVALID_SECRET')} }, 400);
      }
      const fakeTlsDomain = String(body.fakeTlsDomain || 'cloudflare.com').trim().toLowerCase();
      let finalSecret = secretHex;
      if (secretType === 'dd') finalSecret = 'dd' + secretHex;
      else if (secretType === 'ee') finalSecret = 'ee' + secretHex + ${fnHexUtf8}(fakeTlsDomain || 'cloudflare.com');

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
      const nextAdminHash = adminToken ? await ${fnSha}(adminToken) : state.adminTokenHash;
      const nextState = {
        configured: true,
        adminTokenHash: nextAdminHash,
        unlockSalt: crypto.randomUUID(),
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
          cfKvNamespaceId: String(body.cfKvNamespaceId || '').trim(),
          cfApiTokenEnc: rawCfToken ? ${fnXorEnc}(rawCfToken, adminToken || editSession) : (state.credentials ? state.credentials.cfApiTokenEnc : '')
        },
        history: prevHistory
      };

      const resolvedKv = await ${fnSaveState}(env, nextState, rawCfToken);
      return ${fnJson}({ ok: true, kvNamespaceId: resolvedKv });
    }

    const editParam = url.searchParams.get('edit');
    const expectedEdit = state.adminTokenHash
      ? await ${fnSha}(state.adminTokenHash + ':' + (state.unlockSalt || 'v1'))
      : '';
    const isAuthorizedEdit = Boolean(state.configured && editParam && expectedEdit && editParam === expectedEdit);
    if (!state.configured || isAuthorizedEdit) {
      const seed = JSON.parse(${S('SEED_JSON')});
      const initPayload = {
        isEditing: isAuthorizedEdit,
        editSessionToken: isAuthorizedEdit ? editParam : '',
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
      const html = ${fnInject}(${S('DEPLOYER_HTML')}, ${S('SEED_MARKER')}, initPayload);
      return new Response(html, { headers: { 'content-type': ${S('CT_HTML')} } });
    }

    const html = ${fnInject}(${S('READY_HTML')}, ${S('PUBLIC_MARKER')}, state.proxy);
    return new Response(html, { headers: { 'content-type': ${S('CT_HTML')} } });
  }
};
`;
  };

  const readableBody = buildWorkerLogic(
    (key) => JSON.stringify(strings[key]),
    (name) => name
  );
  const readableCode = `// Magnus (MagnusProxyOverClouadflare) — Cloudflare Worker Deployer & Telegram Proxy\n${readableBody.trim()}\n`;

  const obfResult =
    config.obfuscationMode === 'full-xor'
      ? createFullXorEnvelope(readableCode, config.xorKey)
      : createCfSafeObfuscatedBundle(strings, buildWorkerLogic, config.xorKey);

  const workerSlug =
    (config.cfWorkerName || 'magnus-proxy')
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-') || 'magnus-proxy';

  const wranglerToml = [
    `name = "${workerSlug}"`,
    `main = "worker-obfuscated.js"`,
    `compatibility_date = "2026-01-01"`,
    ``,
    `# اختیاری: در صورت نیاز به دیتابیس KV کلادفلر`,
    `# [[kv_namespaces]]`,
    `# binding = "PROXY_KV"`,
    `# id = "${config.cfKvNamespaceId || 'YOUR_KV_NAMESPACE_ID'}"`,
  ].join('\n');

  const readmeMd = [
    `# Magnus (MagnusProxyOverClouadflare)`,
    ``,
    `مخزن گیت‌هاب: \`https://github.com/eror-wgd/MagnusProxyOverClouadflare\``,
    ``,
    `## ویژگی‌ها`,
    `- **ورکر دو مرحله‌ای (Deployer ← Ready Proxy)**:`,
    `  - **نمای اول**: دریافت توکن مدیریت، توکن‌های کلادفلر (برای ساخت خودکار دیتابیس KV یا خواندن/ویرایش ورکر)، آدرس دلخواه (IPv4 / IPv6 / دامنه)، پورت کلادفلر و سکرت تلگرام.`,
    `  - **نمای نهایی**: نمایش تنها یک صفحه ساده با لینک آماده تلگرام، کد QR، کپی سریع، افزودن مستقیم به تلگرام و دکمه ویرایش پروکسی.`,
    `- **پورت‌های مجاز کلادفلر**: HTTPS (\`443, 2053, 2083, 2087, 2096, 8443\`) و HTTP (\`80, 8080, 8880, 2052, 2082, 2086, 2095\`).`,
    `- **نسخه مبهم‌سازی‌شده (XOR + Base64)**: فایل \`worker-obfuscated.js\` بدون استفاده از \`eval\` و کاملاً سازگار با Cloudflare Workers.`,
    `- **ذخیره اطلاعات قبلی**: نگهداری توکن‌ها و تنظیمات قبلی در تاریخچه برای بازیابی سریع.`,
    ``,
    `## نصب و دیپلوی`,
    `\`\`\`bash`,
    `npx wrangler deploy worker-obfuscated.js`,
    `\`\`\``,
  ].join('\n');

  return {
    readableCode,
    obfuscatedCode: obfResult.code,
    wranglerToml,
    readmeMd,
    stats: {
      readableBytes: new TextEncoder().encode(readableCode).length,
      obfuscatedBytes: new TextEncoder().encode(obfResult.code).length,
      encryptedChunks: obfResult.encryptedChunks,
      xorKeyLength: (config.xorKey || 'CF_TG_PROXY_KEY').length,
    },
    sampleVerification: {
      index: obfResult.sampleIndex,
      encryptedBase64: obfResult.sampleEncryptedBase64,
      decodedPreview: obfResult.sampleDecodedPreview,
    },
  };
}
