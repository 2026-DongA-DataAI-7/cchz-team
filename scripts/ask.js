// 터미널에서 한 줄을 받는다. hidden이면 입력한 글자를 화면에 보이지 않는다(비밀번호).
import {createInterface} from "node:readline";
import {Writable} from "node:stream";
let quiet=false;
const screen=new Writable({write(chunk,_,done){if(!quiet)process.stdout.write(chunk);done();}});
const line=createInterface({input:process.stdin,output:screen,terminal:process.stdin.isTTY});
const lines=line[Symbol.asyncIterator]();
export async function ask(question,hidden=true){
  process.stdout.write(question);
  quiet=hidden;
  const {value}=await lines.next();
  quiet=false;
  if(hidden)process.stdout.write("\n");
  return value||"";
}
