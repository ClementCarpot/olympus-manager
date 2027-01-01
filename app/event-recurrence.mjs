export const repeatLabels={none:'Aucune',daily:'Tous les jours',weekly:'Toutes les semaines',biweekly:'Toutes les deux semaines'};
export const recurrenceLabel={daily:'Quotidienne',weekly:'Hebdomadaire',biweekly:'Toutes les deux semaines'};
const intervals={daily:1,weekly:7,biweekly:14},DAY=86400000;
const paris=new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
function wallParts(time){
 const p=Object.fromEntries(paris.formatToParts(new Date(time)).filter(x=>x.type!=='literal').map(x=>[x.type,Number(x.value)]));
 return Date.UTC(p.year,p.month-1,p.day,p.hour,p.minute,p.second,new Date(time).getUTCMilliseconds());
}
function toInstant(wall){
 const offsets=new Set([-2,-1,0,1,2].map(n=>{const t=wall+n*DAY;return wallParts(t)-t}));
 const candidates=[...offsets].map(o=>wall-o).filter(t=>wallParts(t)===wall).sort((a,b)=>a-b);
 if(!candidates.length)throw Error('Une occurrence tombe pendant un changement d’heure. Choisis un autre horaire.');
 return candidates[0];
}
export function occurrenceAt(anchor,repeat,offset){
 if(!Object.hasOwn(intervals,repeat)||!Number.isSafeInteger(offset)||offset<0)throw Error('Récurrence invalide.');
 const start=new Date(anchor).getTime();if(!Number.isFinite(start))throw Error('Date invalide.');
 return offset===0?start:toInstant(wallParts(start)+offset*intervals[repeat]*DAY);
}
// 09:00 Paris on the event day. For starts at/before 09:00 use the preceding day.
export function publicationTime(start,repeat,now=Date.now()){
 if(!Object.hasOwn(intervals,repeat))return new Date(now).toISOString();
 const t=new Date(start).getTime(),wall=new Date(wallParts(t));
 wall.setUTCHours(9,0,0,0);
 if(wall.getTime()>=wallParts(t))wall.setUTCDate(wall.getUTCDate()-1);
 return new Date(Math.max(now,toInstant(wall.getTime()))).toISOString();
}
export function schedule(start,end,repeat='none',count=1,now=Date.now()){
 const a=Date.parse(start),b=Date.parse(end);
 if(!Number.isFinite(a)||!Number.isFinite(b)||a<=now||b<=a||b-a>DAY)throw Error('Dates ou durée invalides.');
 if(repeat==='none'){if(count!==1)throw Error('Nombre d’occurrences invalide.');}
 else if(!Object.hasOwn(intervals,repeat)||!(count==='unlimited'||Number.isInteger(count)&&count>=2&&count<=12))throw Error('Choisis entre 2 et 12 occurrences ou Sans limite.');
 const result=[],n=count==='unlimited'?1:count;
 for(let i=0;i<n;i++){
  const t=i===0?a:occurrenceAt(start,repeat,i);
  if(t>now+366*DAY)throw Error('La dernière occurrence dépasse les 12 prochains mois.');
  if(result.length&&t<Date.parse(result.at(-1).ends_at))throw Error('Les occurrences se chevauchent.');
  result.push({starts_at:new Date(t).toISOString(),ends_at:new Date(t+b-a).toISOString(),publish_at:publicationTime(t,repeat,now)});
 }
 // A 24 h event over the spring DST transition would overlap the following daily slot.
 // For an indefinite daily series, require duration <= 23 h.
 if(count==='unlimited'&&repeat==='daily'&&b-a>23*3600000)throw Error('Une série quotidienne permanente doit durer au maximum 23 heures.');
 return result;
}
// Calculate the next future slot after downtime, retaining the original Paris clock.
export function nextFutureSlot(series,now=Date.now()){
 const anchor=new Date(series.anchor_at).getTime(),step=intervals[series.recurrence];
 if(!step||!Number.isFinite(anchor))throw Error('Série invalide.');
 const estimate=Math.floor((wallParts(now)-wallParts(anchor))/(step*DAY));
 let index=Math.max(Number(series.next_index),Number(series.anchor_index)+Math.max(0,estimate));
 for(let attempts=0;attempts<5;attempts++,index++){
  let t;try{t=occurrenceAt(anchor,series.recurrence,index-Number(series.anchor_index))}catch(e){if(!String(e.message).includes('changement'))throw e;continue}
  if(t<=now)continue;
  return {index,starts_at:new Date(t).toISOString(),ends_at:new Date(t+Number(series.duration_ms)).toISOString(),publish_at:publicationTime(t,series.recurrence,now)};
 }
 throw Error('Prochaine occurrence introuvable.');
}
