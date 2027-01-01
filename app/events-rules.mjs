export const categories=['Donjon','Farm','PvP','Autre'];
export const validId=v=>typeof v==='string'&&/^[1-9]\d{0,17}$/.test(v);
export const validDiscordId=v=>typeof v==='string'&&/^\d{17,20}$/.test(v);
export const validUuid=v=>typeof v==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(v);
export function fields(d,now=Date.now()){
 if(typeof d.title!=='string'||!d.title.trim()||d.title.length>100||d.title.includes('\0')||typeof d.description!=='string'||d.description.length>1800||d.description.includes('\0')||!categories.includes(d.category))throw Error('Titre, catégorie ou description invalide.');
 if(d.capacity!==null&&(!Number.isInteger(d.capacity)||d.capacity<2||d.capacity>30))throw Error('Nombre de places invalide (2 à 30 ou sans limite).');
 const iso=v=>typeof v==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString()===v;
 if(!iso(d.starts_at)||!iso(d.ends_at))throw Error('Dates invalides.');
 const start=Date.parse(d.starts_at),end=Date.parse(d.ends_at);
 if(start<=now||start>now+366*86400000||end<=start||end-start>24*3600000)throw Error('Choisis une date future et une durée maximale de 24 heures.');
 return [d.title.trim(),d.category,d.description.trim(),d.starts_at,d.ends_at,d.capacity];
}
export function nextAnswer(requested,capacity,yesCount,previous){
 if(!['yes','no','maybe','remove'].includes(requested))throw Error('Réponse invalide.');
 if(requested!=='yes')return requested;
 return previous==='yes'||capacity===null||yesCount<capacity?'yes':'wait';
}
