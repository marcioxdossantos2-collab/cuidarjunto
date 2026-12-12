// Teste de ponta a ponta com navegador de verdade, contra o site e o app publicados.
// Cria contas de teste (teste-e2e-...@exemplo.com) pela API; a limpeza é feita depois por tools/limpa-e2e.sql.
import { chromium } from 'playwright';
const SITE = 'https://cuidarjuntoapp.com.br', APP = 'https://app.cuidarjuntoapp.com.br', API = 'https://api.cuidarjuntoapp.com.br';
let falhas = 0;
const ok = (nome, cond, extra = '') => { if (!cond) falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + nome + (extra ? '  [' + extra + ']' : '')); };
const info = (t) => console.log('      ' + t);
const espera = async (fn, ms = 10000, passo = 250) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return Date.now() - t0; } catch (e) { /* tenta de novo */ } await new Promise((r) => setTimeout(r, passo)); } return -1; };
const cfg = await (await fetch(APP + '/config.js')).text();
const ANON = (cfg.match(/anon:'([^']+)'/) || [])[1];
ok('config.js publica o endereço da API', /api\.cuidarjuntoapp\.com\.br/.test(cfg) && !!ANON);
const SENHA = 'T' + crypto.randomUUID().replace(/-/g, '').slice(0, 14) + 'a9';
const RUN = Date.now();
async function conta(letra, nome) {
  const r = await fetch(API + '/auth/v1/signup', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: `teste-e2e-${letra}-${RUN}@exemplo.com`, password: SENHA, data: { nome } }) });
  const j = await r.json(); if (!j.access_token) throw new Error('cadastro falhou: ' + JSON.stringify(j).slice(0, 200)); return j;
}
const rest = async (tok, path, opt = {}) => { const r = await fetch(API + '/rest/v1/' + path, { ...opt, headers: { apikey: ANON, Authorization: 'Bearer ' + tok, 'Content-Type': 'application/json', ...(opt.headers || {}) } }); const t = await r.text(); try { return JSON.parse(t); } catch { return t; } };

const b = await chromium.launch();
async function pagina(sess, vp = { width: 390, height: 844 }) {
  const c = await b.newContext({ viewport: vp, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  if (sess) await c.addInitScript((s) => { if (!localStorage.getItem('__e2e')) { localStorage.setItem('sb-api-auth-token', s); localStorage.setItem('__e2e', '1'); } }, JSON.stringify(sess));
  // o alarme de horário abre sozinho conforme a hora em que o teste roda; aqui ele é fechado para não cobrir os cliques
  await c.addInitScript(() => { new MutationObserver(() => { const a = document.querySelector('#ov.on #alist'); if (a) { const x = document.querySelector('#sheet [data-x]'); if (x) x.click(); } }).observe(document, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] }); });
  const p = await c.newPage(); p.erros = []; p.ruins = [];
  p.on('pageerror', (e) => p.erros.push(String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') p.erros.push('console: ' + m.text().slice(0, 180)); });
  p.on('response', (r) => { if (r.status() >= 400) p.ruins.push(r.status() + ' ' + r.url().slice(0, 90)); });
  return p;
}
const canon = (v) => Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.keys(v).sort().reduce((o, k) => { o[k] = canon(v[k]); return o; }, {}) : v;
const igual = (x, y) => JSON.stringify(canon(x)) === JSON.stringify(canon(y));
const LS = () => JSON.parse(localStorage.getItem('cuidar-junto-v4') || 'null');

try {
  // ---------- endereços e segurança ----------
  console.log('== ENDEREÇOS');
  for (const [u, nome] of [['http://cuidarjuntoapp.com.br/', 'http do site redireciona para https'], ['http://app.cuidarjuntoapp.com.br/', 'http do app redireciona para https']]) {
    try { const r = await fetch(u, { redirect: 'manual' }); ok(nome, r.status >= 300 && r.status < 400 && /^https:/.test(r.headers.get('location') || ''), r.status + ' ' + (r.headers.get('location') || '')); } catch (e) { ok(nome, false, String(e).slice(0, 80)); }
  }
  for (const h of ['www.cuidarjuntoapp.com.br']) { try { const r = await fetch('https://' + h + '/', { redirect: 'manual' }); ok('endereço com www funciona', r.status < 400, r.status + ' ' + (r.headers.get('location') || '')); } catch (e) { ok('endereço com www funciona', false, String(e.cause?.code || e).slice(0, 80)); } }
  for (const u of [SITE + '/termos.html', SITE + '/privacidade.html', SITE + '/img/compartilhar.jpg', APP + '/icon-192.png', APP + '/icon-512.png', APP + '/pessoal/icon-512.png', APP + '/email-cobranca.js', APP + '/instalar.js']) { const r = await fetch(u); ok('responde ' + u.replace('https://', ''), r.status === 200, r.status + ' ' + r.headers.get('content-type')); }
  for (const u of [APP + '/manifest.json', APP + '/pessoal/manifest.json']) { const r = await fetch(u); let m = {}; try { m = await r.json(); } catch { /* */ } ok('manifesto válido ' + u.replace(APP, ''), r.ok && m.name && m.start_url && m.display === 'standalone' && (m.icons || []).some((i) => /512/.test(i.sizes)), m.name + ' / ' + m.start_url); }
  { const r = await fetch(API + '/rest/v1/pacientes?select=id', { headers: { apikey: ANON } }); const j = await r.json(); ok('sem login ninguém lê pacientes', Array.isArray(j) && j.length === 0, JSON.stringify(j).slice(0, 60)); }
  { const r = await fetch(API + '/auth/v1/token?grant_type=password', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'ninguem-' + RUN + '@exemplo.com', password: 'errada-' + RUN }) }); ok('login com dados errados é recusado', r.status === 400, String(r.status)); }
  for (const u of ['.env', '.git/config', 'tools/saude.sh', '../.env']) { const r = await fetch(SITE + '/' + u); const t = await r.text(); ok('arquivo interno não fica exposto: /' + u, r.status === 404 || !/POSTGRES|\[core\]|docker|psql/i.test(t), r.status + ''); }
  for (const u of ['.git/config', 'tools/saude.sh', 'supabase/functions/admin/index.ts']) { const r = await fetch(APP + '/' + u); const t = await r.text(); ok('app não expõe: /' + u, !/\[core\]|docker exec|ImapFlow/.test(t), r.status + ''); }

  // ---------- site ----------
  console.log('== SITE');
  for (const vp of [{ width: 1366, height: 800 }, { width: 390, height: 844 }]) {
    const s = await pagina(null, vp); const t0 = Date.now(); await s.goto(SITE, { waitUntil: 'load' }); const carga = Date.now() - t0;
    const H = await s.evaluate(() => document.documentElement.scrollHeight);
    for (let y = 0; y < H; y += vp.height) { await s.evaluate((yy) => scrollTo(0, yy), y); await s.waitForTimeout(150); }
    await s.waitForTimeout(800);
    const d = await s.evaluate(() => ({ h1: document.querySelector('h1')?.textContent.trim(), demo: !!document.getElementById('dm'), precos: [...document.querySelectorAll('#plans .price')].map((e) => e.textContent.trim()), quebradas: [...document.images].filter((i) => i.complete && i.naturalWidth === 0).map((i) => i.src), invis: document.querySelectorAll('.rv:not(.in)').length, larg: document.documentElement.scrollWidth - innerWidth, inst: document.querySelector('a[href*="instalar=1"]')?.href, ancoras: [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href').slice(1)).filter((i) => i && !document.getElementById(i)) }));
    const L = vp.width + 'px';
    ok('site abre (' + L + ')', !!d.h1 && d.demo, carga + ' ms');
    ok('site sem erros no console (' + L + ')', s.erros.length === 0, s.erros.slice(0, 2).join(' | '));
    ok('site sem arquivo faltando (' + L + ')', s.ruins.length === 0, s.ruins.slice(0, 3).join(' | '));
    ok('preços aparecem (' + L + ')', d.precos.length === 4 && /12,49|19,90/.test(d.precos.join()), d.precos.join(' · '));
    ok('imagens carregam (' + L + ')', d.quebradas.length === 0, d.quebradas.join());
    ok('nada fica invisível nem sai da tela (' + L + ')', d.invis === 0 && d.larg <= 1, 'invisíveis ' + d.invis + ', sobra ' + d.larg + 'px');
    ok('links internos apontam para seções que existem (' + L + ')', d.ancoras.length === 0, d.ancoras.join());
    ok('botão de instalar aponta para o app (' + L + ')', d.inst === APP + '/?instalar=1', d.inst);
    await s.evaluate(() => document.getElementById('demo').scrollIntoView()); const c1 = await s.getAttribute('#dm', 'class'); await s.waitForTimeout(5200); const c2 = await s.getAttribute('#dm', 'class');
    ok('demonstração animada roda sozinha (' + L + ')', c1.split(' ')[1] !== c2.split(' ')[1], c1.split(' ')[1] + ' -> ' + c2.split(' ')[1]);
    await s.evaluate(() => document.getElementById('planos').scrollIntoView()); await s.click('#plans [data-buy]'); await s.waitForTimeout(300);
    ok('checkout abre (' + L + ')', await s.isVisible('#co'), await s.textContent('#costep'));
    await s.click('#cn'); await s.click('#cof button[type=submit]'); ok('checkout valida os dados (' + L + ')', /nome/.test(await s.textContent('#coerr')));
    await s.keyboard.press('Escape'); await s.context().close();
  }

  // ---------- app: dono ----------
  console.log('== APP: FAMÍLIA CONECTADA');
  const A = await conta('a', 'Ana E2E'), B = await conta('b', 'Pedro E2E'), C = await conta('c', 'Lu E2E'), D = await conta('d', 'Maria E2E');
  const a = await pagina(A); await a.goto(APP, { waitUntil: 'load' }); await a.waitForTimeout(3000);
  ok('conta nova entra sem tela de login', !(await a.$('#cjc')));
  ok('conta nova vê a boas-vindas com o botão de cadastrar o paciente', (await a.isVisible('#obnew')) && /Vamos cadastrar quem você vai cuidar/.test(await a.innerText('#onb')));
  ok('aviso do plano não cobre a boas-vindas', !/Teste do plano/.test(await a.innerText('body')));
  if (await a.isVisible('#obskip')) await a.click('#obskip');
  let s = await a.evaluate(LS); ok('conta nova vê só o paciente de exemplo', s && s.patients.every((p) => p.demo), s && s.patients.map((p) => p.name).join(', '));
  ok('exemplo não vai para o servidor', (await rest(A.access_token, 'pacientes?select=id')).length === 0);
  ok('menu de baixo tem 4 itens', (await a.locator('#tabs button').count()) === 4, (await a.innerText('#tabs')).replace(/\n+/g, ' · '));
  ok('paciente de exemplo vem marcado como EXEMPLO e sem botão de WhatsApp', /EXEMPLO/.test(await a.innerText('#wb')) && (await a.isVisible('#sample')) && (await a.locator('#lmb').count()) === 0);
  ok('no exemplo, o cartão pede só o primeiro passo', (await a.locator('#stp [data-st]').count()) === 1 && /Cadastrar meu paciente/.test(await a.innerText('#stp')), (await a.innerText('#stp')).replace(/\n+/g, ' | ').slice(0, 90));
  await a.click('#tabs [data-t=mais]'); await a.click('[data-go=perfil]'); await a.waitForTimeout(400);
  { const t = await a.innerText('#main'); ok('perfil mostra a assinatura de teste, uma vez só', /em teste/i.test(t) && (t.match(/assinatura/gi) || []).length === 1, (t.split('\n').find((x) => /teste/i.test(x)) || '').slice(0, 70)); }
  await a.click('[data-pw]'); await a.waitForTimeout(400);
  { const t = await a.innerText('#sheet'); ok('tela de planos mostra os planos reais e leva ao site', /R\$ 149,90/.test(t) && /1 paciente e 2 pessoas/.test(t) && !/exemplo|Premium/i.test(t) && (await a.getAttribute('#buy', 'href')) === SITE + '/#planos', t.replace(/\n+/g, ' | ').slice(0, 90)); }
  await a.click('#sheet [data-x]'); await a.waitForTimeout(300);
  await a.click('#bk'); await a.waitForTimeout(300); ok('cópia de segurança não tem mais Importar para quem usa conta', (await a.locator('#bkr').count()) === 0 && (await a.locator('#bkx').count()) === 1); await a.click('#sheet [data-x]'); await a.waitForTimeout(300);
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(300); await a.click('#stp [data-st=pac]'); await a.waitForTimeout(500);
  await a.fill('#sheet [name=name]', 'Paciente Teste E2E'); await a.fill('#sheet [name=allergies]', 'Dipirona'); await a.fill('#sheet [name=tel]', '11 99999-0000'); await a.click('#sheet button[type=submit]'); await a.waitForTimeout(800);
  ok('depois do paciente, o app leva para os remédios (passo 2 de 4)', /Passo 2 de 4/.test((await a.innerText('#stf').catch(() => '')) || ''), ((await a.innerText('#stf').catch(() => '')) || '').replace(/\n+/g, ' | ').slice(0, 70));
  ok('cabeçalho diz que a pessoa é a responsável', /você é o responsável/.test(await a.innerText('.wbmeta')));
  await a.click('#stf [data-st=med]'); await a.waitForTimeout(700);
  ok('botão da faixa abre a ficha do remédio só com o essencial', /Novo remédio/.test(await a.innerText('#sheet h2')) && !(await a.isVisible('#sheet [name=via]')) && (await a.isVisible('#sheet [name=stock]')));
  await a.click('#qf [data-qf="3"]'); ok('"3x ao dia" preenche os horários', (await a.inputValue('#mtm')) === '08:00, 14:00, 20:00', await a.inputValue('#mtm'));
  await a.click('#sheet [data-x]'); await a.waitForTimeout(300);
  const tIns = await espera(async () => (await rest(A.access_token, 'pacientes?select=nome')).some((x) => x.nome === 'Paciente Teste E2E'), 8000);
  ok('paciente novo é salvo na nuvem', tIns >= 0, tIns + ' ms');
  s = await a.evaluate(LS); ok('paciente de exemplo some depois de cadastrar o próprio', s.patients.length === 1 && !s.patients[0].demo);
  const pid = s.patients[0].id;
  await a.click('#tabs [data-t=cuidados]'); await a.waitForTimeout(400); await a.click('#addM'); await a.waitForTimeout(400);
  await a.fill('#sheet [name=name]', 'Dipirona'); await a.waitForTimeout(300);
  ok('aviso de alergia aparece ao cadastrar remédio', ((await a.textContent('#alg')) || '').trim().length > 0, ((await a.textContent('#alg')) || '').trim().slice(0, 70));
  await a.fill('#sheet [name=name]', 'Losartana'); await a.fill('#sheet [name=dose]', '50 mg'); await a.fill('#sheet [name=times]', '08:00, 20:00'); await a.click('#sheet button[type=submit]');
  const tMed = await espera(async () => ((await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0]?.dados?.meds || []).some((m) => m.name === 'Losartana'), 8000);
  ok('remédio novo chega ao servidor', tMed >= 0, tMed + ' ms');
  ok('depois do remédio, o próximo passo é o cuidado (passo 3 de 4)', /Passo 3 de 4/.test((await a.innerText('#stf').catch(() => '')) || ''));
  await a.click('#stpl'); await a.waitForTimeout(500); ok('passo dos cuidados pode ser pulado', /Passo 4 de 4/.test((await a.innerText('#stf').catch(() => '')) || ''));
  await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(1500); await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(500);
  ok('abrir Pessoas sem criar link não marca o passo 4 como feito', /Enviar o link/.test((await a.innerText('#stp').catch(() => '')) || '') && (await a.locator('#stp [data-st=lnk]').count()) === 1);
  await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(1500);
  ok('dono aparece como responsável', /Ana E2E.*você/i.test((await a.innerText('#mbr')).replace(/\n/g, ' ')), (await a.innerText('#mbr')).replace(/\n/g, ' | ').slice(0, 80));
  ok('o primeiro papel sugerido é o próprio paciente', (await a.evaluate(() => document.querySelector('[name=pap]:checked').value)) === 'paciente');
  await a.check('[name=pap][value=cuidador]', { force: true }); await a.fill('#cvn', 'Pedro'); await a.click('#cvg'); await a.waitForSelector('#cvl', { timeout: 8000 }); const link = await a.inputValue('#cvl'); const wa = await a.getAttribute('#cvw', 'href');
  ok('link criado aparece em "esperando abrir"', (await espera(async () => /Pedro/.test(await a.innerText('#pend')), 6000)) >= 0, (await a.innerText('#pend')).replace(/\n+/g, ' | ').slice(0, 90));
  ok('convite gera link do app', link.startsWith(APP + '/?convite='), link.replace(/convite=.*/, 'convite=…'));
  ok('botão do WhatsApp leva o link', /^https:\/\/wa\.me\/\?text=/.test(wa) && decodeURIComponent(wa).includes(link));

  // ---------- familiar convidado ----------
  { const v = await pagina(null); await v.goto(link, { waitUntil: 'load' }); await v.waitForTimeout(2500); const tx = (await v.textContent('#cjc')) || '';
    ok('convidado sem conta vê quem convidou e a tela de criar conta', /Ana E2E convidou você para registrar/.test(tx) && /Criar conta/.test(tx), tx.trim().slice(0, 90)); await v.context().close(); }
  const p = await pagina(B); await p.goto(link, { waitUntil: 'load' });
  const tB = await espera(async () => { const x = await p.evaluate(LS); return x && x.patients.some((q) => q.id === pid); }, 12000);
  ok('familiar convidado recebe o paciente', tB >= 0, tB + ' ms');
  await p.waitForTimeout(1500); s = await p.evaluate(LS);
  ok('familiar vê só o paciente real, sem exemplo', s.patients.length === 1 && s.cur === pid && s.user === 'Pedro E2E', s.patients.map((q) => q.name).join() + ' / ' + s.user);
  ok('familiar vê o remédio cadastrado pelo dono', s.patients[0].meds.some((m) => m.name === 'Losartana'));
  ok('convite usado não serve para outra pessoa', /ja_usado/.test(JSON.stringify(await rest(C.access_token, 'rpc/aceitar_convite', { method: 'POST', body: JSON.stringify({ p_codigo: link.split('convite=')[1] }) }))));
  await p.click('#tabs [data-t=cuidados]'); await p.waitForTimeout(500);
  ok('cuidador não vê adicionar nem editar remédio', !(await p.isVisible('#addM')) && (await p.locator('[data-em]:visible').count()) === 0, ((await p.innerText('#nmd').catch(() => '')) || '').slice(0, 80));
  await p.click('#tabs [data-t=hoje]'); await p.waitForTimeout(300);
  const sit = await rest(B.access_token, 'rpc/minha_situacao', { method: 'POST', body: '{}' });
  info('situação do convidado: ' + JSON.stringify(sit).slice(0, 120));

  // ---------- tempo real ----------
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(500); await p.click('#tabs [data-t=hoje]').catch(() => {}); await p.waitForTimeout(500);
  await (await a.$$('[data-k]'))[0].click(); await a.waitForTimeout(300); await a.click('#sheet button[type=submit]');
  const t1 = await espera(async () => /Ana E2E/.test(await p.innerText('#main')), 15000, 200);
  ok('o que o dono registra aparece para o familiar em tempo real', t1 >= 0 && t1 < 12000, t1 + ' ms');
  await p.click('[data-rt=water]');
  const t2 = await espera(async () => { const x = await a.evaluate(LS); const r = x.patients[0].routine || {}; return Object.values(r).some((d) => d.water === 200); }, 15000, 200);
  ok('o que o familiar registra aparece para o dono em tempo real', t2 >= 0 && t2 < 12000, t2 + ' ms');
  // os dois ao mesmo tempo
  await (await a.$$('[data-k]'))[1].click(); await a.waitForTimeout(250); await p.click('[data-rt=water]'); await a.click('#sheet button[type=submit]');
  const t3 = await espera(async () => { const d = (await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0].dados; const ch = Object.values(d.checks || {})[0] || {}; const w = Object.values(d.routine || {})[0]?.water; return Object.keys(ch).length === 2 && w === 400; }, 15000, 400);
  ok('registros feitos ao mesmo tempo ficam os dois salvos', t3 >= 0, t3 + ' ms');
  const t3b = await espera(async () => { const x = await a.evaluate(LS), y = await p.evaluate(LS); return igual(x.patients[0].checks, y.patients[0].checks) && igual(x.patients[0].routine, y.patients[0].routine); }, 15000, 400);
  ok('os dois celulares terminam com os mesmos dados', t3b >= 0, t3b + ' ms');

  // ---------- fotos (documento grande) ----------
  await a.click('#tabs [data-t=mais]'); await a.click('[data-go=ocorr]'); await a.waitForTimeout(400); await p.click('#tabs [data-t=mais]').catch(() => {}); await p.click('[data-go=ocorr]').catch(() => {});
  const foto = Buffer.from((await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1600; c.height = 1200; const x = c.getContext('2d'); for (let i = 0; i < 9000; i++) { x.fillStyle = 'hsl(' + (Math.random() * 360) + ',70%,' + (30 + Math.random() * 50) + '%)'; x.fillRect(Math.random() * 1600, Math.random() * 1200, 40, 40); } return c.toDataURL('image/jpeg', .9); })).split(',')[1], 'base64');
  const tF0 = Date.now();
  for (let i = 1; i <= 8; i++) { await a.setInputFiles('#dfile', { name: 'foto' + i + '.jpg', mimeType: 'image/jpeg', buffer: foto }); await a.waitForSelector('#dprev img', { timeout: 8000 }); await a.fill('#dtx', 'Foto de teste ' + i); await a.click('#dform button[type=submit]'); await a.waitForTimeout(250); }
  const fotosNaTela = (pg) => pg.evaluate(() => [...document.querySelectorAll('.post img')].filter((i) => i.src.startsWith('data:image') && i.naturalWidth > 0).length);
  const tF = await espera(async () => (await fotosNaTela(p)) === 8, 40000, 400);
  const tam = Math.round(JSON.stringify((await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0].dados).length / 1024);
  ok('8 fotos no diário aparecem para o familiar', tF >= 0, 'foto original ' + Math.round(foto.length / 1024) + ' KB; ' + (Date.now() - tF0) + ' ms no total');
  const docTxt = JSON.stringify((await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0].dados);
  ok('documento do paciente continua pequeno, sem fotos dentro', tam < 60 && !/data:image/.test(docTxt) && (docTxt.match(/cjf:/g) || []).length === 8, tam + ' KB');
  const umaFoto = (docTxt.match(/cjf:([0-9a-f-]{36})/) || [])[1];
  { const r1 = await fetch(API + '/storage/v1/object/authenticated/fotos/' + pid + '/' + umaFoto + '.jpg', { headers: { apikey: ANON, Authorization: 'Bearer ' + B.access_token } });
    const r2 = await fetch(API + '/storage/v1/object/authenticated/fotos/' + pid + '/' + umaFoto + '.jpg', { headers: { apikey: ANON, Authorization: 'Bearer ' + C.access_token } });
    const r3 = await fetch(API + '/storage/v1/object/public/fotos/' + pid + '/' + umaFoto + '.jpg');
    ok('foto: familiar baixa, estranho e anônimo não', r1.status === 200 && r2.status !== 200 && r3.status !== 200, r1.status + ' / ' + r2.status + ' / ' + r3.status); }
  const guard = await a.evaluate(() => { try { return Math.round((localStorage.getItem('cuidar-junto-v4').length + localStorage.getItem('cj-base').length) / 1024); } catch (e) { return -1; } });
  ok('cópia guardada no aparelho continua pequena', guard >= 0 && guard < 100, guard + ' KB');
  await p.click('#tabs [data-t=hoje]').catch(() => {}); await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(300); await p.click('[data-rt=urine]');
  const tG = await espera(async () => { const x = await a.evaluate(LS); return Object.values(x.patients[0].routine || {}).some((d) => (d.urine || []).length === 1); }, 15000, 200);
  ok('com o documento grande, o tempo real continua funcionando', tG >= 0 && tG < 12000, tG + ' ms');

  // ---------- segundo aparelho da mesma conta ----------
  { const a2 = await pagina(A, { width: 412, height: 915 }); await a2.goto(APP, { waitUntil: 'load' });
    let t = await espera(async () => { const x = await a2.evaluate(LS); return x && x.patients.some((q) => q.id === pid && q.meds.length === 1 && q.diary.length === 8); }, 15000);
    await a2.click('#obskip').catch(() => {}); await a2.click('#tabs [data-t=mais]'); await a2.click('[data-go=ocorr]'); const tf2 = await espera(async () => (await fotosNaTela(a2)) === 8, 40000, 400); ok('celular novo baixa as 8 fotos', tf2 >= 0, tf2 + ' ms');
    ok('celular novo com a mesma conta recebe tudo da nuvem', t >= 0, t + ' ms'); ok('celular novo sem erros', a2.erros.filter((e) => !/Failed to load resource/.test(e)).length === 0, a2.erros.slice(0, 2).join(' | ')); await a2.context().close(); }

  // ---------- só acompanha ----------
  await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(900); await a.check('[name=pap][value=leitura]', { force: true }); await a.fill('#cvn', 'Lu'); await a.click('#cvg'); await a.waitForSelector('#cvl', { timeout: 8000 }); const link2 = await a.inputValue('#cvl');
  const l = await pagina(C); await l.goto(link2, { waitUntil: 'load' });
  ok('quem "só acompanha" recebe o paciente', (await espera(async () => { const x = await l.evaluate(LS); return x && x.patients.some((q) => q.id === pid); }, 12000)) >= 0);
  await l.waitForTimeout(1200); const v0 = (await rest(A.access_token, 'pacientes?select=versao&id=eq.' + pid))[0].versao;
  await l.click('#tabs [data-t=hoje]').catch(() => {}); await l.waitForTimeout(400); await l.click('[data-rt=water]'); await l.waitForTimeout(3500);
  ok('quem "só acompanha" não consegue alterar', (await rest(A.access_token, 'pacientes?select=versao&id=eq.' + pid))[0].versao === v0, (await l.textContent('#tmsg')).slice(0, 70));
  ok('servidor recusa escrita direta de quem só acompanha', (await rest(C.access_token, 'pacientes?id=eq.' + pid, { method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify({ nome: 'x' }) })).length === 0);
  ok('quem só acompanha vê o painel do dia, sem os primeiros passos', (await l.locator('#pan').count()) === 1 && (await l.locator('#stp').count()) === 0);
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(300); await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(1500);
  const mb = (await a.innerText('#mbr')).replace(/\n/g, ' | '); ok('dono vê as três pessoas e os papéis', /Pedro E2E/.test(mb) && /Lu E2E/.test(mb) && /Familiar \(só acompanha\)/.test(mb) && /Cuidador/.test(mb), mb.slice(0, 160));
  await a.selectOption('[data-mp][data-n="Lu E2E"]', 'cuidador');
  ok('responsável troca o papel de uma pessoa sem remover', (await espera(async () => { const ms = await rest(A.access_token, 'rpc/membros_de', { method: 'POST', body: JSON.stringify({ pid }) }); return Array.isArray(ms) && ms.some((x) => /Lu E2E/.test(x.nome || '') && x.papel === 'cuidador'); }, 8000)) >= 0);
  ok('só o responsável troca papel', /so_o_dono/.test(JSON.stringify(await rest(B.access_token, 'rpc/mudar_papel', { method: 'POST', body: JSON.stringify({ pid, p_usuario: C.user.id, p_papel: 'leitura' }) }))));
  await a.waitForTimeout(800); await a.selectOption('[data-mp][data-n="Lu E2E"]', 'leitura'); await a.waitForTimeout(1500);
  const rm = await a.$$('[data-rmm]'); for (const x of rm) { if ((await x.getAttribute('data-n')) === 'Lu E2E') { await x.click(); await x.click(); } }
  const t4 = await espera(async () => { const x = await l.evaluate(LS); return x && !x.patients.some((q) => q.id === pid); }, 15000);
  ok('pessoa removida perde o acesso na hora', t4 >= 0, t4 + ' ms');
  ok('servidor não mostra mais o paciente a quem foi removido', (await rest(C.access_token, 'pacientes?select=id')).length === 0);

  // ---------- o próprio paciente recebe o link ----------
  console.log('== APP: LINK DO PACIENTE E PAINEL DE QUEM CONTRATOU');
  const hAtr = await a.evaluate(() => { const d = new Date(Date.now() - 45 * 60e3), n = new Date(); return d.getDate() !== n.getDate() ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); });
  await a.click('#tabs [data-t=cuidados]'); await a.waitForTimeout(400); await a.click('#addM'); await a.waitForTimeout(400);
  await a.fill('#sheet [name=name]', 'Vitamina D'); await a.fill('#sheet [name=dose]', '1 gota'); await a.fill('#sheet [name=times]', hAtr || '00:00'); await a.click('#sheet button[type=submit]'); await a.waitForTimeout(700);
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(600);
  ok('remédio cadastrado agora, com horário que já passou, não aparece como atraso', !/Atrasado: Vitamina D/.test(await a.innerText('#pan')));
  await a.waitForTimeout(2500); await a.evaluate(() => { const s = JSON.parse(localStorage.getItem('cuidar-junto-v4')); for (const p of s.patients) for (const m of [...p.meds, ...p.procs]) m.desde = Date.now() - 864e5; localStorage.setItem('cuidar-junto-v4', JSON.stringify(s)); });
  await a.reload({ waitUntil: 'load' }); await a.waitForTimeout(3500); await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(600);
  { const pan = (await a.innerText('#pan')).replace(/\n+/g, ' | ');
    if (hAtr) ok('painel do responsável mostra o atraso e o botão de lembrar pelo WhatsApp do paciente', /Atrasado: Vitamina D/.test(pan) && /^https:\/\/wa\.me\/5511999990000\?text=/.test((await a.getAttribute('#lmb', 'href')) || ''), pan.slice(0, 130));
    else info('virada do dia: teste do atraso pulado');
    ok('painel conta remédios, cuidados e estoque', /de \d+ \| remédios/.test(pan) && /cuidados/.test(pan) && /de estoque/.test(pan), pan.slice(0, 90)); }
  await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(900); await a.check('[name=pap][value=paciente]', { force: true }); await a.fill('#cvn', 'Maria'); await a.click('#cvg'); await a.waitForSelector('#cvl', { timeout: 8000 });
  const link3 = await a.inputValue('#cvl'), wa3 = decodeURIComponent((await a.getAttribute('#cvw', 'href')) || '');
  ok('mensagem do link do paciente fala em marcar os remédios', /Oi, Maria!/.test(wa3) && /marcar os seus remédios/.test(wa3) && wa3.includes(link3), wa3.slice(0, 90));
  ok('depois de enviar o link, os primeiros passos não cobram mais o convite', !/Passo 4 de 4/.test(await a.innerText('#main')));
  { const v = await pagina(null); await v.goto(link3, { waitUntil: 'load' }); await v.waitForTimeout(2500); const tx = (await v.textContent('#cjc')) || '';
    ok('paciente sem conta vê a explicação certa e a tela de criar conta', /Ana E2E enviou este link para você marcar os seus remédios/.test(tx) && /Criar conta/.test(tx), tx.trim().slice(0, 100)); await v.context().close(); }
  const m = await pagina(D); await m.goto(link3, { waitUntil: 'load' });
  const tM = await espera(async () => (await m.locator('#main .smp').count()) === 1, 15000);
  ok('paciente abre o link e cai na tela simples', tM >= 0, tM + ' ms'); await m.waitForTimeout(2500);
  { const tx = (await m.innerText('#main')).replace(/\n+/g, ' | ');
    ok('tela do paciente: botão grande, sem menu e sem manual', (await m.isHidden('#tabs')) && (await m.locator('#hlp').count()) === 0 && (hAtr ? /Vitamina D/.test(tx) && /Tomei/.test(tx) && /Não tomei/.test(tx) : true), tx.slice(0, 130));
    ok('paciente não recebe aviso de plano', !/Teste do plano|Assinar/.test(await m.innerText('body'))); }
  { const ms = await rest(A.access_token, 'rpc/membros_de', { method: 'POST', body: JSON.stringify({ pid }) });
    ok('servidor guarda o papel de paciente', Array.isArray(ms) && ms.some((x) => x.papel === 'paciente' && /Maria E2E/.test(x.nome || '')), JSON.stringify((ms || []).map?.((x) => x.papel)));
    ok('paciente não consegue convidar ninguém', /so_o_dono|dono/.test(JSON.stringify(await rest(D.access_token, 'rpc/criar_convite', { method: 'POST', body: JSON.stringify({ pid, p_papel: 'cuidador', p_nome: 'x' }) })))); }
  if (hAtr) {
    await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(400); await m.click('#main .smp .chk');
    const tT = await espera(async () => { const d = (await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0].dados; return Object.values(d.checks || {}).flatMap((x) => Object.values(x)).some((c) => c.by === 'Maria E2E' && c.status === 'feito'); }, 12000, 300);
    ok('paciente toca em "Tomei" e o registro chega ao servidor', tT >= 0, tT + ' ms');
    const tV = await espera(async () => /por Maria E2E/.test(await a.innerText('#main')), 15000, 250);
    ok('responsável vê em tempo real que o paciente tomou', tV >= 0 && tV < 12000, tV + ' ms');
    ok('atraso some do painel do responsável', !/Atrasado: Vitamina D/.test(await a.innerText('#pan')));
  }
  await m.reload({ waitUntil: 'load' }); await m.waitForTimeout(900);
  ok('ao abrir de novo, o paciente já cai direto na tela simples', (await m.locator('#main .smp').count()) === 1 && (await m.isHidden('#tabs')));
  await m.waitForTimeout(2500); ok('e continua nela depois de sincronizar', (await m.locator('#main .smp').count()) === 1 && (await m.isHidden('#tabs')));
  { const em = m.erros.filter((e) => !/Failed to load resource|net::/.test(e)); ok('tela do paciente sem erros de programa', em.length === 0, em.slice(0, 3).join(' | ')); }
  await a.click('#tabs [data-t=pessoas]'); await a.waitForTimeout(1500);
  { const mb = (await a.innerText('#mbr')).replace(/\n+/g, ' | '); ok('responsável vê o paciente em "quem já participa"', /Maria E2E/.test(mb) && /Paciente/.test(mb), mb.slice(0, 160)); }
  await a.check('[name=pap][value=leitura]', { force: true }); await a.fill('#cvn', 'Link que será cancelado'); await a.click('#cvg'); await a.waitForSelector('#cvl', { timeout: 8000 }); const link4 = await a.inputValue('#cvl');
  await espera(async () => (await a.locator('#pend [data-cxc]').count()) >= 1, 6000); await a.click('#pend [data-cxc]');
  const tC = await espera(async () => { const v = await rest(C.access_token, 'rpc/ver_convite', { method: 'POST', body: JSON.stringify({ p_codigo: link4.split('convite=')[1] }) }); return Array.isArray(v) && (v.length === 0 || v[0].valido === false); }, 8000, 400);
  ok('link cancelado deixa de valer', tC >= 0, tC + ' ms');
  await m.context().close();

  // ---------- instalar, offline, sair ----------
  console.log('== APP: INSTALAR, SEM INTERNET, SAIR');
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(300);
  await a.evaluate(() => { const e = new Event('beforeinstallprompt', { cancelable: true }); e.prompt = () => { window.__p = 1; }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); dispatchEvent(e); });
  const tI = await espera(async () => !!(await a.$('#cji')), 5000);
  const geo = tI >= 0 ? await a.evaluate(() => { const x = document.getElementById('cji').getBoundingClientRect(), t = document.getElementById('tabs').getBoundingClientRect(); return { cobre: !(x.bottom <= t.top + 1 || x.top >= t.bottom - 1), dentro: x.left >= 0 && x.right <= innerWidth }; }) : {};
  ok('aviso de instalar aparece no Android', tI >= 0); ok('aviso de instalar não cobre as abas', tI >= 0 && !geo.cobre && geo.dentro, JSON.stringify(geo));
  if (tI >= 0) { await a.click('#cji .ok'); await a.waitForTimeout(300); ok('botão Instalar chama a instalação do navegador', (await a.evaluate(() => window.__p)) === 1 && !(await a.$('#cji'))); }
  const sw = await a.evaluate(() => Promise.race([navigator.serviceWorker.ready.then(() => 'pronto'), new Promise((r) => setTimeout(() => r('demorou'), 15000))]));
  ok('app fica guardado no aparelho (service worker)', sw === 'pronto', sw);
  await a.waitForTimeout(1500); await a.context().setOffline(true);
  let off = false; try { await a.reload({ waitUntil: 'load', timeout: 15000 }); await a.waitForTimeout(2500); off = /Paciente Teste E2E/.test(await a.innerText('body')); } catch (e) { info('offline: ' + String(e).slice(0, 100)); }
  ok('app abre sem internet e mostra o paciente', off);
  if (off) { await a.click('[data-rt=water]').catch(() => {}); await a.waitForTimeout(800); }
  await a.context().setOffline(false); await a.evaluate(() => dispatchEvent(new Event('online')));
  const t5 = await espera(async () => Object.values((await rest(A.access_token, 'pacientes?select=dados&id=eq.' + pid))[0].dados.routine || {})[0]?.water === 600, 15000, 500);
  ok('registro feito sem internet é enviado quando a conexão volta', t5 >= 0, t5 + ' ms');
  await a.waitForTimeout(4000); await p.click('[data-rt=urine]');
  const t6 = await espera(async () => { const x = await a.evaluate(LS); return Object.values(x.patients[0].routine || {}).some((d) => (d.urine || []).length === 2); }, 20000, 250);
  ok('depois de ficar sem internet, o tempo real volta sozinho', t6 >= 0 && t6 < 15000, t6 + ' ms');
  const errosA = a.erros.filter((e) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource|NetworkError|net::|WebSocket connection/.test(e));
  ok('app do dono sem erros de programa', errosA.length === 0, errosA.slice(0, 3).join(' | '));
  const errosP = p.erros.filter((e) => !/Failed to load resource|net::/.test(e)); ok('app do familiar sem erros de programa', errosP.length === 0, errosP.slice(0, 3).join(' | '));
  ok('nenhum arquivo do app faltando', a.ruins.filter((r) => !/convite|\/rest\/|\/auth\//.test(r)).length === 0, a.ruins.slice(0, 3).join(' | '));
  await a.click('#tabs [data-t=mais]'); await a.click('[data-go=rel]'); await a.waitForTimeout(500);
  await a.evaluate(() => { window.__pr = 0; window.print = () => { window.__pr++; }; }); await a.click('#pdf'); await a.waitForTimeout(400);
  ok('relatório em PDF: monta a folha com cabeçalho e abre a impressão', (await a.evaluate(() => window.__pr)) === 1 && /Paciente Teste E2E/.test(await a.evaluate(() => document.querySelector('#prn2').textContent)) && !/Premium/.test(await a.innerText('#main')));
  await a.click('#tabs [data-t=hoje]'); await a.waitForTimeout(300); await a.click('[data-d="1"]'); await a.waitForTimeout(500);
  ok('dia futuro não deixa marcar', (await a.locator('.tl [data-q]').count()) === 0 && /ainda não chegou/.test(await a.innerText('#main'))); await a.click('[data-d="-1"]'); await a.waitForTimeout(300);
  await p.evaluate(() => window.CJ_SAIR()); await p.waitForTimeout(3500);
  const pos = await p.evaluate(() => ({ dados: localStorage.getItem('cuidar-junto-v4') || '', login: !!document.getElementById('cjc') }));
  ok('sair apaga os dados do paciente do aparelho e volta ao login', !/Paciente Teste E2E/.test(pos.dados) && pos.login);

  // ---------- excluir paciente ----------
  await a.click('#tabs [data-t=mais]'); await a.click('[data-go=perfil]'); await a.waitForTimeout(500); await a.click('#xpc'); await a.waitForTimeout(300);
  await a.fill('#sheet [name=conf]', 'outro'); await a.click('#sheet button[type=submit]'); await a.waitForTimeout(800);
  ok('excluir paciente pede o nome certo', (await rest(A.access_token, 'pacientes?select=id')).length === 1);
  await a.fill('#sheet [name=conf]', 'paciente'); await a.click('#sheet button[type=submit]');
  ok('responsável exclui o paciente', (await espera(async () => (await rest(A.access_token, 'pacientes?select=id')).length === 0, 10000)) >= 0);
  ok('outra pessoa não exclui paciente de ninguém', /so_o_dono|dono/.test(JSON.stringify(await rest(B.access_token, 'rpc/excluir_paciente', { method: 'POST', body: JSON.stringify({ pid }) }))));

  // ---------- outras telas ----------
  console.log('== MEUS REMÉDIOS E PAINEL');
  { const x = await pagina(A); await x.goto(APP + '/pessoal/index.html', { waitUntil: 'load' }); await x.waitForTimeout(3500); const t = (await x.innerText('body')).replace(/\n+/g, ' ');
    ok('Meus Remédios bloqueia quem não foi liberado', /liberad|acesso/i.test(t) && !/Tomei agora/.test(t), t.slice(0, 110)); ok('Meus Remédios sem erros', x.erros.filter((e) => !/Failed to load resource/.test(e)).length === 0, x.erros.slice(0, 2).join(' | ')); await x.context().close(); }
  { const x = await pagina(A, { width: 1280, height: 800 }); await x.goto(APP + '/admin.html', { waitUntil: 'load' }); await x.waitForTimeout(3500); const t = (await x.innerText('body')).replace(/\n+/g, ' ');
    ok('painel recusa cliente comum', /não é de administrador/.test(t) && (await x.isHidden('#app')), t.slice(0, 90)); await x.context().close(); }
  { const x = await pagina(null, { width: 1280, height: 800 }); await x.goto(APP + '/admin.html', { waitUntil: 'load' }); await x.waitForTimeout(2500); ok('painel sem login mostra só a tela de entrada', (await x.isVisible('#gate')) && (await x.isHidden('#app'))); ok('painel carrega sem erros', x.erros.length === 0, x.erros.slice(0, 2).join(' | ')); await x.context().close(); }
} catch (e) { falhas++; console.log('FALHA teste interrompido: ' + String(e.stack || e).slice(0, 600)); }
await b.close();
console.log('== RESULTADO: ' + (falhas ? falhas + ' FALHA(S)' : 'TUDO OK'));
console.log('FIM-E2E');
