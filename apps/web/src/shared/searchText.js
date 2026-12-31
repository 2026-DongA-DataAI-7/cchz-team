// Keep compounds intact. Compare both the literal name and a particle-free form
// so that a venue whose name ends with a particle still wins an exact match.
const request = /(?:좀\s*)?(?:찾아|보여|알려|검색해|추천(?:\s*해(?:\s*보)?)?)(?:\s*(?:주세요|줘요|줘|줄래요?|주실래요?|주시겠어요|봐요?))?[.!?~…]*$/u;
const particle = /(?:에\s*대해(?:서)?|에서는|으로|에서|까지|이랑|하고|을|를|은|는|이|가|에|도|좀)$/u;
export const escapeRegExp = s => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
export const compact = value => String(value??"").normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]/gu,"");
export function keywords(value, region) {
  const raw=String(value??"").normalize("NFKC").trim().replace(/[.!?~…]+$/u,"").trim();
  const core=raw.replace(request,"").trim()||raw;
  const words=new Set([compact(raw),compact(core),compact(core.replace(particle,""))]);
  const area=compact(region);
  if(area && region!=="전체") {
    for(const word of [...words]) if(word.startsWith(area))
      words.add(word.slice(area.length).replace(/^(?:에서|의|에)/u,""));
  }
  return [...words].filter(x=>x.length>=2);
}
const normalized=new WeakMap();
export function textBoost(item, keys) {
  if(!keys.length)return 0;
  let c=normalized.get(item);
  const raw=item.name||item.content_name;
  if(!c||c.raw!==raw||c.description!==item.description){
    c={raw,description:item.description,name:compact(raw),detail:compact(item.description)};
    normalized.set(item,c);
  }
  const {name,detail}=c;
  if(keys[0]===name)return 5;
  if(keys.includes(name))return 4;
  if(keys.some(k=>name.includes(k)))return 3;
  if(keys.includes(detail))return 2;
  return keys.some(k=>detail.includes(k))?1:0;
}
