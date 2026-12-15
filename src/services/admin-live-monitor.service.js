'use strict';

// Read-only, process-local presence snapshot. Never expose hands, decks, cards,
// auth tokens or socket IDs. A connected user can have several browser tabs.
const PHASES = Object.freeze({MAIN1:'Fase Principal 1',BATTLE:'Fase de Batalha',MAIN2:'Fase Principal 2',END:'Fase Final',DRAW:'Compra',STANDBY:'Preparação'});
const STATUS_ORDER = Object.freeze({dueling:0,janken:1,queue:2,online:3});

function liveSnapshot(io, {games=new Map(), queue=[], pendingMatches=new Map(), playerToDuel=new Map()}={}) {
  const now=Date.now();
  const connected=new Map();
  const sockets=io?.sockets?.sockets;
  if(sockets && typeof sockets.values==='function') for(const socket of sockets.values()) {
    if(socket.connected===false) continue;
    const id=Number(socket.data?.userId);
    if(!Number.isSafeInteger(id)||id<=0) continue;
    const existing=connected.get(id);
    if(existing){existing.connections++;continue;}
    connected.set(id,{id,username:String(socket.data?.username||`Jogador #${id}`).slice(0,80),connections:1,status:'online',duelId:null});
  }
  const queues=new Set();
  for(const entry of queue) if(Number.isSafeInteger(Number(entry.userId))) queues.add(Number(entry.userId));
  for(const id of queues) if(connected.has(id)) connected.get(id).status='queue';
  for(const pending of pendingMatches.values()) {
    if(pending.status !== 'choosing' && pending.status !== 'resolved') continue;
    for(const player of pending.players||[]) {
      const user=connected.get(Number(player.userId));
      if(user) user.status='janken';
    }
  }
  const duels=[];
  for(const game of games.values()) {
    if(game?.status!=='active' || !Array.isArray(game.playerOrder) || game.playerOrder.length!==2) continue;
    const id=Number(game.duelId);
    if(!Number.isSafeInteger(id)||id<=0) continue;
    const players=game.playerOrder.map(playerId=>{
      const user=game.players?.[playerId];
      const socket=io?.sockets?.sockets?.get(user?.socketId);
      const connectedToDuel=Boolean(socket && socket.connected!==false && Number(socket.data?.userId)===Number(playerId));
      const publicPlayer={id:Number(playerId),username:String(user?.username||`Jogador #${playerId}`).slice(0,80),lifePoints:Math.max(0,Number(user?.lifePoints)||0),connected:connectedToDuel};
      const online=connected.get(Number(playerId));
      if(online){online.status='dueling';online.duelId=id;}
      return publicPlayer;
    });
    duels.push({id,mode:game.tournamentMatchId?'tournament':game.ranked?'ranked':'casual',tournamentId:game.tournamentId?Number(game.tournamentId):null,
      turn:Math.max(1,Number(game.turn)||1),phase:PHASES[game.phase]||String(game.phase||'Em andamento').slice(0,40),
      activePlayerId: Number(game.activePlayerId)||null,startedAt:Number.isFinite(game.monitorStartedAt)?new Date(game.monitorStartedAt).toISOString():null,
      players});
  }
  duels.sort((a,b)=>b.id-a.id);
  // Reconnects or duplicate tabs must not manufacture phantom duels.
  for(const online of connected.values()) {
    if(online.status!=='dueling' && playerToDuel.has(online.id)){
      const id=Number(playerToDuel.get(online.id));
      if(duels.some(duel=>duel.id===id)) {online.status='dueling';online.duelId=id;}
    }
  }
  const allPlayers=[...connected.values()].sort((a,b)=>(STATUS_ORDER[a.status]??4)-(STATUS_ORDER[b.status]??4)||a.username.localeCompare(b.username,'pt-BR'));
  return {
    generatedAt:new Date(now).toISOString(),refreshIntervalSeconds:5,
    totals:{online:connected.size,connections:[...connected.values()].reduce((sum,u)=>sum+u.connections,0),activeDuels:duels.length,
      inDuel:allPlayers.filter(player=>player.status==='dueling').length,queue:allPlayers.filter(player=>player.status==='queue').length,
      janken:allPlayers.filter(player=>player.status==='janken').length},
    players:allPlayers.slice(0,250),duels:duels.slice(0,100),
    limits:{players:250,duels:100},truncated:{players:allPlayers.length>250,duels:duels.length>100}
  };
}
module.exports={liveSnapshot};
