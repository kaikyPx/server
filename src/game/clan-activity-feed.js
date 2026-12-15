'use strict';
// MetaDuel 0.16.150: atividades relevantes, excluindo ruído de duelos ranqueados.
// As consultas do painel já são restritas ao clã do usuário autenticado.
const safeNumber=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>=0?n:0;};
const displayName=(name)=>{
 const str=typeof name==='string'?name.trim():'';
 return str || 'Duelista';
};
function buildClanActivityFeed({activities=[],joins=[],deposits=[],limit=40}={}){
 const feed=[];
 for(const a of activities){
  // A contabilidade ranqueada permanece no cofre, mas não polui o mural.
  const eventType=String(a.event_type||'');
  if(eventType.startsWith('ranked_'))continue;
  feed.push({id:`activity:${a.id}`,type:eventType,description:String(a.description||''),
   createdAt:a.created_at,userId:a.actor_user_id?Number(a.actor_user_id):null,username:a.username||null});
 }
 for(const m of joins){
  const userId=safeNumber(m.user_id);
  if(!userId)continue;
  const username=displayName(m.username);
  feed.push({id:`joined:${userId}`,type:'member_joined',description:`${username} entrou no clã.`,
   createdAt:m.joined_at,userId,username});
 }
 const types={
  member_donation:{diamonds:'diamond_donation',coins:'coin_donation'},
  tournament_contribution:{tournament_chips:'tournament_contribution'},
  distribution:{coins:'vault_distribution',diamonds:'vault_distribution',tournament_chips:'vault_distribution'}
 };
 for(const row of deposits){
  const amount=safeNumber(row.amount);
  const type=types[row.transaction_type]?.[row.currency];
  if(!amount||!type)continue;
  const username=displayName(row.username);
  const userId=row.actor_user_id?Number(row.actor_user_id):null;
  const value=amount.toLocaleString('pt-BR');
  const resource= row.currency==='coins'?'Ouro':row.currency==='diamonds'?'Diamantes':'fichas de torneio';
  const targetUserId=safeNumber(row.target_user_id)||null;
  const targetUsername=typeof row.target_username==='string' && row.target_username.trim()
   ?row.target_username.trim():'um integrante';
  const description=type==='diamond_donation'?`${username} depositou ${value} Diamantes no cofre do clã.`:
   type==='coin_donation'?`${username} doou ${value} Ouro ao cofre do clã.`:
   type==='vault_distribution'?`${username} distribuiu ${value} ${resource} do cofre para ${targetUsername}.`:
   `${username} contribuiu com ${value} fichas de torneio para o cofre.`;
  feed.push({id:`vault:${row.id}`,type,description,createdAt:row.created_at,userId,username,
   targetUserId,targetUsername: type==='vault_distribution'?targetUsername:null,
   currency:row.currency,amount});
 }
 const stamp=x=>{const n=new Date(x.createdAt).getTime();return Number.isFinite(n)?n:0;};
 return feed.sort((a,b)=>stamp(b)-stamp(a)||String(b.id).localeCompare(String(a.id))).slice(0,Math.max(0,Math.min(100,Number(limit)||40)));
}
module.exports={buildClanActivityFeed};
