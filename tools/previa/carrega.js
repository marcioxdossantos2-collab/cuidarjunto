// Conferência do visual com dados inventados: monta as telas do app e do site em quadros, sem conta e sem banco.
// Uso, no console de uma página qualquer: const B='https://cdn.jsdelivr.net/gh/DONO/REPO@COMMIT/'; eval(await (await fetch(B+'tools/previa/carrega.js')).text()); grade([['app','v=cheio',390,844]])
window.PV={B:B,c:{}};
PV.t=u=>PV.c[u]??=fetch(PV.B+u).then(r=>r.text());
PV.html=async function(tipo){
  const loc=(t,d)=>t.replace(/(["'(=])\/(img|fonts|video)\//g,(m,a,b)=>a+PV.B+d+'/'+b+'/');
  const [cen,fake]=await Promise.all([PV.t('tools/previa/cen.js'),PV.t('tools/previa/fake-supabase.js')]),S=t=>'<script>'+t.replace(/<\/script/g,'<\\/script')+'<\/script>';
  const SB='<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"><\/script>',CF='<script src="/config.js"><\/script>',IN='<script src="/instalar.js"><\/script>';
  const put=(s,a,b)=>{const i=s.indexOf(a);return i<0?s:s.slice(0,i)+b+s.slice(i+a.length)};
  if(tipo==='site'){let s=loc(await PV.t('site/index.html'),'site');return put(put(s,CF,''),SB,'')}
  if(tipo==='app'){let s=loc(await PV.t('app/index.html'),'app');const c=loc(await PV.t('app/conta.js'),'app');
    s=put(s,'<meta charset="utf-8">','<meta charset="utf-8">'+S(cen));s=put(put(s,CF,''),SB,S(fake));s=put(s,'<script src="/conta.js?v=14"><\/script>',S(c));return put(s,IN,'').replace(/<script>if\('serviceWorker'.*?<\/script>/,'')}
  let p=loc(await PV.t('app/pessoal/index.html'),'app');p=put(p,'<meta charset="utf-8">','<meta charset="utf-8">'+S(cen));p=put(put(put(p,CF,''),SB,''),IN,'');
  p=p.replace(/if\('serviceWorker' in navigator\)addEventListener\('load'.*?\n/,'\n');
  return put(p,'async function iniciar(){',"async function iniciar(){if(CJ_PV.v==='login'){$('nav.tabs').hidden=true;return telaAcesso('login','criar')}LIBERADO=true;S.nome='Helena';S.cfg.onb=true;if(!S.meds.length&&CJ_PV.v!=='vazio')exemplo();render();return}async function iniciar0(){")};
window.grade=async function(l,z){
  const tw=l.reduce((a,x)=>a+x[2]+12,24);z=z||Math.min(1,innerWidth/tw);
  document.documentElement.setAttribute('translate','no');document.documentElement.innerHTML='<head><meta name="google" content="notranslate"></head><body style="margin:0;background:#789;display:flex;flex-wrap:wrap;gap:12px;padding:12px"></body>';
  for(const [tipo,q,w,h] of l){const html=(await PV.html(tipo)).replace('<html ','<html translate="no" class="notranslate" ').replace('</head>','<meta name="google" content="notranslate"><style>::-webkit-scrollbar{width:0;height:0}</style></head>'),d=document.createElement('div');d.style.cssText=`width:${w*z}px;height:${h*z}px;overflow:hidden;background:#fff`;
    const f=document.createElement('iframe');f.name='pv?'+(tipo==='pessoal'?'p=1&':'')+q;f.width=w;f.height=h;f.style.cssText=`border:0;display:block;transform-origin:0 0;transform:scale(${z})`;
    const poe=()=>{const D=f.contentDocument;if(D.__pv)return;D.open();D.__pv=1;D.write(html);D.close();D.__pv=1};
    f.onload=()=>{try{if(!f.contentDocument.querySelector('meta[charset]')||!f.contentDocument.__pv)poe()}catch(e){console.log(e)}};
    f.src='/';d.appendChild(f);document.body.appendChild(d)}
  return z};
