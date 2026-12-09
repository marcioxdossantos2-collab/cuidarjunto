# Cuidar Junto

App para famílias acompanharem remédios, procedimentos e intercorrências de quem precisa de cuidado.

- `site/`: site de vendas (cuidarjuntoapp.com.br), com checkout ligado ao Asaas.
- `app/`: o aplicativo (app.cuidarjuntoapp.com.br), instalável pelo navegador (PWA).

A VPS puxa este repositório a cada minuto e publica as mudanças sozinha.
O arquivo `config.js` (endereço e chave pública do Supabase) é gerado no servidor e não fica no repositório.
Nenhuma senha ou chave privada deve ser colocada aqui.
