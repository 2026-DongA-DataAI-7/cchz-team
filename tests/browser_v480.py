"""Browser smoke: partner posts, formatting and public rendering. Run from repo root."""
import os, tempfile, time, subprocess, hashlib, secrets, json, base64, io
from pathlib import Path
from playwright.sync_api import sync_playwright
from PIL import Image
base='http://127.0.0.1:18780'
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
    srv=subprocess.Popen(['node','apps/api/src/server.js'],env={**os.environ,'PORT':'18780','ADMIN_CREDENTIAL_FILE':str(cred),'TAG_STORE_PATH':str(Path(tmp)/'tags.json'),'DB_MODE':'memory','NODE_TEST_CONTEXT':'1','PHONE_AUTH_PROVIDER':'octomo','OCTOMO_API_KEY':'','NTS_SERVICE_KEY':''},stdout=subprocess.DEVNULL)
    try:
        time.sleep(1)
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.getenv('CHROMIUM','/usr/bin/chromium'),args=['--no-sandbox','--disable-dev-shm-usage'])
            home=page()
            home.goto(base+'/#home')
            home.locator('.topbar .search').wait_for()
            for width in [1440,1151,1150,1024,934,900,768,701,700,520,390,360,320]:
                home.set_viewport_size({'width':width,'height':800})
                search=home.locator('.topbar .search').bounding_box()
                actions=home.locator('.topbar .header-actions').bounding_box()
                assert search['x']+search['width']<=actions['x']+0.5 or search['y']+search['height']<=actions['y']+0.5,(width,search,actions)
                assert home.locator('.topbar').evaluate('e=>e.scrollWidth<=e.clientWidth+1'),width
            home.close()
            admin=page(); call(admin,'login',dict(area='admin',id='showmethemoney',password=secret))
            shop=page(); u=dict(id='browser44',password='BrowserTest44',nickname='browser44',email='browser44@example.test',terms=True,privacy=True,kind='partner',company='검증 공방',representative='테스트',opened='2022-12-15',sector='공방',address='경주',number='1234567890')
            mobile='010'+str(__import__('secrets').randbelow(90000000)+10000000)
            challenge=call(shop,'phone/start',dict(mobileNum=mobile))
            assert challenge['demo']
            u['phoneProof']=call(shop,'phone/check',dict(mobileNum=mobile,challenge=challenge['challenge']))['proof']
            r=call(shop,'register',u); call(shop,'verify',dict(token=r['devLink'].split('#verify=')[1],password=u['password'])); call(admin,'admin/decision',dict(id=r['request'],action='approve')); biz=call(shop,'login',u)
            red=img("red")
            shop.goto(base+'/partner')
            def click(name):
                shop.get_by_role('button',name=name,exact=True).last.click()
            click('콘텐츠 관리')
            click('게시 승인 요청')
            assert '장소 이름' in shop.locator('.error480').inner_text()
            shop.get_by_label('장소 이름',exact=True).fill('검증 공방')
            shop.get_by_label('도로명 주소',exact=True).fill('서울 종로구')
            intro=shop.locator('.compose480 .text481').first
            intro.fill('사업장 소개 문장입니다. '*100)
            click('굵게')
            shop.get_by_label('글자 크기').fill('24'); shop.get_by_label('글자 크기').press('Enter')
            intro.evaluate("""e=>{const r=document.createRange(),s=getSelection();r.setStart(e.firstChild.firstChild,0);r.setEnd(e.firstChild.firstChild,3);s.removeAllRanges();s.addRange(r);e.dispatchEvent(new MouseEvent('mouseup',{bubbles:true}))}""")
            click("기울임")
            shop.get_by_label('글자 크기').fill('23'); shop.get_by_label('글자 크기').press('Enter')
            assert intro.locator('span').first.evaluate("e=>getComputedStyle(e).fontSize")=="23px"
            def photos(n):
                shop.locator('.addPhoto480 input').last.set_input_files([dict(name='photo.jpg',mimeType='image/jpeg',buffer=base64.b64decode(red.split(',')[1])) for _ in range(n)])
                shop.locator('.part480 img').nth(n-1).wait_for()
            photos(2)
            shop.get_by_label('사진 설명',exact=True).first.fill('작업실 입구')
            click('문단 추가')
            shop.locator('.part480 .text481').last.fill('마지막 문단')
            click('세부 정보')
            click('월요일'); click('화요일')
            click('체험 프로그램');click('체험 추가')
            shop.get_by_label('체험 이름').fill('물레')
            shop.locator('.compose480 .text481').first.fill('물레 체험 설명'*100)
            photos(1)
            click('스토어 상품');click('상품 추가')
            shop.get_by_label('상품 이름').fill('잔')
            shop.locator('fieldset .amount479 input').fill('35000')
            shop.get_by_label('재고').fill('3')
            shop.locator('.compose480 .text481').first.fill('찻잔 소개'*150)
            photos(1)
            shop.set_viewport_size({'width':390,'height':850})
            assert shop.locator('.compose480').evaluate('e=>e.scrollWidth<=e.clientWidth+1')
            shop.set_viewport_size({'width':1360,'height':920})
            with shop.expect_response('**/api/partner/entry') as res:click('게시 승인 요청')
            assert res.value.ok,res.value.text()[:160]
            x=res.value.json()
            assert x['info']['휴무일']=='월요일, 화요일'
            assert x['blocks'][0]['runs'][0]['italic'] and x['blocks'][0]['runs'][0]['size']==23
            assert x['blocks'][0]['runs'][1]['size']==24
            assert x['blocks'][1]['text']=='작업실 입구'
            assert x['products'][1]['price']==35000
            call(admin,'admin/publish',dict(owner=biz['id'],review=x['reviewId'],approve=True))
            public=page();public.goto(base+'/place/'+x['id'])
            public.get_by_text('작업실 입구',exact=True).first.wait_for()
            assert public.locator('.post480 img').count()>=4
            assert not errors,errors
            print('PASS Chromium partner validation, long text, formatting, images, closed days, mobile editor, submission, approval and detail')
    finally:
        srv.terminate();srv.wait(timeout=10)
