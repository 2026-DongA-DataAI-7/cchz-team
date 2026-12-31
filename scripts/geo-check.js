// Explicit live check; never logs keys. Uses public example addresses only.
import {geocode,directions,locationStatus} from '../apps/api/src/modules/location/index.js';
if(!locationStatus().restConfigured){console.error('KAKAO_REST_KEY 미설정');process.exit(1);}
console.log('JavaScript 키 설정:',process.env.KAKAO_JS_KEY?.trim()?'있음 (브라우저 확인 필요)':'없음');
let failed=0;
for(const [name,fn] of [['주소 검색',async()=>{const r=await geocode('서울특별시 중구 세종대로 110');if(!r.matches.length)throw Error('검색 결과 없음');return {matches:r.matches.length};}],...['car','walk','publictraffic','bicycle'].map(mode=>[mode,async()=>{const {meters,seconds,fallback}=await directions({mode,points:[{lat:37.5663,lng:126.9779},{lat:37.5729,lng:126.9794}]});if(fallback)throw Error('직선 추정만 가능');return {meters,seconds};}])]){try{console.log(name,'OK',await fn());}catch(e){failed++;console.error(name,'FAIL',e.message);}}
process.exitCode=failed?1:0;
