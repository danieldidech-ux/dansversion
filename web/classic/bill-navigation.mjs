import {billUrl} from './bill-url.mjs';
import {readBill} from './bill-data.mjs';
import {mountBill,unmountBill} from './bill.mjs';
export function installBillNavigation(){
  const root=document.getElementById('bill'),initialURL=location.href,initialTitle=document.title,initialRoute=document.documentElement.dataset.route;
  let initialPage=null,initialTop=0,initialFocus=null,prefetching=0,active=false;
  function destination(a){
    if(!a||a.target||a.hasAttribute('download'))return null;
    const u=new URL(a.href);
    return u.origin===location.origin&&u.pathname===location.pathname&&u.searchParams.get('view')==='bill'&&billUrl(u.searchParams.get('type'),u.searchParams.get('number'))?u:null;
  }
  function preload(e){
    if(navigator.connection?.saveData||prefetching>=2)return;
    const u=destination(e.target.closest?.('a'));if(!u)return;
    const q=new URLSearchParams({type:u.searchParams.get('type'),number:u.searchParams.get('number')});
    prefetching++;readBill(q).catch(()=>{}).finally(()=>prefetching--);
  }
  for(const name of ['pointerover','focusin','pointerdown'])document.addEventListener(name,preload,{passive:true});
  let warmed=0;
  const observed=new WeakSet();
  const visible=new IntersectionObserver(entries=>{for(const entry of entries){if(!entry.isIntersecting||warmed>=4||prefetching>=2)continue;const a=entry.target;visible.unobserve(a);warmed++;preload({target:a});}},{rootMargin:'0px'});
  function watch(){if(warmed>=4)return;for(const a of document.querySelectorAll('a[href*="view=bill&"]'))if(!observed.has(a)&&!a.closest('#bill')){observed.add(a);visible.observe(a);}}
  const mutations=new MutationObserver(watch);mutations.observe(document.querySelector('main'),{childList:true,subtree:true});
  setTimeout(watch,250);
  function open(u,a){
    active=true;
    for(const el of document.querySelectorAll('main > section,main > .home'))el.hidden=el!==root;
    document.documentElement.dataset.route='bill';root.hidden=false;
    unmountBill(root);
    root.querySelector('.bill-content').replaceChildren();root.querySelector('.bill-lead').replaceChildren();root.querySelector('.bill-nav').replaceChildren();root.querySelector('[role=status]').replaceChildren();
    const row=a?.closest('[data-bill]'),title=row?.querySelector('td:nth-child(2)')?.textContent;
    root.querySelector('h1').textContent=u.searchParams.get('type')+String(Number(u.searchParams.get('number'))).padStart(4,'0')+(title?' — '+title:'');
    scrollTo(0,0);void mountBill(root,u.searchParams);
  }
  document.addEventListener('click',e=>{
    if(e.defaultPrevented||e.button!==0||e.metaKey||e.ctrlKey||e.shiftKey||e.altKey)return;
    const a=e.target.closest('a'),u=destination(a);if(!u)return;
    e.preventDefault();
    if(location.href===initialURL){initialPage=[...document.querySelectorAll('main > section,main > .home')].find(el=>!el.hidden);initialTop=scrollY;initialFocus=a;}
    history.replaceState({...history.state,billPlace:{top:scrollY}},'');
    history.pushState({ogilgaBill:true,from:location.href},'',u);open(u,a);
  });
  window.addEventListener('popstate',()=>{
    if(!active&&!history.state?.ogilgaBill)return;
    if(location.href===initialURL&&initialPage&&initialPage!==root){
      active=false;unmountBill(root);
      for(const el of document.querySelectorAll('main > section,main > .home'))el.hidden=el!==initialPage;
      document.documentElement.dataset.route=initialRoute;document.title=initialTitle;
      // A background refresh can redraw the list while the bill is open, which replaces
      // the link that was clicked; focus the same destination in the redrawn list.
      requestAnimationFrame(()=>{scrollTo(0,initialTop);const target=initialFocus?.isConnected?initialFocus:initialFocus&&[...initialPage.querySelectorAll('a[href]')].find(a=>a.href===initialFocus.href);target?.focus({preventScroll:true});});
    }else if(new URLSearchParams(location.search).get('view')==='bill')open(new URL(location.href));
    else location.reload();
  });
}
