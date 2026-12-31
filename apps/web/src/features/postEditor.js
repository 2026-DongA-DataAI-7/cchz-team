import {h,C,btn,row} from "../shared/ui.js";
import {t} from "../shared/locale.js";
import {picture} from "../shared/files.js";
import {deleteButton} from "../shared/deleteButton.js";
import {sizes,spans,portion,formatRange,editText,faces,aligns,plain,formatBlock,postLength} from "../shared/post.js";

const fontFamilies={
  sans:'Pretendard,"Malgun Gothic",sans-serif',
  serif:'Batang,"AppleMyungjo","Noto Serif KR",serif',
  mono:'Consolas,"D2Coding",monospace',
  gothic:'"Malgun Gothic","Apple SD Gothic Neo",sans-serif',
  gulim:'Gulim,"Apple SD Gothic Neo",sans-serif',
  gungsuh:'Gungsuh,"Noto Serif KR",serif',
  round:'"NanumSquareRound","Arial Rounded MT Bold",sans-serif',
  arial:'Arial,sans-serif',georgia:'Georgia,serif'
};
const faceLabels=["기본 글꼴","명조","고정폭","맑은 고딕","굴림","궁서","나눔스퀘어라운드","Arial","Georgia"];
function styleOf(block){
  const b=formatBlock(block);
  return {fontSize:b.size,fontFamily:fontFamilies[b.face],
    color:b.color,textAlign:b.align,fontWeight:b.bold?700:400,fontStyle:b.italic?"italic":"normal",
    textDecoration:b.underline?"underline":"none"};
}
function selectionIn(el){
  const sel=window.getSelection();
  if(!sel?.rangeCount)return null;
  const r=sel.getRangeAt(0);
  if(!el.contains(r.commonAncestorContainer))return null;
  const before=r.cloneRange();
  before.selectNodeContents(el);before.setEnd(r.startContainer,r.startOffset);
  const start=before.toString().length;
  return [start,start+r.toString().length];
}
function restore(el,[a,b]){
  const range=document.createRange(),walker=document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
  let n=walker.nextNode(),offset=0;
  const at=pos=>{
    while(n&&offset+n.length<pos){offset+=n.length;n=walker.nextNode();}
    return n?[n,pos-offset]:[el,el.childNodes.length];
  };
  range.setStart(...at(a));range.setEnd(...at(b));
  const sel=window.getSelection();sel.removeAllRanges();sel.addRange(range);
}

// The editing DOM is private to this component. Never read or persist HTML.
export class InlineText extends C{
  componentDidMount(){this.draw();}
  componentDidUpdate(prev){
    if(!this.composing&&prev.block!==this.props.block)this.draw();
  }
  draw(){
    const el=this.el,b=this.props.block;
    const pending=this.pendingCaret;
    const caret=pending||(document.activeElement===el?selectionIn(el):null);
    this.pendingCaret=null;
    const parts=spans(b);
    const signature=JSON.stringify(parts.map(part=>styleOf(part)));
    if(this.signature===signature&&parts.length===el.children.length&&
      parts.every((p,i)=>el.children[i].textContent===p.text)&&el.textContent===b.text){
      if(pending&&document.activeElement===el)restore(el,pending);
      return;
    }
    this.signature=signature;
    const fragment=document.createDocumentFragment();
    for(const part of parts){
      if(!part.text)continue;
      const node=document.createElement("span");
      node.textContent=part.text;
      Object.assign(node.style,styleOf(part),{fontSize:formatBlock(part).size+"px"});
      fragment.appendChild(node);
    }
    el.replaceChildren(fragment);
    if(caret)restore(el,caret);
  }
  remember=()=>{
    const range=selectionIn(this.el);
    if(range)this.props.select(range);
  };
  input=()=>{
    if(this.composing)return;
    const b=this.props.block,range=selectionIn(this.el);
    const next=editText(b,this.el.textContent,range?.[0]);
    if(range)this.props.select(range);
    if(next!==b)this.props.change(next);
    else this.draw();
  };
  insert=text=>{
    const el=this.el,[a,b]=selectionIn(el)||[el.textContent.length,el.textContent.length];
    const value=el.textContent.slice(0,a)+text+el.textContent.slice(b);
    const pos=a+text.length;
    this.pendingCaret=[pos,pos];
    this.props.change(editText(this.props.block,value,pos));
    this.props.select([pos,pos]);
  };
  render(){
    return h("div",{className:"text481",contentEditable:true,role:"textbox",translate:"no",
      "aria-multiline":true,"aria-label":t(this.props.label),"data-placeholder":t("내용을 입력해 주세요."),
      style:{textAlign:this.props.block.align||"left"},ref:el=>this.el=el,
      onInput:this.input,onSelect:this.remember,onMouseUp:this.remember,onKeyUp:this.remember,onTouchEnd:this.remember,onBlur:this.remember,
      onCompositionStart:()=>{this.composing=true;},onCompositionEnd:()=>{this.composing=false;this.input();},
      onPaste:e=>{e.preventDefault();this.insert(e.clipboardData.getData("text/plain").replace(/\r\n?/g,"\n"));},
      onDrop:e=>e.preventDefault(),
      onKeyDown:e=>{
        if(this.composing||e.nativeEvent.isComposing)return;
        if(e.key==="Enter"){e.preventDefault();this.insert("\n");}
        const key=(e.ctrlKey||e.metaKey)&&({b:"bold",i:"italic",u:"underline"})[e.key.toLowerCase()];
        if(key){e.preventDefault();this.remember();this.props.toggle(key);}
      }});
  }
}
let sizeId=0;
class SizeField extends C{
  list="sizes481-"+(++sizeId);
  state={draft:null};
  commit=()=>{
    const v=this.state.draft;
    if(v===null)return;
    const n=Number(v);
    if(Number.isInteger(n)&&n>=10&&n<=96)this.props.change(n);
    this.setState({draft:null});
  };
  render(){
    return h("label",{className:"size481"},
      h("input",{type:"number",list:this.list,min:10,max:96,step:1,inputMode:"numeric","aria-label":t("글자 크기"),
        value:this.state.draft??this.props.value,onChange:e=>this.setState({draft:e.target.value}),
        onKeyDown:e=>{if(e.key==="Enter"){e.preventDefault();e.target.blur();}if(e.key==="Escape")this.setState({draft:null});},
        onBlur:this.commit,title:"10–96 px"}),"px",
      h("datalist",{id:this.list},sizes.map(n=>h("option",{key:n,value:n}))));
  }
}
export function Post({item}){
  const blocks=item.blocks;
  if(!blocks?.length)return h("p",{className:"plain480",translate:"no"},item.description);
  return h("div",{className:"post480",translate:"no"},blocks.map((b,i)=>b.src?
    h("figure",{key:i},h("img",{src:b.src,alt:b.text||item.title||item.name||t("본문 사진"),loading:"lazy"}),
      b.text&&h("figcaption",{translate:"no"},b.text)):
    h("p",{key:i,translate:"no",style:b.runs?.length?{textAlign:b.align}:styleOf(b)},b.runs?.length?b.runs.map((r,j)=>h("span",{key:j,translate:"no",style:styleOf(r)},r.text)):b.text)));
}
function grow(el){
  if(el){el.style.height="auto";el.style.height=(el.scrollHeight+4)+"px";}
}
const empty=()=>({text:""});
export class PostEditor extends C{
  state={preview:false,busy:false,error:""};
  selection=null;
  select=(i,range)=>{
    if(this.selection?.i===i&&this.selection.range[0]===range[0]&&this.selection.range[1]===range[1])return;
    this.selection={i,range};
    this.forceUpdate();
  };
  range(i){
    return this.selection?.i===i?this.selection.range:[0,0];
  }
  componentWillUnmount(){this.gone=true;if(this.processing)this.props.busy?.(false);}
  rows(){const {item}=this.props;return item.blocks?.length?item.blocks:[{text:item.description||""}];}
  write(blocks){
    this.props.change({blocks,description:plain(blocks)});
  }
  async append(files){
    if(!files.length)return;
    this.processing=true;this.setState({busy:true,error:""});this.props.busy?.(true);
    try{
      const added=[];
      for(const f of files){
        if(this.gone)return;
        added.push({src:await picture(f),text:""});
      }
      if(!this.gone)this.write([...this.rows(),...added]);
    }catch(e){if(!this.gone)this.setState({error:e.message.startsWith("10MB")?e.message:t("사진을 처리할 수 없어요.")});}
    finally{this.processing=false;if(!this.gone){this.setState({busy:false});this.props.busy?.(false);}}
  }
  render(){
    const {label,item}=this.props,blocks=this.rows(),{preview,busy,error}=this.state;
    const replace=(i,patch)=>this.write(blocks.map((b,j)=>i===j?{...b,...patch}:b));
    const move=(i,to)=>{
      this.selection=null;const next=blocks.slice();
      next.splice(to,0,...next.splice(i,1));this.write(next);
    };
    return h("section",{className:"compose480"},
      h("div",{className:"row between wrap"},h("strong",null,t(label)),
        !preview&&h("small",null,t("글자를 선택하면 그 부분만 바뀝니다.")),
        btn(t(preview?"편집":"미리보기"),()=>{this.selection=null;this.setState({preview:!preview});},"pill")),
      preview?h(Post,{item}):blocks.map((b,i)=>{
        const [start,end]=this.range(i);
        const f={...formatBlock(start!==end?portion(b,start,end)[0]||b:b),align:b.align||"left"};
        const apply=patch=>{
          const current=this.rows(),range=this.range(i);
          this.write(current.map((part,j)=>i===j?formatRange(part,...range,patch):part));
        };
        const select=(name,k,values,labels)=>h("select",{"aria-label":t(name),value:f[k],
          onChange:e=>apply({[k]:e.target.value})},
          values.map((v,j)=>h("option",{key:v,value:v},t(labels[j]))));
        const flip=k=>{
          const [a,z]=this.range(i);
          const chosen=a===z?spans(b):portion(b,a,z);
          apply({[k]:!chosen.every(r=>r[k])});
        };
        const toggle=(k,name,letter)=>btn(letter,()=>flip(k),"mark480 "+k,
          {title:t(name),"aria-label":t(name),"aria-pressed":f[k],onMouseDown:e=>e.preventDefault()});
        return h("div",{className:"part480",key:i},
          b.src?h("img",{src:b.src,alt:t("본문 사진"),loading:"lazy"}):
          h("div",{className:"tools480"},
            select("글꼴","face",faces,faceLabels),
            h(SizeField,{value:f.size,change:size=>apply({size})}),
            toggle("bold","굵게","B"),toggle("italic","기울임","I"),toggle("underline","밑줄","U"),
            h("input",{type:"color",title:t("글자 색"),"aria-label":t("글자 색"),value:f.color,onChange:e=>apply({color:e.target.value})}),
            select("문단 정렬","align",aligns,["왼쪽","가운데","오른쪽"]),
            btn(t("서식 지우기"),()=>apply(formatBlock({})),"textlink")),
          !b.src?h(InlineText,{block:b,label,select:range=>this.select(i,range),toggle:flip,
            change:next=>this.write(this.rows().map((x,j)=>j===i?next:x))}):
          h("textarea",{rows:1,ref:grow,value:b.text,
            "aria-label":t(b.src?"사진 설명":label),placeholder:t(b.src?"사진 설명":"내용을 입력해 주세요."),
            onChange:e=>replace(i,{text:e.target.value})}),
          blocks.length>1||b.src?h("div",{className:"row wrap"},
            btn(t("위로"),()=>move(i,i-1),"textlink",{disabled:!i}),
            btn(t("아래로"),()=>move(i,i+1),"textlink",{disabled:i===blocks.length-1}),
            deleteButton("이 내용을 삭제할까요?",()=>{this.selection=null;this.write(this.rows().filter((_,j)=>i!==j));})):null);
      }),
      !preview&&row(btn(t("문단 추가"),()=>this.write([...blocks,empty()]),"btn"),
        h("label",{className:"btn addPhoto480"},t(busy?"사진 처리 중":"본문 사진 추가"),
          h("input",{type:"file",multiple:true,accept:"image/jpeg,image/png,image/webp",disabled:busy,
            onChange:e=>{const files=Array.from(e.target.files);e.target.value="";this.append(files);}})),
        h("small",null,postLength(item).toLocaleString()+" / 20,000")),
      error&&h("p",{role:"alert"},t(error)));
  }
}
