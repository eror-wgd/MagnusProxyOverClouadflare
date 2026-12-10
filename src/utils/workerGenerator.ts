import { GeneratedWorkerBundle, ProxyConfig } from '../types/proxy';
import { buildFinalSecret, stripIPv6Brackets } from './network';
import { WORKER_INLINE_QR_JS } from './workerQrInline';
import { createCfSafeObfuscatedBundle, createFullXorEnvelope } from './xorObfuscator';

function buildDeployerHtml(): string {
  return `<!doctype html>
<html lang="fa" dir="rtl">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width,initial-scale=1"/>
<title>دیپلویر پروکسی تلگرام</title>
<style>
  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;--ok:#16a34a;--err:#dc2626;}
  *{box-sizing:border-box}
  body{margin:0;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:var(--bg);color:var(--text);line-height:1.6;padding:24px 16px}
  .wrap{max-width:760px;margin:0 auto}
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
  .seg{display:flex;gap:6px;background:#f1f5f9;padding:4px;border-radius:9px}
  .seg button{flex:1;border:0;background:transparent;padding:8px 10px;border-radius:7px;font-size:12px;font-weight:600;color:#475569;cursor:pointer}
  .seg button.active{background:#fff;color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.06)}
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
        <h1 id="pageTitle">راه‌اندازی دیپلویر پروکسی تلگرام</h1>
        <p class="sub">اطلاعات و توکن‌های دسترسی را وارد کنید تا صفحه نهایی پروکسی آماده و ذخیره شود.</p>
      </div>
      <button type="button" class="btn" id="cancelEditBtn" style="display:none">بازگشت به صفحه پروکسی</button>
    </div>

    <form id="deployForm">
      <div class="grid">
        <div>
          <label for="proxyName">عنوان پروکسی</label>
          <input id="proxyName" type="text" placeholder="مثلاً: پروکسی پرسرعت کلادفلر" required />
        </div>
        <div>
          <label for="adminToken">توکن مدیریت (برای ویرایش بعدی)</label>
          <input id="adminToken" type="password" class="mono" placeholder="حداقل ۶ کاراکتر" required />
        </div>

        <div class="full section-title">تنظیمات آدرس (IPv4 / IPv6) و پورت</div>

        <div class="full">
          <label>نوع آدرس سرور</label>
          <div class="seg" id="addrModeSeg">
            <button type="button" data-mode="ipv4" class="active">IPv4 / دامنه</button>
            <button type="button" data-mode="ipv6">IPv6</button>
            <button type="button" data-mode="dual">هر دو (IPv4 + IPv6)</button>
          </div>
        </div>

        <div id="ipv4Wrap">
          <label for="ipv4">آدرس IPv4 یا دامنه</label>
          <input id="ipv4" type="text" class="mono" placeholder="185.143.234.10" />
        </div>

        <div id="ipv6Wrap" style="display:none">
          <label for="ipv6">آدرس IPv6</label>
          <input id="ipv6" type="text" class="mono" placeholder="2a01:4f8:c012:abcd::1" />
        </div>

        <div>
          <label for="port">پورت (Port)</label>
          <div class="row">
            <input id="port" type="number" min="1" max="65535" class="mono" value="443" required />
            <button type="button" class="btn" data-port="443">443</button>
            <button type="button" class="btn" data-port="8443">8443</button>
          </div>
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

        <div class="full section-title">توکن‌ها و دسترسی‌های کلادفلر (برای ذخیره‌سازی پایدار)</div>

        <div>
          <label for="cfAccountId">Cloudflare Account ID</label>
          <input id="cfAccountId" type="text" class="mono" placeholder="اختیاری - ۳۲ کاراکتر" />
        </div>
        <div>
          <label for="cfApiToken">Cloudflare API Token</label>
          <input id="cfApiToken" type="password" class="mono" placeholder="Workers KV:Edit / Scripts:Edit" />
        </div>
        <div>
          <label for="cfWorkerName">نام ورکر (Worker Name)</label>
          <input id="cfWorkerName" type="text" class="mono" placeholder="tg-proxy-worker" />
        </div>
        <div>
          <label for="cfKvNamespaceId">KV Namespace ID (اختیاری)</label>
          <input id="cfKvNamespaceId" type="text" class="mono" placeholder="در صورت خالی بودن خودکار ساخته می‌شود" />
        </div>
      </div>

      <div id="statusMsg" class="msg"></div>

      <div class="row" style="margin-top:18px;justify-content:space-between">
        <button type="submit" class="btn btn-primary" id="saveBtn">ثبت و انتشار صفحه پروکسی</button>
        <span class="hint" id="storageHint">اطلاعات قبلی در تاریخچه ذخیره می‌شود.</span>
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
  var addrMode = init.addressMode || 'ipv4';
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
  function updateModeUI(){
    document.querySelectorAll('#addrModeSeg button').forEach(function(btn){
      btn.classList.toggle('active', btn.getAttribute('data-mode') === addrMode);
    });
    document.getElementById('ipv4Wrap').style.display = (addrMode === 'ipv4' || addrMode === 'dual') ? 'block' : 'none';
    document.getElementById('ipv6Wrap').style.display = (addrMode === 'ipv6' || addrMode === 'dual') ? 'block' : 'none';
  }
  function updateSecretPreview(){
    var st = document.getElementById('secretType').value;
    var base = (document.getElementById('secretHex').value || '').replace(/[^0-9a-fA-F]/g,'').toLowerCase().slice(0,32);
    var dom = (document.getElementById('fakeTlsDomain').value || 'cloudflare.com').trim().toLowerCase();
    document.getElementById('tlsDomainWrap').style.display = st === 'ee' ? 'block' : 'none';
    var fin = base;
    if(st === 'dd') fin = 'dd' + base;
    else if(st === 'ee') fin = 'ee' + base + strToHex(dom);
    document.getElementById('finalSecretPreview').textContent = fin ? ('Final Secret: ' + fin) : '';
  }

  document.querySelectorAll('#addrModeSeg button').forEach(function(btn){
    btn.addEventListener('click', function(){
      addrMode = btn.getAttribute('data-mode');
      updateModeUI();
    });
  });
  document.querySelectorAll('[data-port]').forEach(function(btn){
    btn.addEventListener('click', function(){
      document.getElementById('port').value = btn.getAttribute('data-port');
    });
  });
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
    if(d.addressMode){ addrMode = d.addressMode; updateModeUI(); }
    if(d.ipv4 !== undefined) document.getElementById('ipv4').value = d.ipv4;
    if(d.ipv6 !== undefined) document.getElementById('ipv6').value = d.ipv6;
    if(d.port) document.getElementById('port').value = d.port;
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

  // Load initial seed or unlocked state
  fillFields(init);
  if(!document.getElementById('secretHex').value){
    document.getElementById('secretHex').value = hexRand(16);
  }
  updateModeUI();
  updateSecretPreview();

  if(init.isEditing){
    document.getElementById('pageTitle').textContent = 'ویرایش تنظیمات پروکسی تلگرام';
    var admInput = document.getElementById('adminToken');
    admInput.required = false;
    admInput.placeholder = 'برای حفظ توکن فعلی خالی بگذارید';
    document.getElementById('cancelEditBtn').style.display = 'inline-block';
    document.getElementById('cancelEditBtn').addEventListener('click', function(){
      location.href = '/';
    });
  }

  // Merge worker history with browser local vault so previous tokens & configs are always accessible
  var localVault = [];
  try{ localVault = JSON.parse(localStorage.getItem('cf_tg_deployer_vault') || '[]'); }catch(e){}
  var combinedHistory = [];
  var seen = {};
  (init.history || []).concat(localVault).forEach(function(item){
    var k = (item.ipv4 || '') + '|' + (item.ipv6 || '') + '|' + (item.port || '') + '|' + (item.secret || '');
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
      title.textContent = item.name || 'پروکسی ذخیره‌شده';
      var meta = document.createElement('div');
      meta.className = 'hist-meta mono';
      meta.textContent = (item.ipv4 || item.ipv6 || '') + ':' + item.port + (item.cfAccountId ? (' · CF:' + item.cfAccountId.slice(0,8) + '...') : '');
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
      addressMode: addrMode,
      ipv4: document.getElementById('ipv4').value.trim(),
      ipv6: document.getElementById('ipv6').value.trim(),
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
          addressMode: payload.addressMode,
          ipv4: payload.ipv4,
          ipv6: payload.ipv6,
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
        localStorage.setItem('cf_tg_deployer_vault', JSON.stringify(localVault.slice(0, 12)));
      }catch(err){}
      statusMsg.className = 'msg ok';
      statusMsg.textContent = 'تنظیمات با موفقیت ثبت شد! در حال انتقال به صفحه پروکسی...';
      setTimeout(function(){ location.href = '/'; }, 500);
    }catch(err){
      statusMsg.className = 'msg err';
      statusMsg.textContent = err.message || 'خطا در برقراری ارتباط';
      btn.disabled = false;
      btn.textContent = 'ثبت و انتشار صفحه پروکسی';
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
<title>پروکسی آماده تلگرام</title>
<style>
  :root{--bg:#f8fafc;--card:#ffffff;--border:#e2e8f0;--text:#0f172a;--muted:#64748b;--accent:#0284c7;--accent-hover:#0369a1;}
  *{box-sizing:border-box}
  body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,"Segoe UI",Tahoma,sans-serif;background:var(--bg);color:var(--text);padding:20px 16px}
  .card{width:100%;max-width:440px;background:var(--card);border:1px solid var(--border);border-radius:16px;padding:24px;text-align:center}
  h1{margin:0 0 6px;font-size:19px;font-weight:700}
  .sub{margin:0 0 18px;font-size:12px;color:var(--muted)}
  .seg{display:flex;gap:6px;background:#f1f5f9;padding:4px;border-radius:10px;margin-bottom:16px}
  .seg button{flex:1;border:0;background:transparent;padding:7px 10px;border-radius:7px;font-size:12px;font-weight:600;color:#475569;cursor:pointer}
  .seg button.active{background:#fff;color:var(--text);box-shadow:0 1px 2px rgba(0,0,0,.06)}
  .qr-box{display:inline-flex;padding:12px;border:1px solid var(--border);border-radius:12px;background:#fff;margin-bottom:16px}
  .kv-list{text-align:right;border:1px solid var(--border);border-radius:11px;overflow:hidden;margin-bottom:16px}
  .kv-row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:10px 12px;border-bottom:1px solid var(--border);font-size:12px}
  .kv-row:last-child{border-bottom:0}
  .kv-label{color:var(--muted);font-weight:600;white-space:nowrap}
  .kv-val{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,monospace;direction:ltr;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;max-width:220px;font-size:12px}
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
  <h1 id="proxyTitle">پروکسی تلگرام</h1>
  <p class="sub" id="addrSummary"></p>

  <div class="seg" id="stackSwitch" style="display:none">
    <button type="button" data-stack="ipv4" class="active">نسخه IPv4</button>
    <button type="button" data-stack="ipv6">نسخه IPv6</button>
  </div>

  <div class="qr-box" id="qrContainer"></div>

  <div class="kv-list">
    <div class="kv-row">
      <span class="kv-label">سرور</span>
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
  var activeStack = (p.addressMode === 'ipv6' || (!p.ipv4 && p.ipv6)) ? 'ipv6' : 'ipv4';
  document.getElementById('proxyTitle').textContent = p.name || 'پروکسی آماده تلگرام';

  if(p.ipv4 && p.ipv6){
    document.getElementById('stackSwitch').style.display = 'flex';
  }

  function currentServer(){
    return activeStack === 'ipv6' ? (p.ipv6 || p.ipv4) : (p.ipv4 || p.ipv6);
  }
  function buildLinks(){
    var srv = currentServer() || '';
    var q = 'server=' + encodeURIComponent(srv) + '&port=' + encodeURIComponent(String(p.port || 443)) + '&secret=' + encodeURIComponent(p.secret || '');
    return { tg: 'tg://proxy?' + q, https: 'https://t.me/proxy?' + q, server: srv };
  }
  function render(){
    var links = buildLinks();
    document.getElementById('addrSummary').textContent = (activeStack === 'ipv6' ? 'پشتیبانی IPv6' : 'پشتیبانی IPv4') + ' · پورت ' + (p.port || 443);
    document.getElementById('valServer').textContent = links.server;
    document.getElementById('valPort').textContent = String(p.port || 443);
    document.getElementById('valSecret').textContent = p.secret || '';
    document.getElementById('tgDirectBtn').href = links.tg;
    document.getElementById('tmeLinkBtn').href = links.https;
    document.getElementById('qrContainer').innerHTML = renderQrSvg(links.tg, 168);
    document.querySelectorAll('#stackSwitch button').forEach(function(b){
      b.classList.toggle('active', b.getAttribute('data-stack') === activeStack);
    });
  }

  document.querySelectorAll('#stackSwitch button').forEach(function(b){
    b.addEventListener('click', function(){
      activeStack = b.getAttribute('data-stack');
      render();
    });
  });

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
      var links = buildLinks();
      if(k === 'server') copyTxt(links.server, btn);
      else if(k === 'port') copyTxt(String(p.port), btn);
      else copyTxt(p.secret || '', btn);
    });
  });

  document.getElementById('copyUrlBtn').addEventListener('click', function(){
    copyTxt(buildLinks().https, this);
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

  render();
})();
</script>
</body>
</html>`;
}

export function generateWorkerBundle(config: ProxyConfig): GeneratedWorkerBundle {
  const finalSecret = buildFinalSecret(
    config.secretType,
    config.secretHex,
    config.fakeTlsDomain
  );

  const seedObj = {
    configured: !config.startInDeployerMode,
    proxyName: config.proxyName || 'پروکسی تلگرام کلادفلر',
    addressMode: config.addressMode,
    ipv4: config.ipv4Address.trim(),
    ipv6: stripIPv6Brackets(config.ipv6Address),
    port: Number(config.port) || 443,
    secretType: config.secretType,
    secretHex: config.secretHex,
    fakeTlsDomain: config.fakeTlsDomain.trim() || 'cloudflare.com',
    secret: finalSecret,
    cfAccountId: config.cfAccountId.trim(),
    cfWorkerName: config.cfWorkerName.trim(),
    cfKvNamespaceId: config.cfKvNamespaceId.trim(),
    defaultAdminTokenHint: config.adminToken ? true : false,
  };

  // Pre-compute deterministic SHA-256 note or runtime hash in Worker
  // All string literals live in this table so CF-Safe XOR/Base64 encrypts every sensitive string cleanly.
  const strings: Record<string, string> = {
    DEPLOYER_HTML: buildDeployerHtml(),
    READY_HTML: buildReadyHtml(),
    SEED_JSON: JSON.stringify(seedObj),
    DEFAULT_ADMIN: config.adminToken || '',
    CACHE_URL: 'https://tg-proxy-deployer.internal/state-v1',
    KV_KEY: 'tg_proxy_deployer_state_v1',
    CF_API_BASE: 'https://api.cloudflare.com/client/v4',
    KV_TITLE: 'tg-proxy-deployer-store',
    ROUTE_SETUP: '/api/setup',
    ROUTE_UNLOCK: '/api/unlock',
    ROUTE_STATUS: '/api/status',
    CT_HTML: 'text/html; charset=utf-8',
    CT_JSON: 'application/json; charset=utf-8',
    ERR_INVALID_ADDR: 'آدرس IPv4 یا IPv6 وارد شده معتبر نیست.',
    ERR_INVALID_PORT: 'پورت باید عددی بین 1 تا 65535 باشد.',
    ERR_INVALID_SECRET: 'مقدار کلید پایه سکرت باید ۳۲ کاراکتر Hex معتبر باشد.',
    ERR_ADMIN_REQ: 'وارد کردن توکن مدیریت (حداقل ۴ کاراکتر) الزامی است.',
    ERR_UNAUTHORIZED: 'توکن مدیریت اشتباه است.',
    SEED_MARKER: 'window.__DEPLOYER_INIT__=',
    PUBLIC_MARKER: 'window.__PROXY_PUBLIC__=',
    BODY_CLOSE: '</body>',
  };

  const buildWorkerLogic = (
    S: (key: string) => string,
    id: (name: string) => string
  ): string => {
    const fnSha = id('sha256Hex');
    const fnXorEnc = id('xorEnc');
    const fnXorDec = id('xorDec');
    const fnIsV4 = id('isValidV4');
    const fnIsV6 = id('isValidV6');
    const fnHexUtf8 = id('strToHex');
    const fnLoadState = id('loadState');
    const fnSaveState = id('saveState');
    const fnCfKvRead = id('cfKvRead');
    const fnCfKvWrite = id('cfKvWrite');
    const fnInject = id('injectScript');
    const fnJson = id('jsonRes');

    return `
async function ${fnSha}(txt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(txt));
  return Array.from(new Uint8Array(buf), b => b.toString(16).padStart(2, '0')).join('');
}

function ${fnXorEnc}(plain, key) {
  if (!plain) return '';
  const tb = new TextEncoder().encode(plain);
  const kb = new TextEncoder().encode(key || 'admin');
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
    const kb = new TextEncoder().encode(key || 'admin');
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i) ^ kb[i % kb.length];
    return new TextDecoder().decode(out);
  } catch {
    return '';
  }
}

function ${fnIsV4}(ip) {
  const p = String(ip || '').trim().split('.');
  if (p.length !== 4) return false;
  return p.every(x => /^\\d{1,3}$/.test(x) && Number(x) >= 0 && Number(x) <= 255);
}

function ${fnIsV6}(ip) {
  let s = String(ip || '').trim();
  if (s.startsWith('[') && s.endsWith(']')) s = s.slice(1, -1);
  if (!s.includes(':')) return false;
  const parts = s.split('::');
  if (parts.length > 2) return false;
  const okG = g => /^[0-9a-fA-F]{1,4}$/.test(g);
  if (parts.length === 2) {
    const l = parts[0] ? parts[0].split(':') : [];
    const r = parts[1] ? parts[1].split(':') : [];
    return (l.length + r.length) < 8 && l.every(okG) && r.every(okG);
  }
  const g = s.split(':');
  return g.length === 8 && g.every(okG);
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
    proxy: {
      name: seed.proxyName,
      addressMode: seed.addressMode,
      ipv4: seed.ipv4,
      ipv6: seed.ipv6,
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
      return ${fnJson}({ ok: true, editSessionToken: session });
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

      const mode = ['ipv4', 'ipv6', 'dual'].includes(body.addressMode) ? body.addressMode : 'ipv4';
      const ipv4 = String(body.ipv4 || '').trim();
      let ipv6 = String(body.ipv6 || '').trim();
      if (ipv6.startsWith('[') && ipv6.endsWith(']')) ipv6 = ipv6.slice(1, -1).trim();

      const validDomain = s => /^(?=.{1,253}$)(?:[a-zA-Z0-9-]+\\.)+[a-zA-Z]{2,63}$/.test(s);
      if ((mode === 'ipv4' || mode === 'dual') && !${fnIsV4}(ipv4) && !validDomain(ipv4)) {
        return ${fnJson}({ ok: false, error: ${S('ERR_INVALID_ADDR')} }, 400);
      }
      if ((mode === 'ipv6' || mode === 'dual') && !${fnIsV6}(ipv6)) {
        return ${fnJson}({ ok: false, error: ${S('ERR_INVALID_ADDR')} }, 400);
      }

      const port = Number(body.port);
      if (!Number.isInteger(port) || port < 1 || port > 65535) {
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
      if (state.proxy && (state.proxy.ipv4 || state.proxy.ipv6)) {
        prevHistory.unshift({
          id: String(Date.now()),
          savedAt: new Date().toISOString(),
          name: state.proxy.name,
          addressMode: state.proxy.addressMode,
          ipv4: state.proxy.ipv4,
          ipv6: state.proxy.ipv6,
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
          name: String(body.proxyName || 'پروکسی تلگرام').trim(),
          addressMode: mode,
          ipv4: mode === 'ipv6' ? '' : ipv4,
          ipv6: mode === 'ipv4' ? '' : ipv6,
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
          cfApiTokenEnc: rawCfToken ? ${fnXorEnc}(rawCfToken, adminToken) : (state.credentials ? state.credentials.cfApiTokenEnc : '')
        },
        history: prevHistory
      };

      const resolvedKv = await ${fnSaveState}(env, nextState, rawCfToken);
      return ${fnJson}({ ok: true, kvNamespaceId: resolvedKv });
    }

    // Main HTML view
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
        addressMode: (state.proxy && state.proxy.addressMode) || seed.addressMode,
        ipv4: (state.proxy && state.proxy.ipv4) || seed.ipv4,
        ipv6: (state.proxy && state.proxy.ipv6) || seed.ipv6,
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

  // 1. Readable Worker Source
  const readableBody = buildWorkerLogic(
    (key) => JSON.stringify(strings[key]),
    (name) => name
  );
  const readableCode = `// Cloudflare Worker — Telegram MTProto Proxy Deployer & Ready Portal\n${readableBody.trim()}\n`;

  // 2. Obfuscated Worker Source (CF-Safe or Full-XOR Envelope)
  const obfResult =
    config.obfuscationMode === 'full-xor'
      ? createFullXorEnvelope(readableCode, config.xorKey)
      : createCfSafeObfuscatedBundle(strings, buildWorkerLogic, config.xorKey);

  // 3. wrangler.toml
  const workerSlug = (config.cfWorkerName || 'tg-proxy-deployer')
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, '-') || 'tg-proxy-deployer';

  const wranglerToml = [
    `name = "${workerSlug}"`,
    `main = "worker-obfuscated.js"`,
    `compatibility_date = "2026-01-01"`,
    ``,
    `# اختیاری: برای ذخیره‌سازی دائمی در تمام سرورهای کلادفلر یک KV بسازید و شناسه را جایگزین کنید`,
    `# [[kv_namespaces]]`,
    `# binding = "PROXY_KV"`,
    `# id = "${config.cfKvNamespaceId || 'YOUR_KV_NAMESPACE_ID'}"`,
    ``,
    `# متغیرهای اختیاری (در صورت عدم ثبت در فرم دیپلویر)`,
    `# [vars]`,
    `# CF_ACCOUNT_ID = "${config.cfAccountId || ''}"`,
    `# CF_KV_ID = "${config.cfKvNamespaceId || ''}"`,
  ].join('\n');

  return {
    readableCode,
    obfuscatedCode: obfResult.code,
    wranglerToml,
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
