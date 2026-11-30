import type { Brief } from '../repositories/morning-brief-repository.ts';

const truncate=(value:string,max:number)=>{const chars=Array.from(value.replace(/\s+/g,' ').trim());return chars.length>max?chars.slice(0,max-1).join('')+'…':chars.join('');};

export function briefNotification(brief: Brief) {
  const [first,...rest]=brief.items;
  // Old records may predate structured items; use their saved text without rewriting them.
  if(!first)return {title:`全球晨报｜${brief.title}`,body:truncate(brief.speechText,110),url:'/morning-brief',type:'morning_brief'};
  // The title is story 1 itself; the body continues from story 2 in page order.
  const next=rest.slice(0,3).map((item,index)=>`${index+2}. ${truncate(item.headline,32)}`).join('\n');
  return {title:truncate(first.headline,32),body:next||truncate(first.summary,110),url:'/morning-brief',type:'morning_brief'};
}
