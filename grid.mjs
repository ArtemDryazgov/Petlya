// Finds horizontal bands of a rectangular, regularly spaced grid. No OCR.
export function detectGrid(rgb,w,h){
 const lines=[];
 for(let y=0;y<h;y++){
  let start=-1,last=-1,ink=0,l=-1,r=-1,weight=0;
  const candidate=()=>{if(ink>weight&&ink>=(last-start)*.79){l=start;r=last;weight=ink;}};
  for(let x=0,i=y*w*4;x<w;x++,i+=4){
   if(rgb[i]*3+rgb[i+1]*6+rgb[i+2]>=2470)continue;
   if(start<0||x-last>5){candidate();start=x;ink=0;}last=x;ink++;
  }
  candidate();if(weight<w*.10)continue;
  const old=lines[lines.length-1],q={y,l,r,weight};
  if(old&&y-old.y<=1&&Math.abs(old.l-l)<w*.027&&Math.abs(old.r-r)<w*.027){if(weight>old.weight)lines[lines.length-1]=q;}
  else lines.push(q);
 }
 let best=0,result=null;
 for(let k=0;k<lines.length;k++){
  const seed=lines[k],width=seed.r-seed.l,tol=Math.max(6,width*.035);
  const similar=q=>Math.abs(q.l-seed.l)<=tol&&Math.abs(q.r-seed.r)<=tol;
  const group=lines.filter(similar);if(group.length<4)continue;
  let spacing=0,bestHits=0;
  for(let step=4;step<=Math.min(240,h/3);step++){
   let hits=0;for(let j=1;j<group.length;j++)if(Math.abs(group[j].y-group[j-1].y-step)<=Math.max(1,step*.065))hits++;
   if(hits>bestHits){bestHits=hits;spacing=step;}
  }
  if(bestHits>=3){
   const gaps=group.slice(1).map((q,j)=>q.y-group[j].y).filter(n=>Math.abs(n-spacing)<=Math.max(1,spacing*.065));
   spacing=gaps.reduce((a,b)=>a+b,0)/gaps.length;
   for(let i=0;i<group.length;i++){
    const first=group[i],matches=[first];let last=first,index=0,fit=spacing;
    for(let j=i+1;j<group.length;j++){
     const q=group[j],n=Math.round((q.y-first.y)/fit);
     if(n<=index)continue;if(n-index>3)break;if(Math.abs(q.y-first.y-n*fit)>Math.max(2.1,fit*.21))continue;
     last=q;index=n;matches.push(q);if(index>=4)fit=(q.y-first.y)/index;
    }
    const hits=matches.length;if(index<3||index>1000||hits<index*.76)continue;
    const score=width*(last.y-first.y)*hits/(index+1);if(score<=best)continue;
    const median=key=>matches.map(q=>q[key]).sort((a,b)=>a-b)[Math.floor(hits/2)];
    best=score;result={l:median('l')/w,r:(median('r')+1)/w,t:(first.y+.5)/h,b:(last.y+.5)/h,n:index};
   }
  }
  while(lines[k+1]&&similar(lines[k+1]))k++;
 }
 return result;
}
