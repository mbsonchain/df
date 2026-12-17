import {readFileSync, mkdtempSync, writeFileSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';

// Render local fixtures with the actual storefront styles. No backend requests.
const styles = ['skeleton', 'paged-content', 'network-entrance', 'network-archive']
  .map(name => readFileSync('app/styles/' + name + '.css', 'utf8')).join('\n');
const items = [['film','ghost town.mp4'],['folder','field notes'],['picture','carlos.webp'],
  ['paper','interview.txt'],['app','visit CONAMORE'],['picture','vegetato.webp'],
  ['film','CONAMORE trailer.mp4'],['folder','sketches'],['sketch','heart.svg']];
const icons = items.map(([kind,name]) => {
  const tag = kind === 'folder' ? 'button' : 'a';
  return '<'+tag+' class="desk-file" '+(tag==='a'?'href="#"':'')+'><span class="desk-art"><span class="desk-'+kind+'"></span></span><span class="desk-name">'+name+'</span></'+tag+'>';
}).join('');
const fixture = '<!doctype html><html class="network-canvas" data-network-sheet><head><style>'+styles+'</style></head>'+
  '<body><div class="network-sheet"><div class="network-scenery"></div><div class="site-shell has-desert-backdrop is-desert-archive is-inside is-network">'+
  '<div class="world-clock"></div><header class="site-header compact-header"></header><main id="main" tabindex="-1">'+
  '<section class="network-page network-archive-page"><div class="network-desktop">'+icons+'</div></section></main>'+
  '<footer class="site-footer"><nav class="view-toggle view-toggle-network"><a>view one</a><a>view all</a></nav></footer></div></div></body></html>';

function measure(source) {
  const checks=[];
  function check(condition,label) {if(!condition) throw Error(label);}
  const rect=e=>e.getBoundingClientRect();
  const near=nums=>Math.max(...nums)-Math.min(...nums)<1.1;
  for(const [w,h,ig] of [[320,480],[320,568],[375,667],[390,664],[393,695],[393,695,true],[402,740],[430,932],[568,256],[667,375],[760,415],[1363,936]]) {
    const frame=document.createElement('iframe');
    frame.width=w;frame.height=h;
    document.body.append(frame);
    const d=frame.contentDocument;
    d.open(); d.write(source); d.close();
    if(ig)d.documentElement.setAttribute('data-instagram','');
    const style=e=>frame.contentWindow.getComputedStyle(e);
    const main=d.querySelector('main'),grid=d.querySelector('.network-desktop');
    const entries=[...grid.children], boxes=entries.map(rect);
    const arts=entries.map(e=>rect(e.firstElementChild)), labels=entries.map(e=>rect(e.lastElementChild));
    const key=w+'x'+h+(ig?'-ig':'');
    if(w>760){
      check(style(grid).gridTemplateColumns.split(' ').length===9,key+' desktop changed');
      check(boxes[0].top < boxes[1].top && boxes[1].left < boxes[0].left,key+' scatter changed');
    }else{
      const n=rect(main).height<=210&&w>=520?5:3;
      main.focus();
      check(style(main).outlineStyle==='none',key+' main outline');
      check(d.documentElement.scrollHeight<=h+1 && d.documentElement.scrollWidth<=w+1,key+' page overflow '+d.documentElement.scrollHeight);
      check(grid.scrollHeight<=grid.clientHeight+1 && grid.scrollWidth<=grid.clientWidth+1,key+' grid overflow');
      check(near(boxes.map(b=>b.width))&&near(boxes.map(b=>b.height)),key+' uneven targets');
      for(let i=0;i<9;i++){
        check(Math.abs(arts[i].top-arts[i-i%n].top)<1,key+' art '+i);
        check(Math.abs(labels[i].top-labels[i-i%n].top)<1,key+' name '+i);
        check(arts[i].top>=boxes[i].top-1 && labels[i].bottom<=boxes[i].bottom+1,key+' cropped '+i);
        check(arts[i].width>17 && boxes[i].height>=44,key+' small '+i);
      }
      grid.innerHTML='<article class="desert-entry"></article><article class="desert-entry"></article>';
      grid.className='desert-feed'; grid.tabIndex=0;
      grid.focus();
      check(style(grid).outlineStyle==='none',key+' feed outline');
      grid.scrollTop=grid.clientHeight;
      check(grid.scrollTop>0 && style(grid).overflowY==='auto',key+' single view blocked');
      const section=main.firstElementChild;
      main.parentElement.classList.remove('is-desert-archive');
      section.className='network-page network-view-0 desert-camo';
      section.innerHTML='<div class="desert-room"><div class="desert-introduction"><div class="desert-intro-content"><div class="network-intro-stage"><div class="network-end-card" role="img">FORMAL</div></div><div class="network-entrance-actions"><a class="desert-join-link" href="#">join</a></div></div></div></div>';
      main.querySelector('a').focus();main.focus();
      check(style(main).outlineStyle==='none',key+' end card outline');
    }
    checks.push(key);
    frame.remove();
  }
  return checks.join(' ');
}
const temp = mkdtempSync(join(tmpdir(), 'network-layout-'));
try {
  const html = '<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src \'none\'; frame-src \'self\'; style-src \'unsafe-inline\'; script-src \'unsafe-inline\'"><body><script>try {document.body.textContent="OK "+('+measure+')('+JSON.stringify(fixture)+')} catch (e) {document.body.textContent="FAIL "+e.message}</script>';
  const file=join(temp,'test.html');
  writeFileSync(file,html);
  const dom=execFileSync('google-chrome',['--headless','--disable-gpu','--disable-background-networking','--no-first-run','--user-data-dir='+join(temp,'profile'),'--dump-dom',pathToFileURL(file).href],{encoding:'utf8',timeout:45000,stdio:['ignore','pipe','pipe']});
  const result=dom.match(/<body>([^<]+)/)?.[1];
  console.log('Network CSS checks:',result?.slice(0,350));
  assert.ok(result?.startsWith('OK ')&&result.includes('1363x936'),'Network fixture must render correctly.');
} finally {
  rmSync(temp,{force:true,recursive:true});
}
