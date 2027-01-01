import sharp from 'sharp';
import {fail} from './events-store';
export const MAX_IMAGE=2*1024*1024;
// Re-encode uploads as a single bounded WebP, discarding embedded metadata.
export async function decodeImage(value){
 if(value===undefined||value===null)return value;
 if(typeof value!=='string'||value.length>Math.ceil(MAX_IMAGE/3)*4+40)fail('Image trop volumineuse (2 Mo maximum).',413);
 const m=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/.exec(value);
 if(!m||m[2].length%4!==0)fail('Format image invalide (JPG, PNG ou WebP).');
 const input=Buffer.from(m[2],'base64');
 if(input.length>MAX_IMAGE||input.length===0)fail('Image trop volumineuse ou vide.',413);
 // Reject files with an unrelated signature before handing bytes to the decoder.
 const jpeg=input.length>=3&&input[0]===255&&input[1]===216&&input[2]===255;
 const png=input.length>=8&&input.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
 const webp=input.length>=12&&input.toString('ascii',0,4)==='RIFF'&&input.toString('ascii',8,12)==='WEBP';
 if(!({jpeg,png,webp}[m[1]]))fail('Format image invalide.');
 try{
  const pipeline=sharp(input,{limitInputPixels:12000000,animated:false,failOn:'warning'});
  const meta=await pipeline.metadata();
  if(meta.format!==m[1]||!meta.width||!meta.height||meta.width*meta.height>12000000||(meta.pages||1)>1)fail('Image non prise en charge.');
  const result=await pipeline.rotate().resize({width:1200,height:800,fit:'inside',withoutEnlargement:true}).webp({quality:82}).toBuffer();
  if(result.length>MAX_IMAGE)fail('Image trop volumineuse.',413);
  return result;
 }catch(e){if(e.status)throw e;fail('Image illisible ou trop grande.')}
}
