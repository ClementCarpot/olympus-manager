'use client';
import {useEffect,useRef,useState} from 'react';
import {categories} from './events-rules.mjs';
import EventDateTime from './EventDateTime';
import {localInput,localDateAfter,moveStart,validateDates} from './event-dates.mjs';
import './events.css';
const tz='Europe/Paris';
const dateFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'long',day:'numeric',month:'long',year:'numeric'});
const timeFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,hour:'2-digit',minute:'2-digit'});
const answerLabel={yes:'Inscrit',no:'Refusé',maybe:'Incertain',wait:'Liste d’attente',remove:'Non inscrit'};
function newDraft(){const start=new Date(Date.now()+3600000);start.setMinutes(0,0,0);if(start.getTime()<=Date.now())start.setHours(start.getHours()+1);return {request_id:crypto.randomUUID(),title:'',category:'Donjon',description:'',starts_at:localInput(start),ends_at:localInput(start.getTime()+90*60000),capacity:'8'}}
function editDraft(e){return {id:e.id,title:e.title,category:e.category,description:e.description,starts_at:localInput(e.starts_at),ends_at:localInput(e.ends_at),capacity:e.capacity===null?'':String(e.capacity),has_image:e.has_image,image_version:e.image_version}}
function Group({title,tone,list}){
 return <section className={'event-group '+tone}><div className="event-group-head"><strong>{title}</strong><span>{list.length}</span></div>{list.length?<ul>{list.map(r=><li key={r.user_id}><span>{r.name}</span>{r.character&&<small>{r.character}{r.class?' · '+r.class:''}</small>}</li>)}</ul>:<small>Aucun participant</small>}</section>
}
function EventCard({e,me,staff,busy,post,edit}){
 const replies=e.replies||[],yes=replies.filter(x=>x.answer==='yes'),mine=replies.find(x=>x.user_id===me)?.answer;
 const cancelled=e.status==='cancelled',past=new Date(e.starts_at).getTime()<=Date.now(),open=!cancelled&&!past,manager=staff||e.owner_id===me;
 const status=cancelled?'Annulé':past?'Inscriptions fermées':e.capacity&&yes.length>=e.capacity?'Complet':'Inscriptions ouvertes';
 return <article className="event-card"><div className="event-card-head"><div className="event-card-title"><small>{e.category} · Organisé par {e.organizer}</small><h3>{e.title}</h3></div><span className={'event-badge '+(cancelled?'cancelled':past?'past':'active')}>{status}</span></div>
 <div className="event-details"><div><small>Date</small><strong>{dateFmt.format(new Date(e.starts_at))}</strong></div><div><small>Horaire de Paris</small><strong>{timeFmt.format(new Date(e.starts_at))} – {timeFmt.format(new Date(e.ends_at))}{dateFmt.format(new Date(e.starts_at))!==dateFmt.format(new Date(e.ends_at))?' (+1 j)':''}</strong></div><div><small>Places</small><strong>{yes.length} / {e.capacity??'∞'}</strong></div></div>
 {e.capacity&&<progress value={yes.length} max={e.capacity} aria-label="Places occupées"/>}
 {e.description&&<p className="event-description">{e.description}</p>}
 {e.has_image&&<img className="event-illustration" src={'/api/events-image?id='+e.id+'&v='+e.image_version} alt="Illustration de la sortie" loading="lazy"/>}
 <div className="event-groups"><Group title="Inscrits" tone="yes" list={yes}/><Group title="Refusés" tone="no" list={replies.filter(x=>x.answer==='no')}/><Group title="Incertains" tone="maybe" list={replies.filter(x=>x.answer==='maybe')}/>{replies.some(x=>x.answer==='wait')&&<Group title="En attente" tone="wait" list={replies.filter(x=>x.answer==='wait')}/>}</div>
 <div className="event-foot"><div className="event-actions">{open&&<><button className={'event-join '+(mine==='yes'||mine==='wait'?'chosen':'')} disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'yes'})}>{mine==='wait'?'En liste d’attente':mine==='yes'?'✓ Inscrit':e.capacity&&yes.length>=e.capacity?'Liste d’attente':'Participer'}</button><button className={'secondary '+(mine==='no'?'chosen':'')} disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'no'})}>Refuser</button><button className={'secondary '+(mine==='maybe'?'chosen':'')} disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'maybe'})}>Peut-être</button>{mine&&<button className="secondary" disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'remove'})}>Retirer ma réponse</button>}</>}{!open&&mine&&<small>Ta réponse : {answerLabel[mine]}</small>}</div>
 <div className="event-actions">{manager&&open&&<><button className="secondary" disabled={busy} onClick={()=>edit(editDraft(e))}>Modifier</button><button className="danger" disabled={busy} onClick={()=>{if(confirm('Annuler cette sortie ?'))post({action:'cancel',id:e.id})}}>Annuler la sortie</button></>}{e.discord_message_id?<a target="_blank" rel="noreferrer" href={'https://discord.com/channels/1544664724396974101/'+(e.discord_channel_id||'1544664725940478006')+'/'+e.discord_message_id}>Message Discord ↗</a>:!cancelled&&!past&&<small>Publication en attente</small>}{e.discord_message_id&&String(e.version)!==String(e.synced_version)&&<small>Synchronisation en attente</small>}</div></div>
 </article>
}
function EventForm({draft,setDraft,busy,close,post}){
 const [reading,R]=useState(false),[imageError,I]=useState(''),[dateError,DE]=useState('');
 const minDay=localInput(Date.now()).slice(0,10),maxDay=localInput(Date.now()+366*86400000).slice(0,10);
 const change=(k,v)=>setDraft(x=>({...x,[k]:v}));
 const preview=draft.image===undefined?(draft.has_image?'/api/events-image?id='+draft.id+'&v='+draft.image_version:null):draft.image;
 function selectImage(e){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;I('');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){I('Choisis une image JPG, PNG ou WebP de 2 Mo maximum.');return}
  R(true);const reader=new FileReader();const key=draft.id||draft.request_id;
  reader.onload=()=>{setDraft(x=>x&&(x.id||x.request_id)===key?{...x,image:reader.result}:x);R(false)};
  reader.onerror=()=>{I('Impossible de lire cette image.');R(false)};reader.readAsDataURL(file);
 }
 return <article className="event-editor"><div className="event-card-head"><h3>{draft.id?'Modifier la sortie':'Nouvelle sortie'}</h3><button className="secondary" disabled={busy} onClick={close}>Fermer</button></div><form onSubmit={async e=>{e.preventDefault();if(reading)return;const issue=validateDates(draft.starts_at,draft.ends_at);DE(issue);if(issue)return;const start=new Date(draft.starts_at),end=new Date(draft.ends_at);const ok=await post({...draft,action:draft.id?'edit':'create',starts_at:start.toISOString(),ends_at:end.toISOString(),capacity:draft.capacity===''?null:Number(draft.capacity)});if(ok)close()}}>
 <div className="event-form-grid"><label>Nom de la sortie<input required maxLength={100} value={draft.title} onChange={e=>change('title',e.target.value)} placeholder="Ex. : Donjon Bworker"/></label><label>Type<select value={draft.category} onChange={e=>change('category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><EventDateTime label="Début" value={draft.starts_at} minDay={minDay} maxDay={maxDay} disabled={busy} onChange={value=>{DE('');setDraft(x=>moveStart(x,value))}}/>
 <EventDateTime label="Fin" value={draft.ends_at} minDay={draft.starts_at.slice(0,10)} maxDay={localDateAfter(draft.starts_at,24)} disabled={busy} onChange={value=>{DE('');change('ends_at',value)}}/>
 <label>Places disponibles<input type="number" step="1" min="2" max="30" value={draft.capacity} onChange={e=>change('capacity',e.target.value)} placeholder="Sans limite"/></label></div>
 {dateError&&<p role="alert" className="error">{dateError}</p>}
 <small>Horaires saisis dans le fuseau de ton appareil. Le site affiche ensuite l’heure de Paris. Laisse les places vides pour une sortie sans limite.</small>
 <label>Description et prérequis (facultatif)<textarea rows={5} maxLength={1800} placeholder="Ex. : 12 PA, vocal conseillé, départ à l'heure…" value={draft.description} onChange={e=>change('description',e.target.value)}/></label>
 <div className="event-image-editor"><label>Illustration (facultative)<small>JPG, PNG ou WebP · 2 Mo maximum</small><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||reading} onChange={selectImage}/></label>
 {reading&&<small>Lecture de l’image…</small>}{imageError&&<p role="alert" className="error">{imageError}</p>}
 {preview&&<><img className="event-illustration" src={preview} alt="Aperçu de l’illustration"/><button type="button" className="secondary" disabled={busy||reading} onClick={()=>{change('image',null);I('')}}>Retirer l’image</button></>}
 </div>
 <div className="event-actions"><button disabled={busy||reading}>{draft.id?'Enregistrer les modifications':'Créer et publier sur Discord'}</button><button className="secondary" type="button" disabled={busy} onClick={close}>Annuler</button></div>
 </form></article>
}
export default function Events(){
 const [data,D]=useState(null),[err,E]=useState(''),[notice,N]=useState(''),[draft,F]=useState(null),[tab,T]=useState('upcoming'),[busy,B]=useState(false);
 const request=useRef(0),working=useRef(false),polling=useRef(false);
 async function load(){const id=++request.current;const r=await fetch('/api/events',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);if(id===request.current)D(j)}
 useEffect(()=>{load().catch(e=>E(e.message));const refresh=()=>{if(working.current||polling.current||document.hidden)return;polling.current=true;load().catch(()=>{}).finally(()=>{polling.current=false})};const timer=setInterval(refresh,5000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);request.current++}},[]);
 async function post(d){if(working.current)return false;working.current=true;B(true);E('');N('');try{const r=await fetch('/api/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});const j=await r.json();if(!r.ok)throw Error(j.error);N(j.answer?'Réponse : '+answerLabel[j.answer]:'Événement enregistré. Synchronisation Discord en cours.');try{await load()}catch{E('Modification enregistrée, actualisation indisponible.')}return true}catch(e){E(e.message);return false}finally{working.current=false;B(false)}}
 const all=data?.events||[];const now=Date.now();
 const upcoming=all.filter(e=>e.status==='open'&&new Date(e.starts_at).getTime()>now).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 const listed=tab==='upcoming'?upcoming:tab==='mine'?upcoming.filter(e=>e.owner_id===data.me||e.replies.some(r=>r.user_id===data.me&&['yes','maybe','wait'].includes(r.answer))):all.filter(e=>!upcoming.includes(e)).sort((a,b)=>b.starts_at.localeCompare(a.starts_at));
 return <div className="events-page"><article className="event-toolbar"><nav aria-label="Événements">{[['upcoming','À venir'],['mine','Mes sorties'],['history','Historique']].map(([key,title])=><button key={key} className={tab===key?'selected':''} onClick={()=>T(key)}>{title}{key==='upcoming'&&<small>{upcoming.length}</small>}</button>)}</nav><button disabled={busy||!data} onClick={()=>{E('');F(newDraft())}}>+ Créer un événement</button></article>
 {err&&<p role="alert" className="error">{err}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
 {draft&&<EventForm key={draft.id||draft.request_id} draft={draft} setDraft={F} busy={busy} close={()=>F(null)} post={post}/>}
 {!data&&!err&&<article>Chargement des événements…</article>}
 {data&&(!listed.length?<article className="event-empty">{tab==='upcoming'?'Aucune sortie à venir.':tab==='mine'?'Aucune participation à venir.':'Aucun événement passé ou annulé.'}</article>:listed.map(e=><EventCard key={e.id} e={e} me={data.me} staff={data.role==='staff'} busy={busy} post={post} edit={x=>{E('');F(x);window.scrollTo({top:0,behavior:'smooth'})}}/>))}
 </div>;
}
