import os
from pathlib import Path
import gzip,json,re
from collections import defaultdict
from slots import REGIONS
menus={'관광지':'관광지','액티비티':'공방/주조','숙소':'숙소','음식':'음식','스토어':'스토어'}
with gzip.open(Path(os.environ['RANI_CATALOG']).expanduser(),'rt') as f:
    db={int(k):v for k,v in json.load(f).items()}
alias=dict(zip('서울특별시 부산광역시 강원도 강원특별자치도 경기도 충청남도 충청북도 전라남도 전라북도 경상남도 경상북도 제주도 제주특별자치도'.split(),'서울 부산 강원 강원 경기 충남 충북 전남 전북 경남 경북 제주 제주'.split()))
provinces={d[3] for d in db.values()}
def area(r,x):
    x=alias.get(x,x)
    return r[3]==x or any(w==x or w in (x+'시',x+'군',x+'구') for w in r[4].split()[:3])
def merge(a,b,q,text,c,menu,skip,k):
    scores=defaultdict(float);rows={}
    for group in (a,b):
        for j,row in enumerate(group):
            i=int(row['content_id'])
            if i in skip or i not in db:continue
            r=db[i]
            if row['service_id']!=r[0] or (menu and menu not in r[2]):continue
            if c['category'] and menus.get(c['category']) not in r[2]:continue
            if c['region'] and not area(r,c['region']):continue
            if any(area(r,v) or menus.get(v) in r[2] or v.replace(' ','') in (r[1]+r[5]).replace(' ','') or (v in REGIONS and not r[4] and alias.get(v,v) not in provinces) for v in c['avoid']):continue
            scores[i]+=1/(61+j)
            rows.setdefault(i,row)
    terms=set(re.findall('[가-힣a-zA-Z0-9]{2,}',q+' '+text))-set(c['avoid'])
    hit={}
    for i in rows:
        r=db[i];name=r[1].replace(' ','')
        n=10*int(len(name)>1 and name in q.replace(' ',''))+sum(3*(t in name)+(t in r[5]) for t in terms)
        if n:hit[i]=n
    for j,i in enumerate(sorted(hit,key=hit.get,reverse=True)):scores[i]+=1/(61+j)
    return [rows[i] for i in sorted(rows,key=scores.get,reverse=True)[:k]]
