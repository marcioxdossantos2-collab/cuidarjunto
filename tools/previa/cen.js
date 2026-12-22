// Só da prévia: dados inventados, guardados separados por quadro. Nada disto vai para o app.
(function(){
var q=new URLSearchParams(location.search||window.CJ_Q||(/^pv\?/.test(window.name)?window.name.slice(3):'')),v=q.get('v')||'cheio',P='pv5-'+v+'-'+(q.get('k')||'')+':',L=window.localStorage;
var real;try{L.setItem('pv-t','1');real=L}catch(e){var m={};real={getItem:function(k){return k in m?m[k]:null},setItem:function(k,x){m[k]=String(x)},removeItem:function(k){delete m[k]}}}
var S={getItem:function(k){return real.getItem(P+k)},setItem:function(k,x){real.setItem(P+k,x)},removeItem:function(k){real.removeItem(P+k)},clear:function(){}};
try{Object.defineProperty(window,'localStorage',{configurable:true,value:S})}catch(e){}
if(q.get('tema'))document.documentElement.setAttribute('data-theme',q.get('tema'));
// hora fixa: 9h40 (ou ?h=21:30)
var H=(q.get('h')||'09:40').split(':'),D=Date,n0=new D(),a=new D();a.setHours(+H[0],+H[1],0,0);var off=a-n0;
function F(){var r=arguments.length?new (Function.prototype.bind.apply(D,[null].concat([].slice.call(arguments))))():new D(D.now()+off);Object.setPrototypeOf(r,F.prototype);return r}
F.prototype=Object.create(D.prototype);F.prototype.constructor=F;F.now=function(){return D.now()+off};F.parse=D.parse;F.UTC=D.UTC;window.Date=F;
var ANA='11111111-1111-4111-8111-111111111111',PEDRO='22222222-2222-4222-8222-222222222222',ROSA='33333333-3333-4333-8333-333333333333';
var pes=/pessoal\//.test(location.pathname)||q.get('p')==='1',conta=v!=='demo'&&!pes;
window.CJ=(conta||v==='login')?{url:'https://exemplo.invalid',anon:'x'}:{};
if(!pes){
  if(v!=='demo'&&v!=='login'&&!S.getItem('fake-cfg'))S.setItem('fake-cfg',JSON.stringify({me:ANA}));
  if(v!=='login'){S.setItem('cj-ja-entrou','1')}
}
window.CJ_PV={v:v,S:S,ir:q.get('ir')||'',ANA:ANA,PEDRO:PEDRO,ROSA:ROSA};
(function(){var n=0;(function t(){if(n++<60&&!(document.body&&S.getItem('cuidar-junto-v4'))&&!pes&&v!=='login')return setTimeout(t,200);setTimeout(passo,900)})()})();
function passo(){
  var st=S.getItem('pv-passo')||'0';
  if(!pes&&v!=='demo'&&v!=='login'&&v!=='novo'){
    if(st==='0'){var x;try{x=JSON.parse(S.getItem('cuidar-junto-v4'))}catch(e){}
      if(x&&x.patients){x.patients=x.patients.slice(0,1);x.patients.forEach(function(p){p.demo=false;p.name='Maria Helena Costa';p.passos=Object.assign({},p.passos,{conv:true});
          if(v==='vazio'){p.meds=[];p.procs=[];p.checks={};p.vitals=[];p.events=[];p.diary=[];p.wounds=[];p.appts=[];p.reports=[];p.receitas=[];p.prnLog=[]}
        });x.onb=1;x.help={ok:1};S.setItem('cuidar-junto-v4',JSON.stringify(x));S.setItem('pv-passo','1');return location.reload()}}
    if(st==='1'){var d=JSON.parse(S.getItem('fakedb')||'{}');if(d.pacientes&&d.pacientes.length){d.membros=[];d.pacientes.forEach(function(p){d.membros.push({paciente_id:p.id,usuario_id:ROSA,papel:'cuidador'},{paciente_id:p.id,usuario_id:PEDRO,papel:'leitura'})});
        S.setItem('fakedb',JSON.stringify(d));S.setItem('pv-passo','2');if(v==='familiar')S.setItem('fake-cfg',JSON.stringify({me:PEDRO}));return location.reload()}else return setTimeout(passo,700)}
  }
  setTimeout(ir,1300);
}
function ir(){var i=window.CJ_PV.ir;if(!i)return;var ps=i.split('>');(function go(){var t=ps.shift();if(!t)return;
  var b=null;
  if(t==='feitos'){var n=0;(function f(){var x=[].find.call(document.querySelectorAll('.slot .chk'),function(e){return /Feito/.test(e.textContent)&&!e.classList.contains('done')});if(x&&n++<30){x.click();setTimeout(f,520)}else setTimeout(go,400)})();return}
  if(t[0]==='y'){document.documentElement.scrollTop=+t.slice(1);return setTimeout(go,200)}
  if(/^(Hoje|Cuidados|Pessoas|Mais)$/.test(t)&&document.querySelector('#tabs'))b=document.querySelector('#tabs [data-t='+t.toLowerCase()+']');else if(t[0]==='#')b=document.querySelector(t);else b=[].find.call(document.querySelectorAll('nav button,button,a'),function(e){return e.offsetParent!==null&&e.textContent.replace(/\s+/g,' ').trim().indexOf(t)===0});
  if(b)b.click();setTimeout(go,900)})()}
})();
