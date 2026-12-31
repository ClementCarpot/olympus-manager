export const currentMonth=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',year:'numeric',month:'2-digit'}).format(new Date());
export const validMonth=m=>typeof m==='string'&&/^20\d\d-(0[1-9]|1[0-2])$/.test(m)&&m<=currentMonth();
export const norm=s=>s.trim().toLowerCase();
export function points(outcome,duration,defenders,attackers,guild){
 if(!['victory','defeat'].includes(outcome)||!Number.isInteger(duration)||duration<1||duration>86400||!Number.isInteger(defenders)||defenders<1||defenders>7||!Number.isInteger(attackers)||attackers<1||attackers>8||!['Olympus','Olympus Academy'].includes(guild))throw Error('Barème : données invalides');
 return guild==='Olympus Academy'?(outcome==='victory'?2:1):outcome==='defeat'?Math.min(5,Math.floor(duration/600)+1):defenders-attackers>=3?1:defenders>=attackers?3:5;
}
export function ranking(fights){const map=new Map();for(const f of fights){for(const p of f.result.players){const r=map.get(p.owner_id)||{id:p.owner_id,name:p.member_name,points:0,fights:0,wins:0};r.name=p.member_name;r.points+=p.points;r.fights++;r.wins+=Number(f.result.outcome==='victory');map.set(p.owner_id,r)}}return [...map.values()].sort((a,b)=>b.points-a.points||a.name.localeCompare(b.name,'fr')||a.id.localeCompare(b.id)).map((r,i,all)=>({...r,rank:i&&r.points===all[i-1].points?all.findIndex(x=>x.points===r.points)+1:i+1}));}
