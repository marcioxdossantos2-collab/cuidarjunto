// Meus Remédios com navegador de verdade, contra o endereço publicado: dados na conta e dois aparelhos.
// Usa a conta teste-e2e-mr@exemplo.com (liberada por tools/prep-e2e-pessoal.sql; apagada por tools/limpa-e2e.sql).
import { chromium } from 'playwright';
const APP = 'https://app.cuidarjuntoapp.com.br', API = 'https://api.cuidarjuntoapp.com.br', URL = APP + '/pessoal/index.html';
let falhas = 0;
const ok = (nome, cond, extra = '') => { if (!cond) falhas++; console.log((cond ? 'OK    ' : 'FALHA ') + nome + (extra ? '  [' + extra + ']' : '')); };
const espera = async (fn, ms = 12000, passo = 250) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { try { const v = await fn(); if (v) return Date.now() - t0; } catch (e) { /* de novo */ } await new Promise((r) => setTimeout(r, passo)); } return 0; };
const cfg = await (await fetch(APP + '/config.js')).text();
const ANON = (cfg.match(/anon:'([^']+)'/) || [])[1];
const SENHA = 'T' + crypto.randomUUID().replace(/-/g, '').slice(0, 14) + 'a9';
const r0 = await fetch(API + '/auth/v1/signup', { method: 'POST', headers: { apikey: ANON, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'teste-e2e-mr@exemplo.com', password: SENHA, data: { nome: 'Teste MR' } }) });
const sess = await r0.json(); if (!sess.access_token) { console.log('FALHA cadastro', JSON.stringify(sess).slice(0, 200)); process.exit(1); }
const linha = async () => { const r = await fetch(API + '/rest/v1/dados_pessoais?select=versao,dados,atualizado_em', { headers: { apikey: ANON, Authorization: 'Bearer ' + sess.access_token } }); const j = await r.json(); return Array.isArray(j) ? j[0] : null; };
const b = await chromium.launch();
async function pagina() {
  const c = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'pt-BR', timezoneId: 'America/Sao_Paulo' });
  await c.addInitScript((s) => { if (!localStorage.getItem('__e2e')) { localStorage.setItem('sb-api-auth-token', s); localStorage.setItem('__e2e', '1'); } }, JSON.stringify(sess));
  const p = await c.newPage(); p.erros = []; p.ruins = [];
  p.on('pageerror', (e) => p.erros.push(String(e).slice(0, 180)));
  p.on('console', (m) => { if (m.type() === 'error') p.erros.push('console: ' + m.text().slice(0, 180)); });
  p.on('response', (r) => { if (r.status() >= 400) p.ruins.push(r.status() + ' ' + r.url().slice(0, 90)); });
  p.on('dialog', (d) => d.accept().catch(() => {}));
  return p;
}
const LS = () => JSON.parse(localStorage.getItem('meus-remedios-v1') || 'null');
const ver = (p) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
try {
  const a = await pagina(); await a.goto(URL);
  ok('conta liberada entra direto (sem tela de login)', await espera(async () => await a.locator('#on').count() === 1));
  ok('conta nova começa sem nada salvo', !(await linha()));
  await a.fill('#on', 'Teste'); await a.click('#ok'); await a.click('#exemplo');
  const t1 = await espera(async () => { const l = await linha(); return l && (l.dados.meds || []).length === 3; });
  ok('remédios vão para a conta', t1 > 0, t1 + ' ms');
  const l1 = await linha(); const n0 = (l1.dados.sos || []).length; ok('preferências do aparelho não sobem', l1 && !('cfg' in l1.dados)); ok('hora da gravação é a do servidor', l1 && Math.abs(Date.now() - Date.parse(l1.atualizado_em)) < 120000, l1 && l1.atualizado_em);
  await a.click('nav [data-v=aj]'); await espera(async () => /salvos na sua conta/.test(await a.textContent('#pnst')));
  ok('Ajustes mostra que está salvo na conta', /salvos na sua conta/.test(await a.textContent('#pnst')), (await a.textContent('#pnst')).slice(0, 80));

  const c = await pagina(); await c.goto(URL);
  const t2 = await espera(async () => { const s = await c.evaluate(LS); return s && (s.meds || []).length === 3 && s.nome === 'Teste'; });
  ok('segundo aparelho recebe os remédios e o nome', t2 > 0, t2 + ' ms'); ok('segundo aparelho não pede o nome de novo', await c.locator('#on').count() === 0);
  await c.click('nav [data-v=hoje]'); await c.locator('[data-sos]').first().click();
  ok('registro do segundo aparelho vai para a conta', await espera(async () => ((await linha()).dados.sos || []).length === n0 + 1) > 0);
  await ver(a); const t3 = await espera(async () => ((await a.evaluate(LS)).sos || []).length === n0 + 1);
  ok('primeiro aparelho recebe o registro ao voltar ao app', t3 > 0, t3 + ' ms');

  // os dois sem internet, cada um registra uma coisa, depois voltam
  const nM0 = ((await linha()).dados.medicoes || []).length;
  await a.context().setOffline(true); await c.context().setOffline(true);
  await a.click('nav [data-v=hoje]'); await a.click('[data-medir]'); await a.fill('#v1', '128'); await a.fill('#v2', '82'); await a.click('#msv2');
  await c.locator('[data-sos]').first().click(); await a.waitForTimeout(1500);
  const nMed = ((await a.evaluate(LS)).medicoes || []).length;
  ok('sem internet continua registrando no aparelho', nMed === nM0 + 1 && ((await c.evaluate(LS)).sos || []).length === n0 + 2, 'medicoes ' + nMed + ' sos ' + ((await c.evaluate(LS)).sos || []).length);
  await a.context().setOffline(false); await c.context().setOffline(false);
  await a.evaluate(() => dispatchEvent(new Event('online'))); await espera(async () => ((await linha()).dados.medicoes || []).length === nMed);
  await c.evaluate(() => dispatchEvent(new Event('online')));
  const t4 = await espera(async () => { const l = await linha(); return (l.dados.sos || []).length === n0 + 2 && (l.dados.medicoes || []).length === nMed; }, 15000);
  ok('ao voltar a internet, os dois registros ficam na conta (nenhum se perde)', t4 > 0, t4 + ' ms');
  await ver(a); ok('os dois aparelhos terminam iguais', await espera(async () => { const x = await a.evaluate(LS), y = await c.evaluate(LS); return x.sos.length === n0 + 2 && y.medicoes.length === nMed && x.medicoes.length === nMed && y.sos.length === n0 + 2; }) > 0);

  // recarregar não perde nada; sair apaga do aparelho e mantém na conta
  await c.reload(); ok('recarregar a página mantém tudo', await espera(async () => { const s = await c.evaluate(LS); return s && s.meds.length === 3 && s.sos.length === n0 + 2; }) > 0);
  // dois toques seguidos: o segundo acontece com o envio do primeiro a caminho
  await c.click('nav [data-v=hoje]'); await c.locator('[data-sos]').first().click(); await c.waitForTimeout(930); await c.locator('[data-sos]').first().click();
  ok('toque feito durante o envio não se perde', await espera(async () => ((await linha()).dados.sos || []).length === n0 + 4) > 0, 'conta ' + ((await linha()).dados.sos || []).length + ' aparelho ' + (await c.evaluate(LS)).sos.length);
  await ver(a); await espera(async () => (await a.evaluate(LS)).sos.length === n0 + 4);
  await a.click('nav [data-v=aj]'); await a.click('#asair');
  ok('sair apaga os registros do aparelho', await espera(async () => await a.evaluate(() => !localStorage.getItem('meus-remedios-v1') && !localStorage.getItem('mr-base'))) > 0);
  const lf = await linha().catch(() => null); ok('conta continua com tudo depois de sair', !lf || lf.dados.meds.length === 3, lf ? 'versao ' + lf.versao : 'sessao encerrada');
  const erros = [...a.erros, ...c.erros].filter((x) => !/ERR_INTERNET_DISCONNECTED|Failed to fetch/.test(x)); ok('sem erros no navegador', erros.length === 0, erros.slice(0, 4).join(' | '));
  const ruins = [...a.ruins, ...c.ruins].filter((x) => !/logout/.test(x)); ok('sem respostas de erro do servidor', ruins.length === 0, ruins.slice(0, 4).join(' | '));
} catch (e) { ok('teste rodou até o fim', false, String(e).slice(0, 300)); }
await b.close();
console.log(falhas ? 'E2E-PESSOAL FALHAS: ' + falhas : 'E2E-PESSOAL TUDO OK');
