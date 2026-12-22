// Cuidar Junto: login, cadastro e situação da assinatura.
(function () {
  var CJ = window.CJ || {};
  var SITE = 'https://cuidarjuntoapp.com.br';
  var TERMOS = '2026-12';
  var CACHE = 'cj-conta';
  var sb = null;
  try {
    if (window.supabase && CJ.url && CJ.anon) sb = window.supabase.createClient(CJ.url, CJ.anon);
  } catch (e) {}
  window.CJ_SB = sb;
  // aceita o código sozinho ou o link inteiro (quem cola o link do WhatsApp no app instalado)
  function codigoDe(t) {
    t = String(t || '').trim();
    var m = t.match(/[?&]convite=([a-z0-9]{6,40})/i); if (m) return m[1].toLowerCase();
    t = t.replace(/[\s.\-]/g, '');
    return /^[a-z0-9]{6,40}$/i.test(t) ? t.toLowerCase() : '';
  }
  window.CJ_CODIGO_DE = codigoDe;
  // convite por link: guarda o código até a pessoa entrar na conta
  try {
    var cv = new URLSearchParams(location.search).get('convite');
    if (cv && /^[a-z0-9]{6,40}$/i.test(cv)) { localStorage.setItem('cj-convite', cv); history.replaceState(null, '', location.pathname + location.hash); }
  } catch (e) {}
  var convite = ''; try { convite = localStorage.getItem('cj-convite') || ''; } catch (e) {}
  // convite para a equipe de uma empresa (plano Empresas): ?equipe=código
  try {
    var eqv = new URLSearchParams(location.search).get('equipe');
    if (eqv && /^[a-z0-9]{6,40}$/i.test(eqv)) { localStorage.setItem('cj-equipe', eqv.toLowerCase()); history.replaceState(null, '', location.pathname + location.hash); }
  } catch (e) {}
  var equipe = ''; try { equipe = localStorage.getItem('cj-equipe') || ''; } catch (e) {}
  function equipeDe(t) { var m = String(t || '').match(/[?&]equipe=([a-z0-9]{6,40})/i); return m ? m[1].toLowerCase() : ''; }
  window.CJ_EQUIPE_DE = equipeDe;
  async function verEquipe(cod) {
    var v = await sb.rpc('equipe_ver_convite', { p_codigo: cod });
    if (v.error) throw v.error;
    var d = v.data && v.data[0];
    return d ? { valido: d.valido, convidou: d.convidou, papel: 'equipe', empresa: d.empresa, papelEq: d.papel } : { valido: false };
  }
  function avisarSessao(s) { window.CJ_SESSAO = s; try { window.dispatchEvent(new CustomEvent('cj-sessao', { detail: s })); } catch (e) {} }

  var css = '#cjc{position:fixed;inset:0;z-index:60;background:#cbe6eb;display:flex;align-items:center;justify-content:center;padding:20px;overflow:auto;font-family:inherit}' +
    '#cjc .bx{background:#fff;color:#0a2a36;border-radius:26px;padding:24px 22px;width:100%;max-width:420px;margin:auto;overflow:hidden;color-scheme:light}' +
    // ilustração no alto do cartão (no computador, do lado)
    '#cjc .bx::before{content:"";display:block;height:148px;margin:-24px -22px 20px;background:#bfe3e8 url(/img/boas-vindas.webp) 50% 36%/cover}' +
    '#cjc h2{margin:0 0 6px;font-size:27px;line-height:1.15;font-weight:800;letter-spacing:-.012em}#cjc p{margin:0 0 14px;color:#47606b;font-size:16px}' +
    '#cjc label{display:block;font-size:16px;font-weight:700;margin:12px 0 0}#cjc input[type=email],#cjc input[type=password],#cjc input[type=text]{display:block;width:100%;box-sizing:border-box;margin-top:5px;font:inherit;font-weight:500;font-size:17px;min-height:52px;padding:12px 14px;border:1.5px solid #a9c3ca;border-radius:14px;background:#fff;color:#0a2a36}' +
    '#cjc input:focus-visible{outline:3px solid #0e5a70;outline-offset:1px}' +
    '#cjc .ck{display:flex;gap:10px;align-items:flex-start;font-weight:500;font-size:15px;line-height:1.4}#cjc .ck input{margin-top:1px;width:22px;height:22px;flex:none;accent-color:#0e5a70}' +
    '#cjc button.pri{width:100%;margin-top:16px;min-height:54px;border:0;border-radius:16px;background:#c9391f;color:#fff;font:inherit;font-size:18px;font-weight:800;cursor:pointer}' +
    '#cjc button.pri:disabled{opacity:.6}#cjc .lk{background:none;border:0;color:#0d6880;font:inherit;font-size:16px;font-weight:700;cursor:pointer;padding:8px 0;min-height:44px;display:block;margin:4px auto 0}' +
    '#cjc .er{color:#b3261e;font-size:15px;font-weight:700;min-height:20px;margin:10px 0 0}#cjc a{color:#0d6880}' +
    '@media (min-width:900px){#cjc .bx{max-width:920px;min-height:600px;padding:40px 44px 32px 504px;position:relative;display:flex;flex-direction:column;justify-content:center}#cjc .bx::before{position:absolute;left:0;top:0;bottom:0;width:460px;height:auto;margin:0;background-position:46% 50%}}' +
    '@media (max-width:899px) and (max-height:620px){#cjc .bx::before{display:none}}' +
    '#cjt{position:fixed;left:50%;transform:translateX(-50%);bottom:calc(92px + env(safe-area-inset-bottom));z-index:55;background:#0b3a4d;color:#fff;padding:12px 16px;border-radius:16px;font-size:15px;font-weight:600;box-shadow:0 8px 24px rgba(8,42,54,.25);max-width:90vw;text-align:center}' +
    '#cjt a{color:#ffd2c7;font-weight:800}';
  var st = document.createElement('style'); st.textContent = css; document.head.appendChild(st);

  var esc = function (v) { return String(v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  // quem nunca entrou neste aparelho chega no cadastro; quem já entrou (ou abriu #entrar) chega no login
  var jaEntrou = false; try { jaEntrou = !!localStorage.getItem('cj-ja-entrou'); } catch (e) {}
  var modo = location.hash === '#criar' || convite || equipe || (!jaEntrou && location.hash !== '#entrar') ? 'criar' : 'entrar';
  var infoConvite = null;
  var conviteRuim = null; // link já usado, vencido ou cancelado: avisa antes de qualquer cadastro
  var box;
  function caixa() { if (!box) { box = document.createElement('div'); box.id = 'cjc'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'cjh'); document.body.appendChild(box); } return box; }
  function esquecerConvite() { convite = ''; equipe = ''; infoConvite = null; try { localStorage.removeItem('cj-convite'); localStorage.removeItem('cj-equipe'); } catch (e) {} }
  async function verConvite(cod) {
    var v = await sb.rpc('ver_convite', { p_codigo: cod });
    if (v.error) throw v.error;
    return (v.data && v.data[0]) || { valido: false };
  }

  // o link não vale mais: diz o porquê e quem pode mandar outro, sem empurrar para o cadastro de comprador
  function telaRuim() {
    caixa();
    var quem = conviteRuim && conviteRuim.convidou ? esc(conviteRuim.convidou) : 'quem enviou o link';
    box.innerHTML = '<div class="bx"><h2 id="cjh">Este link não vale mais</h2>' +
      '<p style="background:#fdecea;color:#8c1d18;border-radius:12px;padding:10px 12px;font-weight:600">Ele já foi usado, passou dos 7 dias ou foi cancelado. Cada link serve para uma pessoa só.</p>' +
      '<p>Peça um link novo a ' + quem + '. Quando chegar, é só abrir de novo.</p>' +
      '<button class="pri" type="button" data-cod>Tenho outro código ou link</button>' +
      '<button class="lk" type="button" data-ent>Já participo: entrar na minha conta</button>' +
      '<button class="lk" type="button" data-cri>Quero cadastrar alguém que eu cuido</button></div>';
    box.querySelector('[data-cod]').onclick = function () { conviteRuim = null; telaCodigo(); };
    box.querySelector('[data-ent]').onclick = function () { conviteRuim = null; modo = 'entrar'; tela(); };
    box.querySelector('[data-cri]').onclick = function () { conviteRuim = null; modo = 'criar'; tela(); };
    setTimeout(function () { box.querySelector('[data-cod]').focus(); }, 60);
  }

  // código digitado ou link colado: serve para quem instalou o app antes de abrir o convite (no iPhone o app instalado não vê o Safari)
  function telaCodigo() {
    caixa();
    box.innerHTML = '<form class="bx" novalidate><h2 id="cjh">Entrar com um convite</h2>' +
      '<p>Cole aqui o link que você recebeu pelo WhatsApp, ou digite só o código que vem depois de <b>convite=</b>.</p>' +
      '<label>Link ou código do convite<input type="text" name="cod" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="Ex.: 3f9a1c2b7d4e60"></label>' +
      '<p class="er" role="alert"></p><button class="pri" type="submit">Continuar</button>' +
      '<button class="lk" type="button" data-v>Voltar</button></form>';
    var f = box.querySelector('form'), er = box.querySelector('.er'), ci = f.querySelector('[name=cod]');
    box.querySelector('[data-v]').onclick = function () { tela(); };
    f.onsubmit = async function (ev) {
      ev.preventDefault(); er.textContent = '';
      var eqc = equipeDe(ci.value);
      if (eqc && sb) {
        var bq = f.querySelector('.pri'); bq.disabled = true; var ie;
        try { ie = await verEquipe(eqc); } catch (x) { er.textContent = 'Não deu para conferir agora. Confira a internet e tente de novo.'; bq.disabled = false; return; }
        if (!ie.valido) { esquecerConvite(); conviteRuim = ie; telaRuim(); return; }
        equipe = eqc; infoConvite = ie; try { localStorage.setItem('cj-equipe', eqc); } catch (e) {}
        modo = 'criar'; tela(); return;
      }
      var cod = codigoDe(ci.value);
      if (!cod) { er.textContent = 'Confira: o código tem letras e números, sem espaços.'; return; }
      if (!sb) { er.textContent = 'Sem conexão com o servidor. Confira a internet.'; return; }
      var bt = f.querySelector('.pri'); bt.disabled = true;
      var info;
      try { info = await verConvite(cod); } catch (x) { er.textContent = 'Não deu para conferir agora. Confira a internet e tente de novo.'; bt.disabled = false; return; }
      if (!info.valido) { esquecerConvite(); conviteRuim = info; telaRuim(); return; }
      convite = cod; infoConvite = info; try { localStorage.setItem('cj-convite', cod); } catch (e) {}
      modo = 'criar'; tela();
    };
    setTimeout(function () { ci.focus(); }, 60);
  }

  function tela() {
    caixa();
    if (conviteRuim) { telaRuim(); return; }
    var criar = modo === 'criar';
    box.innerHTML = '<form class="bx" novalidate><h2 id="cjh">' + (criar ? 'Criar conta grátis' : 'Entrar no Cuidar Junto') + '</h2>' +
      (infoConvite ? '<p style="background:#e3f1f7;color:#0f4f69;border-radius:12px;padding:10px 12px;font-weight:600">' + esc(infoConvite.convidou) + (infoConvite.papel === 'equipe' ? ' convidou você para a equipe de ' + esc(infoConvite.empresa) + ' no Cuidar Junto, como ' + (infoConvite.papelEq === 'supervisor' ? 'supervisor(a)' : 'cuidador(a)') + '. ' : infoConvite.papel === 'paciente' ? ' enviou este link para você marcar os seus remédios no Cuidar Junto. ' : ' convidou você para ' + (infoConvite.papel === 'cuidador' ? 'registrar' : 'acompanhar') + ' os cuidados de ' + esc(infoConvite.paciente) + '. ') + (criar ? 'Crie sua conta para entrar.' : 'Entre com sua conta.') + '</p>' : '') +
      '<p>' + (infoConvite ? (criar ? 'Quem é convidado não paga nada.' : 'Use o e-mail e a senha da sua conta.') : criar ? '14 dias do plano Família grátis (até 3 pacientes), sem cartão. Depois, continue no plano Grátis ou assine.' : 'Use o e-mail e a senha da sua conta.') + '</p>' +
      (criar ? '<label>Seu nome<input type="text" name="nome" autocomplete="name" required></label>' : '') +
      '<label>E-mail<input type="email" name="email" autocomplete="email" required></label>' +
      '<label>Senha<input type="password" name="senha" autocomplete="' + (criar ? 'new-password' : 'current-password') + '" required' + (criar ? ' placeholder="Mínimo de 8 caracteres"' : '') + '></label>' +
      (criar ? '<label class="ck"><input type="checkbox" name="ok"> <span>Aceito os <a href="' + SITE + '/termos.html" target="_blank">termos de uso</a> e a <a href="' + SITE + '/privacidade.html" target="_blank">política de privacidade</a>.</span></label>' +
        '<label class="ck"><input type="checkbox" name="saude"> <span>Autorizo o tratamento dos dados de saúde que eu registrar, para organizar o cuidado, conforme a LGPD.</span></label>' : '') +
      '<p class="er" role="alert"></p><button class="pri" type="submit">' + (criar ? 'Criar conta' : 'Entrar') + '</button>' +
      '<button class="lk" type="button" data-t>' + (criar ? 'Já tenho conta' : 'Criar conta grátis') + '</button>' +
      (criar && !infoConvite ? '<a class="lk" href="/pessoal/index.html#criar" style="display:block;text-align:center">É só para os seus próprios remédios? Conheça o plano Pessoal</a>' : '') +
      (criar ? '' : '<button class="lk" type="button" data-esq>Esqueci a senha</button>') +
      (infoConvite ? '' : '<button class="lk" type="button" data-cod>Recebi um convite: tenho um código</button>') + '</form>';
    var f = box.querySelector('form'), er = box.querySelector('.er');
    box.querySelector('[data-t]').onclick = function () { modo = criar ? 'entrar' : 'criar'; tela(); };
    var bcod = box.querySelector('[data-cod]'); if (bcod) bcod.onclick = telaCodigo;
    var esq = box.querySelector('[data-esq]');
    if (esq) esq.onclick = async function () {
      var em = String(f.email.value || '').trim().toLowerCase();
      if (!/^\S+@\S+\.\S+$/.test(em)) { er.textContent = 'Escreva seu e-mail acima e toque de novo em Esqueci a senha.'; return; }
      try { await sb.auth.resetPasswordForEmail(em, { redirectTo: location.origin }); er.style.color = '#0f8a5f'; er.textContent = 'Se houver conta com esse e-mail, enviamos um link para criar uma nova senha.'; }
      catch (x) { er.textContent = 'Não deu para enviar agora. Tente de novo.'; }
    };
    f.onsubmit = async function (ev) {
      ev.preventDefault(); er.style.color = ''; er.textContent = '';
      var em = String(f.email.value || '').trim().toLowerCase(), se = String(f.senha.value || '');
      if (!/^\S+@\S+\.\S+$/.test(em)) { er.textContent = 'Confira o e-mail.'; return; }
      if (criar) {
        var nome = String(f.nome.value || '').trim();
        if (nome.length < 2) { er.textContent = 'Escreva seu nome.'; return; }
        if (se.length < 8) { er.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
        if (!f.ok.checked || !f.saude.checked) { er.textContent = 'Para criar a conta, marque as duas autorizações.'; return; }
      }
      if (!sb) { er.textContent = 'Sem conexão com o servidor. Confira a internet.'; return; }
      var bt = f.querySelector('.pri'); bt.disabled = true;
      try {
        var r = criar ? await sb.auth.signUp({ email: em, password: se, options: { data: { nome: nome } } })
                      : await sb.auth.signInWithPassword({ email: em, password: se });
        if (r.error) throw r.error;
        if (!r.data.session) { er.style.color = '#0f8a5f'; er.textContent = 'Enviamos um link para o seu e-mail. Confirme e depois entre.'; bt.disabled = false; return; }
        if (criar) await sb.from('consentimentos').insert(['termos', 'privacidade', 'dados_saude'].map(function (t) { return { usuario_id: r.data.session.user.id, tipo: t, versao: TERMOS }; }));
        if (location.hash === '#criar' || location.hash === '#entrar') history.replaceState(null, '', location.pathname);
        box.remove(); box = null; situacao(r.data.session); avisarSessao(r.data.session);
      } catch (x) {
        var m = String((x && x.message) || x);
        er.textContent = /invalid login/i.test(m) ? 'E-mail ou senha não conferem.' : /already|registered/i.test(m) ? 'Esse e-mail já tem conta. Toque em Já tenho conta.' : 'Não deu certo agora: ' + m;
        bt.disabled = false;
      }
    };
    setTimeout(function () { var i = f.querySelector('input'); if (i) i.focus(); }, 60);
  }

  function aviso(html, ms) {
    var t = document.getElementById('cjt'); if (t) t.remove();
    t = document.createElement('div'); t.id = 'cjt'; t.setAttribute('role', 'status'); t.innerHTML = html; document.body.appendChild(t);
    setTimeout(function () { if (t.parentNode) t.remove(); }, ms || 6000);
  }

  async function situacao(sess) {
    try {
      var r = await sb.rpc('minha_situacao');
      var a = r.data && r.data[0]; if (!a) return;
      try { localStorage.setItem(CACHE, JSON.stringify(a)); localStorage.setItem('cj-ja-entrou', '1'); } catch (e) {}
      window.CJ_CONTA = a;
      var nomes = { gratis: 'Grátis', pessoal: 'Pessoal', familia: 'Família', profissional: 'Profissional', empresas: 'Empresas' };
      var dt = new Date(a.vence_em).toLocaleDateString('pt-BR');
      var venceu = new Date(a.vence_em) < new Date();
      // quem entrou por um link (paciente, cuidador ou familiar) não recebe aviso de plano: quem cuida da assinatura é o responsável
      var soConv = false; try { var pp = (JSON.parse(localStorage.getItem('cj-papel')) || {}).p || {}, vs = Object.keys(pp).map(function (k) { return pp[k]; }); soConv = vs.length > 0 && vs.indexOf('dono') < 0; } catch (e) {}
      if (a.convidado || convite || equipe || soConv) return;
      if (a.efetivo === null) { aviso('Sua conta está bloqueada. Fale com a gente: contato@cuidarjuntoapp.com.br', 9000); return; }
      if (a.efetivo === 'gratis') {
        var visto = 0; try { visto = Number(localStorage.getItem('cj-aviso-gratis') || 0); } catch (e) {}
        if (Date.now() - visto > 3 * 864e5) { try { localStorage.setItem('cj-aviso-gratis', Date.now()); } catch (e) {}
          aviso((a.plano !== 'gratis' && a.status === 'teste' ? 'Seu teste terminou e a conta continua no plano Grátis: ' : 'Plano Grátis: ') + '1 paciente e 2 pessoas. <a href="' + SITE + '/?conta=1#planos">Ver planos</a>', 9000); }
        return;
      }
      // quem acabou de chegar ainda está cadastrando o paciente: o aviso do teste só aparece depois, para não cobrir os primeiros passos
      var novo = false; try { var st = JSON.parse(localStorage.getItem('cuidar-junto-v4')); novo = !st || !st.onb || !(st.patients || []).some(function (p) { return !p.demo; }); } catch (e) {}
      if (a.status === 'teste' && !venceu) { if (!novo) aviso('Teste do plano ' + nomes[a.plano] + ' até ' + dt + '. <a href="' + SITE + '/?conta=1#planos">Assinar</a>', 7000); }
      else if (a.status === 'atrasada') aviso('Sua assinatura está com pagamento pendente. <a href="' + SITE + '/?conta=1#planos">Regularizar</a>', 9000);
      else if (a.status !== 'ativa' || venceu) aviso('Seu período de teste acabou. <a href="' + SITE + '/?conta=1#planos">Escolher um plano</a>', 9000);
    } catch (e) {}
  }

  function novaSenha(deDentro) {
    if (!box) { box = document.createElement('div'); box.id = 'cjc'; box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-labelledby', 'cjh'); document.body.appendChild(box); }
    box.innerHTML = '<form class="bx" novalidate><h2 id="cjh">Criar nova senha</h2><p>Escolha uma senha nova para a sua conta.</p>' +
      '<label>Nova senha<input type="password" name="s1" autocomplete="new-password" placeholder="Mínimo de 8 caracteres" required></label>' +
      '<label>Repita a senha<input type="password" name="s2" autocomplete="new-password" required></label>' +
      '<p class="er" role="alert"></p><button class="pri" type="submit">Salvar senha</button>' + (deDentro === true ? '<button class="lk" type="button" data-c>Cancelar</button>' : '') + '</form>';
    var f = box.querySelector('form'), er = box.querySelector('.er');
    var cc = box.querySelector('[data-c]'); if (cc) cc.onclick = function () { box.remove(); box = null; };
    f.onsubmit = async function (ev) {
      ev.preventDefault(); er.textContent = '';
      if (f.s1.value.length < 8) { er.textContent = 'A senha precisa ter pelo menos 8 caracteres.'; return; }
      if (f.s1.value !== f.s2.value) { er.textContent = 'As duas senhas não são iguais.'; return; }
      var bt = f.querySelector('.pri'); bt.disabled = true;
      var r = await sb.auth.updateUser({ password: f.s1.value });
      if (r.error) { er.textContent = 'Não deu certo: ' + r.error.message; bt.disabled = false; return; }
      if (/[?&]volta=pessoal\b/.test(location.search)) { location.replace('/pessoal/index.html'); return; }
      box.remove(); box = null; history.replaceState(null, '', location.pathname); aviso('Senha alterada. Você já está dentro da sua conta.', 5000);
    };
    setTimeout(function () { f.s1.focus(); }, 60);
  }

  async function iniciar() {
    if (!sb) return; // sem servidor: o app segue funcionando só no aparelho
    var recuperando = /type=recovery/.test(location.hash);
    sb.auth.onAuthStateChange(function (ev) { if (ev === 'PASSWORD_RECOVERY') { recuperando = true; novaSenha(); } });
    if (recuperando) { setTimeout(function () { if (!box) novaSenha(); }, 400); return; }
    var s = null;
    try { s = (await sb.auth.getSession()).data.session; } catch (e) {}
    if (s) { situacao(s); avisarSessao(s); return; }
    var offline = !navigator.onLine;
    var conhecido = false; try { conhecido = !!localStorage.getItem(CACHE); } catch (e) {}
    if (offline && conhecido) return; // sem internet, quem já entrou antes continua usando
    if (equipe && !convite) {
      try { var ve = await verEquipe(equipe); if (ve.valido) infoConvite = ve; else { esquecerConvite(); conviteRuim = ve; modo = 'entrar'; } } catch (e) {}
    }
    if (convite) {
      try { var v = await verConvite(convite); if (v.valido) infoConvite = v; else { esquecerConvite(); conviteRuim = v; modo = 'entrar'; } } catch (e) {}
    }
    tela();
  }

  var nomesPl = { gratis: 'Grátis', pessoal: 'Pessoal', familia: 'Família', profissional: 'Profissional', empresas: 'Empresas' };
  window.CJ_TXT = function () {
    var a = window.CJ_CONTA;
    if (!a) { try { a = JSON.parse(localStorage.getItem(CACHE)); } catch (e) {} }
    if (!a) return 'Entre na sua conta para ver o plano';
    if (a.convidado) return 'Acesso liberado pelo plano de quem convidou você';
    if (a.efetivo === null) return 'Conta bloqueada. Fale com o suporte';
    if (a.efetivo === 'gratis') return 'Plano Grátis: 1 paciente e 2 pessoas' + (a.plano !== 'gratis' && a.status === 'teste' ? ' (o teste do ' + (nomesPl[a.plano] || a.plano) + ' terminou em ' + new Date(a.vence_em).toLocaleDateString('pt-BR') + ')' : '');
    var nomes = { gratis: 'Grátis', pessoal: 'Pessoal', familia: 'Família', profissional: 'Profissional', empresas: 'Empresas' };
    var st = { teste: 'em teste até', ativa: 'ativa até', atrasada: 'pagamento pendente desde', cancelada: 'cancelada em', bloqueada: 'bloqueada desde' };
    return 'Plano ' + (nomes[a.plano] || a.plano) + ', ' + (st[a.status] || a.status) + ' ' + new Date(a.vence_em).toLocaleDateString('pt-BR');
  };

  window.CJ_SENHA = function () { if (sb && !box) novaSenha(true); };
  window.CJ_SAIR = async function () {
    try { if (window.CJ_SYNC_FLUSH) await window.CJ_SYNC_FLUSH(); } catch (e) {}
    window.CJ_SAINDO = true;
    try { await sb.auth.signOut(); } catch (e) {}
    try { ['cj-conta', 'cj-base', 'cj-papel', 'cj-equipe', 'cuidar-junto-v4'].forEach(function (k) { localStorage.removeItem(k); }); } catch (e) {}
    try { await new Promise(function (ok) { var d = indexedDB.deleteDatabase('cj-fotos'); d.onsuccess = d.onerror = d.onblocked = ok; setTimeout(ok, 1500); }); } catch (e) {}
    location.reload();
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
