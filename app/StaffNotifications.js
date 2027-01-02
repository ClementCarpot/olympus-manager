'use client';
import {useEffect,useRef,useState} from 'react';
const EMPTY={items:[],unread:0,defenses:0,pending:0,more:false};
const labels={first_login:['Nouveau profil','Première connexion au site.'],departure:['Départ Discord','Le membre a quitté le serveur.'],return:['Retour Discord','Le compte est de nouveau autorisé.']};
const stamp=v=>new Date(v).toLocaleString('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
export const refreshStaff=()=>window.dispatchEvent(new Event('olympus-staff-refresh'));
export function useStaffNotifications(staff){
 const [data,D]=useState(EMPTY),[error,E]=useState(''),seq=useRef(0);
 async function load(){
  if(!staff)return;
  const n=++seq.current;
  try{const r=await fetch('/api/staff-notifications',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);if(seq.current===n){D(j);E('')}}catch(e){if(seq.current===n)E(e.message)}
 }
 useEffect(()=>{
  if(!staff){D(EMPTY);return}
  load();const t=setInterval(load,30000);
  window.addEventListener('olympus-staff-refresh',load);window.addEventListener('focus',load);
  return()=>{clearInterval(t);window.removeEventListener('olympus-staff-refresh',load);window.removeEventListener('focus',load);seq.current++}
 },[staff]);
 return {data,error,load}
}
export default function StaffNotifications({state,onMembers}){
 const {data,error,load}=state;
 const [open,O]=useState(false),[older,A]=useState([]),[more,M]=useState(false),[busy,B]=useState(false),[err,E]=useState('');
 const root=useRef(null),button=useRef(null);
 useEffect(()=>{
  if(!open)return;
  const outside=e=>{if(!root.current?.contains(e.target))O(false)};
  const key=e=>{if(e.key==='Escape'){O(false);button.current?.focus()}};
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',key);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',key)}
 },[open]);
 async function read(){if(!data.items.length||busy)return;B(true);E('');try{
  const r=await fetch('/api/staff-notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'read',through:String(data.items[0].id)})});const j=await r.json();if(!r.ok)throw Error(j.error);A([]);M(false);await load();
 }catch(e){E(e.message)}finally{B(false)}}
 async function dismiss(id){if(busy)return;B(true);E('');try{
  const r=await fetch('/api/staff-notifications',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'dismiss',id:String(id)})});const j=await r.json();if(!r.ok)throw Error(j.error);A(p=>p.filter(n=>n.id!==id));await load();
 }catch(e){E(e.message)}finally{B(false)}}
 async function next(){if(busy)return;const items=[...data.items,...older];if(!items.length)return;B(true);E('');try{
  const r=await fetch('/api/staff-notifications?before='+encodeURIComponent(items[items.length-1].id),{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);A(p=>[...p,...j.items]);M(j.more)
 }catch(e){E(e.message)}finally{B(false)}}
 const items=[...new Map([...data.items,...older].map(x=>[x.id,x])).values()];
 return <div className="staff-notifications" ref={root}>
  <button ref={button} type="button" className="staff-bell" aria-expanded={open} aria-label={'Notifications Staff'+(data.unread?' : '+data.unread+' non lues':'')} title="Notifications Staff" onClick={()=>{O(!open);if(!open){A([]);M(false);E('');load()}}}>
   <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4"/></svg>
   {!!data.unread&&<b className="staff-bell-count">{data.unread>99?'99+':data.unread}</b>}
  </button>
  {open&&<section className="staff-notification-pop" aria-label="Notifications Staff">
   <div className="staff-pop-head"><h3>Notifications</h3><button type="button" className="secondary" disabled={busy||!data.unread} onClick={read}>Tout marquer comme lu</button></div>
   {data.pending>0&&<button type="button" className="staff-pending-link" onClick={()=>{O(false);onMembers()}}>{data.pending} profil{data.pending>1?'s':''} à associer <span>›</span></button>}
   {(error||err)&&<p role="alert" className="error">{err||error}</p>}
   <div className="staff-notification-list">{items.length?items.map(n=><div key={n.id} className={'staff-notification-item '+(n.read?'':'unread')}>
    <span className={'staff-notification-icon '+n.kind}>{n.kind==='first_login'?'+':n.kind==='departure'?'−':'↩'}</span>
    <div><strong>{labels[n.kind]?.[0]||'Notification'}</strong><p>{n.display_name} · {labels[n.kind]?.[1]}</p><small>{stamp(n.created_at)}</small></div>
    {!n.read&&<span className="staff-unread-dot" aria-label="Non lue"/>}
    <button type="button" className="staff-dismiss" title="Retirer cette notification" aria-label={'Retirer la notification '+n.display_name} disabled={busy} onClick={()=>dismiss(n.id)}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button>
   </div>):<p className="staff-notification-empty">Aucune notification.</p>}</div>
   {(older.length?more:data.more)&&<button type="button" className="secondary staff-more" disabled={busy} onClick={next}>Voir les notifications précédentes</button>}
  </section>}
 </div>
}
