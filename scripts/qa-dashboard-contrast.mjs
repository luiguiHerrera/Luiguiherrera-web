import assert from 'node:assert/strict';
import sharp from 'sharp';

// Full-page black, white and unpainted glyph masks cover gradients, photographic backgrounds and pseudo-elements.
// Compare ink against the unpainted surface only at pixels changed by the glyphs.
const colors = Array.from({length:256}, (_, n) => {
  const s = n / 255;
  return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
});
function luminance([r,g,b]) { return .2126 * colors[r] + .7152 * colors[g] + .0722 * colors[b]; }

export function textGeometry(targets) {
  return targets.map(target => {
    const {selector, original} = typeof target === "string" ? {selector:target} : target;
    const el = document.querySelector(selector);
    if (!el) throw Error(`Missing contrast target ${selector} original=${original ?? selector}`);
    const changes = [];
    const walker = document.createTreeWalker(el,NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (!node.textContent.trim()) continue;
      const parent = node.parentElement;
      const range = document.createRange(); range.selectNodeContents(node);
      const style = getComputedStyle(parent);
      if (style.visibility !== 'visible') continue;
      let left = 0, right = document.documentElement.clientWidth, top = 0, bottom = document.documentElement.scrollHeight;
      let opacity = 1;
      for (let a = parent; a; a = a.parentElement) {
        const paint = getComputedStyle(a);
        if (paint.display === 'none') { right = -1; break; }
        if (paint.mixBlendMode !== 'normal' || paint.filter !== 'none') throw Error(`Unsupported ink filter on ${selector}`);
        opacity *= Number(paint.opacity);
        const box = a.getBoundingClientRect();
        if (/(auto|scroll|clip|hidden)/.test(paint.overflowX)) {
          left = Math.max(left, box.left + a.clientLeft); right = Math.min(right, box.left + a.clientLeft + a.clientWidth);
        }
        if (/(auto|scroll|clip|hidden)/.test(paint.overflowY)) {
          top = Math.max(top, box.top + a.clientTop + scrollY); bottom = Math.min(bottom, box.top + a.clientTop + a.clientHeight + scrollY);
        }
      }
      if (opacity !== 1) throw Error(`Unsupported composited layer opacity on ${selector}`);
      const color = style.webkitTextFillColor || style.color;
      if (!/^rgba?\(/.test(color)) throw Error(`Unsupported ink ${color} on ${selector}`);
      const [r,g,b,alpha=1] = color.match(/[\d.]+/g).map(Number);
      const ink = [r,g,b,Math.round(alpha*255)];
      const size = parseFloat(style.fontSize), bold = Number(style.fontWeight) >= 700;
      const required = size >= 24 || (bold && size >= 56 / 3) ? 3 : 4.5;
      // Font bearings may extend beyond the DOM text advance, especially a single
      // italic i or a minus sign. A text-only leaf supplies the painted border box.
      const singleGlyph = parent===el && !el.children.length && [...node.textContent.trim()].length===1;
      const rectangles = singleGlyph ? [el.getBoundingClientRect()] : range.getClientRects();
      for (const rect of rectangles) {
        const x1 = Math.ceil(Math.max(left,rect.left)), x2 = Math.floor(Math.min(right,rect.right));
        const y1 = Math.ceil(Math.max(top,rect.top + scrollY)), y2 = Math.floor(Math.min(bottom,rect.bottom + scrollY));
        if (x2 > x1 && y2 > y1) changes.push({ink,required,box:[x1,y1,x2,y2]});
      }
    }
    return {selector,changes,originalMismatch: original !== undefined && document.querySelector(original) !== el};
  });
}

export function collectContrasts(geometry, dark, light, background, width, height, totals) {
  for (const {selector,changes} of geometry) {
    const row = totals.get(selector) || {selector,pixels:0,ratio:null,required:null,pass:true};
    totals.set(selector,row);
    for (const {ink,required,box:[x1,y1,x2,y2]} of changes) {
      for (let y=y1; y<Math.min(y2,height); y++) for (let x=x1; x<Math.min(x2,width); x++) {
        const i=(y*width+x)*3;
        const bg = background.subarray(i,i+3);
        // Only changing glyph coverage can turn black ink into white at the same coordinate.
        if (light[i]-dark[i]<16 || light[i+1]-dark[i+1]<16 || light[i+2]-dark[i+2]<16) continue;
        const fg = ink[3]===255 ? ink : [0,1,2].map(k=>Math.round(bg[k]+(ink[k]-bg[k])*ink[3]/255));
        const a=luminance(fg), b=luminance(bg);
        const ratio=(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
        row.pixels++;
        if (row.ratio===null || ratio/required < row.ratio/row.required) Object.assign(row,{ratio,required,ink:[...ink],background:[...bg]});
        if (ratio<required) row.pass=false;
      }
    }
  }
}

async function rgb(image) { return sharp(image).removeAlpha().toColourspace('srgb').raw().toBuffer({resolveWithObject:true}); }

// A sticky header can overlap other text on a full-page exposure. Isolate any
// inconclusive or failing target so only its own glyphs can change between shots.
async function inspectIsolated(page, descriptor) {
  const selector = typeof descriptor === 'string' ? descriptor : descriptor.selector;
  const target = page.locator(selector);
  await target.scrollIntoViewIfNeeded();
  const [inkGeometry] = await page.evaluate(textGeometry, [descriptor]);
  const origin = await target.evaluate(el => {
    const rect = el.getBoundingClientRect();
    return [Math.floor(rect.left + scrollX), Math.floor(rect.top + scrollY)];
  });
  const changes = inkGeometry.changes.map(({ink,required,box}) => ({ink,required,
    box:box.map((n,index)=>Math.max(0,n-origin[index%2]))}));
  const originals = await target.evaluate(el => {
    const property = 'data-qa-contrast-isolate';
    const value = el.getAttribute(property);
    el.setAttribute(property, '');
    return value;
  });
  const mask = await page.addStyleTag({content:`
    [data-qa-contrast-isolate], [data-qa-contrast-isolate] * {
      -webkit-text-fill-color:var(--qa-text-ink) !important; text-shadow:none !important;
    }`});
  const shots=[];
  try {
    for (const ink of ['#000','#fff','transparent']) {
      await page.evaluate(value=>document.documentElement.style.setProperty('--qa-text-ink',value),ink);
      shots.push(await rgb(await target.screenshot({animations:'disabled',scale:'css'})));
    }
  } finally {
    await mask.evaluate(style=>style.remove());
    await target.evaluate((el,old)=>{
      if (old===null) el.removeAttribute('data-qa-contrast-isolate');
      else el.setAttribute('data-qa-contrast-isolate',old);
    },originals);
    await page.evaluate(()=>document.documentElement.style.removeProperty('--qa-text-ink'));
  }
  const [dark,light,bare]=shots;
  assert.deepEqual(dark.info,light.info);
  assert.deepEqual(dark.info,bare.info);
  const totals=new Map();
  collectContrasts([{selector,changes}],dark.data,light.data,bare.data,bare.info.width,bare.info.height,totals);
  return {...totals.get(selector),method:'isolated-glyphs',originalMismatch:inkGeometry.originalMismatch};
}

export async function inspectPendingContrast(page, descriptors) {
  if (!descriptors.length) return [];
  const targets = descriptors.map(target => typeof target === 'string' ? {selector:target} : target);
  const mismatches = new Set();
  const origin = await page.evaluate(()=>[scrollX,scrollY]);
  const totals = new Map();
  await page.evaluate(()=>scrollTo({left:0,top:0,behavior:'instant'}));
  const steps = await page.evaluate(() => {
    const panels=[...document.querySelectorAll('*')].filter(el=>el.clientWidth>0 && el.scrollWidth-el.clientWidth>1 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowX));
    return Math.max(1,...panels.map(el=>Math.ceil(el.scrollWidth/el.clientWidth)));
  });
  try {
    for(let offset=0;offset<steps;offset++) {
      await page.evaluate(step=>{
        for (const el of document.querySelectorAll('*')) if (el.clientWidth && el.scrollWidth-el.clientWidth>1 && /^(auto|scroll)$/.test(getComputedStyle(el).overflowX)) el.scrollLeft=step*el.clientWidth;
      },offset);
      const geometry=await page.evaluate(textGeometry,targets);
      for (const row of geometry) if (row.originalMismatch) mismatches.add(row.selector);
      const options={fullPage:true,animations:'disabled',scale:'css'};
      const mask=await page.addStyleTag({content:'*, *::before, *::after { -webkit-text-fill-color:var(--qa-text-ink) !important; text-shadow:none !important; }'});
      const shots=[];
      try {
        for (const ink of ['#000','#fff','transparent']) {
          await page.evaluate(value=>document.documentElement.style.setProperty('--qa-text-ink',value),ink);
          shots.push(await rgb(await page.screenshot(options)));
        }
      } finally {
        await mask.evaluate(style=>style.remove());
        await page.evaluate(()=>document.documentElement.style.removeProperty('--qa-text-ink'));
      }
      const [dark,light,bare]=shots;
      assert.deepEqual(dark.info,light.info,'Repainting changed the image dimensions');
      assert.deepEqual(dark.info,bare.info,'Masking changed the image dimensions');
      assert.equal(bare.info.channels,3);
      collectContrasts(geometry,dark.data,light.data,bare.data,bare.info.width,bare.info.height,totals);
    }
    for (const target of targets) {
      const row = totals.get(target.selector);
      if (row.pixels<2 || !row.pass) totals.set(target.selector,await inspectIsolated(page,target));
    }
  } finally {
    await page.evaluate(([x,y])=>{for(const el of document.querySelectorAll('*')) if(el.scrollLeft)el.scrollLeft=0; scrollTo({left:x,top:y,behavior:'instant'});},origin);
  }
  return [...totals.values()].map(row => ({...row, originalMismatch:row.originalMismatch || mismatches.has(row.selector)}));
}
