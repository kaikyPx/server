import {useEffect,useRef} from 'react';
import {useLocation} from 'react-router';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {Mail} from 'lucide-react';
import {apiClient} from '@/lib/api';
import {getSocket} from '@/lib/socket';
import {toast} from '@/lib/toast';
import './reward-mail.css';
export function useRewardMailNotice(userId:number|undefined,enabled:boolean,onOpen:()=>void){
 const qc=useQueryClient();const {pathname}=useLocation();
 const q=useQuery({queryKey:['reward-mail','pending',userId],queryFn:()=>apiClient.get<{pending:number;latest:number}>('/api/reward-mail/pending',{cache:'no-store',silentError:true}),enabled:!!userId&&enabled,refetchInterval:30000,refetchOnWindowFocus:true,staleTime:0,retry:false});
 const shown=useRef({userId:0,latest:0});
 const openRef=useRef(onOpen);openRef.current=onOpen;
 useEffect(()=>{if(!userId)return;const socket=getSocket();const refresh=()=>{void qc.invalidateQueries({queryKey:['reward-mail']});};socket.on('reward-mail:new',refresh);socket.on('connect',refresh);return()=>{socket.off('reward-mail:new',refresh);socket.off('connect',refresh);};},[userId,qc]);
 useEffect(()=>{if(!enabled||!userId||!q.data)return;if(shown.current.userId!==userId)shown.current={userId,latest:0};if(q.data.pending>0&&q.data.latest>shown.current.latest&&!pathname.startsWith('/duelo')){shown.current.latest=q.data.latest;toast({title:'Você recebeu correio!',description:'Confira sua Caixa de Recompensas.',variant:'reward',action:{label:'Abrir',onClick:()=>openRef.current()}});}},[enabled,userId,q.data,pathname]);
 return q.data?.pending??0;
}
export function RewardMailButton({count,onOpen}:{count:number;onOpen:()=>void}){return <button type="button" className="md-mail-nav-button" onClick={onOpen} title="Caixa de Recompensas" aria-label={`Caixa de Recompensas${count?`, ${count} pendente(s)`:''}`}><Mail size={19}/><span>Recompensas</span>{count>0&&<b className="md-mail-badge">{count>99?'99+':count}</b>}</button>;}
