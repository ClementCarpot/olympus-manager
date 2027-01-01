const pad=n=>String(n).padStart(2,'0');
export const dayKey=d=>d.toISOString().slice(0,10);
export const localInput=d=>{const t=new Date(d);return new Date(t.getTime()-t.getTimezoneOffset()*60000).toISOString().slice(0,16)};
const utc=d=>new Date(d+'T12:00:00Z');
const monthFmt=new Intl.DateTimeFormat('fr-FR',{month:'long',year:'numeric',timeZone:'UTC'});
const dayFmt=new Intl.DateTimeFormat('fr-FR',{weekday:'long',day:'numeric',month:'long',year:'numeric',timeZone:'UTC'});
const capitalize=s=>s.charAt(0).toUpperCase()+s.slice(1);
export const monthLabel=m=>capitalize(monthFmt.format(utc(m+'-01')));
export const dayLabel=d=>capitalize(dayFmt.format(utc(d)));
export function moveMonth(m,amount){
 const d=utc(m+'-01');d.setUTCMonth(d.getUTCMonth()+amount);return dayKey(d).slice(0,7);
}
export function monthDays(m){
 const d=utc(m+'-01'),offset=(d.getUTCDay()+6)%7,days=[];
 for(let i=0;i<offset;i++)days.push(null);
 while(dayKey(d).slice(0,7)===m){days.push(dayKey(d));d.setUTCDate(d.getUTCDate()+1)}
 while(days.length%7)days.push(null);
 return days;
}
export function localDateAfter(value,hours){return localInput(new Date(value).getTime()+hours*3600000).slice(0,10)}
export function moveStart(draft,value){
 const start=new Date(value).getTime(),oldStart=new Date(draft.starts_at).getTime(),end=new Date(draft.ends_at).getTime();
 if(!Number.isFinite(start))return draft;
 const duration=end-oldStart;
 return {...draft,starts_at:value,ends_at:localInput(start+(Number.isFinite(duration)&&duration>0&&duration<=86400000?duration:90*60000))};
}
export function validateDates(start,end,now=Date.now()){
 const a=new Date(start).getTime(),b=new Date(end).getTime();
 if(!Number.isFinite(a)||!Number.isFinite(b))return 'Renseigne des dates valides.';
 if(localInput(a)!==start||localInput(b)!==end)return 'Cet horaire n’existe pas lors du changement d’heure.';
 if(a<=now)return 'Le début de la sortie doit être dans le futur.';
 if(a>now+366*86400000)return 'Choisis une date dans les 12 prochains mois.';
 if(b<=a)return 'La fin doit être après le début.';
 if(b-a>86400000)return 'Une sortie ne peut pas durer plus de 24 heures.';
 return '';
}
export const clockHours=Array.from({length:24},(_,i)=>pad(i));
export const clockMinutes=Array.from({length:60},(_,i)=>pad(i));
