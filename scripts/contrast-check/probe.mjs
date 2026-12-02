import { createRequire } from 'node:module';
import path from 'node:path';
import { writeFile } from 'node:fs/promises';
const local=createRequire(path.join(process.env.WEB02_TOOLS,'package.json'));
const {PNG}=local('pngjs');
function lum(b,i){const lin=n=>(n/=255)<=.04045?n/12.92:((n+.055)/1.055)**2.4;return .2126*lin(b[i])+.7152*lin(b[i+1])+.0722*lin(b[i+2]);}
function hex(b,i){return '#'+b.subarray(i,i+3).toString('hex');}
export async function inspectContrast(page, area, stage, report, output) {
  const pos=await page.evaluate(()=>({x:scrollX,y:scrollY}));
  const nodes=await page.evaluate(async ({area})=>{
    const report=await window.axe.run(area,{runOnly:['color-contrast']});
    return ['incomplete','violations'].flatMap(status=>report[status].flatMap(rule=>rule.nodes.map(n=>({status,target:n.target,reason:n.failureSummary}))));
  },{area});
  await page.evaluate(()=>scrollTo({top:0,left:0,behavior:'instant'}));
  const result=await page.evaluate(async nodes=>{
    await document.fonts.ready;
    const highlights=new Map(),parts=[],discards=[];
    for(const n of nodes){
      if(n.target.length!==1||typeof n.target[0]!=='string'){discards.push({...n,reason:'Non-flat target'});continue;}
      const target=document.querySelector(n.target[0]);
      if(!target){discards.push({...n,reason:'Target missing after render'});continue;}
      const tree=document.createTreeWalker(target,NodeFilter.SHOW_TEXT);let count=0;
      for(let txt=tree.nextNode();txt;txt=tree.nextNode()) {
        if(!txt.textContent.trim())continue;
        const el=txt.parentElement,css=getComputedStyle(el),range=new Range();
        range.selectNodeContents(txt);
        const rects=[...range.getClientRects()].filter(r=>r.width>.1&&r.height>.1).map(r=>[r.left+scrollX,r.top+scrollY,r.right+scrollX,r.bottom+scrollY]);
        if(!rects.length)continue;
        count++;el.setAttribute('data-web02-probe','');
        const color=css.webkitTextFillColor||css.color;
        if(!highlights.has(color))highlights.set(color,new Highlight());
        highlights.get(color).add(range);
        const paint=[];
        for(let parent=el;parent;parent=parent.parentElement){const cs=getComputedStyle(parent);if(cs.backgroundImage!=='none'||cs.backgroundColor!=='rgba(0, 0, 0, 0)'||Number(cs.opacity)!==1||cs.mixBlendMode!=='normal')paint.push([parent.tagName,parent.className?.toString()?.slice(0,100),cs.backgroundColor,cs.backgroundImage,cs.opacity,cs.mixBlendMode]);}
        parts.push({status:n.status,selector:n.target[0],issue:n.reason,text:txt.textContent.trim().slice(0,100),fontSize:parseFloat(css.fontSize),weight:Number(css.fontWeight),color,rects,paint,disabled:!!el.closest(':disabled,[aria-disabled=true]'),textShadow:css.textShadow});
      }
      if(!count)discards.push({...n,reason:'No visible DOM text range (inspect icon, pseudo-element or hidden content)'});
    }
    const rules=[];
    for(const [color,group] of highlights){const name='webprobe'+rules.length;CSS.highlights.set(name,group);rules.push('::highlight('+name+'){color:transparent!important;background-color:'+color+'!important}');}
    return {nodes,parts,discards,rules,viewport:[innerWidth,innerHeight],height:document.documentElement.scrollHeight};
  },nodes);
  const height=result.height,width=result.viewport[0];
  const shots=(async(kind)=>{
    // Capture fixed-height document strips. PAGE coordinates are stable across the three paints.
    const all=[];
    for(const y of [...new Set(result.parts.flatMap(p=>p.rects.flatMap(r=>{const out=[];for(let i=Math.max(0,Math.floor(r[1]/1500));i<=Math.floor(Math.min(height-1,r[3])/1500);i++)out.push(i*1500);return out;})))].sort((a,b)=>a-b)){
      const buffer=await page.screenshot({fullPage:true,scale:'css',clip:{x:0,y,width,height:Math.min(1500,height-y)},animations:'disabled',timeout:45000});
      all.push([y,PNG.sync.read(buffer)]);
    }return new Map(all);
  });
  const control=await shots('native');
  const hide=await page.addStyleTag({content:'[data-web02-probe]{-webkit-text-fill-color:transparent!important;text-shadow:none!important}'});
  const backgrounds=await shots('bare');
  const paint=await page.addStyleTag({content:result.rules.join('\n')});
  const solids=await shots('ink');
  await paint.evaluate(el=>el.remove());await hide.evaluate(el=>el.remove());
  await page.evaluate(()=>{for(const key of [...CSS.highlights.keys()])if(key.startsWith('webprobe'))CSS.highlights.delete(key);document.querySelectorAll('[data-web02-probe]').forEach(el=>el.removeAttribute('data-web02-probe'));});
  for(const p of result.parts){let min=Infinity,max=0,pixels=0,unpainted=0,bg=null,fg=null;const limit=p.fontSize>=24||(p.fontSize>=18.666666&&p.weight>=700)?3:4.5;
    for(const [l,t,r,b] of p.rects)for(let y=Math.max(0,Math.floor(t));y<Math.min(height,Math.ceil(b));y++){
      const sy=Math.floor(y/1500)*1500;const native=control.get(sy)?.data,back=backgrounds.get(sy)?.data,solid=solids.get(sy)?.data;if(!native||!back||!solid)continue;
      for(let x=Math.max(0,Math.floor(l));x<Math.min(width,Math.ceil(r));x++){
        const i=((y-sy)*width+x)*4;
        if(Math.max(...[0,1,2].map(c=>Math.abs(native[i+c]-back[i+c])))<3)continue;
        if(Math.max(...[0,1,2].map(c=>Math.abs(solid[i+c]-back[i+c])))<2){unpainted++;continue;}
        const a=lum(back,i),z=lum(solid,i),ratio=(Math.max(a,z)+.05)/(Math.min(a,z)+.05);pixels++;max=Math.max(max,ratio);
        if(ratio<min){min=ratio;bg=hex(back,i);fg=hex(solid,i);}
      }
    }
    Object.assign(p,{limit,pixels,unpainted,min:Number.isFinite(min)?min:null,max:pixels?max:null,bg,fg});
  }
  delete result.rules;
  await writeFile(path.join(output,`contrast-${report.language}-${report.width}-${stage}.json`),JSON.stringify(result));
  await page.evaluate(p=>scrollTo({top:p.y,left:p.x,behavior:'instant'}),pos);
}
