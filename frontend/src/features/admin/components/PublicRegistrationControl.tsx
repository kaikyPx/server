import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {LockKeyhole,LockKeyholeOpen} from 'lucide-react';
import {apiClient} from '@/lib/api';
import {confirmDialog} from '@/components/shared/dialogs/gameDialog.store';
import {useState} from 'react';
const key=['admin','public-registration'] as const;
const url='/api/admin/registration-status';
type Status={enabled:boolean};
export function PublicRegistrationControl(){
 const qc=useQueryClient();
 const [confirming,setConfirming]=useState(false);
 const q=useQuery({queryKey:key,queryFn:()=>apiClient.get<Status>(url,{cache:'no-store',silentError:true}),retry:false,refetchOnWindowFocus:true});
 const mutation=useMutation({mutationFn:(enabled:boolean)=>apiClient.put<Status>(url,{enabled}),onSuccess:async data=>{qc.setQueryData(key,data);await qc.invalidateQueries({queryKey:key});},onError:()=>{void qc.invalidateQueries({queryKey:key});}});
 const enabled=q.data?.enabled;
 const busy=confirming||mutation.isPending||q.isFetching;
 async function toggle(){if(busy||q.isError||enabled===undefined)return;setConfirming(true);try{if(await confirmDialog(enabled?'Bloquear novos cadastros públicos? Jogadores existentes e cadastro pelo Pegasus continuam disponíveis.':'Reabrir os cadastros públicos do MetaDuel?'))mutation.mutate(!enabled);}finally{setConfirming(false);}}
 return <fieldset><legend>{enabled===false?<LockKeyhole size={18}/>:<LockKeyholeOpen size={18}/>} Controle de cadastros públicos</legend>
 <p>Controle exclusivo do administrador principal. O bloqueio não desconecta jogadores nem impede a criação de contas pelo Pegasus.</p>
 <div className="md-launch-status" role="status"><b className={q.isError||enabled===undefined?'':enabled?'md-launch-clear':'md-launch-blocked'}>{q.isError?'Não foi possível consultar o estado':enabled===undefined?'Consultando cadastros…':enabled?'Cadastros públicos abertos':'Cadastros públicos bloqueados'}</b><p>A configuração permanece salva após reiniciar o servidor e após o reset do Beta. Reabra manualmente no lançamento.</p></div>
 <button type="button" className="primary" disabled={busy||q.isError||enabled===undefined} onClick={()=>void toggle()}>{mutation.isPending?'Salvando…':enabled===false?'Liberar novos cadastros':'Bloquear novos cadastros'}</button>{q.isError&&<button type="button" disabled={q.isFetching} onClick={()=>void q.refetch()}>Tentar novamente</button>}{mutation.isError&&<p role="alert">{mutation.error.message}</p>}
 </fieldset>;
}
