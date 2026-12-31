import re
def edit(q,draft):
    t=re.sub(r'\s','',q)
    ask=('ask','어느 날짜의 몇 번 장소를 어떻게 바꿀까요?',{})
    if re.fullmatch(r'(일정)?(을)?(처음부터다시|초기화)(해줘|짜줘)?[.!?]*',t):
        return ('plan_reset','일정을 처음부터 다시 시작할게요.',{})
    days=re.findall(r'(\d+)일차',t)
    u=re.sub(r'\d+일차[는은에]?',' ',t)
    nums=[int(i) for group in re.findall(r'(\d+(?:[,、및와과]\d+)*)번',u) for i in re.findall('[0-9]+',group)]
    if nums:
        if not draft:return ask
        if re.search('빼|삭제|제거',t) and re.search('말고|바꿔|교체|번만',t):return ask
        if '번만' in t or '남겨' in t:return 'plan_keep','고르신 번호만 남겨 볼게요.',dict(numbers=nums)
        if re.search('빼|삭제|제거',t):return 'plan_remove','선택한 번호를 일정에서 뺄게요.',dict(numbers=nums)
        replace=re.search(r'번(?:말고|을|를|대신)([가-힣]{1,15}?)(?:으로|로)?(?:바꿔줘|바꿔|교체해줘|해줘)?[.!?]*$',t)
        if replace and replace[1] not in ('다른데','다른곳','다른거','그거'):
            return 'plan_replace','요청하신 종류로 바꿀 곳을 찾아볼게요.',dict(numbers=nums,want=replace[1])
        return ask
    if re.search('너무많|줄여|줄이자',t):
        if not draft or len(days)>1:return ask
        return 'plan_reduce','방문할 장소 수를 줄여 볼게요.',dict(day=int(days[0]) if days else None)
    if re.search('짜줘|짜주|계획세워|일정만들|일정부탁|일정짜|여행가고싶|코스짜',t):
        return 'plan_new','말씀하신 조건으로 일정 초안을 준비할게요.',{}
    if re.fullmatch('아니[,，]?그거말고[.!?]*',t):return ask
    if re.search('졸리다|졸려',t):return 'chat','피곤하신가 봐요. 잠시 쉬어 가셔도 좋아요.',{}
    return None
