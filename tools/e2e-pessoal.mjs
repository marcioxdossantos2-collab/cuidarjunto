// Meus Remédios com navegador de verdade, contra o endereço publicado.
// Contas: teste-e2e-mr@exemplo.com (uso pessoal liberado por tools/prep-e2e-pessoal.sql) e teste-e2e-fam@exemplo.com (só acompanha).
// A limpeza é feita depois por tools/limpa-e2e.sql. Os e-mails para @exemplo.com são simulados pelo servidor (não saem).
import { chromium } from 'playwright';
const APP = 'https://app.cuidarjuntoapp.com.br', API = 'https://api.cuidarjuntoapp.com.br', URL = APP + '/pessoal/index.html';
let falhas = 0;
const ok = (nome, cond, extra = '') => { if (!cond) falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + nome + (extra ? '  [' + extra + ']' : '')); };
const espera = async (fn, ms = 12000, passo = 250) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return Date.now() - t0 + 1; } catch (e) { /* de novo */ } await new Promise((r) => setTimeout(r, passo)); } return 0; };
const cfg = await (await fetch(APP + '/config.js')).text();
const ANON = (cfg.match(/anon:'([^']+)'/) || [])[1];
const SENHA = 'T' + crypto.randomUUID().replace(/-/g, '').slice(0, 14) + 'a9';
async function conta(email, nome) { const r = await fetch(API + '/auth/v1/signup', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password: SENHA, data: { nome } }) }); const j = await r.json(); if (!j.access_token) { console.log('FALHA cadastro', JSON.stringify(j).slice(0, 200)); process.exit(1); } return j; }
const sess = await conta('teste-e2e-mr@exemplo.com', 'Teste MR'), fam = await conta('teste-e2e-fam@exemplo.com', 'Familiar Teste');
const rest = async (path, tok = sess.access_token) => { const r = await fetch(API + '/rest/v1/' + path, { headers: { apikey: ANON, Authorization: 'Bearer ' + tok } }); return r.json(); };
const linha = async () => { const j = await rest('dados_pessoais?select=versao,dados,atualizado_em'); return Array.isArray(j) ? j[0] : null; };
const b = await chromium.launch();
async function pagina(s) {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await c.addInitScript((x) => { if (!localStorage.getItem('__e2e')) { localStorage.setItem('sb-api-auth-token', x); localStorage.setItem('__e2e', '1'); } }, JSON.stringify(s));
  // O alarme de dose toca de verdade conforme a hora em que o teste roda e cobre a tela; aqui ele é fechado para não travar os cliques.
  await c.addInitScript(() => { new MutationObserver(() => document.querySelectorAll('.alarm').forEach((e) => e.remove())).observe(document, { childList: true, subtree: true }); });
  const p = await c.newPage(); p.erros = []; p.ruins = [];
  p.on('pageerror', (e) => p.erros.push(String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') p.erros.push('console: ' + m.text().slice(0, 180)); });
  p.on('response', (r) => { if (r.status() >= 400) p.ruins.push(r.status() + ' ' + r.url().slice(0, 90)); });
  p.on('dialog', (d) => d.accept().catch(() => {}));
  return p;
}
const LS = () => JSON.parse(localStorage.getItem('meus-remedios-v1') || 'null');
const ver = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
const corpo = async (p, sel = '#m') => (await p.innerText(sel)).replace(/\n+/g, ' | ');
try {
  console.log('== ENTRADA E DADOS NA CONTA');
  const a = await pagina(sess); await a.goto(URL);
  ok('conta liberada vê a escolha de modo (3 opções)', await espera(async () => await a.locator('.opt').count() === 3));
  ok('conta nova começa sem nada salvo', !(await linha()));
  await a.fill('#on', 'Teste'); await a.click('#ok'); await a.click('#exemplo');
  const t1 = await espera(async () => { const l = await linha(); return l && (l.dados.meds || []).length === 3; });
  ok('remédios vão para a conta', t1 > 0, t1 + ' ms');
  const l1 = await linha(); const n0 = (l1.dados.sos || []).length; ok('preferências do aparelho não sobem', l1 && !('cfg' in l1.dados)); ok('modo de uso fica salvo na conta', l1.dados.perfil === 'pessoal', l1.dados.perfil);
  ok('menu com 5 itens', (await a.locator('nav.tabs button').allInnerTexts()).join(',') === 'Hoje,Remédios,Crises,Receitas,Acompanhar', (await a.locator('nav.tabs button').allInnerTexts()).join(','));
  await a.click('#haj'); await espera(async () => /salvos na sua conta/.test(await a.textContent('#pnst')));
  ok('Ajustes mostra que está salvo na conta', /salvos na sua conta/.test(await a.textContent('#pnst')), (await a.textContent('#pnst')).slice(0, 80));
  await a.click('#hback');

  const c = await pagina(sess); await c.goto(URL);
  const t2 = await espera(async () => { const s = await c.evaluate(LS); return s && (s.meds || []).length === 3 && s.nome === 'Teste'; });
  ok('segundo aparelho recebe os remédios e o nome', t2 > 0, t2 + ' ms'); ok('segundo aparelho não pede o modo de novo', await c.locator('.opt').count() === 0);
  await c.click('nav [data-v=hoje]'); await c.locator('[data-sos]').first().click();
  ok('registro do segundo aparelho vai para a conta', await espera(async () => ((await linha()).dados.sos || []).length === n0 + 1) > 0);
  await ver(a); const t3 = await espera(async () => ((await a.evaluate(LS)).sos || []).length === n0 + 1);
  ok('primeiro aparelho recebe o registro ao voltar ao app', t3 > 0, t3 + ' ms');
  const nM0 = ((await linha()).dados.medicoes || []).length;
  await a.context().setOffline(true); await c.context().setOffline(true);
  await a.click('nav [data-v=hoje]'); await a.click('[data-medir]'); await a.fill('#v1', '128'); await a.fill('#v2', '82'); await a.click('#msv2');
  await c.locator('[data-sos]').first().click(); await a.waitForTimeout(1500);
  const nMed = ((await a.evaluate(LS)).medicoes || []).length;
  ok('sem internet continua registrando no aparelho', nMed === nM0 + 1 && ((await c.evaluate(LS)).sos || []).length === n0 + 2);
  await a.context().setOffline(false); await c.context().setOffline(false);
  await a.evaluate(() => dispatchEvent(new Event('online'))); await espera(async () => ((await linha()).dados.medicoes || []).length === nMed);
  await c.evaluate(() => dispatchEvent(new Event('online')));
  ok('ao voltar a internet, os dois registros ficam na conta', await espera(async () => { const l = await linha(); return (l.dados.sos || []).length === n0 + 2 && (l.dados.medicoes || []).length === nMed; }, 15000) > 0);
  await c.context().close();

  console.log('== CRISES, CALENDÁRIO E RELATÓRIO');
  await ver(a); await a.waitForTimeout(800); const nE0 = (await a.evaluate(LS)).eventos.length;
  await a.click('nav [data-v=hoje]'); await a.click('#reg'); ok('escolha do tipo de crise aparece', await a.locator('.sheet [data-ev]').count() >= 6);
  await a.click('.sheet [data-ev=convulsao]'); ok('crise epiléptica tem cronômetro e aviso do 192', await a.locator('#tg').count() === 1 && /192/.test(await a.innerText('.sheet')));
  await a.click('.sheet [data-tp=cabeca]'); await a.click('.sheet [data-int="9"]'); ok('mostra quantas vezes no dia e na semana', /do dia|em 7 dias/.test(await a.textContent('#econt')), await a.textContent('#econt'));
  await a.click('#esv');
  ok('crise fica salva na conta com a intensidade', await espera(async () => { const e = (await linha()).dados.eventos; return e.length === nE0 + 1 && e[e.length - 1].int === 9; }) > 0);
  ok('tela Hoje conta a crise do dia', /Dor de cabeça · \d+ vez/.test(await corpo(a)));
  await a.click('nav [data-v=cal]'); ok('calendário marca os dias com crise', await a.locator('.cal .ds i').count() >= 1 && /até hoje/.test(await corpo(a)));
  await a.click('#crel'); ok('relatório mostra a evolução por tipo de crise', await a.locator('.evo').count() >= 2, (await a.locator('.evo b').first().textContent()));
  await a.click('[data-per="180"]'); ok('período de 6 meses tem 6 colunas', await a.locator('.evo').first().locator('.evb div').count() === 6);
  await a.click('#rem'); await a.fill('#emp', 'medico@exemplo.com'); await a.click('#emv');
  ok('relatório é enviado por e-mail (simulado no servidor)', await espera(async () => /E-mail enviado/.test(await a.locator('.toast').innerText()), 30000) > 0, await a.locator('#eme').count() ? await a.textContent('#eme') : '');
  await a.click('#hback');

  console.log('== MEDIÇÕES OPCIONAIS');
  await a.click('nav [data-v=hoje]'); await a.click('#hmed'); ok('7 medições com chave de ligar', await a.locator('.sw').count() === 7);
  await a.click('[data-sw=gli]'); ok('ligar a glicemia fica salvo na conta', await espera(async () => ((await linha()).dados.medOn || {}).gli === true) > 0);
  await a.click('#hback');

  console.log('== RECEITA: FOTO, LEITURA E E-MAIL');
  await a.click('nav [data-v=rec]'); await a.waitForTimeout(800);
  const png = await a.evaluate(() => { const c = document.createElement('canvas'); c.width = 1500; c.height = 1100; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 1500, 1100); x.fillStyle = '#000'; x.font = '46px Arial, Helvetica, sans-serif';
    ['Dr. Carlos Pereira   CRM 12345', 'Uso oral', '1) Losartana 50 mg', 'Tomar 1 comprimido de 12 em 12 horas', '2) Lamotrigina 100 mg', 'Tomar 1 comprimido 3 vezes ao dia', '3) Dipirona 500 mg', 'Tomar 1 comprimido se dor'].forEach((l, i) => x.fillText(l, 80, 130 + i * 110)); return c.toDataURL('image/png').split(',')[1]; });
  await a.setInputFiles('#rgal', { name: 'receita.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') });
  ok('foto abre e a leitura começa', await espera(async () => await a.locator('img.rcimg').count() === 1) > 0);
  const tl = await espera(async () => await a.locator('#rlendo').count() === 0, 120000, 500);
  const lidos = await a.locator('[data-in]').evaluateAll((es) => es.map((e) => e.value)); const comos = await a.locator('[data-ip]').evaluateAll((es) => es.map((e) => e.value));
  ok('leitura automática da receita termina', tl > 0, tl + ' ms');
  ok('leitura acha os remédios e as doses da receita impressa', lidos.some((n) => /Losartana 50 mg/i.test(n)) && lidos.some((n) => /Lamotrigina 100 mg/i.test(n)), lidos.join(' ; ') + ' || ' + comos.join(' ; '));
  if (!lidos.length) { await a.click('#radd'); await a.locator('[data-in]').last().fill('Losartana 50 mg'); await a.locator('[data-ip]').last().fill('1 comprimido · 2 vezes ao dia'); }
  await a.click('#rsv');
  ok('receita fica guardada na conta com a foto', await espera(async () => { const r = await rest('receitas_pessoais?select=id,itens,imagem'); return r.length === 1 && r[0].imagem.length > 5000 && r[0].itens.length >= 1; }, 15000) > 0);
  const nMeds0 = (await a.evaluate(LS)).meds.length; await a.click('#rmeds');
  ok('remédios da receita entram na lista', await espera(async () => (await a.evaluate(LS)).meds.length > nMeds0) > 0, (await a.evaluate(LS)).meds.map((m) => m.nome + ' ' + (m.sos ? 'se precisar' : (m.horarios || []).join('/'))).slice(nMeds0).join(' ; '));
  await a.click('nav [data-v=rec]'); ok('receita aparece na lista com miniatura', await espera(async () => await a.locator('[data-rc]').count() === 1 && await a.locator('img.rcmini').count() === 1) > 0);
  await a.click('[data-rc]'); ok('abrir a receita traz a foto da conta', await espera(async () => await a.evaluate(() => { const i = document.querySelector('#rimg'); return i && i.tagName === 'IMG' && i.naturalWidth > 500; })) > 0);
  await a.click('#rmail'); await a.fill('#emp', 'medico@exemplo.com'); await a.click('#emv');
  ok('receita é enviada por e-mail com a foto (simulado no servidor)', await espera(async () => /E-mail enviado/.test(await a.locator('.toast').innerText()), 30000) > 0, await a.locator('#eme').count() ? await a.textContent('#eme') : '');

  console.log('== ACOMPANHAR POR LINK');
  await a.click('nav [data-v=ac]'); await a.click('#aconv'); await a.click('#lgo'); await espera(async () => (await a.inputValue('#llk')).includes('?c='));
  const link = await a.inputValue('#llk'); ok('link de convite é gerado', /\/pessoal\/index\.html\?c=[a-f0-9]{20}$/.test(link), link.replace(/c=.{14}/, 'c=…'));
  await a.click('.sheet [data-x]');
  const f = await pagina(fam); await f.goto(link);
  ok('conta sem uso pessoal abre o convite', await espera(async () => /convidou você/.test(await f.innerText('.sheet'))) > 0, (await f.innerText('.sheet').catch(() => '')).replace(/\n+/g, ' ').slice(0, 80));
  await f.click('#csim');
  ok('quem acompanha vê doses e estoque', await espera(async () => /Tomou \d+ de \d+ hoje|Sem doses hoje/.test(await corpo(f)) && /Estoque/.test(await corpo(f))) > 0, (await corpo(f)).slice(0, 200));
  const tf = await corpo(f); ok('quem acompanha não vê as crises sem permissão', !/Em 7 dias|Sem crises/.test(tf)); ok('quem só acompanha não tem menu de registro', await f.locator('nav.tabs').isHidden());
  ok('quem só acompanha não grava nada na conta dele', (await rest('dados_pessoais?select=usuario_id', fam.access_token)).length === 0);
  await ver(a); ok('a pessoa vê quem a acompanha', await espera(async () => /Familiar Teste/.test(await corpo(a))) > 0);
  await a.check('[data-vc]'); await a.waitForTimeout(1200); await ver(f);
  ok('com a permissão ligada, aparecem as crises', await espera(async () => /Em 7 dias/.test(await corpo(f))) > 0, ((await corpo(f)).match(/Em 7 dias[^|]*/) || [''])[0]);
  await f.reload(); ok('ao reabrir, continua entrando só para acompanhar', await espera(async () => /Quem eu acompanho/.test(await corpo(f)) && /Teste/.test(await corpo(f))) > 0);
  await a.click('[data-rm]'); await a.waitForTimeout(1200); await ver(f);
  ok('removida, a pessoa deixa de ver', await espera(async () => /não acompanha ninguém/.test(await corpo(f))) > 0);

  console.log('== SAIR');
  await a.click('#haj'); await a.click('#asair');
  ok('sair apaga os registros do aparelho', await espera(async () => await a.evaluate(() => !localStorage.getItem('meus-remedios-v1') && !localStorage.getItem('mr-base') && !localStorage.getItem('mr-receitas') && !localStorage.getItem('mr-acomp'))) > 0);
  const erros = [...a.erros, ...f.erros].filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch|Failed to load resource/.test(x)); ok('sem erros no navegador', erros.length === 0, erros.slice(0, 4).join(' | '));
  const ruins = [...a.ruins, ...f.ruins].filter((x) => !/logout/.test(x)); ok('sem respostas de erro do servidor', ruins.length === 0, ruins.slice(0, 4).join(' | '));
} catch (e) { ok('teste rodou até o fim', false, String(e).slice(0, 400)); }
await b.close();
console.log(falhas ? 'E2E-PESSOAL FALHAS: ' + falhas : 'E2E-PESSOAL TUDO OK');
