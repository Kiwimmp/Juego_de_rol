// LibreSprite JS. Shadow = floor, Base = wake/dust, Detail = crest, Outline = light and debris.
const S=app.activeSprite, C=app.pixelColor;
const pal='171632 3d3256 806285 d59074 e5bf99 fde5be 773042 c65529 ff902b ffca50 fff1a6 ffffff 224482 268edd 74efff'.split(' ').map(s=>{
 const n=parseInt(s,16);return C.rgba(n>>16,n>>8&255,n&255,255)
});
for(let i=0;i<24;i++){
 const layers=[0,1,2,3].map(n=>S.layer(n).cel(i).image);
 const age=i-6;
 function dot(l,x,y,k){
   x=Math.round(x)+56;y=Math.round(y)+48;
   if(x>=0&&x<112&&y>=0&&y<80)layers[l].putPixel(x,y,pal[k]);
 }
 function ball(l,x,y,r,k,h){
   const b=h||r;
   for(let j=-Math.floor(b);j<=b;j++)for(let n=-Math.floor(r);n<=r;n++)
     if(n*n/(r*r)+j*j/(b*b)<=1)dot(l,x+n,y+j,k);
 }
 function ray(l,x,y,u,v,r,k){
   const n=Math.max(Math.abs(x-u),Math.abs(y-v),1);
   for(let j=0;j<=n;j++)ball(l,x+(u-x)*j/n,y+(v-y)*j/n,Math.max(.5,r*(1-j/n)),k);
 }
 function star(x,y,r){
   for(let j=0;j<8;j++){
    const a=j*Math.PI/4,b=r*(j%2 ? .61:1);
    ray(3,x,y,x+b*Math.cos(a),y+b*Math.sin(a),b*.19,9);
    ray(3,x,y,x+b*.88*Math.cos(a),y+b*.88*Math.sin(a),b*.13,11);
   }
 }
 // Anticipation, then an accelerating swing with a hot outer edge.
 const x=[-23,-26,-28,-28,-20,-7,0,-1,-3,-5,-8,-10][i], y=[5,2,0,-8,-21,-16,0,1,0,0,1,3][i];
 if(i>=3&&i<=10){
   const end=[-2.4,-1.7,-.85,.22,.42,.55,.68,.76][i-3];
   for(let j=0;j<140;j++){
     const a=end-(1-j/140)*Math.min(3,(i-2)*.85)*(1-Math.max(0,age)*.17);
     const w=(age>0?10-age*1.9:10)*j/140;
     for(let r=-w;r<=w;r+=.4){
       dot(1,-26+(29+r)*Math.cos(a),4+(31+r)*Math.sin(a),r>w*.77?10:r>w*.48?11:r>0?9:r>-w*.65?8:6);
     }
     dot(1,-26+(33+w)*Math.cos(a),4+(35+w)*Math.sin(a),9);
   }
 }
 if(i<12){
   const s=i<3 ? .8+i*.08:i>8?1-(i-8)*.21:1;
   for(let a=-12;a<=12;a++)for(let b=-15;b<=15;b++){
     const v=Math.max(Math.abs(a)/12,(Math.abs(a)*.38-b)/15,(b+Math.abs(a)*.8)/15);
     if(v>1)continue;
     const k=v>.94?0:v>.82?(a<1?10:9):v>.73?7:Math.abs(a)<2||Math.abs(b+3)<2?9:a<0?13:12;
     dot(2,x+a*s,y+b*s,k);
   }
   for(let r=5;r>=1;r--)for(let a=-r;a<=r;a++)dot(2,x+a,y-3+r-Math.abs(a),r===5?11:14);
   if(i<=3)star(x-6,y-8,[3,7,12,5][i]);
 }
 if(age<0)continue;
 if(age<4){ball(3,0,0,[16,11,5,2][age],11);star(0,0,[30,25,17,8][age]);}
 for(const side of [-1,1]){
   for(let j=0;j<3;j++){
     const length=Math.min(40,age*9+7)-Math.max(0,age-11)*5;
     for(let n=0;n<length;n++){
       const v=6+j*2+n*(j-1)*.34+Math.round(1.7*Math.sin(n*.58+j));
       dot(0,n*side,v+1,0);dot(0,n*side,v,age<5?9:age<10?7:1);
     }
     const u=(age-j*1.4)/14;
     if(u>=0&&u<1){
       const dx=side*(8+37*Math.sqrt(u)-j*5),dy=6-11*u-j;
       const r=(7-j)*Math.sin(Math.PI*Math.sqrt(u))+.5;
       ball(1,dx,dy,r+1,1);ball(1,dx,dy-1,r,2);
       ball(1,dx+side*r*.28,dy-r*.42,r*.78,3);
       ball(1,dx+side*r*.32,dy-r*.7,r*.48,4);
       ball(1,dx-side*r*.38,dy+r*.3,r*.46,2);
     }
   }
   for(let j=0;j<15;j++){
     const u=age/(8+j%6*2);if(u>=1)continue;
     const a=side*(3+u*(13+j*31%38)),b=4-(j*19%29+9)*4*u*(1-u);
     if(j%3===0){ball(3,a,b,2-u,0);ball(3,a,b-1,1.4-u,2);}
     else ray(3,a,b,a-side*3,b+(1-2*u)*4,1.3-u,u<.4?10:u<.7?8:7);
   }
 }
}
S.saveAs('assets/libresprite/fx/shield-bash.ase');
