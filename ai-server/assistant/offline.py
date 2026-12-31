from fastapi.testclient import TestClient
import rani_v4 as m,check,asyncio
from catalog import db,merge
async def mock(data,safety):
    if safety:return {'risk': 'concern' if '너무 지쳐' in data['query'] else 'none'}
    return dict(action='search',region='',duration='',category='',companions=[],needs=[],likes=[],avoid=[],alternative=False,answer='',search_text='테스트')
async def search(q,menu):
    return [dict(content_id=i,service_id=db[i][0],score=1) for i in list(db)]
m.infer=mock;m.bge=search
with TestClient(m.app) as c:
    assert not check.check(c,check.cases)
    def post(q,**kw):return c.post('/api/bge/search',json=dict(query=q,**kw)).json()
    print(post('경주 말고 옛날 집에서 자고 싶어')['conditions'])
    print(post('그럼 1박 2일로 짜줘',history=[dict(role='user',text='부모님이랑 경주 가는데 많이 못 걸으셔')]))
    async def fail(*a):raise ValueError()
    m.infer=fail
    d=post('전주 맛집');assert d['risk'] is None and not d['results']
    print('failure blocked')
from catalog import area
def row(i):return dict(content_id=i,service_id=db[i][0],score=1)
gang=next(i for i in db if db[i][3]=='강원')
food=next(i for i in db if '한정식' in db[i][5])
for v,i in [('강원',gang),('한정식',food)]:
    assert not merge([row(i)],[],v,'',dict(region=None,category=None,avoid=[v]),None,set(),5)
assert not merge([row(gang)],[],'','',dict(region='서울',category=None,avoid=[]),None,set(),5)
assert not merge([row(gang)],[],'','',dict(region=None,category=None,avoid=[]),None,{gang},5)
print('metadata exclusions OK')
