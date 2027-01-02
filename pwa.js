/* VEXOR 3D — registro do PWA, botão "Instalar app" e aviso de atualização */
(function () {
  'use strict';
  var standalone = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  var deferred = null;
  var KEY = 'vexor_pwa_dismissed';

  var isStudio = /^\/studio/i.test(location.pathname);
  if ('serviceWorker' in navigator) {
    window.addEventListener('load', function () {
      navigator.serviceWorker.register('/sw.js').then(function (reg) {
        reg.addEventListener('updatefound', function () {
          var nw = reg.installing;
          if (!nw) return;
          nw.addEventListener('statechange', function () {
            if (nw.state === 'installed' && navigator.serviceWorker.controller && !isStudio) toast('Nova versão disponível', 'Atualizar', function () { nw.postMessage('SKIP_WAITING'); });
          });
        });
        setInterval(function () { reg.update().catch(function () {}); }, 60 * 60 * 1000);
      }).catch(function () {});
      var reloaded = false;
      navigator.serviceWorker.addEventListener('controllerchange', function () { if (reloaded || isStudio) return; reloaded = true; location.reload(); });
    });
  }

  function css() {
    if (document.getElementById('pwa-css')) return;
    var s = document.createElement('style'); s.id = 'pwa-css';
    s.textContent = '.pwa-bar{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:99999;max-width:460px;margin:0 auto;display:flex;align-items:center;gap:12px;padding:12px 14px;background:rgba(10,14,22,.96);border:1px solid rgba(80,140,255,.35);border-radius:16px;box-shadow:0 12px 40px rgba(0,0,0,.55);color:#E6EDF7;font:600 14px/1.3 system-ui,sans-serif;backdrop-filter:blur(12px)}' +
      '.pwa-bar img{width:40px;height:40px;border-radius:10px;flex:none}.pwa-bar span{flex:1;min-width:0}.pwa-bar small{display:block;color:#8DA0BC;font-weight:500;font-size:12px}' +
      '.pwa-bar button{border:0;border-radius:10px;padding:10px 14px;font:700 14px system-ui,sans-serif;cursor:pointer}.pwa-go{background:#1D6BFF;color:#fff}.pwa-x{background:transparent;color:#8DA0BC;padding:10px 8px!important}';
    document.head.appendChild(s);
  }
  function bar(html, onGo, goLabel) {
    css(); var old = document.getElementById('pwa-bar'); if (old) old.remove();
    var d = document.createElement('div'); d.id = 'pwa-bar'; d.className = 'pwa-bar';
    d.innerHTML = '<img src="/icons/icon-192.png" alt="">' + html + (goLabel ? '<button class="pwa-go">' + goLabel + '</button>' : '') + '<button class="pwa-x" aria-label="Fechar">✕</button>';
    document.body.appendChild(d);
    d.querySelector('.pwa-x').onclick = function () { d.remove(); try { localStorage.setItem(KEY, String(Date.now())); } catch (e) {} };
    if (goLabel) d.querySelector('.pwa-go').onclick = function () { d.remove(); onGo(); };
  }
  function toast(msg, label, fn) { bar('<span>' + msg + '</span>', fn, label); }
  function dismissedRecently() { try { var t = +localStorage.getItem(KEY); return t && Date.now() - t < 7 * 864e5; } catch (e) { return false; } }

  window.addEventListener('beforeinstallprompt', function (e) {
    e.preventDefault(); deferred = e;
    document.documentElement.classList.add('pwa-can-install');
    var btns = document.querySelectorAll('[data-pwa-install]');
    btns.forEach(function (b) { b.hidden = false; b.style.display = ''; });
    if (!standalone && !isStudio && !dismissedRecently()) setTimeout(function () {
      if (deferred) bar('<span>Instalar VEXOR 3D<small>Use como app no celular</small></span>', install, 'Instalar');
    }, 4000);
  });

  function install() {
    if (!deferred) return iosHelp();
    deferred.prompt();
    deferred.userChoice.finally(function () { deferred = null; document.querySelectorAll('[data-pwa-install]').forEach(function (b) { b.hidden = true; }); });
  }
  function iosHelp() {
    bar('<span>Instalar no iPhone<small>Toque em Compartilhar e depois em "Adicionar à Tela de Início"</small></span>', function () {}, '');
  }
  window.vexorInstallApp = install;

  window.addEventListener('appinstalled', function () {
    deferred = null; var b = document.getElementById('pwa-bar'); if (b) b.remove();
    document.querySelectorAll('[data-pwa-install]').forEach(function (x) { x.hidden = true; });
  });

  document.addEventListener('click', function (ev) {
    var t = ev.target.closest && ev.target.closest('[data-pwa-install]');
    if (t) { ev.preventDefault(); install(); }
  });

  // iOS Safari não dispara beforeinstallprompt: mostra instrução uma vez
  var isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
  if (isIOS && !standalone && !isStudio && !dismissedRecently()) {
    window.addEventListener('load', function () { setTimeout(iosHelp, 5000); });
  }
})();
