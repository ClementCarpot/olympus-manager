'use client';
import {useEffect,useId,useRef,useState} from 'react';
import {monthLabel,dayLabel,moveMonth,monthDays,localInput,clockHours,clockMinutes} from './event-dates.mjs';

export default function EventDateTime({label,value,onChange,minDay,maxDay,disabled}){
 const day=value.slice(0,10),hour=value.slice(11,13),minute=value.slice(14,16);
 const today=localInput(Date.now()).slice(0,10);
 const [open,setOpen]=useState(false),[month,setMonth]=useState(day.slice(0,7));
 const root=useRef(null),trigger=useRef(null),id=useId();
 const canPick=d=>d>=minDay&&d<=maxDay;
 function close(focus=false){setOpen(false);if(focus)trigger.current?.focus()}
 useEffect(()=>{
  if(!open)return;
  function outside(e){if(!root.current?.contains(e.target))setOpen(false)}
  function escape(e){if(e.key==='Escape'){e.preventDefault();setOpen(false);trigger.current?.focus()}}
  document.addEventListener('pointerdown',outside);document.addEventListener('keydown',escape);
  return()=>{document.removeEventListener('pointerdown',outside);document.removeEventListener('keydown',escape)};
 },[open]);
 function choose(d){onChange(d+'T'+hour+':'+minute);close(true)}
 return <div className="event-datetime" ref={root}>
  <span className="event-date-label" id={id+'-label'}>{label}</span>
  <div className="event-datetime-fields">
   <button ref={trigger} type="button" className={'event-date-trigger'+(open?' is-open':'')} aria-label={label+' : '+dayLabel(day)} aria-expanded={open} aria-controls={id+'-calendar'} disabled={disabled} onClick={()=>{if(!open)setMonth(day.slice(0,7));setOpen(!open)}}>
    <span className="event-date-icon" aria-hidden="true"></span><span>{dayLabel(day)}</span><span className="event-date-chevron" aria-hidden="true">⌄</span>
   </button>
   <div className="event-clock" role="group" aria-label={'Heure de '+label.toLowerCase()}>
    <select aria-label={label+' : heures'} value={hour} disabled={disabled} onChange={e=>onChange(day+'T'+e.target.value+':'+minute)}>{clockHours.map(h=><option key={h}>{h}</option>)}</select>
    <span aria-hidden="true">:</span>
    <select aria-label={label+' : minutes'} value={minute} disabled={disabled} onChange={e=>onChange(day+'T'+hour+':'+e.target.value)}>{clockMinutes.map(m=><option key={m}>{m}</option>)}</select>
   </div>
  </div>
  {open&&<div className="event-calendar" id={id+'-calendar'} role="group" aria-label={'Calendrier '+label.toLowerCase()}>
   <div className="event-calendar-nav">
    <button type="button" aria-label="Mois précédent" disabled={month<=minDay.slice(0,7)} onClick={()=>setMonth(m=>moveMonth(m,-1))}>‹</button>
    <strong aria-live="polite">{monthLabel(month)}</strong>
    <button type="button" aria-label="Mois suivant" disabled={month>=maxDay.slice(0,7)} onClick={()=>setMonth(m=>moveMonth(m,1))}>›</button>
   </div>
   <div className="event-calendar-grid">
    {['Lu','Ma','Me','Je','Ve','Sa','Di'].map(w=><span className="event-weekday" key={w}>{w}</span>)}
    {monthDays(month).map((d,i)=>d?<button type="button" key={d} disabled={disabled||!canPick(d)} aria-label={dayLabel(d)} aria-pressed={d===day} aria-current={d===today?'date':undefined} className={'event-day'+(d===day?' selected':'')+(d===today?' today':'')} onClick={()=>choose(d)}>{Number(d.slice(8))}</button>:<span key={'blank'+i}/>)}
   </div>
   <div className="event-calendar-foot"><button type="button" disabled={disabled||!canPick(today)} onClick={()=>choose(today)}>Aujourd’hui</button><button type="button" onClick={()=>close(true)}>Fermer</button></div>
  </div>}
 </div>
}
