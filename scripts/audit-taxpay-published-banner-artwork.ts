/**
 * Read-only production image→palette verification.
 * Fetches only PUBLIC banner rows/artwork; no privileged token, writes, or login.
 * Uses Chromium image decoding and the SAME paletteFromPixels implementation
 * that Office CMS runs on the uploaded/cropped artwork.
 */
import { chromium } from '@playwright/test';
import { createHash } from 'node:crypto';
import { mkdir, writeFile } from 'node:fs/promises';
import {
  backgroundFromArtworkLeft, paletteFromPixels, paletteHueDistance, validateBannerPalette,
  type BannerPalette,
} from '../src/app/pages/administration-requests/bannerPalette.ts';

const projectUrl=process.env.TAXPAY_PUBLIC_URL;
if(projectUrl!=='https://gmuhitmaynfhipcvbvkh.supabase.co')
 throw new Error('The published artwork audit must use the primary Taxpayer project');
const publicKey=process.env.TAXPAY_PUBLIC_KEY;
if(!publicKey) throw new Error('Missing publishable public read key');
type BannerRow=BannerPalette&{
 id:string;version:number;desktop_image_path:string|null;published:boolean;
};
const restUrl=projectUrl+'/rest/v1/taxpay_site_banners?select=id,version,published,desktop_image_path,background_color,heading_color,body_color,outline_color&published=eq.true&order=sort_order.asc';
const response=await fetch(restUrl,{headers:{apikey:publicKey,'Accept':'application/json'}});
if(!response.ok) throw Error('Public published banner read failed: '+response.status+' '+(await response.text()).slice(0,160));
const banners=await response.json() as BannerRow[];
if(banners.length!==5) throw Error('Expected five currently published banners; received '+banners.length);
const browser=await chromium.launch({headless:true});
const report=[];
await mkdir('banner-audit-images',{recursive:true});
try {
  const page=await browser.newPage();
  for(const row of banners) {
    if(!row.desktop_image_path) throw Error(row.id+': published image missing');
    const url=projectUrl+'/storage/v1/object/public/taxpay-banners/'+row.desktop_image_path;
    const asset=await fetch(url,{headers:{Accept:'image/avif,image/webp,image/png,image/jpeg,*/*'}});
    if(!asset.ok) throw Error(row.id+': public image read failed HTTP '+asset.status);
    const bin=Buffer.from(await asset.arrayBuffer());
    const mime=asset.headers.get('content-type')?.split(';')[0]||
      (row.desktop_image_path.endsWith('.png')?'image/png':'image/jpeg');
    // Audit-only copies of these already public images allow exact pixel analysis.
    await writeFile('banner-audit-images/'+row.id+(mime==='image/png'?'.png':'.jpg'),bin);
    const decoded=await page.evaluate(async({base64,mime})=>{
      const img=new Image();
      img.src='data:'+mime+';base64,'+base64;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=144;
      canvas.height=Math.max(1,Math.min(144,Math.round(144*img.naturalHeight/img.naturalWidth)));
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      if(!ctx)throw Error('Canvas unavailable');
      ctx.drawImage(img,0,0,canvas.width,canvas.height);
      return {width:canvas.width,height:canvas.height,pixels:Array.from(ctx.getImageData(0,0,canvas.width,canvas.height).data),
        originalWidth:img.naturalWidth,originalHeight:img.naturalHeight};
    },{base64:bin.toString('base64'),mime});
    const pixels=Uint8ClampedArray.from(decoded.pixels);
    const generated=paletteFromPixels(pixels,decoded.width,decoded.height);
    const saved:BannerPalette={
      background_color:row.background_color,heading_color:row.heading_color,
      body_color:row.body_color,outline_color:row.outline_color,
    };
    function rgbDistance(a:string|null,b:string|null):number|null {
      if(!a||!b)return null;
      const aa=[1,3,5].map(i=>parseInt(a.slice(i,i+2),16));
      const bb=[1,3,5].map(i=>parseInt(b.slice(i,i+2),16));
      return Math.round(Math.hypot(...aa.map((x,i)=>x-bb[i])));
    }
    const colorDiff=Object.keys(generated).map(key=>{
      const k=key as keyof BannerPalette;
      return {key:k,published:saved[k],imageDerived:generated[k],
        rgbDistance:rgbDistance(saved[k],generated[k])};
    });
    const rec={
      id:row.id,version:row.version,path:row.desktop_image_path,
      sha256:createHash('sha256').update(bin).digest('hex'),
      fileBytes:bin.length,imageDimensions:[decoded.originalWidth,decoded.originalHeight],
      actualPaleEdge:backgroundFromArtworkLeft(pixels,decoded.width,decoded.height),
      published:saved,imageDerived:generated,
      publishedValidation:validateBannerPalette(saved),
      generatedValidation:validateBannerPalette(generated),
      backgroundHeadingHueDistance:paletteHueDistance(saved.background_color||'',saved.heading_color||''),
      colorDiff,
    };
    report.push(rec);
    console.log('BANNER_AUDIT '+JSON.stringify(rec));
  }
} finally { await browser.close(); }
await writeFile('banner-palette-live-audit.json',JSON.stringify({
  checkedAt:new Date().toISOString(),source:projectUrl,mode:'read-only',
  algorithms:'Office CMS production bannerPalette.ts',banners:report,
},null,2)+'\n');
if(report.some(row=>row.publishedValidation||row.generatedValidation))
 throw Error('At least one palette failed current accessibility/hue validation');

/**
 * Verify real computed public TaxPay colors, not merely SQL or CSS variables.
 * Read-only. No sign-in, payment, publishing, or UI state modification.
 */
const liveBrowser=await chromium.launch({headless:true});
const verifiedScreens=[];
try{
  const page=await liveBrowser.newPage({viewport:{width:1280,height:820},reducedMotion:'reduce'});
  await page.goto('https://shihab-tech04.github.io/nbr-taxpay/?action=landing',
    {waitUntil:'domcontentloaded',timeout:45000});
  for(const width of [1280,390]){
    await page.setViewportSize({width,height:820});
    const slider=page.getByTestId('slider2').filter({visible:true});
    const layers=slider.getByTestId('slider2-artwork');
    await page.waitForFunction(expectedCount=>{
      const visible=[...document.querySelectorAll<HTMLElement>('[data-testid="slider2"]')]
        .find(node=>node.getClientRects().length&&node.offsetWidth>0);
      return visible?.querySelectorAll('[data-testid="slider2-artwork"][data-banner-palette="image"]').length===expectedCount;
    },banners.length,{timeout:45000});

    const ids=await layers.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-banner-id')));
    if(ids.length!==banners.length||new Set(ids).size!==banners.length)
      throw Error('Unexpected live carousel IDs at '+width+'px');
    const observed=[];
    const frame=slider.getByRole('region',{
      name:/^(Tax payment service banners|কর পরিশোধের সেবা ব্যানার)$/,
    });
    const desktop=width===1280;
    const activeId=await frame.getAttribute('data-banner-id');
    const start=desktop?0:ids.indexOf(activeId);
    if(start<0)throw Error('Current mobile banner is missing from the published carousel');
    for(let step=0;step<ids.length;step++){
      const index=(start+step)%ids.length;
      if(desktop){
        const slideName=new RegExp(`^(Go to slide |স্লাইড )${index+1}$`);
        await slider.getByRole('button',{name:slideName}).click();
      }else if(step>0){
        await frame.press('ArrowRight');
      }
      const layer=layers.nth(index);
      await layer.locator('img').waitFor({state:'visible',timeout:15000});
      await page.waitForFunction(({id})=>{
        const layers=[...document.querySelectorAll<HTMLElement>('[data-testid="slider2-artwork"][data-active="true"]')];
        return layers.some(layer=>{
          const image=layer.querySelector('img');
          return layer.dataset.bannerId===id&&layer.offsetWidth>0&&image?.complete&&image.naturalWidth>0;
        });
      },{id:ids[index]},{timeout:15000});
      observed.push(await frame.evaluate(node=>{
        const active=node.querySelector<HTMLElement>('[data-testid="slider2-artwork"][data-active="true"]');
        const heading=node.querySelector('h1');
        const body=node.querySelector('[data-testid="home2-hero-copy"] p');
        const primary=node.querySelector('[data-testid="home2-pay"]');
        const secondary=node.querySelector('[data-testid="home2-other"]');
        const art=active?.querySelector('img');
        if(!active||!heading||!body||!primary||!secondary||!art)throw Error('Incomplete live Slider 2');
        return {
          id:active.dataset.bannerId,
          background:getComputedStyle(node).backgroundColor,
          artworkBackground:getComputedStyle(active).backgroundColor,
          heading:getComputedStyle(heading).color,
          body:getComputedStyle(body).color,
          outline:getComputedStyle(node).borderTopColor,
          buttonOutline:getComputedStyle(secondary).borderTopColor,
          buttonText:getComputedStyle(secondary).color,
          primaryBackground:getComputedStyle(primary).backgroundColor,
          imageFit:getComputedStyle(art).objectFit,
          palette:active.dataset.bannerPalette,
        };
      }));
    }
    const toRgb=(hex:string|null)=>{
      if(!hex)return null;
      const v=[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));
      return 'rgb('+v.join(', ')+')';
    };
    for(const row of banners){
      const live=observed.find(z=>z.id===row.id);
      if(!live)throw Error(row.id+' missing in live DOM at '+width);
      const expected={
        background:toRgb(row.background_color),heading:toRgb(row.heading_color),
        body:toRgb(row.body_color),outline:toRgb(row.outline_color),
      };
      for(const [key,value] of Object.entries(expected)){
        const actual=live[key as keyof typeof expected];
        if(actual!==value)throw Error(row.id+' '+width+'px '+key+' CSS mismatch: '+actual+' vs SQL '+value);
      }
      const expectedFit=width===1280?'cover':'contain';
      if(live.artworkBackground!==expected.background||live.buttonOutline!==expected.outline||
        live.buttonText!==expected.outline||live.primaryBackground!=='rgb(47, 85, 164)'||
        live.imageFit!==expectedFit||live.palette!=='image')
        throw Error(row.id+' '+width+'px artwork or CTA mismatch: '+JSON.stringify(live));
    }
    console.log('LIVE_TAXPAY_COMPUTED_COLORS_PASS '+width+'px '+banners.length+' banners');
    verifiedScreens.push({width,banners:observed});
  }
}finally {await liveBrowser.close();}
await writeFile('banner-live-dom-color-readback.json',JSON.stringify({
  checkedAt:new Date().toISOString(),website:'https://shihab-tech04.github.io/nbr-taxpay/',
  matchingPublishedSql:true,screens:verifiedScreens,
},null,2)+'\n');

console.log('READ_ONLY_AUDIT_COMPLETED '+report.length+' banners, all saved and derived palettes valid');
