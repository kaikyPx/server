'use strict';
const WAIT_MS=30000;
function canOffer(entry,config,now=Date.now()){
 return Boolean(entry?.ranked===true&&config.enabled&&config.rankedEnabled===true&&config.bots.some(b=>b.enabled)&&Number.isFinite(entry.queuedAt)&&now-entry.queuedAt>=WAIT_MS);
}
function rewards(won){return won===true?{ratingChange:10,coinsEarned:200}:won===false?{ratingChange:-20,coinsEarned:100}:null;}
module.exports={WAIT_MS,canOffer,rewards};
