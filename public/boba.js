// Boba's firefly chase. Pose indices below refer to full, connected photos of one cat.
// All movement is driven from elapsed time so a slow frame cannot accumulate drift.
(() => {
  'use strict';
  const {sin,cos,PI,max,min}=Math;
  const clamp=x=>max(0,min(1,x));
  function ease(a,b,t){const z=clamp((t-a)/(b-a));return z*z*(3-2*z)}
  // Cubic paths in screen space. Tangents vanish on reversals so the cat can
  // hold still in anticipation, then accelerate into a single quick stroke.
  function path(keys,t){
    let i=0;
    while(i<keys.length-2 && keys[i+1][0]<t)i++;
    const A=keys[i], B=keys[i+1], dur=B[0]-A[0];
    const z=clamp((t-A[0])/dur),u=1-z;
    return A.slice(1).map((_,j)=>{
      const n=j+1;
      function tangent(k){
        const p=keys[k-1],q=keys[k],r=keys[k+1];
        if(!p||!r)return 0;
        const a=(q[n]-p[n])/(q[0]-p[0]),b=(r[n]-q[n])/(r[0]-q[0]);
        return a*b<=0?0:2*a*b/(a+b)
      }
      return u*u*(1+2*z)*A[n]+z*z*(1+2*u)*B[n]+dur*z*u*(u*tangent(i)-z*tangent(i+1));
    })
  }
  const flight=[
    [0,-102,1153],[.31,122,964],[.71,439,881],[1.18,639,952],
    [1.57,743,847],[1.95,743,703],[2.27,832,760],[2.53,797,931],
    [2.81,888,1003],[3.03,906,1134],[3.27,816,864],[3.53,702,788],
    [3.92,758,924],[4.25,714,954],[4.59,584,899],[4.84,425,767],
    [5.16,202,815],[5.43,148,958],[5.76,88,1131],[6.03,257,732],[6.26,378,767],
    [6.57,377,633],[6.9,228,473],[7.23,171,296],[7.83,-101,123],[8,-164,10]
  ];
  function bug(t){
    const a=path(flight,t);
    return [a[0]+sin(19*t)*5,a[1]+sin(15*t)*7]
  }
  function firefly(d,t){
    const [x,y]=bug(t),[x0,y0]=bug(t-.03);
    const b=.78+.22*sin(t*8.5),angle=.7*Math.tanh((x-x0)*.06);
    d.save();d.translate(x,y);d.rotate(angle);
    const light=d.createRadialGradient(0,8,0,0,8,75);
    light.addColorStop(0,'rgba(255,252,176,.95)');
    light.addColorStop(.15,'rgba(255,213,57,.7)');
    light.addColorStop(.44,'rgba(255,181,39,.19)');
    light.addColorStop(1,'rgba(255,175,25,0)');
    d.globalAlpha=b;d.fillStyle=light;d.fillRect(-77,-70,154,155);
    d.globalAlpha=1;
    for(const k of [-1,1]){
      d.save();d.scale(k,1);d.rotate(-.56+.52*sin(t*92)+.16*cos(t*40));
      const wing=d.createLinearGradient(0,0,33,0);wing.addColorStop(0,'#fff2b8ca');wing.addColorStop(1,'#c0d7ff75');
      d.beginPath();d.moveTo(0,-3);d.bezierCurveTo(42,-27,46,8,17,4);d.closePath();
      d.fillStyle=wing;d.fill();d.strokeStyle='#fff3c9dc';d.lineWidth=1.5;d.stroke();
      d.beginPath();d.moveTo(0,-3);d.lineTo(32,-4);d.strokeStyle='#f4eddfa0';d.lineWidth=1;d.stroke();d.restore();
      d.beginPath();d.moveTo(k*3,-13);d.quadraticCurveTo(k*4,-19,k*11,-21);
      d.strokeStyle='#51351b';d.lineWidth=1.8;d.stroke()
    }
    d.fillStyle='#35211a';d.strokeStyle='#ffcf7a';d.lineWidth=1.2;
    d.beginPath();d.ellipse(0,-10,6,7,0,0,2*PI);d.fill();d.stroke();
    d.beginPath();d.ellipse(0,3,9,14,0,0,2*PI);d.fill();d.stroke();
    d.shadowColor='#ffb71c';d.shadowBlur=12;
    d.fillStyle='#ffe450';d.beginPath();d.ellipse(0,12,8.6,10,0,0,2*PI);d.fill();
    d.fillStyle='#fffeda';d.beginPath();d.ellipse(0,13,6.9*b,7.4*b,0,0,2*PI);d.fill();
    d.restore();
  }
  // Atlas, column, row, midpoint between the cat's eyes in that plate, scale.
  // The face moves with the complete shoulder and paw. No free-floating limb layer.
  const frames=[
    [0,0,0,338,248,1],       // watch
    [2,0,0,339,247,1],       // first toe
    [0,1,0,954,243,1.011],   // paw by chest
    [2,1,0,956,243,1.008],   // preparing
    [0,0,1,321,863,1.018],   // stepping forward
    [2,0,1,322,862,1.018],   // swing
    [2,1,1,937,855,1.016],   // reach
    [0,1,1,936,855,1.022],   // full extension
    [1,0,0,382,270,.89],     // resting
    [1,1,0,997,262,.89],     // blink
    [1,0,1,382,894,.89],     // mew
    [1,1,1,980,878,.89]      // open mouth
  ];
  const leap=[
    [0,402,2240,.008,1.31],[.47,409,2185,-.02,1.31],
    [.94,415,1770,-.065,1.37],[1.23,439,1650,-.015,1.41],
    [1.49,438,1687,.042,1.406],[1.91,451,1500,-.071,1.45],
    [2.17,461,1454,-.083,1.465],[2.44,436,1481,.018,1.452],
    [2.61,430,1553,.071,1.439],[2.8,443,1460,.032,1.461],
    [2.928,463,1352,.008,1.495],[3.049,488,1280,-.039,1.531],
    [3.123,491,1291,-.055,1.524],[3.29,470,1382,-.103,1.493],
    [3.57,446,1470,-.08,1.466],[3.88,438,1448,.01,1.453],
    [4.12,454,1417,.122,1.49],[4.29,467,1429,.137,1.507],
    [4.56,480,1455,.056,1.484],[4.72,486,1522,-.072,1.461],
    [4.93,514,1943,-.13,1.436],[5.076,536,2194,0,1.41],
    [5.31,557,1764,.073,1.419],[5.433,564,1613,.074,1.433],
    [5.533,566,1554,.06,1.455],[5.684,539,1354,.008,1.493],
    [5.771,508,1287,-.058,1.539],[5.878,498,1306,-.074,1.528],
    [6.09,523,1415,-.113,1.47],[6.335,550,1467,-.003,1.46],
    [6.57,555,1436,.04,1.455],[6.9,564,1411,-.075,1.49],
    [7.19,563,1455,-.15,1.494],[7.315,574,1425,-.119,1.494],
    [7.625,577,1867,.041,1.45],[7.91,618,2180,.06,1.386],[8,633,2220,.046,1.36]
  ];
  const pawArc=[
    [-.385,1],[-.325,2],[-.216,3],[-.132,4],[-.092,5],[-.057,6],[-.021,7],
    [.096,6],[.14,5],[.181,4],[.221,3],[.271,2],[.327,1]
  ];
  function pose(t,u){
    if(u>=-.385 && u<=.39){
      let k=1;
      for(const [dt,frame] of pawArc){if(u<dt)break; k=frame}
      return k
    }
    if(t>=3.89&&t<=4.78){
      if(t<3.995||t>4.655)return 10;
      if(t>4.24&&t<4.39)return 10;
      return 11
    }
    if((t>1.635&&t<1.75)||(t>3.63&&t<3.73)||(t>6.31&&t<6.436))return 9;
    return 8
  }
  function drawCat(d,t,atlases){
    const [x,y,tilt,size]=path(leap,t);
    if(y>2160)return;
    const left=t>5.076,u=t-(left?5.76:3.03),index=pose(t,u);
    const [id,col,row,cx,cy,z]=frames[index],pic=atlases[id];
    if(!pic)return;
    const sx=col*627+1,sy=row*626;
    const w=625,h=row?611:610;
    d.save();
    d.translate(x,y+3*sin(5*t));d.scale(left?-1:1,1);d.rotate(tilt);
    d.scale(size*z,size*z);
    d.drawImage(pic,sx,sy,w,h,sx-cx,sy-cy,w,h);
    d.restore()
  }
  window.fx.boba=function(d,t,w,h,assets){
    if(t<=0||t>=8)return;
    d.save();d.scale(w/1000,h/1777.778);
    drawCat(d,t,[assets['boba.webp'],assets['boba-face.webp'],assets['boba-lift.webp']]);
    firefly(d,t);d.restore()
  }
})();
