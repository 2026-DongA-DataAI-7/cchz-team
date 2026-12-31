import QRCode from "../shared/qr/index.js";
import levels from "../shared/qr/QRErrorCorrectLevel.js";
export const smsLink=text=>"sms:16663538?body="+encodeURIComponent(text);
export function codeFor(text){
  const link=smsLink(text), code=new QRCode(0,levels.M);
  code.addData(link);
  code.make();
  const n=code.getModuleCount();
  let path="";
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    if(code.isDark(y,x))path+="M"+(x+4)+" "+(y+4)+"h1v1h-1z";
  }
  return {link,path,size:n+8};
}
