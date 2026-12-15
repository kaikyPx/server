import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { UserPlus, ShieldCheck } from 'lucide-react';
import { apiClient } from '@/lib/api';
import './launch-preparation.css';
const empty={username:'',email:'',password:'',confirmPassword:'',adminPassword:'',reason:'',authorized:false};
type Created={id:number;username:string;balances:{coins:number;diamonds:number;chips:number};activationPending:boolean};
export function AdminCreateAccount({onCreated}:{onCreated?:(id:number)=>void}){
 const [open,setOpen]=useState(false),[form,setForm]=useState(empty),[result,setResult]=useState<Created|null>(null);
 const qc=useQueryClient();
 const mutation=useMutation({mutationFn:()=>apiClient.post<Created>('/api/admin/players',form,{skipAuthRedirect:true,silentError:true}),onSuccess:async data=>{setResult(data);setForm(empty);setOpen(false);void qc.invalidateQueries({queryKey:['admin','players']});void qc.invalidateQueries({queryKey:['admin','launch-reset']});onCreated?.(data.id);},onError:()=>setForm(v=>({...v,password:'',confirmPassword:'',adminPassword:''}))});
 const set=(key:keyof typeof empty,value:string|boolean)=>setForm(v=>({...v,[key]:value}));
 const valid=/^(?:[A-Za-z]{2}|(?=[A-Za-z0-9 ]{3,32}$)[A-Za-z0-9]+(?: [A-Za-z0-9]+)*)(?![\s\S])/.test(form.username.trim())&&form.password.length>=8&&new TextEncoder().encode(form.password).length<=72&&form.password===form.confirmPassword&&form.reason.trim().length>=5&&form.authorized&&!!form.adminPassword;
 return <article className="md-launch-create tile"><div className="md-launch-create-head"><div><span className="eyebrow">PEGASUS · CADASTRO</span><h2><UserPlus size={21}/> Criar conta</h2><p>Crie um duelista comum sem sair da sua sessão administrativa.</p></div><button className="primary" type="button" disabled={mutation.isPending} aria-expanded={open} onClick={()=>{setOpen(v=>!v);setForm(empty);mutation.reset();setResult(null)}}>{open?'Fechar cadastro':'Nova conta'}</button></div>
 {result&&<p role="status" className="md-launch-notice"><ShieldCheck size={19}/> Conta #{result.id} — {result.username} criada. Primeiro acesso pendente. Recursos: {result.balances.coins.toLocaleString('pt-BR')} Ouro · {result.balances.diamonds.toLocaleString('pt-BR')} Diamantes · {result.balances.chips.toLocaleString('pt-BR')} Chips.</p>}
 {open&&<form autoComplete="off" onSubmit={e=>{e.preventDefault();if(valid&&!mutation.isPending)mutation.mutate()}}><fieldset disabled={mutation.isPending}><div className="md-launch-grid">
 <label>Nickname<input required maxLength={32} placeholder="Ex.: Farao Azul" value={form.username} onChange={e=>set('username',e.target.value)} autoComplete="off"/></label>
 <label>E-mail<input required type="email" maxLength={190} value={form.email} onChange={e=>set('email',e.target.value)} autoComplete="off"/></label>
 <label>Senha temporária<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={form.password} onChange={e=>set('password',e.target.value)}/></label>
 <label>Confirmar senha temporária<input required type="password" minLength={8} maxLength={72} autoComplete="new-password" value={form.confirmPassword} onChange={e=>set('confirmPassword',e.target.value)}/></label>
 <label>Motivo do cadastro<input required minLength={5} maxLength={200} value={form.reason} onChange={e=>set('reason',e.target.value)}/></label>
 <label>Sua senha administrativa<input required type="password" autoComplete="current-password" maxLength={256} value={form.adminPassword} onChange={e=>set('adminPassword',e.target.value)}/></label></div>
 <label className="md-launch-check"><input type="checkbox" checked={form.authorized} onChange={e=>set('authorized',e.target.checked)}/> Estou autorizado a cadastrar esta conta. O jogador aceitará os termos e definirá sua senha pessoal no primeiro acesso.</label>
 <p>Usa os recursos iniciais e a pontuação da temporada configurados no jogo. A escolha do deck inicial acontece na primeira entrada. Não cria administradores. Entregue a senha temporária ao titular por um canal privado.</p>
 {mutation.isError&&<p role="alert">{mutation.error.message}</p>}<button type="submit" className="primary" disabled={!valid||mutation.isPending}>{mutation.isPending?'Criando…':'Confirmar criação'}</button></fieldset></form>}
 </article>;
}
