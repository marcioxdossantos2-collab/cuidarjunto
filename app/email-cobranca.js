/* E-mail timbrado do Cuidar Junto (cobrança). Monta HTML compatível com Gmail, Outlook e webmail. */
(function () {
  var esc = function (v) { return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); };
  var brl = function (v) { return Number(v || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }); };
  var dataBR = function (v) { if (!v) return ''; var d = new Date(String(v).length === 10 ? v + 'T12:00:00' : v); return d.toLocaleDateString('pt-BR'); };
  var LOGO = 'https://app.cuidarjuntoapp.com.br/icon-192.png';
  var SITE = 'https://cuidarjuntoapp.com.br';
  var APP = 'https://app.cuidarjuntoapp.com.br';

  var TIPOS = {
    lembrete: {
      nome: 'Lembrete de vencimento',
      assunto: function (o) { return 'Sua assinatura Cuidar Junto vence em ' + dataBR(o.vencimento); },
      faixa: { bg: '#e3f1f7', cor: '#0f4f69', txt: 'Lembrete de vencimento' },
      texto: function (o) { return 'Passando para lembrar que a mensalidade da sua assinatura <b>' + esc(o.plano) + '</b> vence em <b>' + dataBR(o.vencimento) + '</b>. Se já pagou, pode desconsiderar este e-mail.'; },
      botao: 'Pagar agora'
    },
    atraso: {
      nome: 'Pagamento em atraso',
      assunto: function () { return 'Pagamento pendente da sua assinatura Cuidar Junto'; },
      faixa: { bg: '#fff2de', cor: '#7a4100', txt: 'Pagamento pendente' },
      texto: function (o) { return 'Não identificamos o pagamento da sua assinatura <b>' + esc(o.plano) + '</b>, que venceu em <b>' + dataBR(o.vencimento) + '</b>. Para a família continuar usando todos os recursos sem interrupção, é só regularizar pelo link abaixo. Se o pagamento já foi feito, responda este e-mail com o comprovante e a gente confere.'; },
      botao: 'Regularizar pagamento'
    },
    aviso: {
      nome: 'Último aviso antes de bloquear',
      assunto: function () { return 'Último aviso: sua assinatura Cuidar Junto será pausada'; },
      faixa: { bg: '#fdebe6', cor: '#a3221b', txt: 'Último aviso' },
      texto: function (o) { return 'A assinatura <b>' + esc(o.plano) + '</b> segue com pagamento pendente desde <b>' + dataBR(o.vencimento) + '</b>. Se não houver pagamento até <b>' + dataBR(o.limite || o.vencimento) + '</b>, o acesso será pausado. <b>Nenhum dado será apagado</b>: tudo volta ao normal assim que o pagamento for confirmado.'; },
      botao: 'Pagar e manter o acesso'
    },
    pago: {
      nome: 'Pagamento confirmado',
      assunto: function () { return 'Pagamento confirmado. Obrigado!'; },
      faixa: { bg: '#e2f6ee', cor: '#0b6b49', txt: 'Pagamento confirmado' },
      texto: function (o) { return 'Recebemos o pagamento da sua assinatura <b>' + esc(o.plano) + '</b>. Obrigado por cuidar junto com a gente!' + (o.proximo ? ' O próximo vencimento é em <b>' + dataBR(o.proximo) + '</b>.' : ''); },
      botao: 'Abrir o app'
    }
  };

  function linha(rotulo, valor, forte) {
    return '<tr><td style="padding:9px 0;border-bottom:1px solid #e9eef5;font-size:14px;color:#5b6b82">' + rotulo + '</td><td align="right" style="padding:9px 0;border-bottom:1px solid #e9eef5;font-size:' + (forte ? '18px' : '14px') + ';color:#0a2342;font-weight:' + (forte ? '800' : '600') + '">' + valor + '</td></tr>';
  }

  function montar(o) {
    var t = TIPOS[o.tipo] || TIPOS.lembrete;
    var primeiro = String(o.nome || '').trim().split(/\s+/)[0] || 'tudo bem';
    var link = o.tipo === 'pago' ? APP : (o.link || '');
    var extra = o.extra ? '<p style="margin:16px 0 0;font-size:15px;line-height:1.6;color:#33425a">' + esc(o.extra).replace(/\n/g, '<br>') + '</p>' : '';
    var detalhes = '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:22px 0 4px">' +
      linha('Plano', esc(o.plano) + (o.ciclo ? ' (' + esc(o.ciclo) + ')' : '')) +
      (o.tipo === 'pago' ? linha('Pago em', dataBR(o.pagoEm || new Date())) : linha('Vencimento', dataBR(o.vencimento))) +
      (o.referencia ? linha('Referência', esc(o.referencia)) : '') +
      linha(o.tipo === 'pago' ? 'Valor pago' : 'Valor', brl(o.valor), true) + '</table>';
    var botao = link ? '<table role="presentation" cellpadding="0" cellspacing="0" style="margin:24px 0 6px"><tr><td bgcolor="#ef5a3c" style="border-radius:12px"><a href="' + esc(link) + '" target="_blank" style="display:inline-block;padding:15px 28px;font-family:Arial,Helvetica,sans-serif;font-size:16px;font-weight:700;color:#ffffff;text-decoration:none;border-radius:12px">' + t.botao + '</a></td></tr></table>' +
      (o.tipo === 'pago' ? '' : '<p style="margin:6px 0 0;font-size:12.5px;color:#7a879a">Pagamento seguro pelo Asaas, por Pix, boleto ou cartão. Se o botão não abrir, copie este endereço: <a href="' + esc(link) + '" style="color:#13607f;word-break:break-all">' + esc(link) + '</a></p>') : '';
    var html = '<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + esc(t.assunto(o)) + '</title></head>' +
      '<body style="margin:0;padding:0;background:#eef2f7">' +
      '<div style="display:none;max-height:0;overflow:hidden">' + esc(t.assunto(o)) + '</div>' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" bgcolor="#eef2f7" style="background:#eef2f7"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="width:100%;max-width:600px;font-family:Arial,Helvetica,sans-serif">' +
      // timbre
      '<tr><td bgcolor="#0a2342" style="background:#0a2342;background-image:linear-gradient(135deg,#0a2342 0%,#124a6e 60%,#1b7a95 100%);border-radius:18px 18px 0 0;padding:22px 28px">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>' +
      '<td width="48" style="width:48px"><img src="' + LOGO + '" width="44" height="44" alt="Cuidar Junto" style="display:block;border-radius:11px;border:0"></td>' +
      '<td style="padding-left:12px;color:#ffffff"><div style="font-size:20px;font-weight:800;letter-spacing:-.3px">Cuidar Junto</div><div style="font-size:12.5px;color:#b9d3e6">A família toda no mesmo cuidado</div></td>' +
      '<td align="right" style="font-size:12px;color:#b9d3e6">' + dataBR(new Date()) + '</td>' +
      '</tr></table></td></tr>' +
      '<tr><td bgcolor="#ef5a3c" style="height:4px;line-height:4px;font-size:0;background:#ef5a3c">&nbsp;</td></tr>' +
      // corpo
      '<tr><td bgcolor="#ffffff" style="background:#ffffff;padding:30px 28px 26px">' +
      '<span style="display:inline-block;padding:5px 12px;border-radius:999px;background:' + t.faixa.bg + ';color:' + t.faixa.cor + ';font-size:12px;font-weight:700">' + t.faixa.txt + '</span>' +
      '<h1 style="margin:16px 0 10px;font-size:22px;line-height:1.3;color:#0a2342">Olá, ' + esc(primeiro) + '!</h1>' +
      '<p style="margin:0;font-size:15px;line-height:1.6;color:#33425a">' + t.texto(o) + '</p>' + extra + detalhes + botao +
      '<p style="margin:26px 0 0;font-size:15px;line-height:1.6;color:#33425a">Qualquer dúvida, é só responder este e-mail.</p>' +
      '<p style="margin:14px 0 0;font-size:15px;line-height:1.5;color:#33425a">Um abraço,<br><b style="color:#0a2342">' + esc(o.assinatura || 'Equipe Cuidar Junto') + '</b></p>' +
      '</td></tr>' +
      // rodapé
      '<tr><td bgcolor="#f6f8fb" style="background:#f6f8fb;border-top:1px solid #e4e9f2;border-radius:0 0 18px 18px;padding:18px 28px;font-size:12px;line-height:1.6;color:#7a879a">' +
      '<b style="color:#0a2342">Cuidar Junto</b> · <a href="' + SITE + '" style="color:#13607f;text-decoration:none">cuidarjuntoapp.com.br</a> · <a href="mailto:contato@cuidarjuntoapp.com.br" style="color:#13607f;text-decoration:none">contato@cuidarjuntoapp.com.br</a><br>' +
      'Você recebeu este e-mail porque tem uma assinatura do Cuidar Junto. Nunca pedimos senha por e-mail.' +
      '</td></tr></table></td></tr></table></body></html>';
    return { assunto: t.assunto(o), html: html };
  }

  window.EmailCobranca = { TIPOS: TIPOS, montar: montar };
})();
