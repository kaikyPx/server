import {HonorArt} from '@/features/profile/components/ProfileIdentity';
import {useQuery} from '@tanstack/react-query';
import {Link} from 'react-router';
import {apiClient} from '@/lib/api';
import type {PantheonHub} from './types';
import './pantheon.css';
export function PantheonProfile({userId}:{userId:number}){
 const q=useQuery({queryKey:['pantheon','profile',userId],queryFn:()=>apiClient.get<Pick<PantheonHub,'season'|'classes'|'me'|'awards'>>(`/api/pantheon/profile/${userId}`),enabled:userId>0,staleTime:30000});const d=q.data;if(!d?.season)return null;const cls=d.classes.find(c=>c.key===(d.me?.class_key||'beginner'));return <section className="ph-panel ph-profile"><div className="ph-personal"><img src={`/assets/pantheon-emblems/${cls?.key||'beginner'}.webp`} alt=""/><div><span className="ph-kicker">REINO DOS DUELISTAS · {d.season.title}</span><h2>{cls?.name}</h2><b>{Math.max(0,d.me?.points||0)} PTS {d.me?`· #${d.me.placement}`:''}</b> · <Link to="/pantheon">Ver Reino dos Duelistas</Link></div></div>{d.awards.length>0&&<div className="ph-awards">{d.awards.map(a=><article key={a.mail_id}><HonorArt item={{id:String(a.mail_id),title:a.title,detail:a.season_title,imageUrl:a.image_url,source:'pantheon'}}/><b>{a.title}</b><small>{a.season_title}</small></article>)}</div>}</section>;
}
