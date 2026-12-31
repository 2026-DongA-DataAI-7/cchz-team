// 리뷰, 문의, 알림, 운영 기록.
import {memberSQL,placeSQL} from "../db.js";
const iso=x=>x?new Date(x).toISOString():null;
export const reviews={
  async load(c){
    const [rows]=await c.query(`SELECT r.*,m.service_id owner,CONCAT_WS('#',m.nickname,m.nickname_code) author,m.phone_verified phone,p.service_id place,p.content_name name,b.service_id recordId
      FROM review r JOIN \`member\` m USING(member_id) JOIN content p USING(content_id) LEFT JOIN reservation b USING(reservation_id) ORDER BY r.created_at,r.review_id`);
    const [images]=await c.query("SELECT review_id,image_ref FROM review_image ORDER BY review_id,sort_order");
    const [reports]=await c.query("SELECT r.review_id,r.reason,m.service_id reporter FROM review_report r JOIN `member` m USING(member_id) ORDER BY r.report_id");
    return rows.map(r=>{
      const told=reports.filter(x=>x.review_id===r.review_id);
      return [r.service_id,{id:r.service_id,owner:r.owner,place:r.place,name:r.name,author:r.author,score:Number(r.score),text:r.review_text,
        images:images.filter(x=>x.review_id===r.review_id).map(x=>x.image_ref),recordId:r.recordId,kind:r.recordId?"예약 인증":"일반 방문",at:iso(r.created_at),verified:!!r.recordId,
        phoneVerified:!!r.phone,phoneDemo:false,reports:told.map(x=>x.reason),reporters:told.map(x=>x.reporter),hidden:!!r.is_hidden,
        ...(r.hidden_reason?{reason:r.hidden_reason}:{}),...(r.reply_text?{reply:r.reply_text}:{})}];
    });
  },
  async save(c,id,x,before){
    const values=[x.score,x.text,!!x.hidden,x.reason??null,x.reply??null];
    if(before)await c.execute("UPDATE review SET score=?,review_text=?,is_hidden=?,hidden_reason=?,reply_text=? WHERE service_id=?",[...values,id]);
    else await c.execute(`INSERT INTO review(score,review_text,is_hidden,hidden_reason,reply_text,service_id,member_id,content_id,reservation_id,created_at)
      VALUES(?,?,?,?,?,?,${memberSQL},${placeSQL},(SELECT reservation_id FROM reservation WHERE service_id=?),?)`,[...values,id,x.owner,x.place,x.recordId,new Date(x.at)]);
    const [[{review_id:key}]]=await c.execute("SELECT review_id FROM review WHERE service_id=?",[id]);
    if(JSON.stringify(before?.images)!==JSON.stringify(x.images)){
      await c.execute("DELETE FROM review_image WHERE review_id=?",[key]);
      for(const [i,src] of x.images.entries())await c.execute("INSERT INTO review_image(review_id,image_ref,sort_order) VALUES(?,?,?)",[key,src,i]);
    }
    for(let i=before?.reporters?.length||0;i<(x.reporters?.length||0);i++)
      await c.execute(`INSERT INTO review_report(review_id,member_id,reason) VALUES(?,${memberSQL},?)`,[key,x.reporters[i],x.reports[i]]);
  },
  async remove(c,id){
    for(const table of ["review_image","review_report"])await c.execute(`DELETE x FROM ${table} x JOIN review r USING(review_id) WHERE r.service_id=?`,[id]);
    await c.execute("DELETE FROM review WHERE service_id=?",[id]);
  },
};
export const tickets={
  async load(c){
    const [rows]=await c.query(`SELECT q.*,m.service_id owner,p.service_id place FROM inquiry q JOIN \`member\` m ON m.member_id=q.member_id LEFT JOIN content p USING(content_id) ORDER BY q.created_at,q.inquiry_id`);
    return rows.map(q=>[q.service_id,{id:q.service_id,owner:q.owner,placeId:q.place,status:q.status==="answered"?"답변 완료":"접수",type:q.inquiry_type==="correction"?"정보 수정":"서비스 문의",
      text:q.inquiry_text,at:iso(q.created_at),...(q.answer_text?{answer:q.answer_text,answeredAt:iso(q.answered_at)}:{})}]);
  },
  async save(c,id,x,before){
    if(!before)await c.execute(`INSERT INTO inquiry(service_id,member_id,content_id,inquiry_type,inquiry_text,created_at) VALUES(?,${memberSQL},${placeSQL},?,?,?)`,
      [id,x.owner,x.placeId,x.type==="정보 수정"?"correction":"service",x.text,new Date(x.at)]);
    if(x.answer)await c.execute("UPDATE inquiry SET status='answered',answer_text=?,answered_at=? WHERE service_id=?",[x.answer,new Date(x.answeredAt),id]);
  },
  remove:(c,id)=>c.execute("DELETE FROM inquiry WHERE service_id=?",[id]),
};
export const notices={
  async load(c){
    const [rows]=await c.query("SELECT n.*,m.service_id owner FROM notification n JOIN `member` m USING(member_id) WHERE m.account_status<>'withdrawn' ORDER BY n.notification_id");
    return rows.map(n=>{
      const id=n.service_id||"n-"+n.notification_id;
      return [id,{id,owner:n.owner,key:n.event_key,type:n.notification_type,text:n.message,target:n.target_data,at:iso(n.created_at),readAt:iso(n.read_at),suppressed:!!n.is_suppressed}];
    });
  },
  async save(c,id,x,before){
    if(before)return c.execute("UPDATE notification SET read_at=? WHERE service_id=?",[x.readAt?new Date(x.readAt):null,id]);
    await c.execute(`INSERT INTO notification(service_id,member_id,notification_type,event_key_hash,event_key,message,target_data,is_suppressed,created_at,read_at)
      VALUES(?,${memberSQL},?,UNHEX(SHA2(?,256)),?,?,?,?,?,?)`,[id,x.owner,x.type,x.key,x.key,x.text,JSON.stringify(x.target??null),x.suppressed,new Date(x.at),x.readAt?new Date(x.readAt):null]);
  },
  // 주문이 가리키는 알림은 남기고 내용만 비운다.
  async remove(c,id){
    await c.execute("UPDATE notification n JOIN store_order o USING(notification_id) SET n.is_suppressed=1,n.read_at=NULL,n.message=NULL,n.target_data=NULL WHERE n.service_id=?",[id]);
    await c.execute("DELETE n FROM notification n LEFT JOIN store_order o USING(notification_id) WHERE n.service_id=? AND o.order_id IS NULL",[id]);
  },
};
// 운영 기록은 더하기만 한다. 저장하면 메모리에서 내린다.
export const audits={
  once:true,
  load:async()=>[],
  async save(c,id,x){
    const {actor_id,actor,action,target,at,target_type,before_price,after_price,...rest}=x;
    await c.execute(`INSERT INTO audit_log(actor_id,action,target_type,target_ref,reason,change_data,created_at,before_price,after_price) VALUES(${memberSQL},?,?,?,?,?,?,?,?)`,
      [actor_id??null,String(action).slice(0,100),target_type||"app",String(target??"").slice(0,200),String(action).length>100?action:null,JSON.stringify({...rest,actor}),new Date(at),before_price??null,after_price??null]);
  },
  remove(){},
};
// 가격 표의 트리거가 남긴 줄은 같은 변경을 다시 적은 것이라 화면에는 뺀다.
// 번호만 먼저 골라 정렬하고 내용은 그 번호로 읽는다. 내용까지 정렬하면 큰 기록 한 줄이 MySQL의 정렬 메모리를 넘어 서버가 켜지지 않는다.
export async function recentAudits(c,limit=500){
  const [ids]=await c.query(`SELECT audit_id id FROM audit_log WHERE action<>'price_change' ORDER BY audit_id DESC LIMIT ${Number(limit)}`);
  if(!ids.length)return [];
  const [rows]=await c.query("SELECT a.*,m.service_id who,m.login_id login FROM audit_log a LEFT JOIN `member` m ON m.member_id=a.actor_id WHERE a.audit_id IN (?)",[ids.map(x=>x.id)]);
  // 순서는 첫 조회의 것을 쓴다. 번호를 숫자로 다시 견주면 아주 큰 번호에서 순서가 틀릴 수 있다.
  const found=new Map(rows.map(a=>[String(a.audit_id),a]));
  return ids.map(x=>found.get(String(x.id))).filter(Boolean).map(a=>({...a.change_data,actor_id:a.who,actor:a.change_data?.actor??a.login,action:a.reason||a.action,target:a.target_ref||"",at:iso(a.created_at),
    ...(a.target_type!=="app"?{target_type:a.target_type}:{}),
    ...(a.before_price!=null||a.after_price!=null?{before_price:a.before_price==null?null:Number(a.before_price),after_price:a.after_price==null?null:Number(a.after_price)}:{})}));
}
