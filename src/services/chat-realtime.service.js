'use strict';
// Entrega em tempo real do chat. A gravação continua nas rotas HTTP (validação, limite de
// frequência e ACL); depois do INSERT, a mensagem pronta é empurrada só para quem pode lê-la.
// Tudo usa rooms (`io.to`), que funcionam igual com um adapter de várias instâncias.
const {safeAvatar}=require('./chat-presence.service');

const GLOBAL_ROOM='chat:global';
const PRESENCE_THROTTLE_MS=5000;
const EVENTS=Object.freeze({
  global:'chat:global:new',
  clan:'chat:clan:new',
  private:'chat:private:new',
  announcement:'chat:announcement:new',
  clanInvited:'chat:clan:invited',
  presence:'chat:presence:changed',
  historyChanged:'chat:history:changed'
});

const positiveId=value=>{const n=Number(value);return Number.isSafeInteger(n)&&n>0?n:0;};
const userRoom=userId=>`user:${positiveId(userId)}`;

function publicMessage(row){
  return {id:Number(row.id),userId:Number(row.user_id),username:String(row.username||''),
    avatarUrl:safeAvatar(row.avatar_url),message:row.message,createdAt:row.created_at,
    nicknameColor:row.nickname_color||null,...(row.title?{title:row.title}:{})};
}

// Toda conexão autenticada entra na própria room e na do chat geral.
function joinChatRooms(socket){
  const id=positiveId(socket?.data?.userId);
  if(!id)return false;
  socket.join(userRoom(id));
  socket.join(GLOBAL_ROOM);
  return true;
}

function emitTo(io,rooms,event,payload){
  if(!io||typeof io.to!=='function'||!rooms.length)return false;
  io.to(rooms).emit(event,payload);
  return true;
}

// O INSERT já foi confirmado: uma falha ao montar ou entregar o evento não pode virar erro
// da requisição. Fica no log, a rota responde sem a mensagem (o cliente então refaz o GET) e
// quem perdeu o evento recupera a mensagem no refetch que o cliente faz ao reconectar.
async function safely(label,fn){
  try{return await fn();}
  catch(error){console.error(`[CHAT] Falha ao publicar ${label} em tempo real:`,error.message);return null;}
}

const fetchGlobalMessage=(db,id)=>db.execute(`SELECT m.id,m.user_id,m.message,m.created_at,u.username,u.avatar_url,eq.nickname_color
  FROM game_global_chat_messages m JOIN users u ON u.id=m.user_id LEFT JOIN game_cosmetic_equipment eq ON eq.user_id=m.user_id
  WHERE m.id=?`,[id]);
const fetchPrivateMessage=(db,id)=>db.execute(`SELECT m.id,m.sender_id AS user_id,m.message,m.created_at,u.username,u.avatar_url,eq.nickname_color
  FROM game_private_chat_messages m JOIN users u ON u.id=m.sender_id LEFT JOIN game_cosmetic_equipment eq ON eq.user_id=m.sender_id
  WHERE m.id=?`,[id]);
const fetchClanMessage=(db,id)=>db.execute(`SELECT m.id,m.user_id,m.message,m.created_at,u.username,u.avatar_url,eq.nickname_color
  FROM clan_chat_messages m JOIN users u ON u.id=m.user_id LEFT JOIN game_cosmetic_equipment eq ON eq.user_id=m.user_id
  WHERE m.id=?`,[id]);
const fetchAnnouncement=(db,id)=>db.execute(`SELECT a.id,a.author_id AS user_id,a.title,a.message,a.created_at,u.username,u.avatar_url
  FROM game_chat_announcements a JOIN users u ON u.id=a.author_id WHERE a.id=?`,[id]);

async function loadMessage(fetcher,db,id){
  const [rows]=await fetcher(db,id);
  if(!rows.length)throw new Error(`mensagem ${id} não encontrada após o INSERT`);
  return publicMessage(rows[0]);
}

function publishGlobal(io,db,messageId){
  return safely('mensagem do chat geral',async()=>{
    const message=await loadMessage(fetchGlobalMessage,db,messageId);
    emitTo(io,[GLOBAL_ROOM],EVENTS.global,{message});
    return message;
  });
}

function publishAnnouncement(io,db,announcementId){
  return safely('anúncio',async()=>{
    const message=await loadMessage(fetchAnnouncement,db,announcementId);
    emitTo(io,[GLOBAL_ROOM],EVENTS.announcement,{message});
    return message;
  });
}

// Remetente também recebe: mantém as outras abas dele sincronizadas.
function publishPrivate(io,db,{messageId,senderId,recipientId}){
  return safely('mensagem privada',async()=>{
    const message=await loadMessage(fetchPrivateMessage,db,messageId);
    const sender=positiveId(senderId),recipient=positiveId(recipientId);
    emitTo(io,[userRoom(recipient)],EVENTS.private,{conversationUserId:sender,message});
    emitTo(io,[userRoom(sender)],EVENTS.private,{conversationUserId:recipient,message});
    return message;
  });
}

// Os destinatários saem de clan_members no momento do envio, e não de uma room do clã:
// quem saiu ou foi expulso para de receber na hora, sem depender de sincronizar rooms.
function publishClan(io,db,{messageId,clanId}){
  return safely('mensagem do clã',async()=>{
    const message=await loadMessage(fetchClanMessage,db,messageId);
    const [members]=await db.execute('SELECT user_id FROM clan_members WHERE clan_id=?',[clanId]);
    const rooms=members.map(m=>positiveId(m.user_id)).filter(Boolean).map(userRoom);
    emitTo(io,rooms,EVENTS.clan,{clanId:Number(clanId),message});
    return message;
  });
}

function notifyHistoryChanged(io){
  return emitTo(io,[GLOBAL_ROOM],EVENTS.historyChanged,{});
}

function notifyClanInvite(io,recipientId){
  return safely('convite de clã',async()=>emitTo(io,[userRoom(recipientId)],EVENTS.clanInvited,{}));
}

// Presença: em vez de cada cliente consultar /online a cada 10s, o servidor avisa que a
// lista mudou, no máximo uma vez a cada PRESENCE_THROTTLE_MS (entradas e saídas em rajada
// viram um aviso só). O cliente então busca a lista uma vez.
function createPresenceNotifier(io,{throttleMs=PRESENCE_THROTTLE_MS,setTimer=setTimeout}={}){
  let timer=null;
  return function presenceChanged(){
    if(timer)return false;
    timer=setTimer(()=>{
      timer=null;
      void safely('presença',async()=>emitTo(io,[GLOBAL_ROOM],EVENTS.presence,{at:new Date().toISOString()}));
    },throttleMs);
    timer?.unref?.();
    return true;
  };
}

function registerChatSocketHandlers(io){
  const presenceChanged=createPresenceNotifier(io);
  io.on('connection',socket=>{
    if(!joinChatRooms(socket))return;
    presenceChanged();
    socket.on('disconnect',()=>presenceChanged());
  });
}

module.exports={GLOBAL_ROOM,EVENTS,PRESENCE_THROTTLE_MS,userRoom,publicMessage,joinChatRooms,
  publishGlobal,publishAnnouncement,publishPrivate,publishClan,notifyClanInvite,notifyHistoryChanged,
  createPresenceNotifier,registerChatSocketHandlers};
