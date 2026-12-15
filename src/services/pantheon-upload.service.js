'use strict';
const fs=require('node:fs/promises'),path=require('node:path'),crypto=require('node:crypto');
const {validatePoster}=require('./site-poster-upload.service');
const fail=()=>Object.assign(Error('SVG inválido. Utilize formas vetoriais simples, sem scripts, estilos, links ou imagens externas.'),{status:400});
const tags=new Set('svg g defs path rect circle ellipse line polyline polygon linearGradient radialGradient stop clipPath mask title desc'.split(' '));
const attrs=new Set('xmlns viewBox width height x y x1 y1 x2 y2 cx cy r rx ry d points fill fill-rule fill-opacity stroke stroke-width stroke-linecap stroke-linejoin stroke-opacity stroke-dasharray stroke-dashoffset opacity transform id gradientUnits gradientTransform offset stop-color stop-opacity fx fy fr clip-path clip-rule mask preserveAspectRatio'.split(' '));
function validateSvg(bytes){
 if(!Buffer.isBuffer(bytes)||!bytes.length||bytes.length>512*1024)throw fail();
 const s=bytes.toString('utf8').trim().replace(/^<\?xml version="1\.0"(?: encoding="UTF-8")?\s*\?>\s*/i,'');
 if(/[&\u0000-\u0008\u000b\u000c\u000e-\u001f]/.test(s))throw fail();
 let pos=0,root=false;const stack=[];const token=/<\/?[A-Za-z][^<>]*>/g;let m;
 while((m=token.exec(s))){const gap=s.slice(pos,m.index);if(gap.trim()&&(!['title','desc'].includes(stack.at(-1))||/[<>]/.test(gap)))throw fail();pos=token.lastIndex;
 const t=m[0],match=/^<(\/?)([A-Za-z][A-Za-z0-9]*)([\s\S]*?)(\/?)>$/.exec(t);if(!match)throw fail();const [,closing,name,raw,self]=match;if(!tags.has(name))throw fail();
 if(closing){if(raw.trim()||self||stack.pop()!==name)throw fail();continue;}
 if(!stack.length){if(root||name!=='svg')throw fail();root=true;}else if(name==='svg')throw fail();
 let rest=raw;const seen=new Set();while(rest.trim()){const a=/^\s+([A-Za-z][A-Za-z0-9-]*)\s*=\s*(?:"([^"<>]*)"|'([^'<>]*)')/.exec(rest);if(!a||!attrs.has(a[1])||seen.has(a[1]))throw fail();seen.add(a[1]);const v=a[2]??a[3];if(a[1]==='xmlns'){if(name!=='svg'||v!=='http://www.w3.org/2000/svg')throw fail();}else if(!/^[A-Za-z0-9 .,%+#()\-\s]*$/.test(v)||(/url\s*\(/i.test(v)&&!/^url\(#[A-Za-z0-9_-]+\)$/.test(v)))throw fail();rest=rest.slice(a[0].length);}
 if(name==='svg'&&!seen.has('xmlns'))throw fail();if(!self)stack.push(name);}
 if(!root||stack.length||s.slice(pos).trim())throw fail();return Buffer.from(s);
}
async function upload(bytes,mime){let ext;if(mime==='image/svg+xml'){bytes=validateSvg(bytes);ext='svg';}else{if(mime!=='image/png')throw Object.assign(Error('Envie PNG ou SVG.'),{status:400});ext=validatePoster(bytes,mime);}const dir=path.join(__dirname,'../../public/uploads/pantheon');await fs.mkdir(dir,{recursive:true});const name=crypto.randomBytes(16).toString('hex')+'.'+ext;await fs.writeFile(path.join(dir,name),bytes,{flag:'wx',mode:0o644});return {imageUrl:'/uploads/pantheon/'+name};}
module.exports={upload,validateSvg};
