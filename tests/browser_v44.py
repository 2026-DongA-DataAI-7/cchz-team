"""Browser smoke: admin media management and public rendering. Run from repo root."""
import os, tempfile, time, subprocess, hashlib, secrets, json, base64, io
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
base='http://127.0.0.1:18770'
errors=[]
def page():
    p=browser.new_page(viewport={'width':1360,'height':920}); p.set_default_timeout(7000)
    p.on('pageerror',lambda e:errors.append(str(e))); return p
def call(p,path,data=None):
    r=p.request.fetch(base+'/api/'+path,method='GET' if data is None else 'POST',data=data)
    assert r.ok,(path,r.status,r.text()[:180]); return r.json()
def img(color):
    b=io.BytesIO(); Image.new('RGB',(80,80),color).save(b,format='JPEG'); return 'data:image/jpeg;base64,'+base64.b64encode(b.getvalue()).decode()
with tempfile.TemporaryDirectory() as tmp:
    cred=Path(tmp)/'hash.json'; salt=secrets.token_hex(16); secret=secrets.token_hex(14)
    cred.write_text(json.dumps({'salt':salt,'hash':hashlib.scrypt(secret.encode(),salt=salt.encode(),n=16384,r=8,p=1,dklen=64).hex()}))
    srv=subprocess.Popen(['node','apps/api/src/server.js'],env={**os.environ,'PORT':'18770','ADMIN_CREDENTIAL_FILE':str(cred),'TAG_STORE_PATH':str(Path(tmp)/'tags.json'),'DATA_MODE':'demo','NTS_SERVICE_KEY':''},stdout=subprocess.DEVNULL)
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
            admin=page(); call(admin,'login',dict(area='admin',id='showmethemoney',password=secret))
            shop=page(); u=dict(id='browser44',password='BrowserTest44',nickname='browser44',email='browser44@example.test',terms=True,privacy=True,kind='partner',company='검증 공방',representative='테스트',opened='2022-12-15',sector='공방',address='경주',number='1234567890')
            mobile='010'+str(__import__('secrets').randbelow(90000000)+10000000)
            challenge=call(shop,'phone/start',dict(mobileNum=mobile))
            assert challenge['demo']
            u['phoneProof']=call(shop,'phone/check',dict(mobileNum=mobile,challenge=challenge['challenge']))['proof']
            r=call(shop,'register',u); call(shop,'verify',dict(token=r['devLink'].split('#verify=')[1],password=u['password'])); call(admin,'admin/decision',dict(id=r['request'],action='approve')); biz=call(shop,'login',u)
            red,blue=img('red'),img('blue')
            x=call(shop,'partner/entry',dict(category='공방',name='검증44공방',address='경주',region='경주',description='소개 문장',cover=red,photos=[red,blue],tags=['도자기'],submit=True,products=[dict(type='체험',title='물레',price=30000,duration=60,image=red)]))
            call(admin,'admin/publish',dict(owner=biz['id'],review=x['reviewId'],approve=True))
            admin.goto(base+'/admin'); admin.get_by_role('button',name='콘텐츠 검토',exact=True).click()
            admin.locator('section').filter(has=admin.get_by_role('heading',name='콘텐츠 관리',exact=True)).last.get_by_role('textbox').first.fill('검증44공방')
            admin.get_by_role('row').filter(has_text='검증44공방').get_by_role('button',name='수정',exact=True).click()
            admin.locator('.quality44').get_by_role('button',name='사진 관리',exact=True).click(); admin.wait_for_selector('.quality44photo'); assert admin.locator('.quality44photo').count()==2
            admin.locator('.quality44photo').first.get_by_role('button',name='사진 확대').click(); admin.wait_for_selector('.quality44viewer'); admin.locator('.quality44viewer').get_by_role('button',name='다음').click(); admin.locator('.quality44viewer').get_by_role('button',name='닫기').click()
            admin.locator('.quality44body input').fill('검증'); admin.locator('.quality44photo').first.get_by_role('button',name='공개 중지').click(); admin.locator('.quality44photo').first.get_by_role('button',name='공개 복구').wait_for()
            public=page(); public.goto(base+'/place/'+x['id']); public.wait_for_selector('.gallery'); assert public.locator('.gallery img').count()==1; assert public.locator('.gallery img').first.get_attribute('src')==blue
            admin.locator('.quality44body input').fill('검증 복구'); admin.locator('.quality44photo').first.get_by_role('button',name='공개 복구').click(); admin.locator('.quality44photo').first.get_by_role('button',name='공개 중지').wait_for(); public.reload(); public.wait_for_selector('.gallery'); assert public.locator('.gallery img').count()>=2
            assert not errors,errors
            print('PASS: admin media panes, enlarged gallery, hide/restore and public detail')
    finally:
        srv.terminate();srv.wait(timeout=10)
