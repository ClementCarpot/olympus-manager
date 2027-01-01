export const classLabels={cra:'Crâ',ecaflip:'Ecaflip',eniripsa:'Eniripsa',enutrof:'Enutrof',feca:'Féca',iop:'Iop',osamodas:'Osamodas',pandawa:'Pandawa',sacrieur:'Sacrieur',sadida:'Sadida',sram:'Sram',xelor:'Xélor'};
export const classLabel=c=>Object.hasOwn(classLabels,c)?classLabels[c]:'À définir';
export const participating=a=>a==='yes'||a==='wait';
export function composition(replies){
 const counts=new Map();
 for(const r of replies||[])if(r.answer==='yes'){
  const key=Object.hasOwn(classLabels,r.class)?r.class:null;
  counts.set(key,(counts.get(key)||0)+1);
 }
 return [...counts].sort((a,b)=>a[0]===null?1:b[0]===null?-1:b[1]-a[1]||classLabel(a[0]).localeCompare(classLabel(b[0]),'fr')).map(([key,count])=>({key,label:classLabel(key),count}));
}
