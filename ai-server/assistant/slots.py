import re
REGIONS='서울 부산 대구 인천 광주 대전 울산 세종 경기 강원 충북 충남 전북 전남 경북 경남 제주 경주 전주 영월 강릉 여수 순천 담양 안동 영주 수원 진주 공주 부여 목포 해남 진도 속초 춘천 원주 포항 통영 거제 군산 문경 나주 제주도 서귀포 완도 광양 남원 보성 용인 성남 고양 가평 파주 양평 정선 평창 경기도 강원도 충청남도 충청북도 전라남도 전라북도 경상남도 경상북도'.split()
WORDS={
 'companions':{'아이':'아이(?:들)?|자녀|어린이','부모님':'부모님|부모','가족':'가족','연인':'여자친구|남자친구|연인|애인','친구':'친구','혼자':'혼자'},
 'needs':{'적게 걷기':'많이못걸|오래못걸|적게걷|걷기힘|걷기어려|많이걷기힘|많이걷지못|걷는게힘|걷는걸줄|도보최소','실내':'실내','조용한 곳':'조용한|조용히|한적한'},
 'likes':{x:x for x in '한정식 한옥 사찰 박물관 카페 한식 공방 전통주 전시 미술관 한복 궁궐 야경 바다 산책 디저트 도자기 템플스테이 전통시장'.split()}}
def extract(messages):
    d=dict(region=None,duration=None,companions=[],needs=[],likes=[],avoid=[])
    for msg in messages:
        t=re.sub(r'\s+','',msg)
        if re.search('조건초기화|다잊고|처음부터다시',t):
            d=dict(region=None,duration=None,companions=[],needs=[],likes=[],avoid=[])
        for field,p in [('region','|'.join(sorted(REGIONS,key=len,reverse=True))),('duration','반나절|당일치기|1박2일|2박3일')]:
            for m in re.finditer(p,t):
                after=t[m.end():]
                if after.startswith(('에서출발','출발','처럼','같은','말고','빼고','제외','말구')):
                    if d[field]==m[0]: d[field]=None
                    continue
                d[field]=m[0].replace('박','박 ')
        for field,vocab in WORDS.items():
            for m in re.finditer('|'.join(vocab.values()),t):
                val=next(k for k,v in vocab.items() if re.fullmatch(v,m[0]))
                tail=t[m.end():]
                if val=='아이' and tail.startswith(('디','스크림','돌')):continue
                neg=re.match(r'(?:은|는|이|가|을|를|랑|과|와|도)?(?:이번엔|같이)?(?:안가|안와|못가|빼|말고|제외|싫|피하|피해|피할|별로|안좋아|아니|필요없|말구|없어도)',tail)
                if field=='likes':
                    dest='avoid' if neg else 'likes'
                    other='likes' if neg else 'avoid'
                    if val in d[other]:d[other].remove(val)
                    if val not in d[dest]:d[dest].append(val)
                elif neg:
                    if val in d[field]:d[field].remove(val)
                else:
                    if field=='companions':
                        if val=='혼자':d[field]=[]
                        elif '혼자' in d[field]:d[field].remove('혼자')
                    if val not in d[field]:d[field].append(val)
    return d
