'use client';
import {useEffect,useState} from 'react';

const KEY='olympus-theme';
const EVENT='olympus-theme-change';

export default function ThemeToggle({guest=false}){
 const [dark,setDark]=useState(true);
 useEffect(()=>{
  const sync=()=>setDark(document.documentElement.dataset.theme!=='light');
  const storage=e=>{
   if(e.key!==KEY&&e.key!==null)return;
   document.documentElement.dataset.theme=e.newValue==='light'?'light':'dark';
   sync();
  };
  sync();
  window.addEventListener(EVENT,sync);
  window.addEventListener('storage',storage);
  return()=>{window.removeEventListener(EVENT,sync);window.removeEventListener('storage',storage)};
 },[]);
 function toggle(){
  const next=document.documentElement.dataset.theme==='light'?'dark':'light';
  document.documentElement.dataset.theme=next;
  try{localStorage.setItem(KEY,next)}catch{}
  window.dispatchEvent(new Event(EVENT));
 }
 return <button type="button" className={'ol-theme-switch'+(guest?' ol-guest-theme':'')} role="switch" aria-label="Thème sombre" aria-checked={dark} title={dark?'Activer le thème clair':'Activer le thème sombre'} onClick={toggle}>
  <span className="ol-theme-thumb" aria-hidden="true">
   <svg className="ol-theme-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>
   <svg className="ol-theme-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M20.9 13.35A9 9 0 0 1 10.65 3.1a9 9 0 1 0 10.25 10.25Z"/></svg>
  </span>
 </button>
}
