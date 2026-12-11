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
  const ass = await dbj('assinaturas?select=usuario_id,plano,status,vence_em,inicio&limit=5000');
  const cli = await dbj('rpc/admin_clientes_servico', { method: 'POST', body: '{}' });
  const porId: Record<string, { email: string; nome: string; criado: string }> = {};
  (cli || []).forEach((c: { usuario_id: string; email: string; nome: string; cadastrado_em: string; admin: boolean }) => { if (!c.admin) porId[c.usuario_id] = { email: c.email, nome: c.nome, criado: c.cadastrado_em }; });
  const membros = await dbj('membros_paciente?select=usuario_id');
  const donos = await dbj('pacientes?select=dono_id');
  const ehConvidado = (u: string) => membros.some((m: { usuario_id: string }) => m.usuario_id === u) && !donos.some((p: { dono_id: string }) => p.dono_id === u);
  const enviados = await dbj('emails_enviados?select=usuario_id,tipo,referencia&status=eq.enviado&criado_em=gte.' + somaDias(hoje, -40));
  const ja = (u: string, tipo: string, ref: string) => enviados.some((e: { usuario_id: string; tipo: string; referencia: string }) => e.usuario_id === u && e.tipo === tipo && e.referencia === ref);
  const pl = await dbj('planos?codigo=eq.familia&select=preco_mensal,preco_anual');
  const precos = { precoMensal: pl?.[0]?.preco_mensal, precoAnual: pl?.[0]?.preco_anual };
  const fila: { u: string; tipo: string; ref: string; dados: Record<string, unknown> }[] = [];
  for (const a of ass) {
    const c = porId[a.usuario_id]; if (!c || !c.email || /@exemplo\.com$/.test(c.email)) continue;
    const venc = a.vence_em ? diaBR(a.vence_em) : '';
    if (cfg.boas_vindas && c.criado && diaBR(c.criado) >= somaDias(hoje, -2) && !ehConvidado(a.usuario_id) && !ja(a.usuario_id, 'boas_vindas', 'conta'))
      fila.push({ u: a.usuario_id, tipo: 'boas_vindas', ref: 'conta', dados: { vencimento: a.status === 'teste' ? venc : '' } });
    if (a.status === 'teste' && venc && !ehConvidado(a.usuario_id)) {
      const n = Number(cfg.dias_antes || 3);
      if (cfg.teste_aviso && venc > hoje && venc <= somaDias(hoje, n) && !ja(a.usuario_id, 'teste_aviso', venc)) {
        const dias = Math.round((new Date(venc).getTime() - new Date(hoje).getTime()) / 864e5);
        fila.push({ u: a.usuario_id, tipo: 'teste_aviso', ref: venc, dados: { vencimento: venc, dias, ...precos } });
      }
      if (cfg.teste_fim && venc <= hoje && venc >= somaDias(hoje, -3) && !ja(a.usuario_id, 'teste_fim', venc))
        fila.push({ u: a.usuario_id, tipo: 'teste_fim', ref: venc, dados: { vencimento: venc, ...precos } });
    }
    if (cfg.atraso && a.status === 'atrasada' && venc && !ja(a.usuario_id, 'atraso', venc))
      fila.push({ u: a.usuario_id, tipo: 'atraso', ref: venc, dados: { vencimento: venc, plano: a.plano === 'profissional' ? 'Profissional' : 'Família', link: 'https://cuidarjuntoapp.com.br/#planos', valor: a.plano === 'profissional' ? 49.9 : precos.precoMensal } });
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
      default: return resp({ erro: 'Ação desconhecida' }, 400);
    }
  } catch (e) {
    console.error('admin', String(e));
    return resp({ erro: String((e as Error).message || e) }, 500);
  }
});
