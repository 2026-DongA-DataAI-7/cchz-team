import { createHash } from 'node:crypto';
import { fail, record } from '../identity/index.js';
// Content-scoped moderation. Original sources stay intact; only the public projection changes.
import {kept} from '../../infrastructure/kept.js';
const decisions = kept('media_decision');
let revision=0;
export const mediaRevision=()=>revision;
const key = src => createHash('sha256').update(src).digest('hex');
import {fixtures,uiDemo} from '../../infrastructure/snapshot.js';
const craft=(fixtures||uiDemo)?(await import('../../../../../tests/fixtures/demo/art.js')).craft:()=>null;
const image = p => p.image ? '/assets/'+p.image+'.jpg' : null;
function sources(p) {
  const out = new Map();
  const add = (src, label) => {
    if (typeof src !== 'string' || !src) return;
    const id = key(src);
    if (!out.has(id)) out.set(id, { id, src, labels: [] });
    out.get(id).labels.push(label);
  };
  const post=(x,label)=>x.blocks?.forEach((b,i)=>add(b.src,label+" "+(i+1)));
  post(p,"소개 본문");
  (p.products||[]).forEach(x=>post(x,x.title));
  add(p.cover, '대표 사진');
  add(image(p), '기존 이미지');
  add(craft(p), '참고 이미지');
  (p.gallery || []).forEach((s,i) => add(s,'갤러리 '+(i+1)));
  (p.photos || []).forEach((s,i) => add(s,'상세 사진 '+(i+1)));
  (p.products || []).forEach((x,i) => add(x.image,'세부 항목 '+(i+1)+' · '+x.title));
  return [...out.values()];
}
export function projectMedia(p, admin = false) {
  const d = decisions.get(p.id);
  const list = admin || d ? sources(p) : [];
  if (!d) return admin ? {...p, media: list.map(x=>({...x,hidden:false,representative:false}))} : p;
  const hidden = src => !!src && d.hidden.has(key(src));
  const selected = list.find(x=>x.id===d.representative && !d.hidden.has(x.id));
  const body=x=>x.blocks?{blocks:x.blocks.filter(b=>!hidden(b.src))}:{};
  const next = {...p,...body(p),
    ...(p.cover ? {cover:hidden(p.cover)?'':p.cover}:{}),
    ...(p.image ? {image:hidden(image(p))?'':p.image}:{}),
    ...(p.gallery ? {gallery:p.gallery.filter(s=>!hidden(s))}:{}),
    ...(p.photos ? {photos:p.photos.filter(s=>!hidden(s))}:{}),
    ...(p.products ? {products:p.products.map(x=>({...x,...body(x),image:hidden(x.image)?'':x.image}))}:{}),
    ...(hidden(craft(p)) ? {hideCraftArt:true}:{})};
  if(!next.cover && (hidden(p.cover) || hidden(craft(p)) || hidden(image(p))) && next.gallery?.length) next.cover=next.gallery[0];
  if(selected) {
    next.cover=selected.src;
    if(next.gallery?.length) next.gallery=[selected.src,...next.gallery.filter(s=>s!==selected.src)];
  }
  if(next.photoCredits)next.photoCredits=next.photoCredits.filter(x=>!hidden(x.url));
  return admin ? {...next,media:list.map(x=>({...x,hidden:d.hidden.has(x.id),representative:d.representative===x.id}))} : next;
}
export function moderateMedia(actor, current, b) {
  if(!current) fail('콘텐츠를 찾을 수 없습니다.',404);
  if(typeof b.reason!=='string'||!b.reason.trim()||b.reason.length>200) fail('수정 사유를 1~200자로 입력하세요.');
  if(!['hide','restore','representative','resetRepresentative'].includes(b.action)) fail('사진 관리 동작을 확인하세요.');
  const old=decisions.get(current.id);
  const d={hidden:new Set(old?.hidden||[]),representative:old?.representative||null};
  if(b.action!=='resetRepresentative' && !current.media?.some(x=>x.id===b.mediaId)) fail('현재 사진 목록에 없는 항목입니다. 새로고침하세요.',409);
  if(b.action==='hide') {d.hidden.add(b.mediaId); if(d.representative===b.mediaId)d.representative=null;}
  if(b.action==='restore') d.hidden.delete(b.mediaId);
  if(b.action==='representative') {if(d.hidden.has(b.mediaId))fail('공개 중지된 사진은 대표 사진으로 설정할 수 없습니다.',409);d.representative=b.mediaId;}
  if(b.action==='resetRepresentative') d.representative=null;
  decisions.set(current.id,d);
  revision++;
  record(actor,'사진 '+b.action+' · '+b.reason.trim(),current.name+' ('+current.id+')');
  return {ok:true};
}
