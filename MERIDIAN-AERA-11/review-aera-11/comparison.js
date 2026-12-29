function initComparison(prefix,shots){
 const id=name=>document.getElementById(name);
 const frame=id('frame'),slider=frame.querySelector('input');
 function setSplit(x){
  slider.value=x;frame.style.setProperty('--split',x+'%');
  id('left').hidden=x<17;id('right').hidden=x>83;
 }
 function choose(name){
  const [title,note,focus,hour,site,aircraft,cinema,weather,sea]=shots[name];
  for(const b of document.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.dataset.shot===name));
  id('title').textContent=title;id('note').textContent=note;
  id('current').src=id('original').href='images/'+prefix+'-'+name+'.png';
  id('old').src='images/'+prefix+'-'+name+'-old.png';
  const url=new URL(id('fly').href);url.searchParams.set('sunHour',hour);
  if(site)url.searchParams.set('terrainSite',site);
  if(aircraft)url.searchParams.set('aircraft',aircraft);
  if(weather!=null)url.searchParams.set('weatherSeed',weather);
  if(sea)url.searchParams.set('sea',sea);
  else url.searchParams.delete('sea');
  if(cinema)url.searchParams.set('cinema','1');
  else url.searchParams.delete('cinema');
  id('fly').href=url;
  id('current').alt=title+' · 当前版';id('old').alt=title+' · 上一版';
  frame.style.setProperty('--focus',focus);setSplit(40);
 }
 for(const b of document.querySelectorAll('nav button'))b.onclick=()=>choose(b.dataset.shot);
 slider.oninput=()=>setSplit(Number(slider.value));
 id('before').onclick=()=>setSplit(100);id('after').onclick=()=>setSplit(0);
 id('zoom').onclick=()=>{
  const on=frame.classList.toggle('zoom');id('zoom').setAttribute('aria-pressed',String(on));
  id('zoom').textContent=on?'恢复全景':'放大细节';
 };
 choose(document.querySelector('nav button').dataset.shot);
}
