/* ===== NÚCLEO DE CÁLCULO: selección, red vial, paradas, rutas y horarios ===== */
const CORE=(function(){
const LAT0=-12.03, LON0=-77.07, KX=111.32*Math.cos(LAT0*Math.PI/180), KY=110.57;
const xy=(la,lo)=>[(lo-LON0)*KX,(la-LAT0)*KY];
const ll=(x,y)=>[y/KY+LAT0,x/KX+LON0];
function hav(la,lo,la0,lo0){const R=6371,p=Math.PI/180;
  const a=Math.sin((la-la0)*p/2)**2+Math.cos(la*p)*Math.cos(la0*p)*Math.sin((lo-lo0)*p/2)**2;
  return 2*R*Math.asin(Math.sqrt(a));}
const hyp=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const SHORT={'SAN MARTÍN DE PORRES':'SMP','LOS OLIVOS':'Los Olivos','INDEPENDENCIA':'Independencia','CALLAO':'Callao','BELLAVISTA':'Bellavista','LA PERLA':'La Perla','SAN MIGUEL':'San Miguel','MAGDALENA':'Magdalena','LA VICTORIA':'La Victoria','MIRAFLORES':'Miraflores','SURQUILLO':'Surquillo','SAN BORJA':'San Borja','LIMA CERCADO':'Cercado','COMAS':'Comas','PUEBLO LIBRE':'Pueblo Libre','RÍMAC':'Rímac','BREÑA':'Breña','JESÚS MARÍA':'Jesús María','LA PUNTA':'La Punta','SAN ISIDRO':'San Isidro','S.J. LURIGANCHO':'SJL'};
const nm=x=>x.replace('Av. Alfredo Mendiola','Av. Mendiola').replace('Av. Elmer Faucett','Av. Faucett').replace('Av. Néstor Gambetta','Av. Gambetta').replace('Vía Expresa (Paseo de la República)','Vía Expresa');

/* ---------- geometría ---------- */
function segClosest(p1,q1,p2,q2){ // Ericson: puntos más cercanos entre dos segmentos
  const d1=[q1[0]-p1[0],q1[1]-p1[1]],d2=[q2[0]-p2[0],q2[1]-p2[1]],r=[p1[0]-p2[0],p1[1]-p2[1]];
  const a=d1[0]*d1[0]+d1[1]*d1[1],e=d2[0]*d2[0]+d2[1]*d2[1],f=d2[0]*r[0]+d2[1]*r[1];
  let s,t; const cl=v=>Math.min(1,Math.max(0,v)); const EPS=1e-12;
  if(a<=EPS&&e<=EPS){s=t=0;}
  else if(a<=EPS){s=0;t=cl(f/e);}
  else{const c=d1[0]*r[0]+d1[1]*r[1];
    if(e<=EPS){t=0;s=cl(-c/a);}
    else{const b=d1[0]*d2[0]+d1[1]*d2[1],den=a*e-b*b;
      s=den!==0?cl((b*f-c*e)/den):0; t=(b*s+f)/e;
      if(t<0){t=0;s=cl(-c/a);}else if(t>1){t=1;s=cl((b-c)/a);}}}
  const c1=[p1[0]+d1[0]*s,p1[1]+d1[1]*s],c2=[p2[0]+d2[0]*t,p2[1]+d2[1]*t];
  return {d:hyp(c1,c2),a:c1,b:c2};
}
function lineInfo(pts){const cum=[0];for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+hyp(pts[i],pts[i-1]));return {pts,cum,L:cum[cum.length-1]};}
function project(li,p){let best=Infinity,s=0;
  for(let i=0;i<li.pts.length-1;i++){const a=li.pts[i],b=li.pts[i+1],ab=[b[0]-a[0],b[1]-a[1]],l2=ab[0]*ab[0]+ab[1]*ab[1];
    let t=l2?((p[0]-a[0])*ab[0]+(p[1]-a[1])*ab[1])/l2:0;t=Math.min(1,Math.max(0,t));
    const q=[a[0]+t*ab[0],a[1]+t*ab[1]],d=hyp(p,q);if(d<best){best=d;s=li.cum[i]+t*Math.sqrt(l2);}}
  return s;}
function interp(li,s){s=Math.min(Math.max(s,0),li.L);let i=0;while(i<li.pts.length-2&&li.cum[i+1]<=s)i++;
  const seg=li.cum[i+1]-li.cum[i],u=seg?(s-li.cum[i])/seg:0,a=li.pts[i],b=li.pts[i+1];return [a[0]*(1-u)+b[0]*u,a[1]*(1-u)+b[1]*u];}
const key=c=>((Math.round(c[0]*1000)|0)+'|'+(Math.round(c[1]*1000)|0));

/* ---------- red vial ---------- */
function buildNet(AV,officeLL,step=0.3,join=0.35){
  const names=Object.keys(AV),lines={},ins={};
  names.forEach(n=>{lines[n]=lineInfo(AV[n].map(p=>xy(p[0],p[1])));ins[n]=[];});
  const conns=[];
  for(let i=0;i<names.length;i++)for(let j=i+1;j<names.length;j++){
    const A=lines[names[i]],B=lines[names[j]];let minD=Infinity,mp=null;const inter=[];
    for(let a=0;a<A.pts.length-1;a++)for(let b=0;b<B.pts.length-1;b++){
      const r=segClosest(A.pts[a],A.pts[a+1],B.pts[b],B.pts[b+1]);
      if(r.d<1e-7)inter.push(r.a); if(r.d<minD){minD=r.d;mp=r;}}
    if(inter.length){const seen=new Set();inter.forEach(p=>{const k=key(p);if(!seen.has(k)){seen.add(k);ins[names[i]].push(p);ins[names[j]].push(p);}});}
    else if(minD<join){ins[names[i]].push(mp.a);ins[names[j]].push(mp.b);conns.push([mp.a,mp.b,names[i],names[j]]);}
  }
  const off=xy(officeLL[0],officeLL[1]);
  ins['Av. Néstor Gambetta'].push(off);
  const nodeIdx=new Map(),nodes=[],edges=new Map();
  const addNode=(c)=>{const k=key(c);let i=nodeIdx.get(k);if(i===undefined){i=nodes.length;nodeIdx.set(k,i);nodes.push([c[0],c[1]]);}else nodes[i]=[c[0],c[1]];return i;};
  const addEdge=(i,j,w,av)=>{if(i===j)return;const k=i<j?i+'|'+j:j+'|'+i;edges.set(k,{i,j,w,av});};
  names.forEach(n=>{const L=lines[n];
    const items=L.pts.map((c,ix)=>({s:L.cum[ix],c})).concat(ins[n].map(c=>({s:project(L,c),c})));
    items.sort((a,b)=>a.s-b.s);
    let prev=null;
    for(const it of items){
      if(prev!==null){const ds=it.s-prev.s;
        if(ds<1e-4){addNode(it.c);continue;}
        const m=Math.ceil(ds/step);let last=prev;
        for(let i=1;i<=m;i++){const ss=prev.s+ds*i/m,cq=i<m?interp(L,ss):it.c;
          const a=addNode(last.c),b=addNode(cq);addEdge(a,b,hyp(cq,last.c),n);last={s:ss,c:cq};}}
      prev=it;}
  });
  conns.forEach(([p1,p2,a,b])=>{const i=addNode(p1),j=addNode(p2);addEdge(i,j,hyp(p1,p2)+0.05,a+'/'+b);});
  const N=nodes.length,adj=Array.from({length:N},()=>[]),nav=Array.from({length:N},()=>new Set());
  edges.forEach(e=>{adj[e.i].push([e.j,e.w]);adj[e.j].push([e.i,e.w]);e.av.split('/').forEach(x=>{nav[e.i].add(x);nav[e.j].add(x);});});
  const ko=nodeIdx.get(key(off));
  // Dijkstra todos-contra-todos
  const D=new Array(N);
  for(let s=0;s<N;s++)D[s]=dijkstra(adj,s).dist;
  const dOff=D.map(r=>r[ko]);
  return {AV,lines,nodes,adj,nav,D,dOff,ko,off,N};
}
function dijkstra(adj,s){const N=adj.length,dist=new Float64Array(N).fill(Infinity),prev=new Int32Array(N).fill(-1);
  dist[s]=0;const h=[[0,s]];
  const push=x=>{h.push(x);let i=h.length-1;while(i>0){const p=(i-1)>>1;if(h[p][0]<=h[i][0])break;[h[p],h[i]]=[h[i],h[p]];i=p;}};
  const pop=()=>{const t=h[0],l=h.pop();if(h.length){h[0]=l;let i=0;for(;;){let a=2*i+1,b=a+1,m=i;if(a<h.length&&h[a][0]<h[m][0])m=a;if(b<h.length&&h[b][0]<h[m][0])m=b;if(m===i)break;[h[m],h[i]]=[h[i],h[m]];i=m;}}return t;};
  while(h.length){const [d,u]=pop();if(d>dist[u])continue;for(const [v,w] of adj[u]){const nd=d+w;if(nd<dist[v]){dist[v]=nd;prev[v]=u;push([nd,v]);}}}
  return {dist,prev};}
function pathBetween(net,a,b){const {prev}=dijkstra(net.adj,a);const p=[b];let u=b;while(u!==a&&prev[u]>=0){u=prev[u];p.push(u);}return p.reverse();}

/* ---------- selección de personal ---------- */
function selectPeople(rows,prm,office){
  const sede=(prm.sede||'Callao').toLowerCase();
  const cand=[],excl=[];
  rows.forEach((r,i)=>{
    if(String(r.sede||'').trim().toLowerCase()!==sede)return;
    if(/OFICINA/i.test(r.nombre||''))return;
    const base={nombre:(r.nombre||'').trim(),tipo:r.tipo||'Empleado',modo:r.modo||'',area:r.area||'',distrito:r.distrito||'',lat:r.lat,lon:r.lon};
    if(String(r.trabaja||'').trim().toUpperCase()!=='SI'){excl.push({...base,motivo:'Marcado como "ya no trabaja"'});return;}
    if(/corporativo/i.test(r.modo||'')){excl.push({...base,motivo:'Usa vehículo corporativo'});return;}
    if(!isFinite(r.lat)||!isFinite(r.lon)){excl.push({...base,motivo:'Sin coordenadas válidas'});return;}
    base.dOfi=hav(r.lat,r.lon,office[0],office[1]);cand.push(base);
  });
  cand.sort((a,b)=>a.dOfi-b.dOfi);
  let n=Math.round(cand.length*(prm.pct/100));n=Math.max(0,Math.min(cand.length,n));
  while(n>0&&n<cand.length&&cand[n].lat===cand[n-1].lat&&cand[n].lon===cand[n-1].lon)n++;
  cand.slice(n).forEach(p=>excl.push({...p,motivo:`Fuera del ${prm.pct}% más cercano`}));
  return {sel:cand.slice(0,n),excl,totalSede:cand.length+excl.filter(e=>!/Fuera/.test(e.motivo)).length};
}

/* ---------- optimización de paradas ---------- */
function planRoute(net,persons,prm){
  const n=persons.length;if(!n)return null;
  const P=persons.map(p=>xy(p.lat,p.lon));
  const N=net.N,nodes=net.nodes,dOff=net.dOff,D=net.D;
  const wc=km=>(km<=1?km:1+2*(km-1))*60/5*prm.wacc;
  const W=new Array(N);for(let j=0;j<N;j++){const r=new Float64Array(n);for(let i=0;i<n;i++)r[i]=1.3*hyp(P[i],nodes[j]);W[j]=r;}
  function evaluate(S,full){
    const k=S.length,a=new Int32Array(n),walk=new Float64Array(n);
    for(let i=0;i<n;i++){let bj=0,bv=Infinity;for(let j=0;j<k;j++){const v=W[S[j]][i];if(v<bv){bv=v;bj=j;}}a[i]=bj;walk[i]=bv;}
    const usedSet=[...new Set(a)].sort((x,y)=>x-y);usedSet.sort((x,y)=>-dOff[S[x]]+dOff[S[y]]);
    const st=usedSet.map(j=>S[j]),pos=new Map(usedSet.map((j,i)=>[j,i]));
    const legs=[];for(let i=0;i<st.length-1;i++)legs.push(D[st[i]][st[i+1]]);legs.push(dOff[st[st.length-1]]);
    const rem=[];for(let i=0;i<st.length;i++){let s=0;for(let q=i;q<legs.length;q++)s+=legs[q];rem.push(s);}
    let J=0;for(let i=0;i<n;i++){const ai=pos.get(a[i]);J+=wc(walk[i])+rem[ai]/prm.vam*60+prm.dw*(st.length-1-ai);}
    const tt=rem[0]/prm.vam*60+prm.dw*(st.length-1),det=rem[0]-dOff[st[0]];
    J+=1e5*Math.max(0,tt-prm.maxRide)+1e5*Math.max(0,det-prm.maxDet);
    return full?{J,st,rem,legs}:J;}
  function search(k){
    let S=[];
    for(let r=0;r<k;r++){let best=null;for(let c=0;c<N;c++){if(S.includes(c))continue;const j=evaluate(S.concat([c]));if(best===null||j<best[0])best=[j,c];}S.push(best[1]);}
    let imp=true;
    while(imp){imp=false;let cur=evaluate(S);
      for(let i=0;i<k;i++)for(let c=0;c<N;c++){if(S.includes(c))continue;const T=S.slice();T[i]=c;const j=evaluate(T);if(j<cur-1e-6){S=T;cur=j;imp=true;}}}
    return {S,J:evaluate(S)};}
  let K=prm.k,res;
  const kmax=Math.min(9,n);
  if(!K){let k=Math.min(3,n);res=search(k);
    while(k<kmax){const nx=search(k+1);if(res.J-nx.J>=0.03*res.J){res=nx;k++;}else break;}
    K=k;}
  else{K=Math.min(K,n);res=search(K);}
  // reasignar, ordenar paradas (menor recorrido hasta la oficina) y reasignar
  const Sfull=evaluate(res.S,true);let S=Sfull.st;
  const order=bestOrder(S,D,dOff);
  const assign=new Int32Array(n),walk=new Float64Array(n);
  for(let i=0;i<n;i++){let bj=0,bv=Infinity;for(let j=0;j<order.length;j++){const v=W[order[j]][i];if(v<bv){bv=v;bj=j;}}assign[i]=bj;walk[i]=bv;}
  const used=[...new Set(assign)].sort((a,b)=>a-b);
  // (si alguna parada quedó vacía, se elimina)
  const remap=new Map(used.map((j,i)=>[j,i])),ord2=used.map(j=>order[j]);
  for(let i=0;i<n;i++)assign[i]=remap.get(assign[i]);
  const legs=[];for(let i=0;i<ord2.length-1;i++)legs.push(D[ord2[i]][ord2[i+1]]);legs.push(dOff[ord2[ord2.length-1]]);
  const rem=ord2.map((_,i)=>legs.slice(i).reduce((a,b)=>a+b,0));
  // trazado por la red vial
  const seq=[];ord2.forEach((nd,i)=>{const b=i+1<ord2.length?ord2[i+1]:net.ko;const p=pathBetween(net,nd,b);p.forEach((x,q)=>{if(seq.length===0||q>0)seq.push(x);});});
  const cnt=new Map();for(let i=0;i<seq.length-1;i++){const a=Math.min(seq[i],seq[i+1]),b=Math.max(seq[i],seq[i+1]);const k=a+'|'+b;cnt.set(k,(cnt.get(k)||0)+1);}
  let rep=0;cnt.forEach(v=>{if(v>1)rep++;});
  return {K:ord2.length,order:ord2,assign,walk,rem,legs,path:seq.map(i=>nodes[i]),repeated:rep,len:rem[0],J:res.J};
}
function bestOrder(S,D,dOff){
  if(S.length<=1)return S.slice();
  let best=Infinity,bo=null;const arr=S.slice();
  (function perm(k){if(k===arr.length){let d=0;for(let i=0;i<arr.length-1;i++)d+=D[arr[i]][arr[i+1]];d+=dOff[arr[arr.length-1]];if(d<best-1e-9){best=d;bo=arr.slice();}return;}
    for(let i=k;i<arr.length;i++){[arr[k],arr[i]]=[arr[i],arr[k]];perm(k+1);[arr[k],arr[i]]=[arr[i],arr[k]];}})(0);
  return bo;
}
const hhmm=m=>{m=Math.round(m);return String(Math.floor(m/60)).padStart(2,'0')+':'+String(m%60).padStart(2,'0');};
const toMin=s=>{const m=/(\d{1,2}):(\d{2})/.exec(s||'');return m?(+m[1])*60+(+m[2]):0;};

/* ---------- plan completo ---------- */
function computePlan(rows,prm,env){
  const office=env.office;
  const net=env.getNet(office);
  const {sel,excl,totalSede}=selectPeople(rows,prm,office);
  const people=sel.map((p,i)=>({...p,id:i,ruta:p.lat>=prm.cut?'A':'B',stop:null,acceso:null,directo:false,ofiVia:1.3*p.dOfi}));
  const routes={};
  const DIST=Object.entries(env.DISTRICTS).map(([k,v])=>[k,xy(v[0],v[1])]);
  ['A','B'].forEach(r=>{
    const idxs=people.filter(p=>p.ruta===r).map(p=>p.id);
    if(!idxs.length){routes[r]=null;return;}
    const pl=planRoute(net,idxs.map(i=>people[i]),{...prm,k:r==='A'?prm.kA:prm.kB});
    const nS=pl.order.length;
    const stops=pl.order.map((nd,i)=>{
      const names=new Set();net.nav[nd].forEach(x=>names.add(x));const a=[...names].sort();
      const base=a.length>1?a[0]+' × '+a[1]:a[0];
      const p=net.nodes[nd];let bd=null,bv=Infinity;DIST.forEach(([k,c])=>{const d=hyp(p,c);if(d<bv){bv=d;bd=k;}});
      const dname=SHORT[bd]||bd;
      const [lat,lon]=ll(p[0],p[1]);
      const ida=prm.arr-(pl.rem[i]/prm.vam*60+prm.dw*(nS-1-i));
      const vta=prm.dep+pl.rem[i]/prm.vpm*60+1.5*(nS-1-i);
      return {ruta:r,n:i+1,code:r+(i+1),node:nd,x:p[0],y:p[1],lat,lon,avs:nm(base),dist:dname,title:`${nm(base)} (${dname})`,rem:pl.rem[i],ida,vta,members:[]};});
    idxs.forEach((pi,k)=>{const s=pl.assign[k];const pp=people[pi];pp.stop=stops[s].code;pp.acceso=pl.walk[k];pp.directo=pp.ofiVia<=pp.acceso;stops[s].members.push(pi);});
    routes[r]={r,stops,path:pl.path,len:pl.len,ride:pl.len/prm.vam*60+prm.dw*(nS-1),repeated:pl.repeated,n:idxs.length};
  });
  // dejar fuera del bus a los "directos"
  people.forEach(p=>{if(p.directo&&p.stop){const s=routes[p.ruta].stops.find(x=>x.code===p.stop);s.members=s.members.filter(i=>i!==p.id);}});
  ['A','B'].forEach(r=>{const R=routes[r];if(!R)return;R.pax=R.stops.reduce((a,s)=>a+s.members.length,0);R.seats=Math.round(R.pax*(1+prm.margin/100));});
  return {people,excl,routes,net,totalSede,office,prm};
}
return {xy,ll,hav,buildNet,computePlan,selectPeople,hhmm,toMin,SHORT,nm};
})();

