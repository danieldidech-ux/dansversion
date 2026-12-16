import{showSavedPage}from'./saved-pages.mjs?v=78045a51d3cf';import{apiBase}from'./api-url.mjs?v=78045a51d3cf';import{copyText}from'./statutes.mjs?v=78045a51d3cf';
const node=(tag,text='')=>Object.assign(document.createElement(tag),{textContent:text});
const link=(text,href)=>Object.assign(node('a',text),{href});
export async function mountPublicAct(root,params){
 const id=params.get('number');if(!/^\d{3}-\d{4}$/.test(id||''))throw Error('Invalid Public Act');
 const body=root.querySelector('.chamber-content'),title=root.querySelector('h1'),nav=root.querySelector('nav'),status=root.querySelector('[role=status]');
 title.textContent='Public Act '+id;document.title=title.textContent+' · OGILGA';body.replaceChildren();nav.replaceChildren();
 const back=link('Back to previous page','?view=statutes');if(document.referrer&&new URL(document.referrer).origin===location.origin)back.onclick=e=>{if(!e.metaKey&&!e.ctrlKey&&!e.shiftKey&&!e.altKey){e.preventDefault();history.back();}};
 nav.append(back,' / ',link('Illinois Compiled Statutes','?view=statutes'));
 await showSavedPage({params,url:apiBase+'public-act?'+new URLSearchParams({number:id}),root:body,render(data){
  if(!new URL(data.officialUrl).pathname.endsWith('/'+id))throw Error('Act identity mismatch');
  const template=document.createElement('template');template.innerHTML=data.markup;
  const full=document.createElement('template');if(data.textMarkup)full.innerHTML=data.textMarkup;
  const original=data.textMarkup?full.content:template.content.querySelector('#billtextanchor');if(!original||/too large for display/i.test(original.textContent))throw Error('Act text unavailable');
  const text=node('div');text.className='bill-content bill-document';for(const child of original.childNodes)text.append(copyText(child));
  const tools=node('p'),print=node('button','Print');print.onclick=()=>window.print();tools.append(print,' · ',link('Official source',data.officialUrl));
  const bill=template.content.querySelector('a[href*="/Legislation/BillStatus?"]');if(bill){const u=new URL(bill.getAttribute('href'),data.officialUrl),ga=Number(id.slice(0,3));let href='?'+new URLSearchParams({view:'archive',ga,source:u.pathname+u.search});if(ga===104&&Date.now()<Date.parse('2027-01-13T18:00:00Z'))href='?'+new URLSearchParams({view:'bill',type:u.searchParams.get('DocTypeID'),number:u.searchParams.get('DocNum')});tools.prepend(link('Bill history',href),' · ');}
  body.replaceChildren(tools,text);status.replaceChildren();
 },onError(){const retry=node('button','Retry');retry.onclick=()=>location.reload();status.replaceChildren('This Public Act’s text could not be loaded. ',retry,' · ',link('Official source','https://www.ilga.gov/Legislation/PublicActs/View/'+id));}});
}
