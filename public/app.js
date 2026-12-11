/* ===== APLICACIÓN / INTERFAZ ===== */
(function(){
const $=s=>document.querySelector(s),$$=s=>[...document.querySelectorAll(s)];
const esc=s=>String(s==null?'':s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const BLUE='#1E6FD9',RED='#E53935',YEL='#F3D985',RC={A:'#7B1FA2',B:'#00796B'};
const {xy,hhmm,toMin,hav}=CORE;
let RAW=[],OFFICE=[-12.0472518,-77.1258842],RES=null,NET=null,NETKEY='',SRC='Base de datos Supabase';
const env={DISTRICTS:EMBED.DISTRICTS,get office(){return OFFICE;},getNet(o){const k=o.join(',');if(!NET||NETKEY!==k){NET=CORE.buildNet(EMBED.AV,o);NETKEY=k;}return NET;}};
const F={tipo:{Empleado:true,Trainee:true},mob:'all',ruta:{A:true,B:true},acc:{'1':true,'2':true,'3':true,D:true},stop:'all',q:'',modoOff:new Set(),distOff:new Set()};
const V={avs:true,names:true,links:true,cards:true,dists:true,mode:'ida',fs:1.3};
let VB=null,BOUNDS=null,SORT={k:'ruta',d:1},TAB='pax',LAST=null;

/* ---------- parámetros ---------- */
function readPrm(){
  const num=(id,d)=>{const v=parseFloat($(id).value);return isFinite(v)?v:d;};
  const k=id=>{const v=$(id).value;return v==='auto'?0:parseInt(v,10);};
  return {sede:'Callao',pct:Math.min(100,Math.max(10,num('#pPct',80))),arr:toMin($('#pArr').value)||525,dep:toMin($('#pDep').value)||1055,vam:Math.max(5,num('#pVam',15)),vpm:Math.max(5,num('#pVpm',13)),
    dw:Math.max(0,num('#pDw',2)),maxRide:Math.max(30,num('#pMax',90)),maxDet:0.1,wacc:2,cut:num('#pCut',-12.0445),kA:k('#pKA'),kB:k('#pKB'),margin:Math.max(0,num('#pMar',12))};
}
function status(msg,kind){const s=$('#status');s.textContent=msg;s.className=kind||'';}

/* ---------- cálculo ---------- */
function recalc(resetView){
  status('Calculando rutas…','busy');
  setTimeout(()=>{
    try{
      const t0=performance.now();
      RES=CORE.computePlan(RAW,readPrm(),env);
      if(!RES.people.length)throw new Error('No hay colaboradores de la Sede Callao con los criterios actuales.');
      buildDynamicFilters();computeBounds();if(resetView||!VB)VB={...BOUNDS};
      render();
      const nR=RES.people.length;
      status(`${SRC} · ${RAW.length} registros · ${RES.totalSede} de Sede Callao · ${nR} en el plan · calculado en ${Math.round(performance.now()-t0)} ms`,'ok');
    }catch(e){console.error(e);status('Error: '+e.message,'err');}
  },30);
}
function computeBounds(){
  const pts=[];RES.people.forEach(p=>pts.push(xy(p.lat,p.lon)));
  ['A','B'].forEach(r=>RES.routes[r]&&RES.routes[r].stops.forEach(s=>pts.push([s.x,s.y])));pts.push(xy(OFFICE[0],OFFICE[1]));
  let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9;pts.forEach(p=>{x0=Math.min(x0,p[0]);x1=Math.max(x1,p[0]);y0=Math.min(y0,-p[1]);y1=Math.max(y1,-p[1]);});
  const pad=1.8;x0-=pad;x1+=pad;y0-=pad;y1+=pad;let w=x1-x0,h=y1-y0;
  const el=$('#svg'),ratio=(el.clientWidth||900)/(el.clientHeight||700);
  if(w/h<ratio){const nw=h*ratio;x0-=(nw-w)/2;w=nw;}else{const nh=w/ratio;y0-=(nh-h)/2;h=nh;}
  BOUNDS={x:x0,y:y0,w,h};
}

/* ---------- filtros dinámicos ---------- */
function buildDynamicFilters(){
  const modos=[...new Set(RES.people.map(p=>p.modo||'(sin dato)'))].sort(),dist=[...new Set(RES.people.map(p=>p.distrito||'(sin dato)'))].sort();
  F.modoOff=new Set([...F.modoOff].filter(x=>modos.includes(x)));F.distOff=new Set([...F.distOff].filter(x=>dist.includes(x)));
  const cnt=(k,v)=>RES.people.filter(p=>(p[k]||'(sin dato)')===v).length;
  $('#fModo').innerHTML=modos.map(m=>`<label><input type="checkbox" data-modo="${esc(m)}" ${F.modoOff.has(m)?'':'checked'}> ${esc(m)} <span class="n">${cnt('modo',m)}</span></label>`).join('');
  $('#fDist').innerHTML=dist.map(m=>`<label><input type="checkbox" data-dist="${esc(m)}" ${F.distOff.has(m)?'':'checked'}> ${esc(m)} <span class="n">${cnt('distrito',m)}</span></label>`).join('');
  const sel=$('#fStop'),all=[];['A','B'].forEach(r=>RES.routes[r]&&RES.routes[r].stops.forEach(s=>all.push(s)));
  sel.innerHTML='<option value="all">Todos los paraderos</option><option value="D">Solo directos a oficina</option>'+all.map(s=>`<option value="${s.code}">${s.code} · ${esc(s.title)}</option>`).join('');
  if(!all.some(s=>s.code===F.stop)&&F.stop!=='D')F.stop='all';sel.value=F.stop;
}

/* ---------- visibilidad ---------- */
const accCat=p=>p.directo?'D':p.acceso<=1?'1':p.acceso<=2.5?'2':'3';
function visible(p){
  if(!F.tipo[p.tipo]&&(p.tipo==='Empleado'||p.tipo==='Trainee'))return false;
  if(F.mob==='only'&&p.modo!=='Movilidad propia')return false;
  if(F.mob==='none'&&p.modo==='Movilidad propia')return false;
  if(F.modoOff.has(p.modo||'(sin dato)')||F.distOff.has(p.distrito||'(sin dato)'))return false;
  if(!F.ruta[p.ruta]||!F.acc[accCat(p)])return false;
  if(F.stop==='D'){if(!p.directo)return false;}else if(F.stop!=='all'&&p.stop!==F.stop)return false;
  if(F.stop!=='all'&&F.stop!=='D'&&p.directo)return false;
  if(F.q&&!(p.nombre+' '+p.distrito+' '+p.area).toLowerCase().includes(F.q))return false;
  return true;
}

/* ---------- render principal ---------- */
function render(){if(!RES)return;const vis=new Set(RES.people.filter(visible).map(p=>p.id));LAST=vis;drawMap(vis);drawKpis(vis);drawTables(vis);}
let rq=null;const renderSoon=()=>{clearTimeout(rq);rq=setTimeout(render,40);};

/* ---------- KPIs ---------- */
function drawKpis(vis){
  const P=RES.people,bus=P.filter(p=>!p.directo),vb=bus.filter(p=>vis.has(p.id));
  const card=(t,v,s,c)=>`<div class="kpi"${c?` style="border-top-color:${c}"`:''}><div class="kt">${t}</div><div class="kv">${v}</div><div class="ks">${s}</div></div>`;
  const rk=r=>{const R=RES.routes[r];if(!R)return card(`Bus ${r}`,'—','Sin pasajeros',RC[r]);
    const v=R.stops.reduce((a,s)=>a+s.members.filter(i=>vis.has(i)).length,0);
    return card(`Bus ${r} · ${r==='A'?'Norte':'Sur / Centro'}`,`${v}<small> / ${R.pax} pax</small>`,`<b>${R.seats} asientos</b> sugeridos · ${R.stops.length} paradas · ${R.len.toFixed(1)} km · ${Math.round(R.ride)} min a bordo${R.repeated?` · <span class="warn">${R.repeated} tramo(s) repetido(s)</span>`:' · sin tramos repetidos'}`,RC[r]);};
  const c1=vb.filter(p=>p.acceso<=1).length,c2=vb.filter(p=>p.acceso>1&&p.acceso<=2.5).length,c3=vb.filter(p=>p.acceso>2.5).length;
  const pct=x=>vb.length?Math.round(100*x/vb.length):0;
  $('#kpis').innerHTML=card('Colaboradores visibles',`${vis.size}<small> / ${P.length}</small>`,`${RES.excl.length} excluidos de ${RES.totalSede} en Sede Callao`)+rk('A')+rk('B')+
    card('Acceso al paradero',`${pct(c1)}%<small> ≤ 1 km</small>`,`1–2,5 km: ${c2} · &gt; 2,5 km: ${c3} · directos: ${P.filter(p=>p.directo&&vis.has(p.id)).length}`)+
    card(V.mode==='ida'?'Llegada a oficina':'Salida de oficina',V.mode==='ida'?hhmm(RES.prm.arr):hhmm(RES.prm.dep),V.mode==='ida'?'Ventana de flexibilidad ±10 min':'Pico de la tarde ≈ 17:45');
}

/* ---------- tablas ---------- */
function drawTables(vis){
  const P=RES.people.filter(p=>vis.has(p.id));
  const stopOf=p=>p.stop?RES.routes[p.ruta].stops.find(s=>s.code===p.stop):null;
  const rows=P.map(p=>{const s=stopOf(p);return {id:p.id,nombre:p.nombre,tipo:p.tipo,ruta:p.ruta,parada:p.directo?'Directo':p.stop,modo:p.modo,distrito:p.distrito,area:p.area,acceso:p.directo?null:p.acceso,dOfi:p.ofiVia,ida:p.directo||!s?'':hhmm(s.ida),vta:p.directo||!s?'':hhmm(s.vta)};});
  const cmp=(a,b)=>{const x=a[SORT.k],y=b[SORT.k];if(x==null||x==='')return 1;if(y==null||y==='')return -1;return (typeof x==='number'?x-y:String(x).localeCompare(String(y),'es',{numeric:true}))*SORT.d;};
  rows.sort(cmp);
  const th=(k,t)=>`<th data-sort="${k}" class="${SORT.k===k?'s':''}">${t}${SORT.k===k?(SORT.d>0?' ▲':' ▼'):''}</th>`;
  const dot=t=>`<i class="dot" style="background:${t==='Empleado'?BLUE:RED}"></i>`;
  $('#tPax').innerHTML=`<table><thead><tr>${th('nombre','Nombre')}${th('tipo','Tipo')}${th('ruta','Ruta')}${th('parada','Paradero')}${th('modo','Cómo se desplaza hoy')}${th('distrito','Distrito')}${th('area','Área')}${th('acceso','Acceso (km)')}${th('dOfi','A oficina (km)')}${th('ida','Recojo ida')}${th('vta','Regreso')}</tr></thead><tbody>${
    rows.map(r=>`<tr data-p="${r.id}"><td>${dot(r.tipo)}${esc(r.nombre)}${r.modo==='Movilidad propia'?' <span class="ul" title="Movilidad propia">▁</span>':''}</td><td>${esc(r.tipo)}</td><td><b style="color:${RC[r.ruta]}">${r.ruta}</b></td><td>${esc(r.parada)}</td><td>${esc(r.modo)}</td><td>${esc(r.distrito)}</td><td>${esc(r.area)}</td><td class="num">${r.acceso==null?'—':r.acceso.toFixed(1)}</td><td class="num">${r.dOfi.toFixed(1)}</td><td>${r.ida||'—'}</td><td>${r.vta||'—'}</td></tr>`).join('')||'<tr><td colspan="11" class="empty">Ningún colaborador coincide con los filtros.</td></tr>'}</tbody></table>`;
  $('#cntPax').textContent=rows.length;
  let sr='';['A','B'].forEach(r=>{const R=RES.routes[r];if(!R)return;R.stops.forEach(s=>{const v=s.members.filter(i=>vis.has(i)).length;
    sr+=`<tr data-s="${s.code}"><td><b style="color:${RC[r]}">${s.code}</b></td><td>${esc(s.title)}</td><td class="num">${v} / ${s.members.length}</td><td>${hhmm(s.ida)}</td><td>${hhmm(s.vta)}</td><td class="num">${s.rem.toFixed(1)}</td><td class="num">${s.lat.toFixed(5)}, ${s.lon.toFixed(5)}</td></tr>`;});});
  $('#tStops').innerHTML=`<table><thead><tr><th>Paradero</th><th>Punto de encuentro (referencial)</th><th>Pax visibles / total</th><th>Paso ida</th><th>Paso vuelta</th><th>Km a oficina</th><th>Coordenadas</th></tr></thead><tbody>${sr}</tbody></table>`;
  $('#tExcl').innerHTML=`<table><thead><tr><th>Nombre</th><th>Distrito</th><th>Cómo se desplaza hoy</th><th>Dist. recta a oficina</th><th>Motivo</th></tr></thead><tbody>${RES.excl.map(e=>`<tr><td>${esc(e.nombre)}</td><td>${esc(e.distrito)}</td><td>${esc(e.modo)}</td><td class="num">${e.dOfi!=null?e.dOfi.toFixed(1)+' km':'—'}</td><td>${esc(e.motivo)}</td></tr>`).join('')}</tbody></table>`;
  $('#cntExcl').textContent=RES.excl.length;
}

/* ---------- mapa ---------- */
const PX=(x,y)=>[x,-y];
function ovl(a,b,pad){pad=pad||0.03;return !(a[2]+pad<b[0]||b[2]+pad<a[0]||a[3]+pad<b[1]||b[3]+pad<a[1]);}
function drawMap(vis){
  const svg=$('#svg'),S=V.fs,fsN=0.235*S,fsA=0.18*S,u=0.2*S,B=BOUNDS;
  svg.setAttribute('viewBox',`${VB.x} ${VB.y} ${VB.w} ${VB.h}`);
  const net=RES.net,out=[],placed=[];
  const X0=B.x,X1=B.x+B.w,Y0=B.y,Y1=B.y+B.h;
  out.push(`<rect x="${X0-50}" y="${Y0-50}" width="${B.w+100}" height="${B.h+100}" fill="#ECECEC"/>`);
  // mar
  const coast=EMBED.COAST.map(([lo,la])=>{const p=xy(la,lo);return PX(p[0],p[1]);});
  const sea=[[X0-60,coast[0][1]-60],[coast[0][0],coast[0][1]-60],...coast,[coast[coast.length-1][0],Y1+60],[X0-60,Y1+60]];
  out.push(`<polygon points="${sea.map(p=>p.join(',')).join(' ')}" fill="#C7CDD2" stroke="#A9B1B8" stroke-width="0.04"/>`);
  out.push(`<text x="${X0+1.2}" y="${Y1-2.2}" font-size="${0.6*S}" fill="#8C969E" font-style="italic" transform="rotate(-30 ${X0+1.2} ${Y1-2.2})">OCÉANO PACÍFICO</text>`);
  if(V.dists)Object.entries(EMBED.DISTRICTS).forEach(([n,[la,lo]])=>{const p=xy(la,lo),q=PX(p[0],p[1]);if(q[0]>X0&&q[0]<X1&&q[1]>Y0&&q[1]<Y1)out.push(`<text x="${q[0]}" y="${q[1]}" font-size="${0.3*S}" font-weight="700" fill="#BDBDBD" text-anchor="middle" pointer-events="none">${esc(n)}</text>`);});
  // avenidas
  const names=Object.keys(EMBED.AV),flip=pts=>pts.map(p=>PX(p[0],p[1]));
  names.forEach(n=>{const pts=flip(net.lines[n].pts).map(p=>p.join(',')).join(' '),w=EMBED.W[n]===3;out.push(`<polyline points="${pts}" fill="none" stroke="#B0B0B0" stroke-width="${w?0.1:0.07}" stroke-linecap="round" stroke-linejoin="round"/>`);});
  names.forEach(n=>{const pts=flip(net.lines[n].pts).map(p=>p.join(',')).join(' '),w=EMBED.W[n]===3;out.push(`<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="${w?0.07:0.045}" stroke-linecap="round" stroke-linejoin="round"/>`);});
  if(V.avs)names.forEach(n=>{const L=net.lines[n],fr=L.L<5?[.5]:L.L<12?[.3,.75]:[.15,.5,.85];
    fr.forEach(f=>{const s=f*L.L;let i=0;while(i<L.pts.length-2&&L.cum[i+1]<=s)i++;const a=L.pts[i],b=L.pts[i+1],t=(s-L.cum[i])/(L.cum[i+1]-L.cum[i]||1);
      const px=a[0]*(1-t)+b[0]*t,py=a[1]*(1-t)+b[1]*t;let ang=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI;if(ang>90)ang-=180;if(ang<-90)ang+=180;
      const nx=-Math.sin(ang*Math.PI/180)*0.27*S,ny=Math.cos(ang*Math.PI/180)*0.27*S,X=px+nx,Y=-(py+ny);
      if(X<X0||X>X1||Y<Y0||Y>Y1)return;
      out.push(`<text x="${X}" y="${Y}" font-size="${fsA}" fill="#9A9A9A" font-style="italic" text-anchor="middle" dominant-baseline="middle" transform="rotate(${-ang} ${X} ${Y})" class="halo" pointer-events="none">${esc(n.replace('Vía Expresa (Paseo de la República)','Vía Expresa'))}</text>`);});});
  // rutas
  const arrowsAt=[];
  ['A','B'].forEach(r=>{const R=RES.routes[r];if(!R)return;const on=F.ruta[r],op=on?1:0.12;
    const pts=flip(R.path).map(p=>p.join(',')).join(' ');
    out.push(`<polyline points="${pts}" fill="none" stroke="#fff" stroke-width="0.19" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`);
    out.push(`<polyline points="${pts}" fill="none" stroke="${RC[r]}" stroke-width="0.11" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"><title>Ruta ${r}</title></polyline>`);
    if(!on)return;
    const P=R.path;const cum=[0];for(let i=1;i<P.length;i++)cum.push(cum[i-1]+Math.hypot(P[i][0]-P[i-1][0],P[i][1]-P[i-1][1]));
    for(let t=0.8;t<cum[cum.length-1]-0.5;t+=1.7){let i=0;while(i<P.length-2&&cum[i+1]<=t)i++;const sg=cum[i+1]-cum[i]||1,k=(t-cum[i])/sg,x=P[i][0]*(1-k)+P[i+1][0]*k,y=P[i][1]*(1-k)+P[i+1][1]*k;
      let ang=Math.atan2(-(P[i+1][1]-P[i][1]),P[i+1][0]-P[i][0])*180/Math.PI;if(V.mode==='vuelta')ang+=180;
      arrowsAt.push(`<path d="M-0.07 -0.06 L0.07 0 L-0.07 0.06 Z" fill="#fff" transform="translate(${x} ${-y}) rotate(${ang})" pointer-events="none"/>`);}
    // reservar espacio de la ruta
    for(let t=0;t<cum[cum.length-1];t+=0.35){let i=0;while(i<P.length-2&&cum[i+1]<=t)i++;const sg=cum[i+1]-cum[i]||1,k=(t-cum[i])/sg,x=P[i][0]*(1-k)+P[i+1][0]*k,y=-(P[i][1]*(1-k)+P[i+1][1]*k);placed.push([x-0.2,y-0.2,x+0.2,y+0.2]);}
  });
  out.push(...arrowsAt);
  // personas visibles (posición con jitter)
  const pp=RES.people.filter(p=>vis.has(p.id)).map(p=>({p,pos:PX(...xy(p.lat,p.lon))}));
  const seen={};pp.forEach(o=>{const k=o.pos[0].toFixed(3)+'|'+o.pos[1].toFixed(3);const n=seen[k]||0;seen[k]=n+1;if(n){o.pos[0]+=0.16*n;o.pos[1]-=0.10*n;}});
  const stopPos={};['A','B'].forEach(r=>RES.routes[r]&&RES.routes[r].stops.forEach(s=>{stopPos[s.code]=PX(s.x,s.y);}));
  // conexiones
  if(V.links)pp.forEach(o=>{if(o.p.directo||!o.p.stop)return;const s=stopPos[o.p.stop];out.push(`<line x1="${o.pos[0]}" y1="${o.pos[1]}" x2="${s[0]}" y2="${s[1]}" stroke="${RC[o.p.ruta]}" stroke-width="0.025" stroke-dasharray="0.12 0.09" opacity=".6" pointer-events="none"/>`);});
  // paraderos
  const stopsVis=[];
  ['A','B'].forEach(r=>{const R=RES.routes[r];if(!R)return;R.stops.forEach(s=>{const nv=s.members.filter(i=>vis.has(i));const hide=!F.ruta[r]||(F.stop!=='all'&&F.stop!==s.code)||(!nv.length&&vis.size<RES.people.length);
    stopsVis.push({s,hide,nv});const [x,y]=stopPos[s.code];placed.push([x-0.28,y-0.28,x+0.28,y+0.28]);
    out.push(`<g data-s="${s.code}" class="stop" opacity="${hide?0.3:1}"><rect x="${x-0.2}" y="${y-0.2}" width="0.4" height="0.4" rx="0.08" fill="${RC[r]}" stroke="#fff" stroke-width="0.04"/><text x="${x}" y="${y}" font-size="0.2" fill="#fff" font-weight="700" text-anchor="middle" dominant-baseline="central" pointer-events="none">${s.code}</text></g>`);});});
  // oficina
  const o=PX(...xy(OFFICE[0],OFFICE[1])),sz=0.34;placed.push([o[0]-1.3,o[1]-1.35,o[0]+1.3,o[1]+0.3]);
  out.push(`<g class="office"><rect x="${o[0]-sz*0.55}" y="${o[1]-sz*1.0}" width="${sz*1.1}" height="${sz*1.5}" fill="${YEL}" stroke="#3A3A3A" stroke-width="0.04"/><polygon points="${o[0]-sz*0.7},${o[1]-sz*1.0} ${o[0]},${o[1]-sz*1.45} ${o[0]+sz*0.7},${o[1]-sz*1.0}" fill="${YEL}" stroke="#3A3A3A" stroke-width="0.04"/>`+
    [-0.28,0.08].map(dx=>[0,0.38,0.76].map(dy=>`<rect x="${o[0]+sz*dx}" y="${o[1]-sz*0.9+sz*dy*0.9}" width="${sz*0.2}" height="${sz*0.2}" fill="#3A3A3A"/>`).join('')).join('')+
    `<rect x="${o[0]-1.3}" y="${o[1]-sz*1.45-0.68}" width="2.6" height="0.58" rx="0.08" fill="${YEL}" stroke="#3A3A3A" stroke-width="0.025"/><text x="${o[0]}" y="${o[1]-sz*1.45-0.48}" font-size="0.19" font-weight="800" text-anchor="middle" fill="#222">OFICINA 1</text><text x="${o[0]}" y="${o[1]-sz*1.45-0.23}" font-size="0.15" text-anchor="middle" fill="#222">Av. Néstor Gambetta 358</text></g>`);
  pp.forEach(q=>placed.push([q.pos[0]-0.15,q.pos[1]-0.2,q.pos[0]+0.15,q.pos[1]+0.2]));
  // fichas
  const cardsSvg=[];
  if(V.cards){
    const dots=pp.map(q=>q.pos);
    const items=stopsVis.filter(z=>!z.hide).map(z=>{const nv=z.nv,rows=Math.max(1,Math.ceil(nv.length/12));
      const title=`${z.s.code} · ${z.s.avs}`,l2=`Ida ${hhmm(z.s.ida)}  ·  Vuelta ${hhmm(z.s.vta)}  ·  ${nv.length} pax`;
      const w=Math.max(title.length*0.62*u+1.8*u,l2.length*0.56*u+1.8*u,Math.min(nv.length,12)*1.55*u+1.4*u,12*u),h=2.2*u+1.9*u+rows*1.7*u+0.5*u;return {...z,w,h,title,l2,rows};}).sort((a,b)=>b.nv.length-a.nv.length);
    const step=0.4;
    items.forEach(it=>{const [sx,sy]=stopPos[it.s.code];let best=null;
      for(let cx=X0+it.w/2+0.1;cx<X1-it.w/2-0.1;cx+=step)for(let cy=Y0+it.h/2+0.1;cy<Y1-it.h/2-0.1;cy+=step){
        const rc=[cx-it.w/2,cy-it.h/2,cx+it.w/2,cy+it.h/2];let bad=false;for(const p of placed){if(ovl(rc,p,0.2)){bad=true;break;}}if(bad)continue;
        let nd=0;for(const d of dots)if(d[0]>rc[0]-1&&d[0]<rc[2]+1&&d[1]>rc[1]-1&&d[1]<rc[3]+1)nd++;
        const sc=Math.hypot(cx-sx,cy-sy)+1.6*nd;if(!best||sc<best[0])best=[sc,rc];}
      if(!best)best=[0,[sx+0.5,sy+0.5,sx+0.5+it.w,sy+0.5+it.h]];
      const rc=best[1];placed.push(rc);const col=RC[it.s.ruta],[x0,y0]=rc,w=it.w,h=it.h;
      const cxm=Math.min(Math.max(sx,rc[0]),rc[2]),cym=Math.min(Math.max(sy,rc[1]),rc[3]);
      let g=`<g data-s="${it.s.code}" class="card"><line x1="${sx}" y1="${sy}" x2="${cxm}" y2="${cym}" stroke="${col}" stroke-width="0.05"/>`+
        `<rect x="${x0}" y="${y0}" width="${w}" height="${h}" rx="0.1" fill="#fff" stroke="${col}" stroke-width="0.05"/><path d="M${x0} ${y0+2.2*u} V${y0+0.1} a0.1 0.1 0 0 1 0.1 -0.1 H${x0+w-0.1} a0.1 0.1 0 0 1 0.1 0.1 V${y0+2.2*u} Z" fill="${col}"/>`+
        `<text x="${x0+0.7*u}" y="${y0+1.1*u}" font-size="${u*1.05}" fill="#fff" font-weight="700" dominant-baseline="central">${esc(it.title)}</text>`+
        `<text x="${x0+0.7*u}" y="${y0+2.2*u+1.0*u}" font-size="${u*1.0}" fill="#222" dominant-baseline="central"><tspan font-weight="${V.mode==='ida'?800:400}">Ida ${hhmm(it.s.ida)}</tspan>  ·  <tspan font-weight="${V.mode==='vuelta'?800:400}">Vuelta ${hhmm(it.s.vta)}</tspan>  ·  ${it.nv.length} pax</text>`;
      const mem=it.nv.map(i=>RES.people[i]).sort((a,b)=>(a.tipo===b.tipo?0:a.tipo==='Empleado'?-1:1)||(a.modo===b.modo?0:a.modo==='Movilidad propia'?-1:1));
      mem.forEach((p,k)=>{const rr=Math.floor(k/12),cc=k%12,dx=x0+1.0*u+cc*1.55*u,dy=y0+2.2*u+1.9*u+rr*1.7*u+0.9*u;
        g+=`<circle cx="${dx}" cy="${dy}" r="${0.52*u}" fill="${p.tipo==='Empleado'?BLUE:RED}" stroke="#fff" stroke-width="0.015"/>`;
        if(p.modo==='Movilidad propia')g+=`<line x1="${dx-0.62*u}" x2="${dx+0.62*u}" y1="${dy+0.78*u}" y2="${dy+0.78*u}" stroke="#000" stroke-width="${0.2*u}"/>`;});
      cardsSvg.push(g+'</g>');});
  }
  // nombres
  const nameSvg=[];
  if(V.names){
    const cand=[];[0.14,0.28,0.45,0.65,0.9,1.2,1.6,2.1,2.7].forEach(rad=>{for(let a=0;a<360;a+=20)cand.push([rad,a*Math.PI/180]);});
    const dens=pp.map(q=>pp.reduce((a,z)=>a+(Math.hypot(z.pos[0]-q.pos[0],z.pos[1]-q.pos[1])<1.2?1:0),0));
    pp.map((q,i)=>({q,d:dens[i]})).sort((a,b)=>b.d-a.d).forEach(({q})=>{
      const txt=q.p.nombre+(q.p.directo?'  ▸ directo':''),w=txt.length*fsN*0.62,h=fsN*1.05;let best=null;
      for(const [rad,ang] of cand){const tx=q.pos[0]+rad*Math.cos(ang),ty=q.pos[1]+rad*Math.sin(ang),right=Math.cos(ang)>=0;
        const rc=right?[tx,ty-h/2,tx+w,ty+h/2]:[tx-w,ty-h/2,tx,ty+h/2];
        if(rc[0]<X0||rc[2]>X1||rc[1]<Y0||rc[3]>Y1)continue;let bad=false;for(const p of placed){if(ovl(rc,p,0.02)){bad=true;break;}}if(bad)continue;
        best={rc,tx,ty,right,rad};break;}
      if(!best)best={rc:[q.pos[0]+0.12,q.pos[1]-h/2,q.pos[0]+0.12+w,q.pos[1]+h/2],tx:q.pos[0]+0.12,ty:q.pos[1],right:true,rad:0};
      placed.push(best.rc);
      if(best.rad>0.2)nameSvg.push(`<line x1="${q.pos[0]}" y1="${q.pos[1]}" x2="${best.tx}" y2="${best.ty}" stroke="#444" stroke-width="0.02" pointer-events="none"/>`);
      nameSvg.push(`<text x="${best.tx}" y="${best.ty}" font-size="${fsN}" font-weight="700" fill="#000" text-anchor="${best.right?'start':'end'}" dominant-baseline="central" class="halo" pointer-events="none">${esc(txt)}</text>`);});
  }
  out.push(...cardsSvg);out.push(...nameSvg);
  // puntos
  pp.forEach(q=>{const p=q.p,[x,y]=q.pos;
    out.push(`<g data-p="${p.id}" class="pt"><circle cx="${x}" cy="${y}" r="0.24" fill="transparent"/><circle cx="${x}" cy="${y}" r="0.11" fill="${p.tipo==='Empleado'?BLUE:RED}" stroke="#fff" stroke-width="0.04"/>`+
      (p.modo==='Movilidad propia'?`<line x1="${x-0.19}" x2="${x+0.19}" y1="${y+0.19}" y2="${y+0.19}" stroke="#000" stroke-width="0.055"/>`:'')+'</g>');});
  svg.innerHTML=out.join('');
}

/* ---------- interacción del mapa ---------- */
const tip=$('#tip');
function showTip(html,e){tip.innerHTML=html;tip.style.display='block';const r=$('#mapcard').getBoundingClientRect();let x=e.clientX-r.left+14,y=e.clientY-r.top+14;if(x>r.width-250)x-=270;tip.style.left=x+'px';tip.style.top=y+'px';}
function personTip(p){const s=p.stop?RES.routes[p.ruta].stops.find(z=>z.code===p.stop):null;
  return `<b>${esc(p.nombre)}</b><br>${esc(p.tipo)} · ${esc(p.distrito)}<br>Hoy: ${esc(p.modo)}${p.area?`<br>Área: ${esc(p.area)}`:''}<br>`+(p.directo?`<b>Directo a oficina</b> (${p.ofiVia.toFixed(1)} km)`:`Ruta ${p.ruta} · paradero <b>${p.stop}</b><br>Acceso: ${p.acceso.toFixed(1)} km · a oficina: ${p.ofiVia.toFixed(1)} km<br>Ida ${hhmm(s.ida)} · Vuelta ${hhmm(s.vta)}`);}
function stopTip(code){const s=RES.routes[code[0]].stops.find(z=>z.code===code),vv=s.members.filter(i=>LAST.has(i)).length;
  return `<b>${s.code} · ${esc(s.title)}</b><br>Ida ${hhmm(s.ida)} · Vuelta ${hhmm(s.vta)}<br>${vv} visibles / ${s.members.length} pax<br>${s.rem.toFixed(1)} km a la oficina<br><span class="mut">Clic para filtrar este paradero</span>`;}
(function initMap(){
  const svg=$('#svg');let drag=null,moved=0;
  const pt=e=>{const p=svg.createSVGPoint();p.x=e.clientX;p.y=e.clientY;return p.matrixTransform(svg.getScreenCTM().inverse());};
  const clampVB=()=>{VB.w=Math.min(Math.max(VB.w,BOUNDS.w*0.06),BOUNDS.w*2.5);VB.h=VB.w*BOUNDS.h/BOUNDS.w;};
  svg.addEventListener('wheel',e=>{if(!VB)return;e.preventDefault();const p=pt(e),f=e.deltaY<0?0.86:1.16,nw=VB.w*f;VB.x=p.x-(p.x-VB.x)*f;VB.y=p.y-(p.y-VB.y)*f;VB.w=nw;VB.h=VB.h*f;svg.setAttribute('viewBox',`${VB.x} ${VB.y} ${VB.w} ${VB.h}`);},{passive:false});
  svg.addEventListener('pointerdown',e=>{if(e.button!==0)return;drag={x:e.clientX,y:e.clientY,vx:VB.x,vy:VB.y};moved=0;});
  window.addEventListener('pointermove',e=>{if(!drag)return;const k=Math.max(VB.w/svg.clientWidth,VB.h/svg.clientHeight),dx=e.clientX-drag.x,dy=e.clientY-drag.y;moved=Math.max(moved,Math.abs(dx)+Math.abs(dy));
    if(moved>4){VB.x=drag.vx-dx*k;VB.y=drag.vy-dy*k;svg.setAttribute('viewBox',`${VB.x} ${VB.y} ${VB.w} ${VB.h}`);svg.style.cursor='grabbing';}});
  window.addEventListener('pointerup',()=>{drag=null;svg.style.cursor='';});
  svg.addEventListener('mousemove',e=>{if(!RES)return;const a=e.target.closest('[data-p]'),b=e.target.closest('[data-s]');
    if(a)showTip(personTip(RES.people[+a.dataset.p]),e);else if(b)showTip(stopTip(b.dataset.s),e);else tip.style.display='none';});
  svg.addEventListener('mouseleave',()=>tip.style.display='none');
  svg.addEventListener('click',e=>{if(moved>4)return;const b=e.target.closest('[data-s]'),a=e.target.closest('[data-p]');
    if(b){F.stop=F.stop===b.dataset.s?'all':b.dataset.s;$('#fStop').value=F.stop;render();}
    else if(a){const row=document.querySelector(`#tPax tr[data-p="${a.dataset.p}"]`);if(row){setTab('pax');row.scrollIntoView({block:'center',behavior:'smooth'});row.classList.add('flash');setTimeout(()=>row.classList.remove('flash'),1600);}}});
  const zoom=f=>{const cx=VB.x+VB.w/2,cy=VB.y+VB.h/2;VB.w*=f;VB.h*=f;VB.x=cx-VB.w/2;VB.y=cy-VB.h/2;$('#svg').setAttribute('viewBox',`${VB.x} ${VB.y} ${VB.w} ${VB.h}`);};
  $('#zIn').onclick=()=>zoom(0.7);$('#zOut').onclick=()=>zoom(1.4);$('#zFit').onclick=()=>{VB={...BOUNDS};render();};
  $('#zFull').onclick=()=>{const m=$('#mapcard');if(document.fullscreenElement)document.exitFullscreen();else if(m.requestFullscreen)m.requestFullscreen();};
})();

/* ---------- pestañas y tablas ---------- */
function setTab(t){TAB=t;$$('.tabbtn').forEach(b=>b.classList.toggle('on',b.dataset.tab===t));['pax','stops','excl'].forEach(k=>$('#pane-'+k).style.display=k===t?'block':'none');}
$$('.tabbtn').forEach(b=>b.onclick=()=>setTab(b.dataset.tab));
document.addEventListener('click',e=>{
  const th=e.target.closest('th[data-sort]');if(th){const k=th.dataset.sort;SORT=SORT.k===k?{k,d:-SORT.d}:{k,d:1};render();return;}
  const tr=e.target.closest('#tStops tr[data-s]');if(tr){F.stop=F.stop===tr.dataset.s?'all':tr.dataset.s;$('#fStop').value=F.stop;render();}
});

/* ---------- controles ---------- */
function bindFilters(){
  $$('[data-tipo]').forEach(c=>c.onchange=()=>{F.tipo[c.dataset.tipo]=c.checked;render();});
  $$('[name=mob]').forEach(c=>c.onchange=()=>{F.mob=c.value;render();});
  $$('[data-ruta]').forEach(c=>c.onchange=()=>{F.ruta[c.dataset.ruta]=c.checked;render();});
  $$('[data-acc]').forEach(c=>c.onchange=()=>{F.acc[c.dataset.acc]=c.checked;render();});
  $('#fStop').onchange=e=>{F.stop=e.target.value;render();};
  $('#q').oninput=e=>{F.q=e.target.value.trim().toLowerCase();renderSoon();};
  $('#fModo').onchange=e=>{const m=e.target.dataset.modo;if(m==null)return;e.target.checked?F.modoOff.delete(m):F.modoOff.add(m);render();};
  $('#fDist').onchange=e=>{const m=e.target.dataset.dist;if(m==null)return;e.target.checked?F.distOff.delete(m):F.distOff.add(m);render();};
  $('#btnClear').onclick=()=>{F.tipo={Empleado:true,Trainee:true};F.mob='all';F.ruta={A:true,B:true};F.acc={'1':true,'2':true,'3':true,D:true};F.stop='all';F.q='';F.modoOff.clear();F.distOff.clear();
    $$('[data-tipo],[data-ruta],[data-acc]').forEach(c=>c.checked=true);$('[name=mob][value=all]').checked=true;$('#q').value='';buildDynamicFilters();render();};
  $('#allDist').onclick=()=>{F.distOff.clear();buildDynamicFilters();render();};$('#noDist').onclick=()=>{RES.people.forEach(p=>F.distOff.add(p.distrito||'(sin dato)'));buildDynamicFilters();render();};
  [['avs','#vAv'],['names','#vNames'],['links','#vLinks'],['cards','#vCards'],['dists','#vDist']].forEach(([k,id])=>$(id).onchange=e=>{V[k]=e.target.checked;render();});
  $$('[name=mode]').forEach(c=>c.onchange=()=>{V.mode=c.value;render();});
  $('#vFs').oninput=e=>{V.fs=+e.target.value/100;$('#vFsV').textContent=e.target.value+'%';renderSoon();};
  $('#btnCalc').onclick=()=>recalc(true);
  $('#btnCsv').onclick=exportCsv;
}
function exportCsv(){
  if(!RES)return;const cols=['Nombre','Tipo','Ruta','Paradero','Cómo se desplaza hoy','Distrito','Área','Acceso (km)','A oficina (km)','Recojo ida','Regreso'];
  const q=v=>`"${String(v==null?'':v).replace(/"/g,'""')}"`;
  const lines=[cols.map(q).join(',')];
  RES.people.filter(p=>LAST.has(p.id)).forEach(p=>{const s=p.stop?RES.routes[p.ruta].stops.find(z=>z.code===p.stop):null;
    lines.push([p.nombre,p.tipo,p.ruta,p.directo?'Directo':p.stop,p.modo,p.distrito,p.area,p.directo?'':p.acceso.toFixed(2),p.ofiVia.toFixed(2),p.directo||!s?'':hhmm(s.ida),p.directo||!s?'':hhmm(s.vta)].map(q).join(','));});
  const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));a.download='pasajeros_filtrados.csv';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);
}

$('#btnReload').onclick=()=>window.App&&window.App.reloadData();

const btnToggleFilters=$('#btnToggleFilters'),mainLayout=$('#mainLayout');
btnToggleFilters.addEventListener('click',function(){
  const hidden=mainLayout.classList.toggle('filters-hidden');
  btnToggleFilters.textContent=hidden?'Mostrar búsqueda y filtros':'Ocultar búsqueda y filtros';
  btnToggleFilters.setAttribute('aria-expanded',hidden?'false':'true');
  requestAnimationFrame(function(){
    if(RES){computeBounds();VB={...BOUNDS};render();}
  });
});
bindFilters();
window.DASH={
  setData(rows,office){RAW=rows;if(office)OFFICE=office;F.stop='all';recalc(true);},
  refit(){if(RES){computeBounds();VB={...BOUNDS};render();}}
};
})();
