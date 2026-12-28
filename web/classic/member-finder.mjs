// Two forms of a name, because reports often leave out titles, middle initials and suffixes.
const nameKey=name=>name.replace(/^(?:Dr|Rev)\.?\s+/i,'').replace(/-\s+/g,'-').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z ,-]/g,'').split(/[\s,]+/).filter(Boolean).sort().join(' ');
const shortKey=name=>nameKey(name).split(' ').filter(w=>w.length>1&&!/^(?:jr|sr|ii|iii|iv)$/.test(w)).join(' ');
// Finds a member's page by name. A chamber, when known, tells a former Representative from
// the same person's later seat in the Senate. A name that fits two people finds no one.
export function memberFinder(members){
 const maps={House:[new Map(),new Map()],Senate:[new Map(),new Map()]};
 const add=(map,k,m)=>{const was=map.get(k);map.set(k,was===undefined||was?.id===m.id?m:null);};
 for(const [name,chamber,id] of members){const m={chamber,id};add(maps[chamber][0],nameKey(name),m);add(maps[chamber][1],shortKey(name),m);}
 const look=(chamber,name)=>maps[chamber][0].get(nameKey(name))||maps[chamber][1].get(shortKey(name))||null;
 return (name,chamber)=>{name=name.replace(/\s*\([A-Z]\)$/,'');const first=chamber||'House',other=first==='House'?'Senate':'House';return look(first,name)||(chamber?null:look(other,name));};
}
