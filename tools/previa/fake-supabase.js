// Supabase de mentira, só para gravar os vídeos: guarda tudo no navegador, com pessoas inventadas
(function(){
var LS=localStorage;
var U={
  '11111111-1111-4111-8111-111111111111':{nome:'Ana',email:'ana@exemplo.com'},
  '22222222-2222-4222-8222-222222222222':{nome:'Pedro',email:'pedro@exemplo.com'},
  '33333333-3333-4333-8333-333333333333':{nome:'Rosa',email:'rosa@exemplo.com'},
  '44444444-4444-4444-8444-444444444444':{nome:'Maria Helena',email:'maria@exemplo.com'}
};
var ANA='11111111-1111-4111-8111-111111111111',PEDRO='22222222-2222-4222-8222-222222222222',ROSA='33333333-3333-4333-8333-333333333333';
function cfg(){try{return JSON.parse(LS.getItem('fake-cfg'))||{}}catch(e){return{}}}
function setCfg(c){LS.setItem('fake-cfg',JSON.stringify(c))}
function db(){var d;try{d=JSON.parse(LS.getItem('fakedb'))}catch(e){}d=d||{};d.pacientes=d.pacientes||[];d.membros=d.membros||[];d.convites=d.convites||[];return d}
function sv(d){LS.setItem('fakedb',JSON.stringify(d))}
function me(){return cfg().me||null}
function sess(){var m=me();if(!m)return null;var u=U[m]||{nome:'Ana',email:'ana@exemplo.com'};return{access_token:'x',token_type:'bearer',user:{id:m,email:u.email,user_metadata:{nome:u.nome}}}}
function ok(data){return Promise.resolve({data:data,error:null})}
function membrosDe(d,pid){var p=d.pacientes.find(function(x){return x.id===pid});var dono=p?p.dono_id:ANA;
  var ms=d.membros.filter(function(m){return m.paciente_id===pid});
  var out=[{usuario_id:dono,nome:U[dono].nome,email:U[dono].email,papel:'dono'}];
  ms.forEach(function(m){out.push({usuario_id:m.usuario_id,nome:(U[m.usuario_id]||{}).nome||m.nome,email:(U[m.usuario_id]||{}).email||'',papel:m.papel})});return out}
function vis(d,r){var m=me();return r.dono_id===m||d.membros.some(function(x){return x.paciente_id===r.id&&x.usuario_id===m})}
function Q(t){this.t=t;this.f=[];this.op=null;this.p=null;this.ret=false;this.one=0}
Q.prototype.select=function(){if(!this.op)this.op='select';this.ret=true;return this};
Q.prototype.eq=function(k,v){this.f.push(function(r){return r[k]===v});return this};
Q.prototype.in=function(k,a){this.f.push(function(r){return a.indexOf(r[k])>=0});return this};
Q.prototype.gte=Q.prototype.lt=Q.prototype.lte=Q.prototype.gt=Q.prototype.neq=Q.prototype.order=Q.prototype.limit=Q.prototype.is=function(){return this};
Q.prototype.maybeSingle=function(){this.one=1;return this};Q.prototype.single=function(){this.one=2;return this};
Q.prototype.insert=function(p){this.op='insert';this.p=p;return this};Q.prototype.update=function(p){this.op='update';this.p=p;return this};
Q.prototype.upsert=function(p){this.op='upsert';this.p=p;return this};Q.prototype.delete=function(){this.op='delete';return this};
Q.prototype.then=function(a,b){var self=this;return new Promise(function(r){setTimeout(function(){r(self.run())},60)}).then(a,b)};
Q.prototype.run=function(){var d=db(),t=this.t,f=this.f,rows;
  var tab=t==='pacientes'?'pacientes':t==='membros_paciente'?'membros':null;
  if(!tab){return{data:this.one?null:[],error:null}}
  var all=d[tab],pass=function(r){return f.every(function(fn){return fn(r)})};
  if(this.op==='select'){rows=all.filter(pass);if(tab==='pacientes')rows=rows.filter(function(r){return vis(d,r)});
    return{data:this.one?(rows[0]||null):JSON.parse(JSON.stringify(rows)),error:null}}
  if(this.op==='insert'){var a=[].concat(this.p);a.forEach(function(x){all.push(JSON.parse(JSON.stringify(x)))});sv(d);return{data:a,error:null}}
  if(this.op==='update'){rows=all.filter(pass);var p=this.p;rows.forEach(function(r){Object.assign(r,JSON.parse(JSON.stringify(p)))});sv(d);return{data:rows.map(function(r){return{versao:r.versao}}),error:null}}
  if(this.op==='delete'){d[tab]=all.filter(function(r){return !pass(r)});sv(d);return{data:[],error:null}}
  return{data:[],error:null}};
var RPC={
  minha_situacao:function(){var m=me();return[{plano:'familia',status:'ativa',efetivo:'familia',vence_em:'2027-12-21T12:00:00Z',convidado:m!==ANA}]},
  meus_pacientes_editaveis:function(){var d=db(),m=me();return d.pacientes.filter(function(r){return r.dono_id===m||d.membros.some(function(x){return x.paciente_id===r.id&&x.usuario_id===m&&x.papel!=='leitura'})}).map(function(r){return r.id})},
  membros_de:function(a){return membrosDe(db(),a.pid)},
  convites_pendentes:function(a){return db().convites.filter(function(c){return c.pid===a.pid})},
  criar_convite:function(a){var d=db(),c='cj'+Math.random().toString(36).slice(2,10);d.convites.push({pid:a.pid,codigo:c,papel:a.p_papel,nome:a.p_nome,expira_em:'2026-12-28T12:00:00Z'});sv(d);return c},
  cancelar_convite:function(a){var d=db();d.convites=d.convites.filter(function(c){return c.codigo!==a.p_codigo});sv(d);return true},
  mudar_papel:function(a){var d=db();d.membros.forEach(function(m){if(m.paciente_id===a.pid&&m.usuario_id===a.p_usuario)m.papel=a.p_papel});sv(d);return true},
  push_tem:function(){return !!cfg().push},push_chave:function(){return 'BEl62iUYgUivxIkv69yViEuiBIa-Ib9-SkvMeAtA3LFgDzkrxZJjSgSnfckjBJuBkr3qBUYIHBQFLXYp5Nksh8U'},
  push_salvar:function(){var c=cfg();c.push=true;setCfg(c);return true},push_remover:function(){var c=cfg();c.push=false;setCfg(c);return true},
  minhas_empresas:function(){return[]},loc_ver:function(){return null},ver_convite:function(){return[]},equipe_ver_convite:function(){return[]}
};
function client(){return{
  auth:{getSession:function(){return ok({session:sess()})},getUser:function(){var s=sess();return ok({user:s&&s.user})},
    onAuthStateChange:function(){return{data:{subscription:{unsubscribe:function(){}}}}},
    signUp:function(o){var c=cfg();c.me=ANA;setCfg(c);var s=sess();return ok({session:s,user:s.user})},
    signInWithPassword:function(o){var c=cfg();c.me=ANA;setCfg(c);var s=sess();return ok({session:s,user:s.user})},
    signOut:function(){var c=cfg();c.me=null;setCfg(c);return ok({})},resetPasswordForEmail:function(){return ok({})},updateUser:function(){return ok({})}},
  from:function(t){return new Q(t)},
  rpc:function(n,a){var f=RPC[n];return new Promise(function(r){setTimeout(function(){r({data:f?f(a||{}):[],error:null})},80)})},
  storage:{from:function(){return{list:function(){return ok([])},download:function(){return Promise.resolve({data:null,error:{message:'x'}})},upload:function(){return ok({})},remove:function(){return ok([])},getPublicUrl:function(){return{data:{publicUrl:''}}},createSignedUrl:function(){return ok({signedUrl:''})}}}},
  channel:function(){var ch={on:function(){return ch},subscribe:function(){return ch},unsubscribe:function(){}};return ch},removeChannel:function(){},
  functions:{invoke:function(){return ok({})}}
}}
window.supabase={createClient:client};
try{Object.defineProperty(Notification,'permission',{configurable:true,get:function(){return 'granted'}});Notification.requestPermission=function(){return Promise.resolve('granted')}}catch(e){}
// avisos no celular: registro de mentira, para a tela de lembretes funcionar na gravação
try{var sub=null,fakeSub={endpoint:'https://push.exemplo/1',toJSON:function(){return{endpoint:this.endpoint,keys:{p256dh:'x',auth:'y'}}},unsubscribe:function(){sub=null;return Promise.resolve(true)}};
  var reg={pushManager:{getSubscription:function(){return Promise.resolve(cfg().push?fakeSub:sub)},subscribe:function(){sub=fakeSub;return Promise.resolve(fakeSub)}},showNotification:function(){return Promise.resolve()}};
  Object.defineProperty(navigator,'serviceWorker',{configurable:true,value:{register:function(){return Promise.resolve(reg)},ready:Promise.resolve(reg),getRegistration:function(){return Promise.resolve(reg)},addEventListener:function(){},controller:null}});
}catch(e){}
})();
