'use strict';
const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {createRequire}=require('node:module');
const root=path.resolve(__dirname,'..');
function load(rel,overrides={}){const file=path.join(root,rel),m={exports:{}},req=createRequire(file);vm.runInThisContext(`(function(require,module,exports){${fs.readFileSync(file,'utf8')}\n})`,{filename:file})(id=>Object.hasOwn(overrides,id)?overrides[id]:req(id),m,m.exports);return m.exports;}
const economy=load('src/services/economy-security-016132.service.js',{'../config/database':{pool:{}}});
const fees=load('src/services/tournament-entry-fee.service.js',{'./economy-security-016132.service':economy});
const paid=(currency='coins',amount=250)=>({currency,amount});
const free={currency:null,amount:0};
function fixture({fee=paid(),wallet=[1000,500,300],registered=false,full=false,invalidDeck=false,failInsert=false,failAudit=false,signup=true,requiredPatent=null,rating=1400,status='scheduled'}={}){
 let state={wallet:[...wallet],participants:registered?[{user_id:9,paid_fee_currency:fee.currency,paid_fee_amount:fee.amount,fee_refunded_at:null,deck_id:5}]:[],logs:[],audits:[],status},snapshot;const trace=[];let commits=0,rollbacks=0;
 const c={beginTransaction:async()=>{snapshot=structuredClone(state)},commit:async()=>{commits++},rollback:async()=>{rollbacks++;state=snapshot},release(){},execute:async(sql,args=[])=>{
 trace.push(sql);
 if(sql.startsWith('SELECT id,status,min_players,max_players,checkin_required FROM tournaments'))return [[{id:7,status:state.status,min_players:4,max_players:8,checkin_required:0}]];
 if(sql.startsWith('SELECT user_id,deck_id,checked_in_at FROM tournament_participants'))return [state.participants];
 if(sql.includes('AS signup_open'))return [[{id:7,status:state.status,signup_open:signup?1:0,max_players:8,required_patent:requiredPatent,entry_fee_currency:fee.currency,entry_fee_amount:fee.amount}]];
 if(sql==='SELECT rating FROM users WHERE id=? FOR UPDATE')return [[{rating}]];
 if(sql.includes('FROM decks d'))return [[{id:5,name:'Deck',main_count:invalidDeck?39:40,extra_count:0,side_count:0,disabled_count:0}]];
 if(sql.includes('FROM deck_cards dc'))return [[]];
 if(sql.includes('SELECT user_id FROM tournament_participants'))return [state.participants.map(p=>({user_id:p.user_id}))];
 if(sql.includes('COUNT(*) AS amount'))return [[{amount:full?8:state.participants.length}]];
 if(sql.includes('SELECT coins,diamonds,tournament_chips FROM users'))return [[{coins:state.wallet[0],diamonds:state.wallet[1],tournament_chips:state.wallet[2]}]];
 if(sql.startsWith('UPDATE users SET coins=')){state.wallet=args.slice(0,3);return [{affectedRows:1}]}
 if(sql.startsWith('INSERT INTO user_economy_log')){state.logs.push(args);return [{insertId:state.logs.length}]}
 if(sql.includes('INSERT INTO economy_audit_entries')){if(failAudit)throw Error('audit failed');state.audits.push(args);return [{affectedRows:1}]}
 if(sql.startsWith('INSERT INTO tournament_participants')){if(failInsert)throw Error('insert failed');state.participants.push({user_id:args[1],deck_id:args[2],paid_fee_currency:args[3],paid_fee_amount:args[4],fee_refunded_at:null});return [{affectedRows:1}]}
 if(sql.startsWith('SELECT user_id,paid_fee_currency'))return [state.participants.filter(p=>p.paid_fee_amount>0&&!p.fee_refunded_at&&(args.length===1||p.user_id===args[1]))];
 if(sql.startsWith('UPDATE tournament_participants SET fee_refunded_at')){const p=state.participants.find(p=>p.user_id===args[1]&&!p.fee_refunded_at);if(!p)return [{affectedRows:0}];p.fee_refunded_at='now';return [{affectedRows:1}]}
 if(sql.startsWith('DELETE FROM tournament_participants')){const n=state.participants.length;state.participants=state.participants.filter(p=>p.user_id!==args[1]);return [{affectedRows:n-state.participants.length}]}
 if(sql.startsWith('SELECT id,status FROM tournaments'))return [[{id:7,status:state.status}]];
 if(sql.startsWith('SELECT status FROM tournaments'))return [[{status:state.status}]];
 if(sql.includes('COUNT(*) AS total FROM tournament_prize_receipts')||sql.includes('COUNT(*) AS total FROM tournament_matches'))return [[{total:0}]];
 if(sql.startsWith("UPDATE tournaments SET status='cancelled'")){state.status='cancelled';return [{affectedRows:1}]}
 if(sql.startsWith('UPDATE tournament_matches')||sql.includes('INSERT INTO tournament_admin_actions'))return [{affectedRows:1}];
 throw Error(sql);
 }};
 const pool={getConnection:async()=>c,execute:async sql=>{if(sql.startsWith("SELECT id FROM tournaments WHERE status='scheduled'"))return [state.status==='scheduled'?[{id:7}]:[]];if(sql.includes("WHERE t.status='live'"))return [[]];throw Error(sql);}};
 const svc=load('src/services/tournament.service.js',{'../config/database':{pool},'./tournament-banlist.service':{ensureTournamentBanlist:async()=>{},loadTournamentBanlist:async()=>null},'./tournament-entry-fee.service':fees});
 const hub=load('src/services/tournament-hub-016153.service.js',{'../config/database':{pool},'./tournament.service':svc,'./competitive-seasons-016141.service':{},'./tournament-entry-fee.service':fees});
 return {state:()=>state,trace,commits:()=>commits,rollbacks:()=>rollbacks,register:quote=>svc.registerForTournament(9,7,5,quote),withdraw:()=>svc.unregisterFromTournament(9,7),cancel:()=>hub.cancelTournament(7,'Cancelamento justificado',1),remove:()=>hub.removeParticipant(7,9,'Remoção',1),refund:()=>fees.refundEntryFees(c,7),schedule:()=>svc.runTournamentScheduler(null,async()=>{throw Error("unexpected match")})};
}
test('taxa ausente ou gratuita é zero, rejeita valores ambíguos e não inteiros',()=>{
 for(const x of [undefined,null,{currency:null,amount:0},{currency:''}])assert.deepEqual(fees.normalizeEntryFee(x),free);
 for(const x of [false,1,[],{currency:'coins',amount:0},{currency:'coins',amount:-1},{currency:'chips',amount:0.5},{currency:'diamonds',amount:'100'},{currency:'coins',amount:1e10},{currency:'other',amount:1},{currency:null,amount:1},{currency:'__proto__',amount:1},{currency:['coins'],amount:1}])assert.throws(()=>fees.normalizeEntryFee(x),{status:400});
});
for(const [i,currency] of ['coins','diamonds','chips'].entries())test(`cobrança única e reembolso integral de ${currency}`,async()=>{
 const f=fixture({fee:paid(currency,100)});await f.register(paid(currency,100));const expected=[1000,500,300];expected[i]-=100;assert.deepEqual(f.state().wallet,expected);assert.equal(f.state().logs.length,1);assert.equal(f.state().audits.length,1);assert.equal(f.state().participants[0].paid_fee_currency,currency);assert.equal(f.state().participants[0].paid_fee_amount,100);
 await assert.rejects(f.register(paid(currency,100)),/já está inscrito/);assert.deepEqual(f.state().wallet,expected);
 await f.withdraw();assert.deepEqual(f.state().wallet,[1000,500,300]);assert.equal(f.state().logs.length,2);assert.equal(f.state().audits.length,2);assert.equal(f.state().participants.length,0);await assert.rejects(f.withdraw(),/não está inscrito/);assert.deepEqual(f.state().wallet,[1000,500,300]);
});
test('torneio gratuito não movimenta a carteira nem gera auditoria de cobrança',async()=>{const f=fixture({fee:free});await f.register();assert.deepEqual(f.state().wallet,[1000,500,300]);assert.equal(f.state().logs.length,0);await f.withdraw();assert.equal(f.state().audits.length,0);});
test('preço desatualizado, ausente ou trocado é recusado antes da cobrança',async()=>{for(const quote of [undefined,free,paid('coins',249),paid('diamonds',250)]){const f=fixture();await assert.rejects(f.register(quote),/taxa de inscrição mudou/);assert.equal(f.state().logs.length,0);assert.equal(f.state().participants.length,0);}});
test('saldo insuficiente, deck inválido, patente errada, vagas lotadas e prazo encerrado não debitam',async()=>{for(const options of [{wallet:[249,500,300]},{invalidDeck:true},{requiredPatent:'gold',rating:1550},{full:true},{signup:false}]){const f=fixture(options);await assert.rejects(f.register(paid()));assert.equal(f.state().logs.length,0);assert.equal(f.state().participants.length,0);assert.equal(f.commits(),0);}});
test('falha após débito ou auditoria reverte todos os recursos e inscrição',async()=>{for(const opts of [{failInsert:true},{failAudit:true}]){const f=fixture(opts);await assert.rejects(f.register(paid()));assert.deepEqual(f.state().wallet,[1000,500,300]);assert.equal(f.state().logs.length,0);assert.equal(f.state().audits.length,0);assert.equal(f.state().participants.length,0);assert.equal(f.rollbacks(),1);}});
test('cancelamento do evento reembolsa uma vez e guarda recibo; remoção administrativa também reembolsa',async()=>{const f=fixture();await f.register(paid());await f.cancel();assert.deepEqual(f.state().wallet,[1000,500,300]);assert.equal(f.state().participants[0].fee_refunded_at,'now');await assert.rejects(f.cancel(),/Apenas torneios/);assert.equal(await f.refund(),0);assert.equal(f.state().logs.length,2);const g=fixture();await g.register(paid());await g.remove();assert.deepEqual(g.state().wallet,[1000,500,300]);assert.equal(g.state().participants.length,0);});
test('ausência ou derrota em torneio iniciado não permite desistência com reembolso',async()=>{const f=fixture({status:'live',registered:true});await assert.rejects(f.withdraw(),/já começou/);assert.equal(f.state().logs.length,0);});
test('alteração de taxa com inscrições é bloqueada; ausência preserva taxa existente',async()=>{
 for(const [body,count,expected] of [[{},1,paid()],[{entryFee:null},0,free],[{entryFee:paid('chips',30)},0,paid('chips',30)],[{entryFee:paid('chips',30)},1,null]]){
 let update;const cn={beginTransaction:async()=>{},rollback:async()=>{},commit:async()=>{},release(){},execute:async(sql,args)=>{if(sql.startsWith('SELECT * FROM tournaments'))return [[{status:'scheduled',starts_at:new Date(Date.now()+3600000),category:'weekly',entry_fee_currency:'coins',entry_fee_amount:250}]];if(sql.includes('COUNT(*) AS total'))return [[{total:count}]];if(sql.startsWith('UPDATE tournaments SET title'))update=args;return [{affectedRows:1}]}};
 const hub=load('src/services/tournament-hub-016153.service.js',{'../config/database':{pool:{getConnection:async()=>cn}},'./tournament.service':{broadcastTournamentUpdate(){}},'./competitive-seasons-016141.service':{},'./tournament-entry-fee.service':fees});
 const run=()=>hub.updateTournament(7,{title:'Copa Teste',category:'weekly',maxPlayers:8,startsAt:new Date(Date.now()+3600000),...body},1);
 if(!expected){await assert.rejects(run(),/taxa de inscrição não pode/);assert.equal(update,undefined);}else{await run();assert.deepEqual(update.slice(-4,-2),[expected.currency,expected.amount]);}
 }
});
test('cancelamento automático por falta de inscritos ou check-in reembolsa na transação',()=>{const s=fs.readFileSync(path.join(root,'src/services/tournament.service.js'),'utf8');assert.match(s,/if \(eligible.length < Number\(tournament.min_players\)\) \{\s*await refundEntryFees\(connection, Number\(row.id\)\);\s*await connection.execute/);});

test('scheduler cancela torneio com vagas insuficientes, reembolsa e não duplica no próximo ciclo',async()=>{const f=fixture();await f.register(paid());await f.schedule();assert.equal(f.state().status,'cancelled');assert.deepEqual(f.state().wallet,[1000,500,300]);assert.equal(f.state().participants[0].fee_refunded_at,'now');await f.schedule();assert.equal(f.state().logs.length,2);});
test('criação persiste preço e moeda; torneio sem configuração continua gratuito',async()=>{
 let inserted;const cn={beginTransaction:async()=>{},commit:async()=>{},rollback:async()=>{},release(){},execute:async(sql,args)=>{if(sql.includes('SELECT id FROM users'))return [[{id:1}]];if(sql.includes('COUNT(*) AS amount'))return [[{amount:0}]];if(sql.includes('SELECT id FROM cards'))return [[{id:10},{id:11},{id:12}]];if(sql.includes('INSERT INTO tournaments')){inserted=args;return [{insertId:7}]};if(sql.includes('SELECT id,name,is_in_game'))return [[10,11,12].map(id=>({id,name:String(id),is_in_game:1}))];return [{affectedRows:1}]}};
 const svc=load('src/services/tournament.service.js',{'../config/database':{pool:{getConnection:async()=>cn}},'./tournament-banlist.service':{ensureTournamentBanlist:async()=>{}}});const base={title:'Copa de teste',startsAt:new Date(Date.now()+3600000).toISOString(),maxPlayers:8,firstPlaceCardId:10,secondPlaceCardId:11,thirdPlaceCardId:12};
 await svc.createTournament(1,base);assert.deepEqual(inserted.slice(-3,-1),[null,0]);for(const currency of ['coins','diamonds','chips']){await svc.createTournament(1,{...base,entryFee:paid(currency,20)});assert.deepEqual(inserted.slice(-3,-1),[currency,20]);}
});
