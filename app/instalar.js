// Botão "Instalar app": Android/computador usam o aviso do navegador; iPhone mostra o passo a passo.
(function () {
  var NOME = document.querySelector('meta[name="apple-mobile-web-app-title"]');
  NOME = NOME ? NOME.content : 'o app';
  var instalado = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
  var pediu = /[?&]instalar=1/.test(location.search), ev = null, bar = null;
  var ua = navigator.userAgent, ios = /iphone|ipad|ipod/i.test(ua) || (/macintosh/i.test(ua) && navigator.maxTouchPoints > 1);
  var safari = ios && !/crios|fxios|edgios/i.test(ua);
  var KEY = 'cj-inst-x' + (location.pathname.indexOf('/pessoal') === 0 ? '-p' : '');
  var dispensou = false; try { dispensou = Date.now() - Number(localStorage.getItem(KEY) || 0) < 7 * 864e5; } catch (e) {}
  var css = '#cji{position:fixed;left:12px;right:12px;bottom:calc(12px + env(safe-area-inset-bottom));z-index:70;max-width:460px;margin:0 auto;background:#0b3a4d;color:#fff;border-radius:18px;padding:14px;box-shadow:0 12px 36px rgba(0,0,0,.35);font:15.5px/1.4 Atkinson,system-ui,sans-serif;display:flex;gap:12px;align-items:center}' +
    '#cji img{width:44px;height:44px;border-radius:11px;flex:none}#cji div{flex:1;min-width:0}#cji b{display:block;font-size:15.5px}#cji small{color:#c9d6e8;font-size:13.5px}' +
    '#cji ol{margin:6px 0 0;padding-left:18px;color:#e6edf7;font-size:14px}#cji button{font:inherit;font-weight:800;border:0;border-radius:12px;min-height:44px;padding:0 14px;cursor:pointer}' +
    '#cji .ok{background:#c9391f;color:#fff}#cji .no{background:transparent;color:#c9d6e8;padding:0 8px}';
  // não cobre a apresentação nem a tela de login: espera elas saírem
  function livre() { var o = document.getElementById('onb'); return (!o || o.classList.contains('hide')) && !document.getElementById('cjc'); }
  function quandoLivre(modo) { if (pediu || livre()) { mostrar(modo); return; } var t = setInterval(function () { if (bar || instalado) { clearInterval(t); return; } if (livre()) { clearInterval(t); mostrar(ev ? 'pronto' : modo); } }, 1500); }
  function fechar(lembrar) { if (bar) { bar.remove(); bar = null; } if (lembrar) try { localStorage.setItem(KEY, Date.now()); } catch (e) {} }
  function mostrar(modo) {
    if (bar || instalado) return;
    var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);
    bar = document.createElement('div'); bar.id = 'cji'; bar.setAttribute('role', 'dialog'); bar.setAttribute('aria-label', 'Instalar ' + NOME);
    var ic = (document.querySelector('link[rel="apple-touch-icon"]') || {}).href || '/icon-192.png';
    var txt = modo === 'ios' ? '<b>Instalar ' + NOME + ' no iPhone</b>' + (safari ? '<ol><li>Toque em <b style="display:inline">Compartilhar</b> (o quadrado com a seta).</li><li>Escolha <b style="display:inline">Adicionar à Tela de Início</b>.</li><li>Abra pelo ícone e entre com o mesmo e-mail e senha: o app da Tela de Início não usa o login do Safari.</li></ol>' : '<small>Abra este endereço no Safari para instalar.</small>')
      : modo === 'manual' ? '<b>Instalar ' + NOME + '</b><small>No menu do navegador (⋮), toque em “Instalar app” ou “Adicionar à tela inicial”.</small>'
      : '<b>Instalar ' + NOME + '</b><small>Fica na tela inicial e abre em tela cheia.</small>';
    bar.innerHTML = '<img src="' + ic + '" alt=""><div>' + txt + '</div>' + (modo === 'pronto' ? '<button type="button" class="ok">Instalar</button>' : '') + '<button type="button" class="no" aria-label="Fechar">' + (modo === 'pronto' ? 'Agora não' : 'Fechar') + '</button>';
    document.body.appendChild(bar);
    // fica acima da barra de abas, sem cobrir a navegação
    var nav = document.querySelector('#tabs, nav.tabs, nav[aria-label]'); if (nav && nav.offsetParent !== null && /fixed|sticky/.test(getComputedStyle(nav).position)) bar.style.bottom = 'calc(' + (nav.offsetHeight + 22) + 'px + env(safe-area-inset-bottom))';
    bar.querySelector('.no').onclick = function () { fechar(true); };
    var ok = bar.querySelector('.ok');
    if (ok) ok.onclick = async function () { if (!ev) return; ev.prompt(); try { var r = await ev.userChoice; if (r && r.outcome === 'accepted') fechar(false); } catch (e) {} ev = null; };
  }
  addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); ev = e; if (bar) { fechar(false); } if (pediu || !dispensou) quandoLivre('pronto'); });
  addEventListener('appinstalled', function () { instalado = true; fechar(false); });
  // quem chama de dentro do app (botão em Perfil / Ajustes)
  window.CJ_INSTALAR = function () { if (instalado) return 'instalado'; fechar(false); mostrar(ev ? 'pronto' : ios ? 'ios' : 'manual'); return ev ? 'pronto' : ios ? 'ios' : 'manual'; };
  window.CJ_INSTALADO = function () { return instalado; };
  function inicio() {
    if (instalado) return;
    if (ios) { if (pediu || !dispensou) quandoLivre('ios'); return; }
    if (pediu) setTimeout(function () { if (!ev && !bar) mostrar('manual'); }, 2500);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', inicio); else inicio();
})();
