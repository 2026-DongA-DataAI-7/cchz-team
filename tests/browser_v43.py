"""Independent browser smoke test for v4.3. Run from repository root."""
import os, tempfile, time, subprocess, hashlib, secrets, json, base64, io
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
base='http://127.0.0.1:18769'
errors=[]
def page():
    p=browser.new_page(viewport={'width':1360,'height':920}); p.set_default_timeout(7000)
    p.on('pageerror',lambda e:errors.append(str(e))); return p
def call(p,path,data=None):
    r=p.request.fetch(base+'/api/'+path,method='GET' if data is None else 'POST',data=data)
    assert r.ok,(path,r.status,r.text()[:180]); return r.json()
def create(name,partner=False):
    p=page(); u=dict(id=name,password='BrowserTest43',nickname=name,email=name+'@example.test',terms=True,privacy=True)
    if partner:u.update(kind='partner',company=name,representative='테스트',opened='2022-12-15',sector='공방',address='경주',number='1234567890')
    mobile='010'+str(__import__('secrets').randbelow(90000000)+10000000)
    challenge=call(p,'phone/start',dict(mobileNum=mobile))
    assert challenge['demo']
    u['phoneProof']=call(p,'phone/check',dict(mobileNum=mobile,challenge=challenge['challenge']))['proof']
    r=call(p,'register',u); call(p,'verify',dict(token=r['devLink'].split('#verify=')[1],password=u['password']))
    if partner:call(admin,'admin/decision',dict(id=r['request'],action='approve'))
    return p,call(p,'login',u)
def img(color):
    b=io.BytesIO(); Image.new('RGB',(80,80),color).save(b,format='JPEG'); return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
with tempfile.TemporaryDirectory() as tmp:
    cred=Path(tmp)/'hash.json'; salt=secrets.token_hex(16); secret=secrets.token_hex(14)
    cred.write_text(json.dumps({'salt':salt,'hash':hashlib.scrypt(secret.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()}))
    srv=subprocess.Popen(['node','apps/api/src/server.js'],env={**os.environ,'PORT':'18769','ADMIN_CREDENTIAL_FILE':str(cred),'TAG_STORE_PATH':str(Path(tmp)/'tags.json'),'DATA_MODE':'demo','NTS_SERVICE_KEY':''},stdout=subprocess.DEVNULL)
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
            admin=page(); call(admin,'login',dict(area='admin',id='showmethemoney',password=secret))
            shop,biz=create('craft43',True); user,who=create('member43')
            call(shop,'partner/entry',dict(category='공방',name='검증용 공방',address='경주',region='경주',description='소개 문장',cover=img('red'),photos=[img('blue'),img('green')],submit=True,products=[dict(type='체험',title='물레',price=30000,duration=60)]))
            admin.goto(base+'/admin'); admin.get_by_role('button',name='콘텐츠 검토',exact=True).click()
            admin.wait_for_selector('.reviewQueue43'); assert admin.locator('.reviewQueue43 img').count()==1
            assert admin.locator('.reviewQueue43 img').bounding_box()['height']<=65
            admin.locator('.reviewQueue43 input').fill('없는 이름'); assert not admin.locator('.reviewQueue43 img').count()
            admin.locator('.reviewQueue43 input').fill('검증용'); admin.get_by_role('button',name='상세 검토',exact=True).click()
            admin.wait_for_selector('.reviewDetail43'); assert admin.locator('.reviewThumbnail43').count()==3
            admin.get_by_role('button',name='다음 이미지',exact=True).first.click(); assert '2 / 3' in admin.locator('.reviewImageNav43').first.inner_text()
            admin.get_by_role('button',name='이미지 확대').click(); admin.wait_for_selector('.reviewLightbox43[open]'); admin.locator('.reviewLightbox43').get_by_role('button',name='닫기').click()
            admin.locator('.reviewDecision43').get_by_role('button',name='승인',exact=True).click(); admin.locator('.dialog391').get_by_role('button',name='승인',exact=True).click()
            admin.wait_for_function("document.querySelector('.reviewDetail43 .reviewState43')?.textContent==='게시 승인'")
            assert call(admin,'admin/overview')['entries'][0]['state']=='게시 승인'
            print('moderation: compact list, search, gallery, approval OK')
            user.goto(base+'/#support'); user.wait_for_selector('.supportTickets43 form'); assert not user.locator('.memberEvents43').count()
            user.locator('.supportTickets43 textarea').fill('검증 문의'); user.get_by_role('button',name='문의 등록').click(); user.locator('.supportTickets43').get_by_text('검증 문의',exact=True).wait_for()
            ticket=call(user,'inbox')['tickets'][0]; call(admin,'admin/answer',dict(id=ticket['id'],text='검증 답변'))
            user.reload(); user.wait_for_selector('.badge42'); user.locator('.badge42').click(); user.wait_for_selector('.memberEvents43'); assert not user.locator('.supportTickets43').count()
            user.locator('.memberEvents43 article').filter(has_text='답변').first.locator('button').first.click(); user.wait_for_selector('.ticketTarget43'); assert '검증 답변' in user.locator('.ticketTarget43').inner_text()
            assert not user.locator('.memberEvents43').count(); assert not errors,errors
            print('member: support form separate, reply notification opens correct ticket OK')
    finally:
        srv.terminate();srv.wait(timeout=10)
