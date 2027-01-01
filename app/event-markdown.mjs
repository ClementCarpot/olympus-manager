// A deliberately small Markdown subset, rendered as React text/elements, never HTML.
const delimiters=[['***','boldItalic'],['___','boldItalic'],['**','bold'],['__','underline'],['~~','strike'],['*','italic'],['_','italic'],['`','code']];
const escapable=/[\\*_~`#>\-]/;
const word=/[\p{L}\p{N}]/u;
function escapedAt(s,i){let n=0;while(i>0&&s[--i]==='\\')n++;return n%2===1}
export function inlineMarkdown(text,depth=0){
 if(depth>=6)return [{type:'text',text}];
 let i=0,plain='',out=[];
 const flush=()=>{if(plain){out.push({type:'text',text:plain});plain=''}};
 while(i<text.length){
  if(text[i]==='\\'&&i+1<text.length&&escapable.test(text[i+1])){plain+=text[i+1];i+=2;continue}
  let matched=false;
  for(const [mark,type] of delimiters){
   if(!text.startsWith(mark,i)||i+mark.length>=text.length||/\s/.test(text[i+mark.length]))continue;
   if(mark==='_'&&i>0&&word.test(text[i-1]))continue;
   let end=text.indexOf(mark,i+mark.length);
   while(end>=0&&(escapedAt(text,end)||end===i+mark.length||/\s/.test(text[end-1])||(mark==='_'&&word.test(text[end+1]||''))))end=text.indexOf(mark,end+mark.length);
   if(end<0)continue;
   flush();const inner=text.slice(i+mark.length,end);
   out.push(type==='code'?{type,text:inner}:{type,children:inlineMarkdown(inner,depth+1)});
   i=end+mark.length;matched=true;break;
  }
  if(!matched){plain+=text[i];i++}
 }
 flush();return out;
}
export function markdownBlocks(value){
 const lines=String(value??'').replace(/\r\n?/g,'\n').split('\n'),out=[];
 let group=null;
 for(const line of lines){
  if(!line.trim()){group=null;if(out.length&&out.at(-1).type!=='space')out.push({type:'space'});continue}
  const heading=line.match(/^\s{0,3}(#{1,3})[ \t]+(.+)$/);
  const quote=line.match(/^\s{0,3}>[ \t]+(.*)$/);
  const list=line.match(/^\s*([-*]|\d+\.)[ \t]+(.+)$/);
  if(heading){group=null;out.push({type:'heading',level:heading[1].length,content:inlineMarkdown(heading[2])});continue}
  const type=quote?'quote':list?(/^\d/.test(list[1])?'ol':'ul'):'paragraph';
  const content=inlineMarkdown(quote?quote[1]:list?list[2]:line);
  if(group?.type!==type){group={type,lines:[]};if(type==='ol')group.start=parseInt(list[1],10);out.push(group)}
  group.lines.push(content);
 }
 if(out.at(-1)?.type==='space')out.pop();
 return out;
}
// Commands edit the actual selection and return its new bounds, keeping the caret usable.
export function formatSelection(value,start,end,command){
 const marks={bold:'**',italic:'*',underline:'__',strike:'~~',code:'`'};
 if(Object.hasOwn(marks,command)){
  const mark=marks[command],selected=value.slice(start,end);
  if(selected.startsWith(mark)&&selected.endsWith(mark)&&selected.length>=mark.length*2){
   const inner=selected.slice(mark.length,-mark.length);
   return {value:value.slice(0,start)+inner+value.slice(end),start,end:start+inner.length};
  }
  if(start>=mark.length&&value.slice(start-mark.length,start)===mark&&value.slice(end,end+mark.length)===mark&&end>start){
   return {value:value.slice(0,start-mark.length)+selected+value.slice(end+mark.length),start:start-mark.length,end:end-mark.length};
  }
  return {value:value.slice(0,start)+mark+selected+mark+value.slice(end),start:start+mark.length,end:end+mark.length};
 }
 const prefix={heading:'## ',list:'- ',numbered:'1. ',quote:'> '}[command];
 if(!prefix)return {value,start,end};
 const a=start===0?0:value.lastIndexOf('\n',start-1)+1;
 const upto=end>start&&value[end-1]==='\n'?end-1:end;
 const next=value.indexOf('\n',upto),b=next===-1?value.length:next;
 const lines=value.slice(a,b).split('\n'),re=command==='heading'?/^#{1,3}[ \t]+/:command==='list'?/^[-*][ \t]+/:command==='numbered'?/^\d+\.[ \t]+/:/^>[ \t]+/;
 const remove=lines.every(l=>re.test(l));
 const edited=lines.map((l,i)=>remove?l.replace(re,''):(command==='numbered'?(i+1)+'. ':prefix)+l.replace(re,'')).join('\n');
 if(start===end){const offset=edited.length-lines.join('\n').length;const caret=Math.min(a+edited.length,Math.max(a,start+offset));return {value:value.slice(0,a)+edited+value.slice(b),start:caret,end:caret}}
 return {value:value.slice(0,a)+edited+value.slice(b),start:a,end:a+edited.length};
}
