// Painel do administrador: caixa de entrada (IMAP), envio de e-mails (SMTP) e rotina de e-mails automáticos.
// A senha da caixa contato@ vem só do ambiente do servidor (SMTP_PASS); nunca sai daqui.
import { ImapFlow } from 'npm:imapflow@1.0.171';
import { simpleParser } from 'npm:mailparser@3.7.1';
import nodemailer from 'npm:nodemailer@6.9.16';
import './timbrado.js';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const ORIGENS = (Deno.env.get('APP_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
const MAIL_USER = Deno.env.get('SMTP_USER') || 'contato@cuidarjuntoapp.com.br';
const MAIL_PASS = Deno.env.get('SMTP_PASS') || '';
const SMTP_HOST = Deno.env.get('SMTP_HOST') || 'smtp.hostinger.com';
const IMAP_HOST = Deno.env.get('IMAP_HOST') || 'imap.hostinger.com';
const ROTINA_TOKEN = Deno.env.get('ROTINA_TOKEN') || '';
// deno-lint-ignore no-explicit-any
const T = (globalThis as any).EmailCobranca;

const H = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };
const db = (path: string, opt: RequestInit = {}) => fetch(URL_ + '/rest/v1/' + path, { ...opt, headers: { ...H, ...(opt.headers || {}) } });
const dbj = async (path: string, opt: RequestInit = {}) => { const r = await db(path, opt); const t = await r.text(); if (!r.ok) throw new Error(t); return t ? JSON.parse(t) : null; };

function cors(req: Request) {
  const o = req.headers.get('origin') || '';
  return { 'Access-Control-Allow-Origin': ORIGENS.includes(o) ? o : (ORIGENS[0] || ''), 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info, x-rotina-token', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}

// ---------- e-mail ----------
let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;
function smtp() {
  if (!transporte) transporte = nodemailer.createTransport({ host: SMTP_HOST, port: 465, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS } });
  return transporte;
}
async function enviar(o: { para: string; assunto: string; html: string; texto?: string; tipo?: string; usuario_id?: string | null; referencia?: string | null; enviado_por?: string | null; responder?: string | null }) {
  let status = 'enviado', erro: string | null = null;
  try {
    await smtp().sendMail({ from: '"Cuidar Junto" <' + MAIL_USER + '>', to: o.para, subject: o.assunto, html: o.html, text: o.texto || undefined, replyTo: MAIL_USER, inReplyTo: o.responder || undefined, references: o.responder || undefined });
  } catch (e) { status = 'erro'; erro = String((e as Error).message || e).slice(0, 500); }
  await db('emails_enviados', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ para: o.para, assunto: o.assunto, tipo: o.tipo || 'manual', usuario_id: o.usuario_id || null, referencia: o.referencia || null, status, erro, enviado_por: o.enviado_por || null }) });
  if (erro) throw new Error(erro);
}
async function comImap<R>(fn: (c: ImapFlow) => Promise<R>): Promise<R> {
  // Conecta pelo IPv4 (o IPv6 do provedor recusa a conexão daqui)
  let host = IMAP_HOST;
  try { const ips = await Deno.resolveDns(IMAP_HOST, 'A'); if (ips[0]) host = ips[0]; } catch { /* usa o nome */ }
  const c = new ImapFlow({ host, port: 993, secure: true, servername: IMAP_HOST, tls: { servername: IMAP_HOST }, auth: { user: MAIL_USER, pass: MAIL_PASS }, logger: false, connectionTimeout: 20000, greetingTimeout: 15000 } as ConstructorParameters<typeof ImapFlow>[0]);
  await c.connect();
  try { return await fn(c); } finally { try { await c.logout(); } catch { /* */ } }
}
async function pastaEnviados(c: ImapFlow) {
  const ls = await c.list();
  const p = ls.find((x) => x.specialUse === '\\Sent') || ls.find((x) => /sent|enviad/i.test(x.path));
  return p ? p.path : null;
}
async function caixa(pasta: string, limite: number) {
  return await comImap(async (c) => {
    const nome = pasta === 'enviados' ? await pastaEnviados(c) : 'INBOX';
    if (!nome) return { itens: [], total: 0, naoLidos: 0 };
    const lock = await c.getMailboxLock(nome);
    try {
      const st = await c.status(nome, { messages: true, unseen: true });
      const total = c.mailbox && typeof c.mailbox === 'object' ? (c.mailbox as { exists: number }).exists : 0;
      const itens: unknown[] = [];
      if (total > 0) {
        const ini = Math.max(1, total - limite + 1);
        for await (const m of c.fetch(ini + ':*', { uid: true, envelope: true, flags: true, internalDate: true, size: true })) {
          const env = m.envelope || {} as Record<string, unknown>;
          const de = (env as { from?: { name?: string; address?: string }[] }).from?.[0] || {};
          const pa = (env as { to?: { name?: string; address?: string }[] }).to?.[0] || {};
          itens.push({ uid: m.uid, assunto: (env as { subject?: string }).subject || '(sem assunto)', de: de.name || de.address || '', deEmail: de.address || '', para: pa.address || '', data: m.internalDate, lido: m.flags?.has('\\Seen') || false, tamanho: m.size });
        }
      }
      itens.reverse();
      return { itens, total, naoLidos: st.unseen || 0, pasta: nome };
    } finally { lock.release(); }
  });
}
async function lerMensagem(pasta: string, uid: number) {
  return await comImap(async (c) => {
    const nome = pasta === 'enviados' ? await pastaEnviados(c) : 'INBOX';
    if (!nome) throw new Error('Pasta não encontrada');
    const lock = await c.getMailboxLock(nome);
    try {
      const m = await c.fetchOne(String(uid), { source: true }, { uid: true });
      if (!m || !m.source) throw new Error('Mensagem não encontrada');
      const p = await simpleParser(m.source);
      if (nome === 'INBOX') await c.messageFlagsAdd(String(uid), ['\\Seen'], { uid: true });
      return {
        uid, assunto: p.subject || '(sem assunto)', de: p.from?.text || '', deEmail: p.from?.value?.[0]?.address || '', para: (Array.isArray(p.to) ? p.to.map((x) => x.text).join(', ') : p.to?.text) || '',
        data: p.date, html: typeof p.html === 'string' ? p.html : '', texto: p.text || '', messageId: p.messageId || '',
        anexos: (p.attachments || []).map((a) => ({ nome: a.filename || 'anexo', tipo: a.contentType, tamanho: a.size }))
      };
    } finally { lock.release(); }
  });
}
async function apagarMensagem(uid: number) {
  return await comImap(async (c) => {
    const lock = await c.getMailboxLock('INBOX');
    try {
      const ls = await c.list();
      const lixo = ls.find((x) => x.specialUse === '\\Trash') || ls.find((x) => /trash|lixo/i.test(x.path));
      if (lixo) await c.messageMove(String(uid), lixo.path, { uid: true }); else await c.messageFlagsAdd(String(uid), ['\\Deleted'], { uid: true });
      return { ok: true };
    } finally { lock.release(); }
  });
}

const detalheErro = (e: unknown) => { const x = e as { message?: string; code?: string; errors?: unknown[] }; return [x.code, x.message, ...(x.errors || []).map((y) => String((y as Error).message || y))].filter(Boolean).join(' | ').slice(0, 400); };
async function diagnostico() {
  const out: Record<string, unknown> = { senha: MAIL_PASS ? 'configurada' : 'FALTANDO' };
  try { const cx = await caixa('entrada', 3); out.imap = { ok: true, total: cx.total, naoLidos: cx.naoLidos }; } catch (e) { out.imap = { ok: false, erro: detalheErro(e) }; }
  try { await smtp().verify(); out.smtp = { ok: true }; } catch (e) { out.smtp = { ok: false, erro: detalheErro(e) }; transporte = null; }
  return out;
}

// ---------- rotina de e-mails automáticos ----------
const hojeBR = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const diaBR = (iso: string) => new Date(new Date(iso).getTime() - 3 * 3600e3).toISOString().slice(0, 10);
const somaDias = (d: string, n: number) => { const x = new Date(d + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };

async function rotina(simular: boolean) {
  const cfg = (await dbj('config_admin?chave=eq.automacoes&select=valor'))?.[0]?.valor || {};
  const hora = (new Date().getUTCHours() + 21) % 24; // horário de Brasília
  if (!simular && (hora < 9 || hora > 19)) return { pulou: 'fora do horário (9h às 19h)', hora };
  const hoje = hojeBR();
  const ass = await dbj('assinaturas?select=usuario_id,plano,ciclo,status,vence_em,inicio&limit=5000');
  const cli = await dbj('rpc/admin_clientes_servico', { method: 'POST', body: '{}' });
  const porId: Record<string, { email: string; nome: string; criado: string }> = {};
  (cli || []).forEach((c: { usuario_id: string; email: string; nome: string; cadastrado_em: string; admin: boolean }) => { if (!c.admin) porId[c.usuario_id] = { email: c.email, nome: c.nome, criado: c.cadastrado_em }; });
  const membros = await dbj('membros_paciente?select=usuario_id');
  const donos = await dbj('pacientes?select=dono_id');
  const ehConvidado = (u: string) => membros.some((m: { usuario_id: string }) => m.usuario_id === u) && !donos.some((p: { dono_id: string }) => p.dono_id === u);
  const enviados = await dbj('emails_enviados?select=usuario_id,tipo,referencia&status=eq.enviado&criado_em=gte.' + somaDias(hoje, -40));
  const ja = (u: string, tipo: string, ref: string) => enviados.some((e: { usuario_id: string; tipo: string; referencia: string }) => e.usuario_id === u && e.tipo === tipo && e.referencia === ref);
  const pl: { codigo: string; preco_mensal: number; preco_anual: number }[] = await dbj('planos?select=codigo,preco_mensal,preco_anual') || [];
  const precoDe = (cod: string) => { const p = pl.find((x) => x.codigo === cod); return { precoMensal: p?.preco_mensal, precoAnual: p?.preco_anual }; };
  // O teste nasce igual para todo cadastro; quem criou a conta no Meus Remédios fica marcado na própria conta.
  // Se a consulta falhar, segue com o texto da família, como antes.
  const veioDoPessoal = async (u: string) => {
    try { const r = await fetch(URL_ + '/auth/v1/admin/users/' + u, { headers: H }); const j = await r.json(); return r.ok && (j.user || j)?.user_metadata?.app === 'pessoal'; } catch { return false; }
  };
  const ehPessoal = async (a: { usuario_id: string; plano: string; status: string }) => a.plano === 'pessoal' ||
    (a.status === 'teste' && !donos.some((p: { dono_id: string }) => p.dono_id === a.usuario_id) && await veioDoPessoal(a.usuario_id));
  const doPlano = async (a: { usuario_id: string; plano: string; status: string }) => await ehPessoal(a) ? { plano: 'Pessoal', ...precoDe('pessoal') } : { plano: 'Família', ...precoDe('familia') };
  const fila: { u: string; tipo: string; ref: string; dados: Record<string, unknown> }[] = [];
  for (const a of ass) {
    const c = porId[a.usuario_id]; if (!c || !c.email || /@exemplo\.com$/.test(c.email)) continue;
    const venc = a.vence_em ? diaBR(a.vence_em) : '';
    if (cfg.boas_vindas && c.criado && diaBR(c.criado) >= somaDias(hoje, -2) && !ehConvidado(a.usuario_id) && !ja(a.usuario_id, 'boas_vindas', 'conta'))
      fila.push({ u: a.usuario_id, tipo: 'boas_vindas', ref: 'conta', dados: { vencimento: a.status === 'teste' ? venc : '', plano: await ehPessoal(a) ? 'Pessoal' : 'Família' } });
    if (a.status === 'teste' && venc && !ehConvidado(a.usuario_id)) {
      const n = Number(cfg.dias_antes || 3);
      if (cfg.teste_aviso && venc > hoje && venc <= somaDias(hoje, n) && !ja(a.usuario_id, 'teste_aviso', venc)) {
        const dias = Math.round((new Date(venc).getTime() - new Date(hoje).getTime()) / 864e5);
        fila.push({ u: a.usuario_id, tipo: 'teste_aviso', ref: venc, dados: { vencimento: venc, dias, ...(await doPlano(a)) } });
      }
      if (cfg.teste_fim && venc <= hoje && venc >= somaDias(hoje, -3) && !ja(a.usuario_id, 'teste_fim', venc))
        fila.push({ u: a.usuario_id, tipo: 'teste_fim', ref: venc, dados: { vencimento: venc, ...(await doPlano(a)) } });
    }
    // Empresas: o próprio Asaas avisa a empresa com o link do boleto/Pix, então o painel não manda este e-mail
    if (cfg.atraso && a.status === 'atrasada' && a.plano !== 'empresas' && venc && !ja(a.usuario_id, 'atraso', venc))
      fila.push({ u: a.usuario_id, tipo: 'atraso', ref: venc, dados: { vencimento: venc, plano: a.plano === 'profissional' ? 'Profissional' : a.plano === 'pessoal' ? 'Pessoal' : 'Família', link: 'https://cuidarjuntoapp.com.br/' + (a.plano === 'pessoal' ? '?conta=1&plano=pessoal' : '') + '#planos', valor: a.ciclo === 'anual' ? precoDe(a.plano).precoAnual : precoDe(a.plano).precoMensal } });
  }
  const res: unknown[] = [];
  for (const f of fila) {
    const c = porId[f.u];
    const m = T.montar({ tipo: f.tipo, nome: c.nome, plano: 'Família', ...f.dados });
    if (simular) { res.push({ para: c.email, nome: c.nome, tipo: f.tipo, assunto: m.assunto }); continue; }
    try { await enviar({ para: c.email, assunto: m.assunto, html: m.html, texto: m.texto, tipo: f.tipo, usuario_id: f.u, referencia: f.ref }); res.push({ para: c.email, tipo: f.tipo, ok: true }); }
    catch (e) { res.push({ para: c.email, tipo: f.tipo, erro: String(e) }); }
  }
  if (!simular) await db('eventos_sistema', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ tipo: 'rotina_emails', detalhe: res.length + ' e-mail(s)' }) });
  return { hora, total: res.length, itens: res };
}

// ---------- cobrança do plano Empresas no Asaas ----------
// Cria o cliente e a assinatura mensal no Asaas ligados à conta. O aviso de pagamento (asaas-webhook)
// acha a assinatura pelo id e renova o acesso; sem pagamento, a conta volta ao Grátis sozinha.
const ASAAS_KEY = Deno.env.get('ASAAS_API_KEY') || '';
const ASAAS_URL = Deno.env.get('ASAAS_BASE_URL') || 'https://api.asaas.com/v3';
async function asaas(path: string, opt: RequestInit = {}) {
  if (!ASAAS_KEY) throw new Error('Chave do Asaas não configurada no servidor');
  const r = await fetch(ASAAS_URL + path, { ...opt, headers: { access_token: ASAAS_KEY, 'Content-Type': 'application/json', 'User-Agent': 'CuidarJunto', ...(opt.headers || {}) } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error('Asaas: ' + (j?.errors?.[0]?.description || ('erro ' + r.status)));
  return j;
}
async function empresaCobranca(b: Record<string, unknown>, simular: boolean) {
  const alvo = String(b.alvo || '');
  if (!/^[0-9a-f-]{36}$/.test(alvo)) throw new Error('Cliente inválido');
  const nome = String(b.empresa || '').trim().slice(0, 100);
  if (nome.length < 2) throw new Error('Informe o nome da empresa');
  const doc = String(b.cpfCnpj || '').replace(/\D/g, '');
  if (doc.length !== 14 && doc.length !== 11) throw new Error('Informe o CNPJ (14 números) ou CPF (11 números)');
  const email = String(b.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error('E-mail de cobrança inválido');
  const pacientes = Math.floor(Number(b.pacientes));
  if (!(pacientes >= 1 && pacientes <= 5000)) throw new Error('Informe quantos pacientes');
  // Preço do plano Empresas: valor fixo com até 20 pacientes + preço por paciente acima de 20
  const base = Math.round(Number(b.base ?? 199) * 100) / 100;
  if (!(base >= 0 && base <= 100000)) throw new Error('Informe o valor fixo por mês');
  const preco = Math.round(Number(b.preco) * 100) / 100;
  if (!(preco >= 0 && preco <= 1000)) throw new Error('Informe o preço por paciente acima de 20');
  const valor = Math.round((base + Math.max(0, pacientes - 20) * preco) * 100) / 100;
  if (valor < 5) throw new Error('O Asaas só aceita cobranças a partir de R$ 5,00');
  const forma = ({ boleto: 'BOLETO', pix: 'PIX', qualquer: 'UNDEFINED' } as Record<string, string>)[String(b.forma || 'qualquer')];
  if (!forma) throw new Error('Forma de pagamento inválida');
  const venc = String(b.vencimento || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(venc) || venc < hojeBR()) throw new Error('O primeiro vencimento precisa ser hoje ou depois');
  const a = (await dbj('assinaturas?usuario_id=eq.' + alvo + '&select=id,plano,status,asaas_subscription_id'))?.[0];
  if (!a) throw new Error('Este cliente não tem assinatura no sistema');
  if (a.asaas_subscription_id && (a.status === 'ativa' || a.status === 'atrasada'))
    throw new Error('Este cliente já tem uma assinatura no Asaas. Cancele a antiga no Asaas antes de criar outra.');
  const descricao = 'Cuidar Junto - plano Empresas (' + pacientes + ' pacientes)';
  const cliente = { name: nome, email, cpfCnpj: doc, externalReference: alvo, notificationDisabled: false };
  const assinatura = { billingType: forma, value: valor, nextDueDate: venc, cycle: 'MONTHLY', description: descricao, externalReference: alvo };
  if (simular) return { simulado: true, valor, cliente, assinatura, antiga: a.asaas_subscription_id || null };
  if (a.asaas_subscription_id) {
    const v = await asaas('/subscriptions/' + a.asaas_subscription_id).catch(() => null);
    if (v && !v.deleted && v.status === 'ACTIVE') throw new Error('A assinatura antiga deste cliente ainda está ativa no Asaas. Cancele-a lá antes de criar a da empresa.');
  }
  const c = await asaas('/customers', { method: 'POST', body: JSON.stringify(cliente) });
  const s = await asaas('/subscriptions', { method: 'POST', body: JSON.stringify({ ...assinatura, customer: c.id }) });
  await dbj('assinaturas?id=eq.' + a.id, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ asaas_customer_id: c.id, asaas_subscription_id: s.id, plano: 'empresas', ciclo: 'mensal' }) });
  let link = '';
  try { const p = await asaas('/subscriptions/' + s.id + '/payments?limit=1'); link = p?.data?.[0]?.invoiceUrl || ''; } catch { /* o link aparece no Asaas */ }
  await db('eventos_sistema', { method: 'POST', headers: { Prefer: 'return=minimal' }, body: JSON.stringify({ tipo: 'empresa_cobranca', detalhe: nome + ': ' + pacientes + ' pacientes, R$ ' + valor.toFixed(2) + '/mês' }) }).catch(() => null);
  return { ok: true, valor, link, assinatura_asaas: s.id };
}

// ---------- entrada ----------
Deno.serve(async (req) => {
  const c = cors(req);
  const resp = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...c, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: c });
  if (req.method !== 'POST') return resp({ erro: 'Método não permitido' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* vazio */ }

  // Agendador do servidor (sem usuário): só a rotina e o diagnóstico
  const tk = req.headers.get('x-rotina-token') || '';
  if (tk) {
    if (!ROTINA_TOKEN || tk !== ROTINA_TOKEN) return resp({ erro: 'Não autorizado' }, 401);
    try {
      if (b.acao === 'diagnostico') return resp(await diagnostico());
      return resp(await rotina(!!b.simular));
    } catch (e) { return resp({ erro: String((e as Error).message || e) }, 500); }
  }

  // Painel: só administrador
  const u = await fetch(URL_ + '/auth/v1/user', { headers: { apikey: ANON, Authorization: req.headers.get('authorization') || '' } });
  if (!u.ok) return resp({ erro: 'Faça login novamente' }, 401);
  const user = await u.json();
  const pf = await dbj('perfis?id=eq.' + user.id + '&select=is_admin');
  if (!pf?.[0]?.is_admin) return resp({ erro: 'Somente administrador' }, 403);

  try {
    switch (b.acao) {
      case 'caixa': return resp(await caixa(String(b.pasta || 'entrada'), Math.min(80, Number(b.limite) || 40)));
      case 'ler': return resp(await lerMensagem(String(b.pasta || 'entrada'), Number(b.uid)));
      case 'apagar': return resp(await apagarMensagem(Number(b.uid)));
      case 'enviar': {
        const para = String(b.para || '').trim().toLowerCase();
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(para)) return resp({ erro: 'E-mail do destinatário inválido' }, 400);
        if (!b.assunto || !b.html) return resp({ erro: 'Falta assunto ou mensagem' }, 400);
        await enviar({ para, assunto: String(b.assunto).slice(0, 200), html: String(b.html), texto: b.texto ? String(b.texto) : undefined, tipo: String(b.tipo || 'manual'), usuario_id: (b.usuario_id as string) || null, referencia: (b.referencia as string) || null, enviado_por: user.id, responder: (b.responder as string) || null });
        return resp({ ok: true });
      }
      case 'rotina': return resp(await rotina(!!b.simular));
      case 'diagnostico': return resp(await diagnostico());
      case 'empresa_cobranca': return resp(await empresaCobranca(b, !!b.simular));
      default: return resp({ erro: 'Ação desconhecida' }, 400);
    }
  } catch (e) {
    console.error('admin', String(e));
    return resp({ erro: String((e as Error).message || e) }, 500);
  }
});
