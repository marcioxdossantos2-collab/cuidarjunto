// Cuidar Junto: manda os lembretes do remédio para o celular, mesmo com o app fechado.
// Roda no servidor (container cuidarjunto-lembretes), olha a cada minuto:
//   paciente  -> aviso 15 minutos antes de cada dose, "Hora do remédio" na hora e, se a dose
//                não for marcada, repete a cada 10 minutos (por até 3 horas) até marcar;
//   família   -> aviso quando a dose passa 30 minutos sem ser marcada (até 45 minutos).
// O som é o som de notificação do próprio celular.
// Lê só pelas funções push_envio_* do banco (tools/lembretes.sql), com o usuário cj_lembretes.
// Variáveis: PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE VAPID_PUBLICA VAPID_PRIVADA [VAPID_CONTATO] [FUSO]
import { pathToFileURL } from 'node:url';

export const FUSO = process.env.FUSO || 'America/Sao_Paulo';
// ANTES: minutos de antecedência; INTERVALO: entre as repetições; REPETE_ATE: as repetições param 3 horas depois do horário
export const ANTES = 15, INTERVALO = 10, REPETE_ATE = 180;
// minutos depois do horário da dose (negativo = antes) em que cada tipo pode ser mandado
const JANELA = { lembrete: [-ANTES, REPETE_ATE], atraso: [30, 45] };

// data (AAAA-MM-DD), minutos do dia e diferença para UTC no fuso do Brasil
export function relogio(agora = new Date(), fuso = FUSO) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: fuso, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' })
    .formatToParts(agora).map((x) => [x.type, x.value]));
  const dk = `${p.year}-${p.month}-${p.day}`, min = Number(p.hour) * 60 + Number(p.minute);
  const off = Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - Math.floor(agora.getTime() / 1000) * 1000;
  return { dk, min, off };
}
const hm2min = (t) => { const m = /^(\d\d):(\d\d)$/.exec(String(t)); return m ? Number(m[1]) * 60 + Number(m[2]) : null; };
const primeiro = (n) => String(n || '').trim().split(/\s+/)[0] || 'O paciente';

// Quais avisos estão na hora. alvos = linhas de push_envio_alvos(). Não acessa rede nem banco.
export function devidos(alvos, agora = new Date(), fuso = FUSO) {
  const { dk: hoje, min, off } = relogio(agora, fuso), out = [];
  // perto da meia-noite, a dose das 23:50 ainda é do dia anterior; e às 23:50 já avisa a dose das 00:05 de amanhã
  const dias = [[hoje, 0]]
    .concat(min < REPETE_ATE ? [[relogio(new Date(agora.getTime() - 864e5), fuso).dk, 1440]] : [])
    .concat(min >= 1440 - ANTES ? [[relogio(new Date(agora.getTime() + 864e5), fuso).dk, -1440]] : []);
  for (const a of alvos) {
    const d = a.dados || {};
    if (d.demo || d.alta || (a.tipo === 'lembrete' && d.pacF && d.pacF.tomar === 'off')) continue;
    const [ini, fim] = JANELA[a.tipo] || [];
    if (ini === undefined) continue;
    const porHora = new Map();
    for (const [dk, base] of dias) {
      const ch = (d.checks || {})[dk] || {};
      for (const m of Array.isArray(d.meds) ? d.meds : []) {
        if (!m || !m.active || m.prn || !Array.isArray(m.times)) continue;
        for (const t of m.times) {
          const tm = hm2min(t); if (tm === null) continue;
          const passou = min + base - tm; if (passou < ini || passou >= fim) continue;
          const quando = Date.UTC(+dk.slice(0, 4), +dk.slice(5, 7) - 1, +dk.slice(8, 10), Math.floor(tm / 60), tm % 60) - off;
          if (m.desde && Number(m.desde) > quando) continue; // remédio cadastrado depois do horário
          if (ch[`m:${m.id}:${t}`]) continue; // já marcado (tomou, não tomou ou outro)
          const k = dk + '|' + t;
          if (!porHora.has(k)) porHora.set(k, { passou, lista: [] });
          porHora.get(k).lista.push(`${m.name || 'Remédio'}${m.dose ? ' ' + m.dose : ''}`);
        }
      }
    }
    const nome = primeiro(d.name || a.nome);
    for (const [k, { passou, lista }] of porHora) {
      const t = k.slice(11), txt = lista.join(', ');
      const sub = { endpoint: a.endpoint, keys: { p256dh: a.p256dh, auth: a.auth } };
      if (a.tipo !== 'lembrete') {
        out.push({ inscricao_id: a.inscricao_id, chave: `${k}|atraso`, sub, ttl: 1800,
          msg: { title: `${nome} ainda não marcou o remédio`, body: `Dose das ${t}: ${txt}. Já passaram 30 minutos.`, tag: 'atraso' } });
        continue;
      }
      // cada dose tem a sua notificação: a repetição troca a anterior e toca de novo
      const tag = `dose-${t}`;
      if (passou < 0) {
        if (passou >= -5) continue; // menos de 5 minutos antes: espera o aviso da hora
        const falta = -passou;
        out.push({ inscricao_id: a.inscricao_id, chave: `${k}|antes`, sub, ttl: 600,
          msg: { title: `Remédio daqui a ${falta} minutos`, body: `${t} · ${txt}. Deixe o remédio por perto.`, tag } });
      } else if (passou < INTERVALO) {
        out.push({ inscricao_id: a.inscricao_id, chave: `${k}|lembrete`, sub, ttl: 900,
          msg: { title: 'Hora do remédio', body: `${t} · ${txt}. Abra o app e toque em Tomei.`, tag, fixo: true } });
      } else {
        const vez = Math.floor(passou / INTERVALO);
        out.push({ inscricao_id: a.inscricao_id, chave: `${k}|rep${vez}`, sub, ttl: 540,
          msg: { title: 'Você ainda não marcou o remédio', body: `Dose das ${t} · ${txt}. Se já tomou, abra o app e toque em Tomei.`, tag, fixo: true } });
      }
    }
  }
  return out;
}

async function principal() {
  const pgm = await import('pg'), wpm = await import('web-push');
  const pg = pgm.default || pgm, webpush = wpm.default && wpm.default.sendNotification ? wpm.default : wpm;
  const env = process.env;
  if (!env.VAPID_PUBLICA || !env.VAPID_PRIVADA) { console.error('faltam VAPID_PUBLICA e VAPID_PRIVADA'); process.exit(1); }
  webpush.setVapidDetails(env.VAPID_CONTATO || 'https://cuidarjuntoapp.com.br', env.VAPID_PUBLICA, env.VAPID_PRIVADA);
  const pool = new pg.Pool({ max: 2, idleTimeoutMillis: 30000 });
  let ultimaLimpeza = 0, rodando = false;
  const volta = async () => {
    if (rodando) return; rodando = true;
    try {
      const { rows } = await pool.query('select * from public.push_envio_alvos()');
      let enviados = 0, falhas = 0;
      for (const v of devidos(rows)) {
        const r = await pool.query('select public.push_envio_marcar($1,$2) as novo', [v.inscricao_id, v.chave]);
        if (!r.rows[0].novo) continue;
        try {
          await webpush.sendNotification(v.sub, JSON.stringify(v.msg), { TTL: v.ttl || 1800, urgency: 'high' });
          enviados++; await pool.query('select public.push_envio_ok($1)', [v.inscricao_id]);
        } catch (e) {
          falhas++; const fim = e && (e.statusCode === 404 || e.statusCode === 410);
          await pool.query('select public.push_envio_falhou($1,$2)', [v.inscricao_id, !!fim]);
        }
      }
      if (enviados || falhas) console.log(new Date().toISOString(), 'enviados', enviados, 'falhas', falhas);
      if (Date.now() - ultimaLimpeza > 3600e3) { ultimaLimpeza = Date.now(); await pool.query('select public.push_envio_limpar()'); }
    } catch (e) { console.error(new Date().toISOString(), 'erro', e && e.message); }
    finally { rodando = false; }
  };
  console.log('cuidarjunto-lembretes ligado, fuso', FUSO);
  await volta(); setInterval(volta, 60e3);
  const sai = () => { pool.end().finally(() => process.exit(0)); };
  process.on('SIGTERM', sai); process.on('SIGINT', sai);
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) principal();
