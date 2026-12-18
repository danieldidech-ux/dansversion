const node=(tag,text)=>Object.assign(document.createElement(tag),{textContent:text||''});
function bar(label){const title=node('h2',label);title.className='bar';return title;}
function paragraph(...parts){const p=node('p');for(const part of parts){if(typeof part==='string'){p.append(part);continue;}const a=node('a',part.text);a.href=part.href;p.append(a);}return p;}
export function mountAbout(root){
 const nav=root.querySelector('nav'),title=root.querySelector('h1'),status=root.querySelector('[role=status]');
 const body=root.querySelector('.chamber-content');body.className='chamber-content about-content';
 const home=node('a','Home');home.href='./';nav.replaceChildren(home);
 title.textContent='About OGILGA';document.title='About OGILGA';
 status.textContent='';
 body.replaceChildren(
  bar('An unofficial reader'),
  paragraph('OGILGA is an independent reader of Illinois General Assembly records. It is not an official website. It is not run by, endorsed by, or affiliated with the Illinois General Assembly, the Senate, the House of Representatives, or any of their offices.'),
  bar('Where the records come from'),
  paragraph('Bills, members, committees, hearings, journals, transcripts and Public Acts are read from the official site, ',{text:'ilga.gov',href:'https://www.ilga.gov/'},'. Pages show when they were last checked against ILGA and link the official source.'),
  paragraph('The official record is the one published by the General Assembly. If OGILGA and ilga.gov ever differ, rely on ilga.gov.'),
  bar('Older assemblies'),
  paragraph('Records for previous General Assemblies come from ILGA’s own archive. Historical coverage varies by assembly, and some older records are available only as scanned documents. ',{text:'Browse previous assemblies',href:'?view=assemblies'},'.')
 );
}
