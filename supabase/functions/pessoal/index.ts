// Meus Remédios: envio por e-mail da foto da receita e do relatório para o médico.
// Só para contas com acesso liberado; no máximo 10 envios por dia por conta.
// A senha da caixa contato@ vem só do ambiente do servidor (SMTP_PASS); nunca sai daqui.
import nodemailer from 'npm:nodemailer@6.9.16';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const ANON = Deno.env.get('SUPABASE_ANON_KEY')!;
const ORIGENS = (Deno.env.get('APP_ORIGINS') || '').split(',').map((s) => s.trim()).filter(Boolean);
const MAIL_USER = Deno.env.get('SMTP_USER') || 'contato@cuidarjuntoapp.com.br';
const MAIL_PASS = Deno.env.get('SMTP_PASS') || '';
const SMTP_HOST = Deno.env.get('SMTP_HOST') || 'smtp.hostinger.com';
const LIMITE_DIA = 10;

const esc = (v: unknown) => String(v == null ? '' : v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
const HS = { apikey: KEY, Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' };

function cors(req: Request) {
  const o = req.headers.get('origin') || '';
  return { 'Access-Control-Allow-Origin': ORIGENS.includes(o) ? o : (ORIGENS[0] || ''), 'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' };
}
let transporte: ReturnType<typeof nodemailer.createTransport> | null = null;
function smtp() {
  if (!transporte) transporte = nodemailer.createTransport({ host: SMTP_HOST, port: 465, secure: true, auth: { user: MAIL_USER, pass: MAIL_PASS } });
  return transporte;
}
function pagina(titulo: string, quem: string, email: string, corpo: string) {
  return '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(titulo) + '</title></head>' +
    '<body style="margin:0;padding:0;background:#eef2f7"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef2f7"><tr><td align="center" style="padding:24px 12px">' +
    '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Arial,Helvetica,sans-serif">' +
    '<tr><td bgcolor="#0a2342" style="background:#0a2342;border-radius:18px 18px 0 0;padding:20px 28px;color:#ffffff"><div style="font-size:20px;font-weight:800">Meus Remédios</div><div style="font-size:12.5px;color:#b9d3e6">Cuidar Junto</div></td></tr>' +
    '<tr><td bgcolor="#ef5a3c" style="height:4px;line-height:4px;font-size:0;background:#ef5a3c">&nbsp;</td></tr>' +
    '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:26px 28px">' +
    '<h1 style="margin:0 0 6px;font-size:21px;line-height:1.3;color:#0a2342">' + esc(titulo) + '</h1>' +
    '<p style="margin:0 0 18px;font-size:14px;line-height:1.5;color:#5b6b82">Enviado por <b style="color:#0a2342">' + esc(quem) + '</b> (' + esc(email) + ') pelo app Meus Remédios.</p>' + corpo +
    '</td></tr><tr><td bgcolor="#f6f8fb" style="background:#f6f8fb;border-top:1px solid #e4e9f2;border-radius:0 0 18px 18px;padding:16px 28px;font-size:12px;line-height:1.6;color:#7a879a">' +
    'Este e-mail foi enviado a pedido de ' + esc(email) + '. Para falar com essa pessoa, é só responder este e-mail. As informações foram registradas pela própria pessoa no aplicativo e não substituem avaliação médica.' +
    '</td></tr></table></td></tr></table></body></html>';
}

Deno.serve(async (req) => {
  const c = cors(req);
  const resp = (obj: unknown, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...c, 'Content-Type': 'application/json' } });
  if (req.method === 'OPTIONS') return new Response('ok', { headers: c });
  if (req.method !== 'POST') return resp({ erro: 'Método não permitido' }, 405);
  let b: Record<string, unknown> = {};
  try { b = await req.json(); } catch { /* vazio */ }
  const aut = req.headers.get('authorization') || '';
  const HU = { apikey: ANON, Authorization: aut, 'Content-Type': 'application/json' };
  const u = await fetch(URL_ + '/auth/v1/user', { headers: HU });
  if (!u.ok) return resp({ erro: 'Faça login novamente' }, 401);
  const user = await u.json();
  try {
    const ac = await fetch(URL_ + '/rest/v1/rpc/tem_acesso_pessoal', { method: 'POST', headers: HU, body: '{}' });
    if (!ac.ok || (await ac.json()) !== true) return resp({ erro: 'Sua conta não tem acesso a este recurso' }, 403);
    const para = String(b.para || '').trim().toLowerCase();
    if (!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(para) || para.length > 120) return resp({ erro: 'Confira o e-mail de quem vai receber' }, 400);
    const desde = new Date(Date.now() - 24 * 3600e3).toISOString();
    const jr = await fetch(URL_ + '/rest/v1/emails_enviados?select=id&enviado_por=eq.' + user.id + '&tipo=like.pessoal_*&criado_em=gte.' + encodeURIComponent(desde), { headers: HS });
    const ja = jr.ok ? await jr.json() : [];
    if (ja.length >= LIMITE_DIA) return resp({ erro: 'Limite de ' + LIMITE_DIA + ' e-mails por dia atingido. Tente de novo amanhã.' }, 429);
    const nome = String(b.nome || user.user_metadata?.nome || '').trim().slice(0, 60) || String(user.email).split('@')[0];
    // deno-lint-ignore no-explicit-any
    let assunto = '', html = '', texto = '', anexos: any[] = [], tipo = '';
    if (b.acao === 'receita') {
      // lê a receita com a credencial da própria pessoa: só encontra se for dela
      const r = await fetch(URL_ + '/rest/v1/receitas_pessoais?select=imagem,itens,criado_em&id=eq.' + encodeURIComponent(String(b.receita_id || '')), { headers: HU });
      const rc = r.ok ? (await r.json())[0] : null;
      if (!rc) return resp({ erro: 'Receita não encontrada' }, 404);
      const itens = Array.isArray(rc.itens) ? rc.itens.slice(0, 30) : [];
      tipo = 'pessoal_receita'; assunto = 'Receita de ' + nome;
      const lista = itens.length ? '<p style="margin:0 0 8px;font-size:15px;color:#33425a"><b>Remédios lidos na receita</b> (conferidos pela pessoa):</p><ul style="margin:0 0 16px;padding-left:20px;font-size:15px;line-height:1.6;color:#33425a">' +
        itens.map((i: Record<string, unknown>) => '<li>' + esc(i.nome) + (i.pos ? ': ' + esc(i.pos) : '') + '</li>').join('') + '</ul>' : '';
      html = pagina(assunto, nome, user.email, lista + '<p style="margin:0;font-size:15px;line-height:1.6;color:#33425a">A foto da receita está em anexo.</p>');
      texto = assunto + '\nEnviado por ' + nome + ' (' + user.email + ') pelo app Meus Remédios.\n\n' + itens.map((i: Record<string, unknown>) => '- ' + i.nome + (i.pos ? ': ' + i.pos : '')).join('\n') + '\n\nA foto da receita está em anexo.';
      anexos = [{ filename: 'receita.jpg', content: String(rc.imagem).split(',')[1] || '', encoding: 'base64', contentType: 'image/jpeg' }];
    } else if (b.acao === 'relatorio') {
      const rel = String(b.texto || '').slice(0, 12000).trim();
      if (rel.length < 20) return resp({ erro: 'Relatório vazio' }, 400);
      tipo = 'pessoal_relatorio'; assunto = 'Relatório de crises e remédios de ' + nome;
      html = pagina(assunto, nome, user.email, '<div style="font-size:14.5px;line-height:1.6;color:#33425a;white-space:pre-wrap">' + esc(rel) + '</div>');
      texto = assunto + '\nEnviado por ' + nome + ' (' + user.email + ') pelo app Meus Remédios.\n\n' + rel;
    } else return resp({ erro: 'Ação desconhecida' }, 400);

    // contas de teste (@exemplo.com): monta a mensagem e confere a conexão, sem enviar de verdade
    const simulado = /@exemplo\.com$/.test(para) || /@exemplo\.com$/.test(String(user.email));
    let status = 'enviado', erro: string | null = null;
    try {
      if (simulado) { await smtp().verify(); await nodemailer.createTransport({ streamTransport: true, buffer: true }).sendMail({ from: MAIL_USER, to: para, subject: assunto, html, text: texto, attachments: anexos }); status = 'simulado'; }
      else await smtp().sendMail({ from: '"Meus Remédios (Cuidar Junto)" <' + MAIL_USER + '>', to: para, replyTo: '"' + nome.replace(/["\\\r\n]/g, '') + '" <' + user.email + '>', subject: assunto, html, text: texto, attachments: anexos });
    } catch (e) { status = 'erro'; erro = String((e as Error).message || e).slice(0, 500); transporte = null; }
    await fetch(URL_ + '/rest/v1/emails_enviados', { method: 'POST', headers: { ...HS, Prefer: 'return=minimal' }, body: JSON.stringify({ para, assunto, tipo, usuario_id: user.id, status, erro, enviado_por: user.id }) });
    if (erro) return resp({ erro: 'Não deu para enviar agora. Tente de novo em alguns minutos.' }, 502);
    return resp({ ok: true, simulado, restam: LIMITE_DIA - ja.length - 1 });
  } catch (e) {
    console.error('pessoal', String(e));
    return resp({ erro: 'Erro ao enviar' }, 500);
  }
});
