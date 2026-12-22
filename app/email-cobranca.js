/* E-mails com o timbrado do Cuidar Junto. Funciona no navegador (painel) e no servidor (envios automáticos).
   Monta HTML compatível com Gmail, Outlook e webmail. */
(function (G) {
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var brl = function (v) { return 'R$ ' + Number(v || 0).toFixed(2).replace('.', ','); };
  var dataBR = function (v) {
    if (!v) return '';
    var s = String(v), d = s.length === 10 ? new Date(s + 'T12:00:00-03:00') : new Date(v);
    var b = new Date(d.getTime() - 3 * 3600e3);
    return String(b.getUTCDate()).padStart(2, '0') + '/' + String(b.getUTCMonth() + 1).padStart(2, '0') + '/' + b.getUTCFullYear();
  };
  var LOGO = 'https://app.cuidarjuntoapp.com.br/icon-192.png';
  var SITE = 'https://cuidarjuntoapp.com.br';
  var APP = 'https://app.cuidarjuntoapp.com.br';
  var PLANOS = SITE + '/#planos';
  // Plano Pessoal: a pessoa usa o Meus Remédios, não o app da família
  var MR = APP + '/pessoal/index.html';
  var PLANOS_PES = SITE + '/?conta=1&plano=pessoal#planos';
  var pes = function (o) { return o.plano === 'Pessoal'; };

  var TIPOS = {
    lembrete: {
      nome: 'Cobrança: lembrete de vencimento', grupo: 'cobranca', det: 1,
      assunto: function (o) { return 'Sua assinatura Cuidar Junto vence em ' + dataBR(o.vencimento); },
      faixa: ['#e3f1f7', '#0f4f69', 'Lembrete de vencimento'],
      texto: function (o) { return 'Passando para lembrar que a mensalidade da sua assinatura <b>' + esc(o.plano) + '</b> vence em <b>' + dataBR(o.vencimento) + '</b>. Se já pagou, pode desconsiderar este e-mail.'; },
      botao: 'Pagar agora'
    },
    atraso: {
      nome: 'Cobrança: pagamento em atraso', grupo: 'cobranca', det: 1,
      assunto: function () { return 'Pagamento pendente da sua assinatura Cuidar Junto'; },
      faixa: ['#fff2de', '#7a4100', 'Pagamento pendente'],
      texto: function (o) { return 'Não identificamos o pagamento da sua assinatura <b>' + esc(o.plano) + '</b>, que venceu em <b>' + dataBR(o.vencimento) + '</b>. ' + (pes(o) ? 'Para continuar registrando os seus remédios sem interrupção' : 'Para a família continuar usando todos os recursos sem interrupção') + ', é só regularizar pelo link abaixo. Se o pagamento já foi feito, responda este e-mail com o comprovante e a gente confere.'; },
      botao: 'Regularizar pagamento'
    },
    aviso: {
      nome: 'Cobrança: último aviso', grupo: 'cobranca', det: 1,
      assunto: function () { return 'Último aviso: sua assinatura Cuidar Junto será pausada'; },
      faixa: ['#fdebe6', '#a3221b', 'Último aviso'],
      texto: function (o) { return 'A assinatura <b>' + esc(o.plano) + '</b> segue com pagamento pendente desde <b>' + dataBR(o.vencimento) + '</b>. Se não houver pagamento até <b>' + dataBR(o.limite || o.vencimento) + '</b>, o acesso será pausado. <b>Nenhum dado será apagado</b>: tudo volta ao normal assim que o pagamento for confirmado.'; },
      botao: 'Pagar e manter o acesso'
    },
    pago: {
      nome: 'Pagamento confirmado', grupo: 'cobranca', det: 1, linkFixo: APP, linkPes: MR, botaoPes: 'Abrir o Meus Remédios',
      assunto: function () { return 'Pagamento confirmado. Obrigado!'; },
      faixa: ['#e2f6ee', '#0b6b49', 'Pagamento confirmado'],
      texto: function (o) { return 'Recebemos o pagamento da sua assinatura <b>' + esc(o.plano) + '</b>. ' + (pes(o) ? 'Obrigado por cuidar da sua saúde com a gente!' : 'Obrigado por cuidar junto com a gente!') + (o.proximo ? ' O próximo vencimento é em <b>' + dataBR(o.proximo) + '</b>.' : ''); },
      botao: 'Abrir o app'
    },
    boas_vindas: {
      nome: 'Boas-vindas', grupo: 'relacionamento', linkFixo: APP, linkPes: MR, botaoPes: 'Abrir o Meus Remédios',
      assunto: function (o) { return 'Bem-vindo(a) ao ' + (pes(o) ? 'Meus Remédios' : 'Cuidar Junto'); },
      faixa: ['#e3f1f7', '#0f4f69', 'Sua conta está pronta'],
      texto: function (o) {
        if (pes(o)) return 'Que bom ter você com a gente! ' + (o.vencimento ? 'Seu teste do plano Pessoal vai até <b>' + dataBR(o.vencimento) + '</b>. ' : '') + 'Para começar bem:' +
          '<ol style="margin:12px 0 0;padding-left:20px;line-height:1.7"><li>Cadastre os seus remédios com os horários.</li><li>Instale o Meus Remédios na tela inicial do celular. Com ele aberto, o alarme toca na hora.</li><li>Se quiser, envie o link para alguém te acompanhar.</li></ol><br>' +
          'Entrou só para acompanhar outra pessoa? Isso é grátis e não depende do teste.';
        return 'Que bom ter você com a gente! ' + (o.vencimento ? 'Seu teste do plano Família vai até <b>' + dataBR(o.vencimento) + '</b>, com tudo liberado. ' : '') + 'Para começar bem:' +
        '<ol style="margin:12px 0 0;padding-left:20px;line-height:1.7"><li>Cadastre o paciente e os remédios com os horários.</li><li>Em Perfil, toque em <b>Convidar para o app</b> e chame a família pelo WhatsApp.</li><li>Instale o app na tela inicial do celular para receber os lembretes.</li></ol>'; },
      botao: 'Abrir o Cuidar Junto'
    },
    teste_aviso: {
      nome: 'Teste terminando', grupo: 'relacionamento', det: 2, linkFixo: PLANOS, linkPes: PLANOS_PES, botaoPes: 'Assinar o plano Pessoal',
      assunto: function (o) { var n = o.dias || 3; return 'Seu teste do ' + (pes(o) ? 'Meus Remédios' : 'Cuidar Junto') + ' termina em ' + n + ' dia' + (n > 1 ? 's' : ''); },
      faixa: ['#fff2de', '#7a4100', 'Teste terminando'],
      texto: function (o) {
        if (pes(o)) return 'Seu teste grátis do plano <b>Pessoal</b> termina em <b>' + dataBR(o.vencimento) + '</b>. Para continuar registrando os seus remédios depois dessa data, é só assinar. Leva menos de 2 minutos, por Pix, cartão ou boleto. O que você já salvou continua na sua conta, e acompanhar outra pessoa segue grátis.';
        return 'Seu teste grátis do plano <b>' + esc(o.plano || 'Família') + '</b> termina em <b>' + dataBR(o.vencimento) + '</b>. Depois dessa data a conta continua no <b>plano Grátis</b>, com 1 paciente e 2 pessoas. Para manter até 3 pacientes e a família inteira acompanhando, é só assinar. Leva menos de 2 minutos, por Pix, cartão ou boleto.' + (o.uso ? '<br><br>' + esc(o.uso) : ''); },
      botao: 'Continuar no Cuidar Junto'
    },
    teste_fim: {
      nome: 'Teste terminou', grupo: 'relacionamento', det: 2, linkFixo: PLANOS, linkPes: PLANOS_PES, botaoPes: 'Assinar o plano Pessoal',
      assunto: function (o) { return pes(o) ? 'Seu teste do Meus Remédios terminou' : 'Seu teste terminou: sua conta continua no plano Grátis'; },
      faixa: ['#e3f1f7', '#0f4f69', 'Teste encerrado'],
      texto: function (o) {
        if (pes(o)) return 'O teste grátis do plano Pessoal terminou em <b>' + dataBR(o.vencimento) + '</b>. <b>Nada foi apagado</b>: o que você salvou continua na sua conta. Para voltar a registrar os seus remédios, é só assinar. Acompanhar outra pessoa segue grátis.';
        return 'O teste grátis terminou em <b>' + dataBR(o.vencimento) + '</b>. <b>Nada foi apagado</b> e a sua conta continua funcionando no <b>plano Grátis</b>: 1 paciente e 2 pessoas (você e mais uma). Se você cadastrou mais pacientes ou convidou mais gente, eles ficam só para leitura até você assinar.'; },
      botao: 'Continuar no Cuidar Junto'
    },
    livre: {
      nome: 'Mensagem livre', grupo: 'manual',
      assunto: function (o) { return o.assunto || 'Mensagem do Cuidar Junto'; },
      faixa: null,
      texto: function (o) { return esc(o.mensagem || '').replace(/\n/g, '<br>'); },
      botao: ''
    }
  };

  function linha(rotulo, valor, forte) {
    return '<tr><td style="padding:9px 0;border-bottom:1px solid #e9eef5;font-size:14px;color:#5b6b82">' + rotulo + '</td><td align="right" style="padding:9px 0;border-bottom:1px solid #e9eef5;font-size:' + (forte ? '18px' : '14px') + ';color:#0a2342;font-weight:' + (forte ? '800' : '600') + '">' + valor + '</td></tr>';
  }

  function montar(o) {
    var t = TIPOS[o.tipo] || TIPOS.livre;
    var primeiro = String(o.nome || '').trim().split(/\s+/)[0];
    var link = (pes(o) && t.linkPes) || t.linkFixo || o.link || '';
    var botaoTxt = o.tipo === 'livre' ? (o.botao || (link ? 'Abrir' : '')) : (pes(o) && t.botaoPes) || t.botao;
    var extra = o.extra ? '<p style="margin:16px 0 0;font-size:15px;line-height:1.6;color:#33425a">' + esc(o.extra).replace(/\n/g, '<br>') + '</p>' : '';
    var detalhes = '';
    if (t.det === 1) detalhes = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px">' +
      linha('Plano', esc(o.plano) + (o.ciclo ? ' (' + esc(o.ciclo) + ')' : '')) +
      (o.tipo === 'pago' ? linha('Pago em', dataBR(o.pagoEm || new Date())) : linha('Vencimento', dataBR(o.vencimento))) +
      (o.referencia ? linha('Referência', esc(o.referencia)) : '') +
      linha(o.tipo === 'pago' ? 'Valor pago' : 'Valor', brl(o.valor), true) + '</table>';
    if (t.det === 2) detalhes = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px">' +
      (pes(o) ? linha('Plano Pessoal', 'só para você') : linha('Plano Família', 'até 3 pacientes e 10 pessoas')) + linha('Mensal', brl(o.precoMensal || (pes(o) ? 9.9 : 19.9)) + ' por mês') +
      linha('Anual', brl(o.precoAnual || (pes(o) ? 79.9 : 149.9)) + ' por ano', true) + '</table>';
    var botao = link && botaoTxt ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 6px"><tr><td bgcolor="#ef5a3c" style="border-radius:12px"><a href="' + esc(link) + '" target="_blank" style="display:inline-block;padding:15px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">' + esc(botaoTxt) + '</a></td></tr></table>' +
      (t.grupo === 'cobranca' && o.tipo !== 'pago' ? '<p style="margin:6px 0 0;font-size:12.5px;color:#7a879a">Pagamento seguro pelo Asaas, por Pix, boleto ou cartão. Se o botão não abrir, copie este endereço: <a href="' + esc(link) + '" style="color:#13607f;word-break:break-all">' + esc(link) + '</a></p>' : '') : '';
    var assunto = t.assunto(o);
    var html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(assunto) + '</title></head>' +
      '<body style="margin:0;padding:0;background:#eef2f7">' +
      '<div style="display:none;max-height:0;overflow:hidden">' + esc(assunto) + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef2f7" style="background:#eef2f7"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Arial,Helvetica,sans-serif">' +
      '<tr><td bgcolor="#0a2342" style="background:#0a2342;background-image:linear-gradient(135deg,#0a2342 0%,#124a6e 60%,#1b7a95 100%);border-radius:18px 18px 0 0;padding:22px 28px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' +
      '<td width="48" style="width:48px"><img src="' + LOGO + '" width="44" height="44" alt="Cuidar Junto" style="display:block;border-radius:11px;border:0"></td>' +
      '<td style="padding-left:12px;color:#ffffff"><div style="font-size:20px;font-weight:800;letter-spacing:-.3px">Cuidar Junto</div><div style="font-size:12.5px;color:#b9d3e6">A família toda no mesmo cuidado</div></td>' +
      '<td align="right" style="font-size:12px;color:#b9d3e6">' + dataBR(new Date()) + '</td>' +
      '</tr></table></td></tr>' +
      '<tr><td bgcolor="#ef5a3c" style="height:4px;line-height:4px;font-size:0;background:#ef5a3c">&nbsp;</td></tr>' +
      '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 26px">' +
      (t.faixa ? '<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:' + t.faixa[0] + ';color:' + t.faixa[1] + ';font-size:12px;font-weight:700">' + t.faixa[2] + '</span>' : '') +
      '<h1 style="margin:' + (t.faixa ? '16px' : '0') + ' 0 10px;font-size:22px;line-height:1.3;color:#0a2342">Olá' + (primeiro ? ', ' + esc(primeiro) : '') + '!</h1>' +
      '<div style="margin:0;font-size:15px;line-height:1.6;color:#33425a">' + t.texto(o) + '</div>' + extra + detalhes + botao +
      '<p style="margin:26px 0 0;font-size:15px;line-height:1.6;color:#33425a">Qualquer dúvida, é só responder este e-mail.</p>' +
      '<p style="margin:14px 0 0;font-size:15px;line-height:1.5;color:#33425a">Um abraço,<br><b style="color:#0a2342">' + esc(o.assinatura || 'Equipe Cuidar Junto') + '</b></p>' +
      '</td></tr>' +
      '<tr><td bgcolor="#f6f8fb" style="background:#f6f8fb;border-top:1px solid #e4e9f2;border-radius:0 0 18px 18px;padding:18px 28px;font-size:12px;line-height:1.6;color:#7a879a">' +
      '<b style="color:#0a2342">Cuidar Junto</b> · <a href="' + SITE + '" style="color:#13607f;text-decoration:none">cuidarjuntoapp.com.br</a> · <a href="mailto:contato@cuidarjuntoapp.com.br" style="color:#13607f;text-decoration:none">contato@cuidarjuntoapp.com.br</a><br>' +
      'Você recebeu este e-mail porque tem uma conta no Cuidar Junto. Nunca pedimos senha por e-mail.' +
      '</td></tr></table></td></tr></table></body></html>';
    var texto = (primeiro ? 'Olá, ' + primeiro + '!\n\n' : 'Olá!\n\n') + t.texto(o).replace(/<li>/g, '\n- ').replace(/<br\s*\/?>/g, '\n').replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'") +
      (o.extra ? '\n\n' + o.extra : '') + (link && botaoTxt ? '\n\n' + botaoTxt + ': ' + link : '') + '\n\nUm abraço,\n' + (o.assinatura || 'Equipe Cuidar Junto') + '\ncuidarjuntoapp.com.br';
    return { assunto: assunto, html: html, texto: texto };
  }

  G.EmailCobranca = { TIPOS: TIPOS, montar: montar };
})(typeof window !== 'undefined' ? window : globalThis);
