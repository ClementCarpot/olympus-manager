'use client';
import {useEffect,useId,useRef,useState} from 'react';
const classes={cra:'Crâ',ecaflip:'Ecaflip',eniripsa:'Eniripsa',enutrof:'Enutrof',feca:'Féca',iop:'Iop',osamodas:'Osamodas',pandawa:'Pandawa',sacrieur:'Sacrieur',sadida:'Sadida',sram:'Sram',xelor:'Xélor'};
const empty={name:'',class:'',sex:'male',level:'',description:'',principal:false,guild:''};
export default function StaffCharacters({member,characters,onChange,onClose}){
 const [edit,E]=useState(null),[remove,R]=useState(null),[busy,B]=useState(false),[error,X]=useState('');
 const dialogRef=useRef(null),bodyRef=useRef(null),formRef=useRef(null),titleId=useId();
 // Native dialog supplies modal semantics, keyboard focus confinement and a top-layer backdrop.
 useEffect(()=>{
  const dialog=dialogRef.current,previous=document.activeElement,root=document.documentElement;
  const oldOverflow=root.style.overflow,oldGutter=root.style.scrollbarGutter;
  const lockedGutter=window.innerWidth>root.clientWidth?'stable':oldGutter;
  root.style.scrollbarGutter=lockedGutter;root.style.overflow='hidden';
  if(!dialog.open)dialog.showModal();
  return()=>{
   if(dialog.open)dialog.close();
   root.style.overflow=oldOverflow;root.style.scrollbarGutter=oldGutter;
   if(previous?.isConnected)previous.focus({preventScroll:true});
  }
 },[]);
 const editorKey=edit===null?null:edit.id??'new';
 useEffect(()=>{
  if(editorKey===null)return;
  const frame=requestAnimationFrame(()=>{
   if(bodyRef.current)bodyRef.current.scrollTop=0;
   formRef.current?.querySelector('input')?.focus({preventScroll:true});
  });
  return()=>cancelAnimationFrame(frame);
 },[editorKey]);
 const close=()=>{if(!busy)onClose()};
 const patch=p=>E(e=>({...e,...p}));
 async function save(d){if(busy)return;B(true);X('');try{
  const r=await fetch('/api/profiles',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({...d,owner_id:member.discord_id})});
  const j=await r.json();if(!r.ok)throw Error(j.error||'Modification impossible');
  E(null);R(null);await onChange();
 }catch(e){X(e.message)}finally{B(false)}}
 return <dialog ref={dialogRef} className="staff-characters staff-characters-dialog" aria-labelledby={titleId} onCancel={e=>{e.preventDefault();close()}}>
  <header className="membership-toolbar staff-characters-header"><div><h3 id={titleId}>Personnages de {member.name}</h3><small>{characters.length} personnage{characters.length!==1?'s':''} · liés au compte Discord</small></div><button type="button" className="secondary staff-characters-close" aria-label="Fermer les personnages" title="Fermer (Échap)" disabled={busy} onClick={close}><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18"/></svg></button></header>
  <div ref={bodyRef} className="staff-characters-body">
  {error&&<p className="error" role="alert">{error}</p>}
  {!edit&&<button type="button" disabled={busy} onClick={()=>{R(null);E({...empty,principal:!characters.length})}}>+ Ajouter un personnage</button>}
  {edit&&<form ref={formRef} className="profile-form staff-character-form" onSubmit={e=>{e.preventDefault();save({action:'character',...edit,level:edit.level===''||edit.level==null?null:Number(edit.level)})}}>
   <label>Pseudo en jeu<input required maxLength={50} value={edit.name} onChange={e=>patch({name:e.target.value})}/></label>
   <label>Classe<select required value={edit.class} onChange={e=>patch({class:e.target.value})}><option value="">Choisir…</option>{Object.entries(classes).map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
   <label>Guilde<select value={edit.guild??''} onChange={e=>patch({guild:e.target.value})}><option value="">Non renseignée</option><option>Olympus</option><option>Olympus Academy</option><option value="none">Aucune des deux</option></select></label>
   <label>Sexe (illustration)<select value={edit.sex} onChange={e=>patch({sex:e.target.value})}><option value="male">Masculin</option><option value="female">Féminin</option></select></label>
   <label>Description (facultative)<textarea value={edit.description} maxLength={1000} rows={3} onChange={e=>patch({description:e.target.value})}/></label>
   <label><input type="checkbox" checked={edit.principal} onChange={e=>patch({principal:e.target.checked})}/> Personnage principal</label>
   <div className="membership-row-actions"><button disabled={busy||!edit.class}>Enregistrer</button><button type="button" className="secondary" disabled={busy} onClick={()=>E(null)}>Annuler</button></div>
  </form>}
  {!characters.length&&!edit&&<p className="membership-empty">Aucun personnage renseigné.</p>}
  <div className="profile-grid">{characters.map(c=><div className="character-card" key={c.id}><img src={'/classes/'+c.class+'/'+c.sex+'.webp'} alt={classes[c.class]||c.class}/><div><strong>{c.name}</strong><small>{classes[c.class]||c.class} · {c.guild==='none'?'Aucune des deux':c.guild||'Guilde non renseignée'}</small>{c.principal&&<small>★ Principal</small>}{c.description&&<p className="profile-bio">{c.description}</p>}{remove===c.id?<div className="membership-row-actions"><button type="button" className="danger" disabled={busy} onClick={()=>save({action:'delete',id:c.id})}>Confirmer</button><button type="button" className="secondary" disabled={busy} onClick={()=>R(null)}>Annuler</button></div>:<div className="membership-row-actions"><button type="button" className="secondary" disabled={busy} onClick={()=>{R(null);E({...c})}}>Modifier</button><button type="button" className="danger" disabled={busy} onClick={()=>R(c.id)}>Supprimer</button></div>}</div></div>)}</div>
  </div>
 </dialog>
}
