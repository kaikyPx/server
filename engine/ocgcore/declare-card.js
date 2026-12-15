'use strict';
// Server-side pre-validation of MSG_ANNOUNCE_CARD using the pinned core's
// postfix expression (playerop.cpp:is_declarable). The core checks again.
function isDeclarable(c,opcodes){
 if(!c||!Array.isArray(opcodes)||opcodes.length>255)return false;
 const stack=[];let aliases=false,tokens=false;const signed=n=>BigInt.asIntN(64,n),bool=x=>x?1n:0n;
 const base=0x4000000000000000n,prop=0x4000010000000000n;
 const code=BigInt(c.id),type=BigInt(c.type),race=BigInt(c.race),attr=BigInt(c.attribute);
 try{for(const raw of opcodes){const op=BigInt(raw);if(op===base+(0x14n<<32n)){aliases=true;continue;}if(op===base+(0x15n<<32n)){tokens=true;continue;}
 if(op>=base&&op<prop){const n=Number((op-base)>>32n);if((op-base)&0xffffffffn){stack.push(signed(op));continue;}
  if([6,7,16].includes(n)){if(stack.length){const x=stack.pop();stack.push(signed(n===6?-x:n===7?bool(!x):~x));}continue;}
  if([0,1,2,3,4,5,8,9,17,18,19].includes(n)){if(stack.length<2)continue;const y=stack.pop(),x=stack.pop();if((n===3&&!y)||([18,19].includes(n)&&(y<0n||y>63n)))return false;
   const v= n===0?x+y:n===1?x-y:n===2?x*y:n===3?x/y:n===4?bool(x&&y):n===5?bool(x||y):n===8?x&y:n===9?x|y:n===17?x^y:n===18?x<<y:x>>y;stack.push(signed(v));continue;}}
 if(op>=prop&&op<=prop+(9n<<32n)&&!((op-prop)&0xffffffffn)){const n=Number((op-prop)>>32n);if([5,7,8,9].includes(n)){stack.push(signed(n===5?code:n===7?type:n===8?race:attr));continue;}
  if(n<=4){if(!stack.length)continue;const x=stack.pop();let v;if(n===0)v=bool(code===BigInt.asUintN(32,x));else if(n===1){const target=Number(BigInt.asUintN(16,x)),set=BigInt.asUintN(64,BigInt(c.setcode||0));let found=false;for(let i=0n;i<4n;i++){const sc=Number((set>>(16n*i))&65535n);if(sc!==0&&(sc&4095)===(target&4095)&&(sc&61440&(target&61440))===(target&61440)){found=true;break;}}v=bool(found);}else v=(n===2?type:n===3?race:attr)&BigInt.asUintN(64,x);stack.push(signed(v));continue;}}
 stack.push(signed(op));}
 return stack.length===1&&stack[0]!==0n&&([78734254,13857930].includes(c.id)||((aliases||!c.alias)&&(tokens||(c.type&0x4001)!==0x4001)));
 }catch{return false;}
}
module.exports={isDeclarable};
