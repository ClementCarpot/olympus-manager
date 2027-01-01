'use client';
import {useEffect,useRef,useState,useId} from 'react';
import {classLabel,composition} from './event-characters.mjs';
export function CharacterSelect({characters,value,onChange,disabled,id}){
 return <select id={id} value={value??''} onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))} disabled={disabled}>
  <option value="">À définir</option>
  {characters.map(c=><option key={c.id} value={c.id}>{c.name} — {classLabel(c.class)}</option>)}
 </select>;
}
export function CharacterPicker({request,characters,busy,error,onDismiss,onConfirm}){
 const ref=useRef(null),id=useId();
 const [value,S]=useState(()=>characters.some(c=>c.id===request.character_id)?request.character_id:null);
 useEffect(()=>{const el=ref.current;if(!el.open)el.showModal();return()=>{if(el.open)el.close()}},[]);
 return <dialog ref={ref} className="event-confirm-dialog event-character-dialog" aria-labelledby={id} onCancel={e=>{e.preventDefault();if(!busy)onDismiss()}}>
  <div className="event-confirm-content"><h3 id={id}>{request.mode==='change'?'Modifier ton personnage':'Participer à la sortie'}</h3>
  <div className="event-confirm-name">{request.title}</div>
  <p>{request.mode==='change'?'Ta place et ton ordre d’inscription seront conservés.':'Choisis le personnage avec lequel tu participeras.'}</p>
  <div className="event-character-options" role="group" aria-label="Personnage">
   {characters.map(c=><label key={c.id} className={'event-character-option '+(value===c.id?'selected':'')}><input name={id} type="radio" checked={value===c.id} disabled={busy} onChange={()=>S(c.id)}/><img src={'/classes/'+c.class+'/'+(c.sex==='female'?'female':'male')+'.webp'} alt="" loading="lazy"/><span><strong>{c.name}</strong><small>{classLabel(c.class)}</small></span></label>)}
   <label className={'event-character-option '+(value===null?'selected':'')}><input name={id} type="radio" checked={value===null} disabled={busy} onChange={()=>S(null)}/><span><strong>À définir</strong><small>Choisir plus tard</small></span></label>
  </div>
  {!characters.length&&<small>Tu peux ajouter des personnages dans Mon profil.</small>}
  {error&&<p role="alert" className="event-confirm-error">{error}</p>}
  <div className="event-confirm-actions"><button type="button" className="secondary" disabled={busy} onClick={onDismiss}>Retour</button><button type="button" disabled={busy} onClick={()=>onConfirm(value)}>{busy?'Enregistrement…':request.mode==='change'?'Enregistrer':'Confirmer ma participation'}</button></div></div>
 </dialog>;
}
export function TeamComposition({replies}){
 const groups=composition(replies),total=groups.reduce((n,g)=>n+g.count,0);
 if(!total)return null;
 return <section className="event-team"><div className="event-team-head"><strong>Composition de l’équipe</strong><small>{total} inscrit{total>1?'s':''}</small></div>
 <div className="event-team-grid">{groups.map(g=><div key={g.key??'unknown'} className={'event-team-class '+(!g.key?'undefined':'')}>{g.key&&<img src={'/classes/'+g.key+'/male.webp'} alt="" loading="lazy"/>}<span>{g.label}</span><strong>{g.count}</strong></div>)}</div></section>;
}
