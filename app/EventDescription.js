'use client';
import {Fragment,useId,useRef,useState} from 'react';
import {markdownBlocks,formatSelection} from './event-markdown.mjs';

const inlineTags={bold:'strong',italic:'em',underline:'u',strike:'s'};
function Inline({nodes}){
 return nodes.map((node,i)=>{
  if(node.type==='text')return <Fragment key={i}>{node.text}</Fragment>;
  if(node.type==='code')return <code key={i}>{node.text}</code>;
  if(node.type==='boldItalic')return <strong key={i}><em><Inline nodes={node.children}/></em></strong>;
  const Tag=inlineTags[node.type];
  return <Tag key={i}><Inline nodes={node.children}/></Tag>;
 });
}
export function EventDescription({value}){
 return <div className="event-description event-markdown">{markdownBlocks(value).map((b,i)=>{
  if(b.type==='space')return <div key={i} className="event-md-space" aria-hidden="true"/>;
  if(b.type==='heading'){const H=['h4','h5','h6'][b.level-1];return <H key={i}><Inline nodes={b.content}/></H>}
  if(b.type==='ul'||b.type==='ol'){const List=b.type;return <List key={i} start={b.start}>{b.lines.map((l,j)=><li key={j}><Inline nodes={l}/></li>)}</List>}
  const Tag=b.type==='quote'?'blockquote':'p';
  return <Tag key={i}>{b.lines.map((l,j)=><Fragment key={j}>{j>0&&<br/>}<Inline nodes={l}/></Fragment>)}</Tag>;
 })}</div>;
}

const tools=[['bold','B','Gras'],['italic','I','Italique'],['underline','U','Souligné'],['strike','S','Barré'],['heading','H₂','Titre'],['list','☷','Liste à puces'],['numbered','1.','Liste numérotée'],['quote','❝','Citation'],['code','‹›','Code']];
export default function EventDescriptionEditor({value,onChange,disabled}){
 const id=useId(),field=useRef(null),[preview,P]=useState(false),[limit,L]=useState(false);
 const max=1800;
 function apply(command){
  const el=field.current;if(!el||disabled)return;
  const next=formatSelection(value,el.selectionStart,el.selectionEnd,command);
  if(next.value.length>max){L(true);return}
  L(false);onChange(next.value);
  requestAnimationFrame(()=>{if(field.current!==el)return;el.focus();el.setSelectionRange(next.start,next.end)});
 }
 return <div className="event-description-editor">
  <label htmlFor={id}>Description et prérequis (facultatif)</label>
  <div className="event-md-editor">
   <div className="event-md-toolbar" role="group" aria-label="Mise en forme de la description">
    <div className="event-md-tools">{tools.map(([command,symbol,label])=><button type="button" className={'event-md-tool md-'+command} key={command} title={label} aria-label={label} disabled={disabled||preview} onMouseDown={e=>e.preventDefault()} onClick={()=>apply(command)}>{symbol}</button>)}</div>
    <div className="event-md-tabs" role="group" aria-label="Mode de rédaction"><button type="button" aria-pressed={!preview} onClick={()=>P(false)}>Écrire</button><button type="button" aria-pressed={preview} onClick={()=>P(true)}>Aperçu</button></div>
   </div>
   {preview?<div className="event-md-preview" aria-label="Aperçu de la description">{value.trim()?<EventDescription value={value}/>:<p className="event-md-placeholder">La description apparaîtra ici.</p>}</div>:<textarea id={id} ref={field} rows={7} maxLength={max} disabled={disabled} value={value} onChange={e=>{L(false);onChange(e.target.value)}} placeholder="Ex. : 12 PA, vocal conseillé, départ à l’heure…"/>}
   <div className="event-md-footer"><small>{limit?'Limite de 1 800 caractères atteinte.':'Mise en forme compatible Discord'}</small><small className={value.length>=max?'event-md-limit':''}>{value.length} / {max}</small></div>
  </div>
 </div>;
}
