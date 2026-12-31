"""Rebuild the V21 local preview and the independently loadable MySQL rows."""
from collections import Counter, defaultdict
from pathlib import Path
import csv, hashlib, json, math, os, re, sys, tempfile

ROOT=Path(__file__).resolve().parents[1]
SRC=Path(os.getenv('DATA_DIR') or ROOT/'data/v21')
DEST=ROOT/'data/processed'
GROUPS=['관광지','공방/주조','숙소','음식','스토어']
MAP={'2':1,'4':1,'18':1,'19':1,'20':2,'7':3,'8':3,'5':4,'3':5,'21':5}
MENUS={'공방':'공방/주조','굿즈':'스토어'}
SUB={'박물관·전시':'박물관/전시','양조장':'전통주/양조장','전통주':'전통주/양조장','공연/축제':'공연·축제','공방체험':'공방 체험','관광기념품':'소장거리·관광기념품'}
ORDER='category source region tag_group tag tag_term tag_group_mapping content content_detail content_image content_item content_tag'.split()
def check(ok,why):
    if not ok: raise ValueError(why)
def canonical(x): return json.dumps(x,ensure_ascii=False,separators=(',',':'),allow_nan=False)
def sha(b): return hashlib.sha256(b).hexdigest()
def read(p):
    with p.open(encoding='utf-8-sig',newline='') as f:
        for n,r in enumerate(csv.DictReader(f),2):
            check(None not in r and None not in r.values(),(p,n))
            yield {k:(v if v!='' else None) for k,v in r.items()}
def index(rows,key):
    out={}
    for r in rows:
        v=r[key];check(v and v not in out,(key,v));out[v]=r
    return out
def vectors(items):
    docs=[Counter([t.lower() for t in i['tags']]+re.findall(r'\w+',(i['description'] or '').lower())) for i in items]
    df=Counter(t for d in docs for t in d)
    vocabulary=sorted(df); idx={t:k for k,t in enumerate(vocabulary)}
    idf=[math.log((1+len(items))/(1+df[t]))+1 for t in vocabulary]
    vec={}
    for i,d in zip(items,docs):
        v={idx[t]:n*idf[idx[t]] for t,n in d.items()}
        length=math.sqrt(sum(x*x for x in v.values())) or 1
        vec[i['id']]={k:round(v[k]/length,10) for k in sorted(v)}
    return dict(vocabulary=vocabulary,idf=idf,vectors=vec,tokenizer='whole-tags+word-tokens-v1')
def write(name,data):
    with tempfile.NamedTemporaryFile(dir=DEST,delete=False) as f:f.write(data.encode())
    os.replace(f.name,DEST/name)
def main():
    final=SRC/'FINAL'
    files=list((final/'tables').glob('*.csv'))
    qa=list(read(SRC/'QA/검증결과.csv'))
    check(qa and all(r['result']=='PASS' and r['invalid_count']=='0' for r in qa),'QA failed')
    t={p.stem:list(read(p)) for p in sorted(files)}
    counts={k:len(v) for k,v in t.items()}
    check({k for k,v in counts.items() if v}==set(ORDER),'Unexpected nonempty tables')
    summary=json.loads((SRC/'QA/요약.json').read_text(encoding='utf-8-sig'))
    check(sum(counts.values())==summary['물리행수'] and len(files)==summary['물리테이블'],'QA totals')
    cat=json.loads((final/'web/catalog.json').read_text(encoding='utf-8-sig'))
    places=index(cat['places'],'content_id')
    tags=index(t['tag'],'tag_id')
    kw=index(cat['keywords'],'tag_id')
    menu=index(read(final/'메뉴분류.csv'),'ID')
    content=index(t['content'],'content_id')
    index(t['content'],'service_id');index(places.values(),'service_id')
    check(set(content)==set(menu) and set(places)=={k for k,m in menu.items() if m['상태']=='독립'},'menu mismatch')
    check(len(content)==summary['콘텐츠'] and len(places)==summary['독립검색'],'QA content')
    detail=index(t['content_detail'],'content_id')
    src=index(t['source'],'source_id')
    images=Counter(x['content_id'] for x in t['content_image'])
    image_rows=defaultdict(list)
    for x in sorted(t['content_image'],key=lambda x:(int(x['sort_order']),int(x['image_id']))):
        check(x['content_id'] in content,('image owner',x['image_id']))
        image_rows[x['content_id']].append(dict(url=x['image_ref'],source=x['image_source'],rights=x['rights'],reference=x['is_reference']=='1',order=int(x['sort_order']),id=x['image_id']))
    links=defaultdict(list); groups=defaultdict(list)
    for x in t['content_tag']:
        if x['is_detached']=='0': links[x['content_id']].append(x['tag_id'])
    for x in t['tag_group_mapping']: groups[x['tag_id']].append(int(x['group_id']))
    check(set(kw)=={x['tag_id'] for x in t['tag_term']} and set(kw)<=set(tags),'keywords')
    registry=dict(groups=[dict(id=int(g['group_id']),name=g['name']) for g in t['tag_group']],nextGroup=7,
        nextId=max(map(int,tags))+1,tags=[dict(id=int(k),name=x['tag_name'],aliases=[],translations={'en':'','ja':''},groups=groups[k],
        active=x['use_yn']=='Y' and kw.get(k,{}).get('상태')!='0건 숨김',selectable=kw.get(k,{}).get('노출후보')=='Y') for k,x in tags.items()])
    import subprocess
    tree=json.loads(subprocess.check_output(['node','--input-type=module','-e','import {tree} from "./apps/web/src/shared/categories.js"; console.log(JSON.stringify(tree))'],cwd=ROOT,encoding='utf8'))
    # DB는 아직 이전 분류 이름을 쓴다. 화면에 쓰는 이름은 읽을 때 바꾼다.
    del tree['액티비티']
    tree['공방/주조']=['공방','공방 체험','전통주/양조장'];tree['관광지'].append('공연·축제')
    byGroup=Counter(); cross=Counter(); pending=[]; items=[]; mismatch=[]; extra=[]; mapping={}
    approved={}
    if '--approved-coordinates' in sys.argv:
        approved=index((x for x in json.loads((ROOT/'data/local/coordinates.review.json').read_text()) if x.get('approved') is True),'id')
    for k,c in content.items():
        m=menu[k];sid=c['service_id']; old=c['category_id']
        check(m['서비스ID']==sid and m['신규category_id']==old and c['is_demo']=='0',('identity',k))
        group=GROUPS[MAP[old]-1]; cross[old+'→'+group]+=1
        check(not m['웹대분류'] or group==m['웹대분류'],('group',k))
        orig=m['subcategory_후보'] or c['subcategory']
        sub=SUB.get(orig,orig)
        mapping[k]=[old,c['subcategory'],orig]
        if sub not in tree[group]:
            if orig:pending.append([sid,group,orig])
            sub=None
        c.update(category_id=str(MAP[old]),subcategory=sub)
        if sid in approved:
            a=approved.pop(sid);j=a['selected']
            check(k in places and c['address'] and c['address']==a['address'] and not c['latitude'] and not c['longitude'] and type(j)==int and 0<=j<len(a['matches']),sid)
            xy=a['matches'][j]
            check(32<=xy['lat']<=40 and 123<=xy['lng']<=133,sid)
            c.update(latitude=str(xy['lat']),longitude=str(xy['lng']))
        lat,lng=[float(c[f]) if c[f] else None for f in ('latitude','longitude')]
        check((lat is None and lng is None) or (lat is not None and lng is not None and -90<=lat<=90 and -180<=lng<=180 and (lat or lng)),('coordinates',k))
        if k not in places:continue
        p=places[k];d=detail.get(k,{})
        menus=[MENUS.get(x,x) for x in p['menus']]
        check(p['service_id']==sid and group in menus and set(menus)<=set(tree),('catalog',k))
        byGroup[group]+=1
        if set(p['tag_ids'])!=set(links[k]):mismatch.append(k)
        if set(p['tag_ids'])!=set(links[k])&set(kw):extra.append(k)
        def flag(field):return {None:None,'1':True,'0':False}[d.get(field)]
        walk,res=flag('walk_in'),flag('reservation_visit')
        price=d.get('display_price_krw')
        items.append(dict(id=sid,name=c['content_name'],category=group,originalCategory=c['original_category'],subcategory=sub,
            menus=menus,menuDetails=p['subcategories'],normalized=True,region=c['region_text'] or '',address=c['address'],lat=lat,lng=lng,
            description=c['description'] or '',tags=[tags[v]['tag_name'] for v in links[k]],webTagIds=p['tag_ids'],
            hours=d.get('opening_hours'),phone=d.get('phone'),website=d.get('website_url'),displayPrice=int(price) if price is not None else None,
            walkIn=walk,reservationVisit=res,visit='상시' if walk else '예약' if res else '미확인',image=None,
            **(dict(sourceImages=image_rows[k]) if k in image_rows else {}),
            operation={'open':'정상 영업','unknown':'미확인','closed':'폐업','temporary_closed':'휴업'}[c['operating_status']],
            source=src.get(c['source_id'],{}).get('source_name'),sourceId=c['source_record_id'],active=True,demo=False))
    check(not approved,'Unmatched approved coordinates')
    t['category']=[dict(category_id=str(i),category_name=g,sort_order=str(i)) for i,g in enumerate(GROUPS,1)]
    def missing(ids):
        return {**{f:sum(content[k][f] is None for k in ids) for f in ['latitude','longitude','address','description']},
            'image':sum(k not in images for k in ids),'detail':sum(k not in detail for k in ids)}
    audit=dict(source={str(p.relative_to(SRC)):sha(p.read_bytes()) for p in sorted(SRC.rglob('*')) if p.is_file() and ('RAW' not in p.parts and 'CLEAN' not in p.parts)},
        qa=len(qa),counts=counts,groups=byGroup,cross=cross,preview=len(items),multi=sum(len(i['menus'])>1 for i in items),
        withheld=len(content)-len(items),allMissing=missing(content),previewMissing=missing(places),
        rights=Counter(x['rights'] or '(blank)' for x in t['content_image']),reference=Counter(x['is_reference'] for x in t['content_image']),
        statuses=Counter(c['publication_status'] for c in content.values()),recommend=Counter(c['recommend_yn'] for c in content.values()),
        priceMissing=sum(x['price_krw'] is None for x in t['content_item']),priceZero=sum(x['price_krw']=='0' for x in t['content_item']),
        webCandidates=sum(x['selectable'] for x in registry['tags']),tagMismatch=len(mismatch),extraKeywords=extra,unresolved=len(pending),
        subcategories=Counter(i['subcategory'] or '(미지정)' for i in items))
    print({k:v for k,v in audit.items() if k not in ('source','counts')})
    tables=canonical({k:t[k] for k in ORDER})
    subprocess.run(['node','scripts/import-final-csv.js','--validate-stdin'],input=tables.encode(),cwd=ROOT,check=True)
    payload=canonical(dict(items=items,registry=registry,preview=True,**vectors(items)))
    DEST.mkdir(exist_ok=True)
    audit.update(rowsHash=sha(tables.encode()),version=sha(payload.encode()))
    write('rows.json',tables)
    write('mapping.json',canonical(dict(original=mapping,review=pending)))
    write('audit.json',json.dumps(audit,ensure_ascii=False,indent=2))
    write('bundle.json',canonical(dict(version=audit['version'],payload=payload)))
if __name__=='__main__':main()
