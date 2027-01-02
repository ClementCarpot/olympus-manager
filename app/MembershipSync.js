'use client';
import {useEffect,useState,useRef} from 'react';
import StaffCharacters from './StaffCharacters';
import {refreshStaff} from './StaffNotifications';
const ranks=['Membre','Staff','Meneur'];
export default function MembershipSync({onChange,refreshKey,onAdd,onEdit,onArchive,Inline,busy:parentBusy}){
 const [data,D]=useState(null),[err,E]=useState(''),[notice,N]=useState(''),[busy,B]=useState(false),[search,Q]=useState(''),[filter,F]=useState('active'),[draft,A]=useState({}),[unlink,U]=useState(null),[confirmAuto,C]=useState(false),[characterMember,CM]=useState(null),[rosterSearch,RS]=useState(''),[rosterFilter,RF]=useState('all');
 const last=useRef(null),seq=useRef(0);
 async function load(){
  const n=++seq.current;const r=await fetch('/api/membership',{cache:'no-store'}),j=await r.json();if(!r.ok)throw Error(j.error);if(n!==seq.current)return;
  D(j);const signature=JSON.stringify(j.members.map(m=>[m.id,m.name,m.rank,m.active,m.discord_id,m.discord_archived]));if(last.current!==null&&last.current!==signature)onChange?.();last.current=signature;
 }
 useEffect(()=>{load().catch(e=>E(e.message));const t=setInterval(()=>load().catch(()=>{}),30000);return()=>{clearInterval(t);seq.current++}},[refreshKey]);
 async function post(payload,message){if(busy||parentBusy)return;B(true);E('');N('');try{
  const r=await fetch('/api/membership',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)}),j=await r.json();if(!r.ok)throw Error(j.error);
  U(null);C(false);N(message);await load();await onChange?.();refreshStaff();
 }catch(e){E(e.message)}finally{B(false)}}
 async function edit(m,fields){const ok=await onEdit({...m,...fields});if(ok)await load().catch(e=>E(e.message));return ok}
 const users=data?.users||[],members=data?.members||[],linked=new Set(members.map(m=>m.discord_id).filter(Boolean));
 const roster=data?.roster||[],byId=new Map(roster.map(u=>[u.id,{...u,rosterOnly:true,first_login_at:null}]));
 for(const u of users)byId.set(u.id,{...byId.get(u.id),...u,rosterOnly:false});
 const pending=[...byId.values()].filter(u=>!u.discord_left_at&&!linked.has(u.id));
 const visiblePending=pending.filter(u=>(rosterFilter==='all'||(rosterFilter==='connected'?!!u.first_login_at:!u.first_login_at))&&[u.name,u.discord_name,u.username,u.guild_name,u.id].filter(Boolean).join(' ').toLowerCase().includes(rosterSearch.trim().toLowerCase()));
 const selected=members.find(m=>m.id===characterMember&&m.active&&m.discord_id&&!users.find(u=>u.id===m.discord_id)?.discord_left_at);
 const manual=members.filter(m=>m.active&&!m.discord_id),available=members.filter(m=>!m.discord_id);
 const shown=members.filter(m=>(filter==='all'||(filter==='active'?m.active:!m.active))&&(m.name+' '+(users.find(u=>u.id===m.discord_id)?.name||'')).toLowerCase().includes(search.toLowerCase()));
 const disabled=busy||parentBusy;
 const value=(u)=>draft[u.id]||{mode:'',member:'',name:u.name,rank:u.role==='staff'?'Staff':'Membre'};
 const change=(u,p)=>A(prev=>({...prev,[u.id]:{...(prev[u.id]||value(u)),...p}}));
 return <div className="member-management">
  <article className="membership-panel">
   <div className="membership-toolbar"><h3>Membres de la guilde</h3><button type="button" onClick={onAdd} disabled={disabled}>+ Ajouter un membre</button></div>
   {err&&<p role="alert" className="error">{err}</p>}{notice&&<p role="status">{notice}</p>}
   <div className="membership-toolbar"><input aria-label="Rechercher un membre" placeholder="Rechercher un membre…" value={search} onChange={e=>Q(e.target.value)}/><select aria-label="Filtrer les membres" value={filter} onChange={e=>F(e.target.value)}><option value="active">Actifs</option><option value="archived">Archivés</option><option value="all">Tous</option></select><small>{members.filter(m=>m.active).length} actifs · {manual.length} manuels · {pending.length} profils à traiter</small></div>
   {!data&&!err&&<p>Chargement…</p>}{data&&<div className="membership-table"><table><thead><tr><th>Pseudo</th><th>Grade</th><th>Compte Discord</th><th>Statut</th><th>Actions</th></tr></thead><tbody>
    {shown.map(m=>{const u=users.find(u=>u.id===m.discord_id);return <tr key={m.id}><td>{m.active?<Inline key={m.name} value={m.name} type="text" label="Modifier le pseudo" busy={disabled} onSave={name=>edit(m,{name})}/>:m.name}</td>
     <td>{m.active?<Inline key={m.rank} value={m.rank} type="text" options={ranks} label="Modifier le grade" busy={disabled} onSave={rank=>edit(m,{rank})}/>:m.rank}</td>
     <td>{u?<span>{u.name}<small className="membership-discord-name">{u.discord_name}{!u.first_login_at?' · Jamais connecté':''}</small></span>:<small>Non associé</small>}</td>
     <td>{m.discord_archived?<span className="status unpaid">Départ Discord</span>:!m.active?<span className="status neutral">Archivé manuellement</span>:u?<span className={'status '+(u.discord_left_at?'unpaid':'paid')}>{u.discord_left_at?'Absent':'Associé'}</span>:<span className="status partial">Manuel</span>}</td>
     <td><div className="membership-row-actions">{m.active&&m.discord_id&&u&&!u.discord_left_at&&<button type="button" className="secondary" disabled={disabled} onClick={()=>CM(characterMember===m.id?null:m.id)}>Personnages</button>}{m.discord_id&&(unlink===m.id?<><button type="button" className="danger" disabled={disabled} onClick={()=>post({action:'link',member_id:m.id,discord_id:null},'Compte dissocié ; historique et état conservés.')}>Confirmer</button><button type="button" className="secondary" onClick={()=>U(null)}>Annuler</button></>:<button type="button" className="secondary" disabled={disabled} onClick={()=>U(m.id)}>Dissocier</button>)}{m.active&&<button type="button" className="danger" disabled={disabled} onClick={()=>onArchive(m)}>Archiver</button>}</div></td>
    </tr>})}
   </tbody></table>{!shown.length&&<p className="membership-empty">Aucun membre.</p>}</div>}
  </article>
  {selected&&<StaffCharacters key={selected.discord_id} member={selected} characters={(data.characters||[]).filter(c=>c.owner_id===selected.discord_id)} onChange={async()=>{await load();refreshStaff()}} onClose={()=>CM(null)}/>}
  <article className="membership-panel"><div className="membership-toolbar"><h3>Comptes Discord à associer</h3><span className="status neutral">{pending.length}</span></div>
   <p><small>Choisis un compte Discord, même sans connexion au site. Associe-le à une fiche existante ou crée une nouvelle fiche.</small></p>
   <div className="membership-toolbar"><input aria-label="Rechercher un compte Discord" placeholder="Rechercher un compte Discord…" value={rosterSearch} onChange={e=>RS(e.target.value)}/><select aria-label="Filtrer les comptes Discord" value={rosterFilter} onChange={e=>RF(e.target.value)}><option value="all">Tous les comptes</option><option value="connected">Déjà connectés</option><option value="never">Jamais connectés</option></select><small>{roster.length} comptes synchronisés récemment</small></div>
   {data&&!roster.length&&<p><small>La liste Discord est vide ou en cours de synchronisation. Les profils déjà connus restent accessibles.</small></p>}
   {!visiblePending.length&&<p className="membership-empty">Aucun compte correspondant.</p>}
   <div className="membership-pending-list">{visiblePending.map(u=>{const d=value(u);return <div className="membership-profile" key={u.id}>
    <div><strong>{u.name}</strong><small className="membership-discord-name">{[u.username,u.guild_name].filter(Boolean).join(' · ')||u.discord_name} · {u.first_login_at?'Déjà connecté':'Jamais connecté'}</small></div>
    <div className="membership-row-actions"><button type="button" className={d.mode==='link'?'':'secondary'} disabled={disabled||!available.length} onClick={()=>change(u,{mode:d.mode==='link'?'':'link'})}>Associer</button><button type="button" className={d.mode==='create'?'':'secondary'} disabled={disabled} onClick={()=>change(u,{mode:d.mode==='create'?'':'create'})}>Créer une fiche</button></div>
    {d.mode==='link'&&<div className="membership-form-row"><select aria-label={'Fiche à associer à '+u.name} value={d.member} onChange={e=>change(u,{member:e.target.value})}><option value="">Choisir un membre…</option>{available.map(m=><option key={m.id} value={m.id}>{m.name}{!m.active?' (archivé)':''}</option>)}</select><button type="button" disabled={disabled||!d.member} onClick={()=>post({action:'link',member_id:Number(d.member),discord_id:u.id},'Profil associé ; historique conservé.')}>Valider l’association</button></div>}
    {d.mode==='create'&&<form className="membership-form-row" onSubmit={e=>{e.preventDefault();post({action:'create',discord_id:u.id,name:d.name,rank:d.rank},'Nouvelle fiche associée.')}}><input aria-label="Pseudo du membre" value={d.name} maxLength={50} required onChange={e=>change(u,{name:e.target.value})}/><select aria-label="Grade" value={d.rank} onChange={e=>change(u,{rank:e.target.value})}>{ranks.map(r=><option key={r}>{r}</option>)}</select><button disabled={disabled||!d.name.trim()}>Créer et associer</button></form>}
   </div>})}</div>
  </article>
  <article className="membership-panel"><div className="membership-toolbar"><h3>Création automatique</h3><span className={'status '+(data?.auto?'paid':'neutral')}>{data?.auto?'Activée':'Désactivée'}</span></div>
   <p>{manual.length?'Associe d’abord les '+manual.length+' fiche(s) manuelle(s) active(s).':'Les futurs nouveaux profils pourront être ajoutés automatiquement au registre.'}</p>
   <p><small>Les profils déjà connus restent à traiter manuellement. Aucun rapprochement automatique par pseudo. Un nouveau membre manuel suspend temporairement les créations automatiques.</small></p>
   {confirmAuto?<div className="membership-row-actions"><button type="button" disabled={disabled} onClick={()=>post({action:'settings',enabled:!data.auto},'Préférence enregistrée.')}>Confirmer</button><button type="button" className="secondary" onClick={()=>C(false)}>Annuler</button></div>:<button type="button" className="secondary" disabled={disabled||!data||(!data.auto&&!!manual.length)} onClick={()=>C(true)}>{data?.auto?'Désactiver':'Activer la création automatique'}</button>}
  </article>
 </div>
}
