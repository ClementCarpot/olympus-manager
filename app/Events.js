'use client';
import {useEffect,useRef,useState} from 'react';
import {usePathname} from 'next/navigation';
import {categories} from './events-rules.mjs';
import EventDateTime from './EventDateTime';
import {localInput,localDateAfter,moveStart,validateDates} from './event-dates.mjs';
import {repeatLabels,recurrenceLabel,schedule} from './event-recurrence.mjs';
import {registrationPending} from './event-signups.mjs';
import EventDescriptionEditor,{EventDescription} from './EventDescription';
import {classLabel,participating} from './event-characters.mjs';
import {CharacterPicker,CharacterSelect,TeamComposition} from './EventCharacterPicker';
import './events.css';
const tz='Europe/Paris';
const dateFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,weekday:'long',day:'numeric',month:'long',year:'numeric'});
const timeFmt=new Intl.DateTimeFormat('fr-FR',{timeZone:tz,hour:'2-digit',minute:'2-digit'});
const answerLabel={yes:'Inscrit',no:'Refusé',maybe:'Incertain',wait:'Liste d’attente',remove:'Non inscrit'};
function newDraft(){const start=new Date(Date.now()+3600000);start.setMinutes(0,0,0);if(start.getTime()<=Date.now())start.setHours(start.getHours()+1);return {request_id:crypto.randomUUID(),title:'',category:'Donjon',description:'',starts_at:localInput(start),ends_at:localInput(start.getTime()+90*60000),capacity:'8',repeat:'none',repeat_count:1,auto_join:false,character_id:null}}
function editDraft(e,seriesEdit=false){return {id:e.id,seriesEdit,title:e.title,category:e.category,description:e.description,starts_at:localInput(e.starts_at),ends_at:localInput(e.ends_at),capacity:e.capacity===null?'':String(e.capacity),has_image:e.has_image,image_version:e.image_version}}
function duplicateDraft(e){
 const draft=newDraft(),duration=Date.parse(e.ends_at)-Date.parse(e.starts_at);
 return {...draft,title:e.title,category:e.category,description:e.description,capacity:e.capacity===null?'':String(e.capacity),
 ends_at:localInput(new Date(draft.starts_at).getTime()+(duration>0&&duration<=86400000?duration:90*60000)),
 copy_from_id:e.id,has_image:e.has_image,image_version:e.image_version};
}
function Group({title,tone,list}){
 return <section className={'event-group '+tone}><div className="event-group-head"><strong>{title}</strong><span>{list.length}</span></div>{list.length?<ul>{list.map(r=><li key={r.user_id}><span>{r.name}</span>{participating(r.answer)&&<small>{r.character?r.character+' · '+classLabel(r.class):'À définir'}</small>}</li>)}</ul>:<small>Aucun participant</small>}</section>
}
const confirmActions={
 delete:{heading:'Supprimer cet événement ?',description:'Les inscriptions et l’illustration associées seront définitivement supprimées. Les autres sorties de la série et le message Discord éventuel seront conservés.',label:'Supprimer'},
 cancel:{heading:'Annuler cette sortie ?',description:'La sortie sera déplacée dans l’historique. Les inscriptions seront conservées.',label:'Annuler la sortie'},
 cancelSeries:{heading:'Arrêter cette série ?',description:'Toutes les sorties futures de cette série seront annulées. Les inscriptions seront conservées dans l’historique.',label:'Arrêter la série'}
};
function EventConfirmDialog({request,busy,error,onDismiss,onConfirm}){
 const dialog=useRef(null),cancel=useRef(null);
 const content=confirmActions[request.action];
 useEffect(()=>{
  const node=dialog.current;
  if(!node.open)node.showModal();
  cancel.current?.focus();
  return ()=>{if(node.open)node.close()};
 },[]);
 return <dialog ref={dialog} className="event-confirm-dialog" aria-labelledby="event-confirm-heading" aria-describedby="event-confirm-description" onCancel={e=>{e.preventDefault();if(!busy)onDismiss()}}>
  <div className="event-confirm-content">
   <div className="event-confirm-symbol" aria-hidden="true">!</div>
   <h3 id="event-confirm-heading">{content.heading}</h3>
   <div className="event-confirm-name">{request.title}</div>
   <p id="event-confirm-description">{content.description}</p>
   {error&&<p role="alert" className="event-confirm-error">{error}</p>}
   <div className="event-confirm-actions"><button ref={cancel} type="button" className="secondary" disabled={busy} onClick={onDismiss}>{request.action==='delete'?'Annuler':'Retour'}</button><button type="button" className="danger event-confirm-submit" disabled={busy} onClick={onConfirm}>{busy?'Traitement…':content.label}</button></div>
  </div>
 </dialog>;
}
function EventCard({e,me,staff,busy,post,edit,history,requestConfirmation,chooseCharacter}){
 const replies=e.replies||[],yes=replies.filter(x=>x.answer==='yes'),myReply=replies.find(x=>x.user_id===me),mine=myReply?.answer;
 const cancelled=e.status==='cancelled',past=new Date(e.starts_at).getTime()<=Date.now(),open=!cancelled&&!past,manager=staff||e.owner_id===me;
 const pending=open&&registrationPending(e),announcedTime=new Date(e.publish_at);
 const status=cancelled?'Annulé':past?'Inscriptions fermées':pending?'Inscriptions à venir':e.capacity&&yes.length>=e.capacity?'Complet':'Inscriptions ouvertes';
 return <article className="event-card"><div className="event-card-head"><div className="event-card-title"><small>{e.category} · Organisé par {e.organizer}</small>{e.series_id&&<span className="event-series-label">{recurrenceLabel[e.recurrence]} · {e.series_count===null?(e.permanent_active?'Sans limite':'Série arrêtée'):e.series_index+'/'+e.series_count}</span>}<h3>{e.title}</h3></div><span className={'event-badge '+(cancelled?'cancelled':past?'past':pending?'scheduled':'active')}>{status}</span></div>
 <div className="event-details"><div><small>Date</small><strong>{dateFmt.format(new Date(e.starts_at))}</strong></div><div><small>Horaire de Paris</small><strong>{timeFmt.format(new Date(e.starts_at))} – {timeFmt.format(new Date(e.ends_at))}{dateFmt.format(new Date(e.starts_at))!==dateFmt.format(new Date(e.ends_at))?' (+1 j)':''}</strong></div><div><small>Places</small><strong>{yes.length} / {e.capacity??'∞'}</strong></div></div>
 {e.capacity&&<progress value={yes.length} max={e.capacity} aria-label="Places occupées"/>}
 {e.description&&<EventDescription value={e.description}/>}
 {e.has_image&&<img className="event-illustration" src={'/api/events-image?id='+e.id+'&v='+e.image_version} alt="Illustration de la sortie" loading="lazy"/>}
 <TeamComposition replies={replies}/>
 <div className="event-groups"><Group title="Inscrits" tone="yes" list={yes}/><Group title="Refusés" tone="no" list={replies.filter(x=>x.answer==='no')}/><Group title="Incertains" tone="maybe" list={replies.filter(x=>x.answer==='maybe')}/>{replies.some(x=>x.answer==='wait')&&<Group title="En attente" tone="wait" list={replies.filter(x=>x.answer==='wait')}/>}</div>
 {pending&&<div className="event-registration-notice"><span className="event-lock" aria-hidden="true"/><div><strong>Ouverture des inscriptions</strong><small>{announcedTime.getTime()>Date.now()?dateFmt.format(announcedTime)+' à '+timeFmt.format(announcedTime)+' (heure de Paris)':'En attente de publication sur Discord'}</small></div></div>}
 <div className="event-foot"><div className="event-actions">{pending&&<button className="secondary event-signup-disabled" disabled>Participer</button>}{open&&!pending&&<><button className={'event-join '+(mine==='yes'||mine==='wait'?'chosen':'')} disabled={busy} onClick={()=>chooseCharacter({id:e.id,title:e.title,mode:participating(mine)?'change':'join',character_id:myReply?.character_id??null})}>{mine==='wait'?'En liste d’attente':mine==='yes'?'✓ Inscrit':e.capacity&&yes.length>=e.capacity?'Liste d’attente':'Participer'}</button><button className={'secondary '+(mine==='no'?'chosen':'')} disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'no'})}>Refuser</button><button className={'secondary '+(mine==='maybe'?'chosen':'')} disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'maybe'})}>Peut-être</button>{participating(mine)&&<button className="secondary" disabled={busy} onClick={()=>chooseCharacter({id:e.id,title:e.title,mode:'change',character_id:myReply?.character_id??null})}>Personnage</button>}{mine&&<button className="secondary" disabled={busy} onClick={()=>post({action:'reply',id:e.id,answer:'remove'})}>Retirer ma réponse</button>}</>}{(!open||pending)&&mine&&<small>Ta réponse : {answerLabel[mine]}</small>}</div>
 <div className="event-actions"><button className="secondary" disabled={busy} onClick={()=>edit(duplicateDraft(e))}>Dupliquer</button>{staff&&history&&!open&&<button type="button" className="danger event-delete" disabled={busy} onClick={()=>requestConfirmation({action:'delete',id:e.id,title:e.title})}><span aria-hidden="true">🗑</span> Supprimer</button>}{manager&&open&&<><button className="secondary" disabled={busy} onClick={()=>edit(editDraft(e))}>Modifier</button><button className="danger" disabled={busy} onClick={()=>requestConfirmation({action:'cancel',id:e.id,title:e.title})}>Annuler la sortie</button>{e.series_id&&(e.series_count!==null||e.permanent_active)&&<button className="secondary" disabled={busy} onClick={()=>edit(editDraft(e,true))}>Modifier la série</button>}</>}{manager&&e.series_id&&(e.permanent_active||(open&&e.series_count!==null))&&<button className="danger" disabled={busy} onClick={()=>requestConfirmation({action:'cancelSeries',id:e.id,title:e.title})}>Arrêter la série</button>}{e.discord_message_id?<a target="_blank" rel="noreferrer" href={'https://discord.com/channels/1544664724396974101/'+(e.discord_channel_id||'1544664725940478006')+'/'+e.discord_message_id}>Message Discord ↗</a>:!cancelled&&!past&&!pending&&<small>{new Date(e.publish_at).getTime()>Date.now()?'Publication prévue le '+dateFmt.format(new Date(e.publish_at))+' à '+timeFmt.format(new Date(e.publish_at)):'Publication en attente'}</small>}{e.discord_message_id&&String(e.version)!==String(e.synced_version)&&<small>Synchronisation en attente</small>}</div></div>
 </article>
}
function EventForm({draft,setDraft,busy,close,post,characters}){
 const [reading,R]=useState(false),[imageError,I]=useState(''),[dateError,DE]=useState('');
 const minDay=localInput(Date.now()).slice(0,10),maxDay=localInput(Date.now()+366*86400000).slice(0,10);
 const change=(k,v)=>setDraft(x=>({...x,[k]:v}));
 const preview=draft.image===undefined?(draft.has_image?'/api/events-image?id='+(draft.id||draft.copy_from_id)+'&v='+draft.image_version:null):draft.image;
 let recurrencePreview=[],recurrenceError='';
 if(!draft.id&&draft.repeat!=='none'){
  try{recurrencePreview=schedule(new Date(draft.starts_at).toISOString(),new Date(draft.ends_at).toISOString(),draft.repeat,draft.repeat_count==='unlimited'?'unlimited':Number(draft.repeat_count))}
  catch(e){recurrenceError=e.message}
 }
 function selectImage(e){
  const file=e.target.files?.[0];e.target.value='';if(!file)return;I('');
  if(!['image/jpeg','image/png','image/webp'].includes(file.type)||file.size>2*1024*1024){I('Choisis une image JPG, PNG ou WebP de 2 Mo maximum.');return}
  R(true);const reader=new FileReader();const key=draft.id||draft.request_id;
  reader.onload=()=>{setDraft(x=>x&&(x.id||x.request_id)===key?{...x,image:reader.result}:x);R(false)};
  reader.onerror=()=>{I('Impossible de lire cette image.');R(false)};reader.readAsDataURL(file);
 }
 return <article className="event-editor"><div className="event-card-head"><h3>{draft.id?(draft.seriesEdit?'Modifier cette sortie et les suivantes':'Modifier la sortie'):draft.copy_from_id?'Dupliquer la sortie':'Nouvelle sortie'}</h3><button className="secondary" disabled={busy} onClick={close}>Fermer</button></div><form onSubmit={async e=>{e.preventDefault();if(reading)return;const issue=validateDates(draft.starts_at,draft.ends_at)||recurrenceError;DE(issue);if(issue)return;const start=new Date(draft.starts_at),end=new Date(draft.ends_at);const ok=await post({...draft,action:draft.id?(draft.seriesEdit?'editSeries':'edit'):'create',starts_at:start.toISOString(),ends_at:end.toISOString(),capacity:draft.capacity===''?null:Number(draft.capacity)});if(ok)close()}}>
 <div className="event-form-grid"><label>Nom de la sortie<input required maxLength={100} value={draft.title} onChange={e=>change('title',e.target.value)} placeholder="Ex. : Donjon Bworker"/></label><label>Type<select value={draft.category} onChange={e=>change('category',e.target.value)}>{categories.map(c=><option key={c}>{c}</option>)}</select></label><EventDateTime label="Début" value={draft.starts_at} minDay={minDay} maxDay={maxDay} disabled={busy} onChange={value=>{DE('');setDraft(x=>moveStart(x,value))}}/>
 <EventDateTime label="Fin" value={draft.ends_at} minDay={draft.starts_at.slice(0,10)} maxDay={localDateAfter(draft.starts_at,24)} disabled={busy} onChange={value=>{DE('');change('ends_at',value)}}/>
 <label>Places disponibles<input type="number" step="1" min="2" max="30" value={draft.capacity} onChange={e=>change('capacity',e.target.value)} placeholder="Sans limite"/></label></div>
 {dateError&&<p role="alert" className="error">{dateError}</p>}
 <small>Horaires saisis dans le fuseau de ton appareil. Le site affiche ensuite l’heure de Paris. Laisse les places vides pour une sortie sans limite.</small>
 {!draft.id&&<section className="event-recurrence-editor">
  <div className="event-form-grid"><label>Répétition<select value={draft.repeat} onChange={e=>{const repeat=e.target.value;setDraft(x=>({...x,repeat,auto_join:repeat==='none'?x.auto_join:false,character_id:repeat==='none'?x.character_id:null,repeat_count:repeat==='none'?1:x.repeat_count==='unlimited'||x.repeat_count>1?x.repeat_count:4}));DE('')}}>{Object.entries(repeatLabels).map(([v,label])=><option key={v} value={v}>{label}</option>)}</select></label>
  {draft.repeat!=='none'&&<label>Nombre total de sorties<select value={draft.repeat_count} onChange={e=>{change('repeat_count',e.target.value==='unlimited'?'unlimited':Number(e.target.value));DE('')}}><option value="unlimited">Sans limite — jusqu’à annulation</option>{Array.from({length:11},(_,i)=><option key={i+2} value={i+2}>{i+2} sorties</option>)}</select></label>}</div>
  {draft.repeat!=='none'&&<><small>Annonce Discord à 9 h (heure de Paris), le jour de la sortie. Si elle commence à 9 h ou avant, publication la veille à 9 h. Si cet horaire est déjà passé, publication immédiate. Les inscriptions ouvrent à la publication sur Discord. Aucun participant, même l’organisateur, ne peut s’inscrire à l’avance.</small>
  {draft.repeat_count==='unlimited'&&<small>La prochaine occurrence sera générée automatiquement. La série continue jusqu’à son arrêt.</small>}
  {recurrenceError?<p role="alert" className="error">{recurrenceError}</p>:<div className="event-recurrence-preview">{recurrencePreview.map(o=><div key={o.starts_at}><span>{dateFmt.format(new Date(o.starts_at))}</span><strong>{timeFmt.format(new Date(o.starts_at))}</strong></div>)}</div>}</>}
 </section>}
 {!draft.id&&draft.repeat==='none'&&<label className="event-auto-join"><input type="checkbox" checked={draft.auto_join===true} disabled={busy} onChange={e=>change('auto_join',e.target.checked)}/><span><strong>M’inscrire à cette sortie</strong><small>Facultatif : tu peux aussi t’inscrire plus tard.</small></span></label>}
 {!draft.id&&draft.repeat==='none'&&draft.auto_join&&<label>Personnage pour cette sortie<CharacterSelect characters={characters} value={draft.character_id} disabled={busy} onChange={value=>change('character_id',value)}/></label>}
 <EventDescriptionEditor value={draft.description} onChange={value=>change('description',value)} disabled={busy}/>
 <div className="event-image-editor"><label>Illustration (facultative)<small>JPG, PNG ou WebP · 2 Mo maximum</small><input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy||reading} onChange={selectImage}/></label>
 {reading&&<small>Lecture de l’image…</small>}{imageError&&<p role="alert" className="error">{imageError}</p>}
 {preview&&<><img className="event-illustration" src={preview} alt="Aperçu de l’illustration"/><button type="button" className="secondary" disabled={busy||reading} onClick={()=>{change('image',null);I('')}}>Retirer l’image</button></>}
 </div>
 <div className="event-actions"><button disabled={busy||reading||!!recurrenceError}>{draft.id?'Enregistrer les modifications':draft.repeat_count==='unlimited'?'Créer la série permanente':draft.repeat!=='none'?'Créer '+draft.repeat_count+' sorties':'Créer et publier sur Discord'}</button><button className="secondary" type="button" disabled={busy} onClick={close}>Annuler</button></div>
 </form></article>
}
export default function Events(){
 const pathname=usePathname();
 const [data,D]=useState(null),[err,E]=useState(''),[notice,N]=useState(''),[draft,F]=useState(null),[tab,T]=useState('upcoming'),[busy,B]=useState(false),[confirmation,C]=useState(null),[picker,K]=useState(null);
 const request=useRef(0),working=useRef(false),polling=useRef(false);
 async function load(){const id=++request.current;const r=await fetch('/api/events',{cache:'no-store'});const j=await r.json();if(!r.ok)throw Error(j.error);if(id===request.current)D(j)}
 useEffect(()=>{load().catch(e=>E(e.message));const refresh=()=>{if(working.current||polling.current||document.hidden)return;polling.current=true;load().catch(()=>{}).finally(()=>{polling.current=false})};const timer=setInterval(refresh,5000);document.addEventListener('visibilitychange',refresh);return()=>{clearInterval(timer);document.removeEventListener('visibilitychange',refresh);request.current++}},[]);
 // The exact allowlisted path survives OAuth login. Consume the creation
 // navigation once the authenticated event data is ready.
 const ready=!!data;
 useEffect(()=>{
  if(!ready||pathname!=='/evenements/creer')return;
  F(newDraft());T('upcoming');E('');
  window.history.replaceState(null,'','/evenements');
  window.scrollTo({top:0,behavior:'smooth'});
 },[pathname,ready]);
 async function post(d){if(working.current)return false;working.current=true;B(true);E('');N('');try{const r=await fetch('/api/events',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(d)});const j=await r.json();if(!r.ok)throw Error(j.error);if(j.deleted){D(previous=>previous?{...previous,events:previous.events.filter(e=>String(e.id)!==String(j.id))}:previous)}N(j.character_changed?'Personnage modifié.':j.deleted?'Événement supprimé de l’historique.':j.answer?'Réponse : '+answerLabel[j.answer]:j.permanent?'Série permanente créée. Annonce Discord planifiée.':j.count>1?j.count+' sorties créées. Annonces Discord planifiées.':j.series_stopped?'Série arrêtée. '+j.cancelled+' sorties annulées.':j.cancelled!==undefined?j.cancelled+' sorties annulées.':j.updated!==undefined?j.updated+' sorties modifiées.':'Événement enregistré. Synchronisation Discord planifiée.');try{await load()}catch{E('Modification enregistrée, actualisation indisponible.')}return true}catch(e){E(e.message);return false}finally{working.current=false;B(false)}}
 function chooseCharacter(action){if(working.current)return;E('');K(action)}
 async function confirmCharacter(character_id){if(!picker||working.current)return;const ok=await post(picker.mode==='change'?{action:'character',id:picker.id,character_id}:{action:'reply',id:picker.id,answer:'yes',character_id});if(ok)K(null)}
 function askConfirmation(action){if(working.current)return;E('');C(action)}
 async function confirmAction(){if(!confirmation||working.current)return;const ok=await post({action:confirmation.action,id:confirmation.id});if(ok)C(null)}
 const all=data?.events||[];const now=Date.now();
 const upcoming=all.filter(e=>e.status==='open'&&new Date(e.starts_at).getTime()>now).sort((a,b)=>a.starts_at.localeCompare(b.starts_at));
 const listed=tab==='upcoming'?upcoming:tab==='mine'?upcoming.filter(e=>e.owner_id===data.me||e.replies.some(r=>r.user_id===data.me&&['yes','maybe','wait'].includes(r.answer))):all.filter(e=>!upcoming.includes(e)).sort((a,b)=>b.starts_at.localeCompare(a.starts_at));
 return <div className="events-page"><article className="event-toolbar"><nav aria-label="Événements">{[['upcoming','À venir'],['mine','Mes sorties'],['history','Historique']].map(([key,title])=><button key={key} className={tab===key?'selected':''} onClick={()=>T(key)}>{title}{key==='upcoming'&&<small>{upcoming.length}</small>}</button>)}</nav><button disabled={busy||!data} onClick={()=>{E('');F(newDraft())}}>+ Créer un événement</button></article>
 {err&&<p role="alert" className="error">{err}</p>}{notice&&<p role="status" className="notice">{notice}</p>}
 {confirmation&&<EventConfirmDialog request={confirmation} busy={busy} error={err} onDismiss={()=>{if(!working.current){C(null);E('')}}} onConfirm={confirmAction}/>}
 {picker&&<CharacterPicker key={picker.id+picker.mode} request={picker} characters={data?.characters||[]} busy={busy} error={err} onDismiss={()=>{if(!working.current){K(null);E('')}}} onConfirm={confirmCharacter}/>}
 {draft&&<EventForm key={draft.id||draft.request_id} draft={draft} setDraft={F} characters={data?.characters||[]} busy={busy} close={()=>F(null)} post={post}/>}
 {!data&&!err&&<article>Chargement des événements…</article>}
 {data&&(!listed.length?<article className="event-empty">{tab==='upcoming'?'Aucune sortie à venir.':tab==='mine'?'Aucune participation à venir.':'Aucun événement passé ou annulé.'}</article>:listed.map(e=><EventCard key={e.id} e={e} me={data.me} staff={data.role==='staff'} history={tab==='history'} busy={busy} post={post} requestConfirmation={askConfirmation} chooseCharacter={chooseCharacter} edit={x=>{E('');F(x);window.scrollTo({top:0,behavior:'smooth'})}}/>))}
 </div>;
}
