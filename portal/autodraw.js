(function(){

var C={red:"#c53030",blue:"#2b6cb0",ink:"#12284a",gray:"#8895ab",pur:"#6b46c1",grn:"#2f855a"};
function MKR(id,c){return '<marker id="'+id+'" markerUnits="userSpaceOnUse" markerWidth="12" markerHeight="12" refX="11" refY="6" orient="auto"><path d="M0,1 L12,6 L0,11 z" fill="'+c+'"/></marker>'}
function SV(w,h,b){return '<svg viewBox="0 0 '+w+' '+h+'" xmlns="http://www.w3.org/2000/svg"><defs>'+MKR("mr",C.red)+MKR("mb",C.blue)+MKR("mg",C.grn)+'</defs>'+b+'</svg>'}
function TX(x,y,s,c,a,z,b){return '<text x="'+x+'" y="'+y+'" fill="'+(c||C.ink)+'" text-anchor="'+(a||"middle")+'" font-size="'+(z||13)+'"'+(b?' font-weight="700"':'')+' font-family="Arial">'+s+'</text>'}
function LN(x1,y1,x2,y2,c,w,d){return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+(c||C.ink)+'" stroke-width="'+(w||1.5)+'"'+(d?' stroke-dasharray="'+d+'"':'')+'/>'}
function AW(x1,y1,x2,y2,c,w,m){return '<line x1="'+x1+'" y1="'+y1+'" x2="'+x2+'" y2="'+y2+'" stroke="'+(c||C.red)+'" stroke-width="'+(w||3)+'" marker-end="url(#'+(m||"mr")+')"/>'}
function RC(x,y,w,h,f,s,sw){return '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+(f||"none")+'" stroke="'+(s||C.ink)+'" stroke-width="'+(sw||2)+'"/>'}
function HATCH(x,y1,y2,right){var g=LN(x,y1,x,y2,C.ink,5);for(var y=y1+4;y<y2;y+=10)g+=LN(x,y,x+(right?-10:10),y+10,C.ink,1.5);return g}
function HATCHH(x1,x2,y){var g=LN(x1,y,x2,y,C.ink,5);for(var x=x1+4;x<x2;x+=10)g+=LN(x,y,x-10,y+10,C.ink,1.5);return g}
function TORQ(x,y,r,cw,col){
 var a0=Math.PI*0.75,a1=Math.PI*2.25,p0=[x+r*Math.cos(a0),y+r*Math.sin(a0)],p1=[x+r*Math.cos(a1),y+r*Math.sin(a1)];
 var g='<path d="M'+p0[0].toFixed(1)+' '+p0[1].toFixed(1)+' A'+r+' '+r+' 0 1 1 '+p1[0].toFixed(1)+' '+p1[1].toFixed(1)+'" fill="none" stroke="'+col+'" stroke-width="2.5"/>';
 var e=cw?a1:a0,P=cw?p1:p0,dx=cw?-Math.sin(e):Math.sin(e),dy=cw?Math.cos(e):-Math.cos(e);
 g+='<polygon points="'+(P[0]+dx*9).toFixed(1)+','+(P[1]+dy*9).toFixed(1)+' '+(P[0]-dy*6).toFixed(1)+','+(P[1]+dx*6).toFixed(1)+' '+(P[0]+dy*6).toFixed(1)+','+(P[1]-dx*6).toFixed(1)+'" fill="'+col+'"/>';
 return g}
function PIN(x,y){return '<polygon points="'+x+','+y+' '+(x-15)+','+(y+26)+' '+(x+15)+','+(y+26)+'" fill="#fff" stroke="'+C.ink+'" stroke-width="2"/>'+HATCHH(x-22,x+22,y+26)}
function ROL(x,y){return '<polygon points="'+x+','+y+' '+(x-14)+','+(y+22)+' '+(x+14)+','+(y+22)+'" fill="#fff" stroke="'+C.ink+'" stroke-width="2"/><circle cx="'+(x-7)+'" cy="'+(y+27)+'" r="4" fill="#fff" stroke="'+C.ink+'" stroke-width="1.5"/><circle cx="'+(x+7)+'" cy="'+(y+27)+'" r="4" fill="#fff" stroke="'+C.ink+'" stroke-width="1.5"/>'+LN(x-22,y+31,x+22,y+31,C.ink,3)}
function BARSCH(L,A,F){
 var n=L.length,tot=0,i;L.forEach(function(x){tot+=x});var xs=[90];L.forEach(function(x){xs.push(xs[xs.length-1]+560*x/tot)});
 var cy=100,mx=Math.max.apply(null,A),g="",nm=["B","C","D","K"];
 for(i=0;i<n;i++){var h=30+40*A[i]/mx;g+=RC(xs[i],cy-h/2,xs[i+1]-xs[i],h,"#e6eefb",C.ink,2)+TX((xs[i]+xs[i+1])/2,cy+5,"A="+fm(A[i],0),"#44546f","middle",12)+TX((xs[i]+xs[i+1])/2,cy+h/2+16,"l="+fm(L[i],0),"#44546f","middle",12)}
 g+=HATCH(xs[n],cy-52,cy+52,false);
 for(i=0;i<=n;i++)g+=TX(xs[i],22,nm[i],C.gray,"middle",14,true);
 for(i=0;i<n;i++){var f=F[i];if(f>0)g+=AW(xs[i],cy,xs[i]-55,cy)+TX(xs[i]-30,cy-8,"F"+(i+1)+"="+fm(f),C.red,"middle",13,true);else if(f<0)g+=AW(xs[i]-55,cy,xs[i],cy)+TX(xs[i]-30,cy-8,"F"+(i+1)+"="+fm(-f),C.red,"middle",13,true)}
 return SV(760,180,g)}

var AUD={};
function fm(x,n){n=n==null?2:n;var k=Math.pow(10,n);return String(Math.round(x*k)/k).replace(".",",").replace("-","−")}
function NOTE(y,s){return TX(380,y,s,"#44546f","middle",12)}

AUD.nsig=AUD.disp=function(p){
 var n=+p.n,F=[],L=[],A=[],i;
 for(i=1;i<=n;i++){F.push(p["f"+i]);L.push(p["l"+i]);A.push(p["a"+i])}
 return BARSCH(L,A,F)};

AUD.shear=function(p){
 var F=p.F,n=p.n,d=p.d,t1=p.t1,t2=p.t2,i=p.i;
 var cy=110,s1=10+t1*2.2,s2=10+t2*2.2,g="",k=Math.min(5,Math.max(2,Math.round(n))),dw=10+d*1.2,j,H;
 if(i==1){
  g+=RC(90,cy-s1,350,s1,"#e6eefb",C.ink,2)+RC(270,cy,400,s2,"#dfeee6",C.ink,2);
  for(j=0;j<k;j++){var rx=300+110*j/(k-1||1);g+=RC(rx-dw/2,cy-s1-5,dw,s1+s2+10,"#cbd5e1",C.ink,1.8)+RC(rx-dw/2-3,cy-s1-9,dw+6,5,"#cbd5e1",C.ink,1.2)+RC(rx-dw/2-3,cy+s2+4,dw+6,5,"#cbd5e1",C.ink,1.2)}
  g+=AW(90,cy-s1/2,30,cy-s1/2,C.red,3.5)+AW(670,cy+s2/2,730,cy+s2/2,C.red,3.5)+TX(55,cy-s1/2-12,"F="+fm(F)+" кН",C.red,"middle",13,true)+TX(705,cy+s2/2-12,"F",C.red,"middle",13,true);
  g+=TX(180,cy-s1-10,"t1="+fm(t1)+" мм","#44546f","middle",12)+TX(560,cy+s2+22,"t2="+fm(t2)+" мм","#44546f","middle",12);
  g+=TX(350,cy+s2+50,"d = "+fm(d)+" мм; заклепок усього n = "+fm(n,0)+" (на схемі показано "+k+")","#44546f","middle",12);
  g+=TX(350,cy+s2+70,"Одна площина зрізу, i = 1",C.pur,"middle",12,true);
  g+='<line x1="268" y1="'+cy+'" x2="432" y2="'+cy+'" stroke="'+C.pur+'" stroke-width="2.5" stroke-dasharray="6 4"/>';
  H=cy+s2+90;
 } else {
  var tn=Math.max(6,t2*1.1),sn=10+tn*2.2;
  g+=RC(90,cy-s1/2,280,s1,"#e6eefb",C.ink,2)+RC(410,cy-s1/2,260,s1,"#e6eefb",C.ink,2);
  g+=RC(260,cy-s1/2-sn,300,sn,"#dfeee6",C.ink,2)+RC(260,cy+s1/2,300,sn,"#dfeee6",C.ink,2);
  for(j=0;j<k;j++){var rx2=285+250*j/(k-1||1),top=cy-s1/2-sn-5,hh=s1+2*sn+10;g+=RC(rx2-dw/2,top,dw,hh,"#cbd5e1",C.ink,1.8)+RC(rx2-dw/2-3,top-4,dw+6,5,"#cbd5e1",C.ink,1.2)+RC(rx2-dw/2-3,top+hh-1,dw+6,5,"#cbd5e1",C.ink,1.2)}
  g+=AW(90,cy,30,cy,C.red,3.5)+AW(670,cy,730,cy,C.red,3.5)+TX(55,cy-14,"F="+fm(F)+" кН",C.red,"middle",13,true)+TX(705,cy-14,"F",C.red,"middle",13,true);
  g+='<line x1="258" y1="'+(cy-s1/2)+'" x2="562" y2="'+(cy-s1/2)+'" stroke="'+C.pur+'" stroke-width="2.5" stroke-dasharray="6 4"/><line x1="258" y1="'+(cy+s1/2)+'" x2="562" y2="'+(cy+s1/2)+'" stroke="'+C.pur+'" stroke-width="2.5" stroke-dasharray="6 4"/>';
  g+=TX(160,cy-s1/2-8,"t1="+fm(t1)+" мм","#44546f","middle",12)+TX(410,cy-s1/2-sn-12,"дві накладки, t2="+fm(t2)+" мм","#44546f","middle",12);
  g+=TX(410,cy+s1/2+sn+34,"d = "+fm(d)+" мм; заклепок усього n = "+fm(n,0)+" (показано "+k+"); площин зрізу i = 2",C.pur,"middle",12,true);
  H=cy+s1/2+sn+52;
 }
 return SV(760,H,g)};

AUD.torsion=function(p){
 var n=+p.n,T=[],L=[],i,tot=0;
 for(i=1;i<=n;i++){T.push(p["t"+i]);L.push(p["l"+i])}
 L.forEach(function(x){tot+=x});var xs=[90];L.forEach(function(x){xs.push(xs[xs.length-1]+540*x/tot)});
 var cy=95,g="",nm=["B","C","D","K"];
 for(i=0;i<n;i++)g+=RC(xs[i],cy-14,xs[i+1]-xs[i],28,"#e6eefb",C.ink,2)+TX((xs[i]+xs[i+1])/2,cy+4,"l="+fm(L[i],0)+" мм","#44546f","middle",12);
 g+=HATCH(xs[n],cy-50,cy+50,false);
 for(i=0;i<=n;i++)g+=TX(xs[i],20,nm[i],C.gray,"middle",14,true);
 for(i=0;i<n;i++)if(T[i]!=0)g+=TORQ(xs[i],cy,30,T[i]>0,C.red)+TX(xs[i],cy+54,"T"+(i+1)+"="+fm(Math.abs(T[i]),0)+" Н·м",C.red,"middle",12,true);
 g+=NOTE(cy+84,"Стрілка проти годинникової стрілки: момент додатний. Права опора жорстко защемлена.");
 return SV(760,cy+100,g)};

AUD.bend=function(p){
 var L=p.L,F=p.F,a=p.a,q=p.q||0,m=p.m||0,xm=p.xm||0;
 var X=function(x){return 90+580*x/L},y=125,g="",i;
 g+=RC(X(0),y-6,580,12,"#e6eefb",C.ink,2);
 if(q>0){var qt=y-48;g+=LN(X(0),qt,X(L),qt,C.blue,2);var k=Math.max(3,Math.round(580/32));for(i=0;i<=k;i++){var xx=X(0)+580*i/k;g+=AW(xx,qt,xx,y-8,C.blue,1.6,"mb")}g+=TX(X(L)-4,qt-8,"q="+fm(q)+" кН/м",C.blue,"end",13,true)}
 g+=AW(X(a),y-98,X(a),y-8,C.red,3)+TX(X(a)+8,y-98,"F="+fm(F)+" кН",C.red,"start",13,true);
 g+=PIN(X(0),y+6)+ROL(X(L),y+6);
 g+=TX(X(0)-28,y+24,"A",C.ink,"middle",14,true)+TX(X(L)+28,y+24,"B",C.ink,"middle",14,true)+TX(X(a),y+22,"C",C.gray,"middle",14,true);
 g+=LN(X(0),y+60,X(a),y+60,C.gray,1)+TX((X(0)+X(a))/2,y+76,"a="+fm(a)+" м",C.gray,"middle",12)+LN(X(0),y+90,X(L),y+90,C.gray,1)+TX((X(0)+X(L))/2,y+106,"L="+fm(L)+" м",C.gray,"middle",12);
 return SV(760,y+122,g)};

AUD.buckle=function(p){
 var mu=+p.mu,l=p.l,k=p.k,p1=p.p1,p2=p.p2,F=p.F,g="",i;
 var x0=250,yb=300,yt=60,H=yb-yt;
 function shape(t){return mu==1?Math.sin(Math.PI*t):mu==0.5?16*t*t*(1-t)*(1-t):mu==0.7?3.3*t*t*(1-t):1-Math.cos(Math.PI*t/2)}
 var mxs=0;for(i=0;i<=40;i++)mxs=Math.max(mxs,shape(i/40));
 var amp=mu==2?46:34,pts="";for(i=0;i<=40;i++){var t=i/40;pts+=(i?" L":"M")+(x0+amp*shape(t)/mxs).toFixed(1)+" "+(yb-H*t).toFixed(1)}
 g+=RC(x0-9,yt,18,H,"#e6eefb",C.ink,2)+'<path d="'+pts+'" fill="none" stroke="'+C.pur+'" stroke-width="2.5" stroke-dasharray="7 5"/>';
 g+=AW(x0,10,x0,yt-4,C.red,3.5)+TX(x0+12,28,"F="+fm(F)+" кН",C.red,"start",13,true);
 if(mu==1){g+=PIN(x0,yb)+ROL(x0,yt)}
 else if(mu==0.5){g+=HATCHH(x0-30,x0+30,yb)+LN(x0-22,yt-8,x0+22,yt-8,C.ink,4)}
 else if(mu==0.7){g+=HATCHH(x0-30,x0+30,yb)+ROL(x0,yt)}
 else{g+=HATCHH(x0-30,x0+30,yb)}
 g+=LN(x0+60,yt,x0+60,yb,C.gray,1)+TX(x0+68,(yt+yb)/2,"l="+fm(l,0)+" мм",C.gray,"start",12);
 g+=TX(x0,yb+50,"коефіцієнт закріплення μ = "+fm(mu),C.ink,"middle",13,true);
 var sec=k=="c"?"Переріз круглий, d = "+fm(p1,0)+" мм":"Переріз прямокутний "+fm(p1,0)+"×"+fm(p2,0)+" мм";
 g+=TX(x0+190,yb-60,sec,"#44546f","start",13,true);
 if(k=="c")g+='<circle cx="'+(x0+270)+'" cy="'+(yb-150)+'" r="38" fill="#e6eefb" stroke="'+C.ink+'" stroke-width="2"/>'+TX(x0+270,yb-146,"d",C.ink,"middle",14,true);
 else{var bw=Math.min(p1,p2),bh=Math.max(p1,p2),sc=90/bh;g+=RC(x0+270-bw*sc/2,yb-150-bh*sc/2,bw*sc,bh*sc,"#e6eefb",C.ink,2)+TX(x0+270,yb-146,fm(p1,0)+"×"+fm(p2,0),C.ink,"middle",12,true)}
 return SV(760,yb+70,g)};

AUD.stern=function(p){
 var cx=380,cy=170,len=150,g="",rad=Math.PI/180,i,A=[p.a1,p.a2];
 g+=LN(cx-120,cy,cx+120,cy,C.gray,1,"4 4")+TX(cx+122,cy+4,"x",C.gray,"start",12,true);
 for(i=0;i<2;i++){
  var a=A[i]*rad,ex=cx+len*Math.cos(a),ey=cy-len*Math.sin(a);
  g+=LN(cx,cy,ex,ey,C.ink,5);
  g+='<circle cx="'+ex.toFixed(1)+'" cy="'+ey.toFixed(1)+'" r="9" fill="#fff" stroke="'+C.ink+'" stroke-width="2"/>';
  // підпис стержня стоїть за шарніром, а кут збоку від стержня: лінії їх не перекреслюють
  var ca=Math.cos(a),sa=Math.sin(a),side=Math.abs(ca)>0.3;
  var tx=side?ex+(ca>0?15:-15):ex,ty=side?ey-sa*8:ey-(sa>0?20:-20);
  g+=TX(tx.toFixed(1),(ty+5).toFixed(1),"стержень "+(i+1),C.ink,side?(ca>0?"start":"end"):"middle",13,true);
  var nx=-sa,ny=-ca;if(ny>0||(Math.abs(ny)<0.05&&nx*ca<0)){nx=-nx;ny=-ny}
  var of=11+9*Math.abs(nx),mx=cx+(len*0.55)*ca+nx*of,my=cy-(len*0.55)*sa+ny*of;
  g+=TX(mx.toFixed(1),(my+5).toFixed(1),fm(A[i],0)+"°",C.blue,"middle",13,true);
 }
 g+='<circle cx="'+cx+'" cy="'+cy+'" r="8" fill="'+C.ink+'"/>'+TX(cx+14,cy+22,"вузол",C.ink,"start",12);
 var b=p.b*rad,fx=cx+95*Math.cos(b),fy=cy-95*Math.sin(b);
 g+=AW(cx,cy,fx,fy,C.red,3.5)+TX(fx+10,fy-4,"F = "+fm(p.F)+" кН",C.red,"start",13,true);
 g+=NOTE(320,"Кути стержнів відкладені від горизонталі праворуч проти годинникової стрілки. Сила F напрямлена вертикально вниз.");
 return SV(760,340,g)};

AUD.cg=function(p){
 var b=p.b,h=p.h,b2=p.b2,ht=p.ht,cx=p.cx,cy=p.cy,R=p.R,g="";
 var sc=Math.min(380/b,250/(h+ht)),ox=150,oy=300;
 var X=function(v){return ox+sc*v},Y=function(v){return oy-sc*v};
 g+=RC(X(0),Y(h),sc*b,sc*h,"#e6eefb",C.ink,2);
 var xl=b/2-b2/2,xr=b/2+b2/2;
 g+='<polygon points="'+X(xl)+','+Y(h)+' '+X(xr)+','+Y(h)+' '+X(b/2)+','+Y(h+ht)+'" fill="#dfeee6" stroke="'+C.ink+'" stroke-width="2"/>';
 g+='<circle cx="'+X(cx)+'" cy="'+Y(cy)+'" r="'+(sc*R)+'" fill="#fff" stroke="'+C.ink+'" stroke-width="2"/>';
 g+=LN(X(0)-30,Y(0),X(b)+40,Y(0),C.gray,1,"4 4")+LN(X(0),Y(0)+30,X(0),Y(h+ht)-20,C.gray,1,"4 4");
 g+=TX(X(b)+46,Y(0)+4,"x",C.gray,"start",13,true)+TX(X(0)-4,Y(h+ht)-26,"y",C.gray,"end",13,true)+TX(X(0)-10,Y(0)+18,"O",C.ink,"end",13,true);
 g+=LN(X(0),Y(0)+22,X(b),Y(0)+22,C.blue,1.2)+TX(X(b/2),Y(0)+38,"b = "+fm(b)+" см",C.blue,"middle",12,true);
 g+=LN(X(b)+14,Y(0),X(b)+14,Y(h),C.blue,1.2)+TX(X(b)+20,Y(h/2)+4,"h = "+fm(h)+" см",C.blue,"start",12,true);
 g+=LN(X(xl),Y(h+ht)-12,X(xr),Y(h+ht)-12,C.blue,1.2)+TX(X(b/2),Y(h+ht)-18,"основа трикутника "+fm(b2)+" см",C.blue,"middle",12,true);
 g+=LN(X(b/2)+(b2>0?0:0),Y(h),X(b/2),Y(h+ht),C.gray,1,"3 3")+TX(X(b/2)+6,Y(h+ht/2),"висота "+fm(ht)+" см",C.blue,"start",12,true);
 g+=LN(X(0),Y(cy),X(cx),Y(cy),C.gray,1,"3 3")+LN(X(cx),Y(0),X(cx),Y(cy),C.gray,1,"3 3");
 g+=TX(X(cx/2),Y(cy)-6,fm(cx)+" см",C.grn,"middle",12,true)+TX(X(cx)+6,Y(cy/2),fm(cy)+" см",C.grn,"start",12,true);
 g+=TX(X(cx)+sc*R+6,Y(cy)-sc*R,"отвір R = "+fm(R)+" см",C.red,"start",12,true);
 g+=TX(620,60,"Фігура: прямокутник,",C.ink,"start",13)+TX(620,80,"трикутник зверху",C.ink,"start",13)+TX(620,100,"і круглий отвір.",C.ink,"start",13);
 return SV(760,340,g)};

window.AUD=AUD;
})();
