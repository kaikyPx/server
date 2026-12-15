'use strict';
const TROPHY_PATTERN=/^\/uploads\/tournament-trophies\/[a-f0-9]{32}\.(?:png|jpg|webp)$/;
const DEFAULT_TROPHIES=Object.freeze({1:'/assets/trophies/trophy-gold.png',2:'/assets/trophies/trophy-silver.png',3:'/assets/trophies/trophy-bronze.png'});
const validTrophyUrl=value=>value==null||value===''||typeof value==='string'&&TROPHY_PATTERN.test(value);
const displayedTrophy=(placement,url)=>typeof url==='string'&&TROPHY_PATTERN.test(url)?url:(DEFAULT_TROPHIES[Number(placement)]||DEFAULT_TROPHIES[3]);
module.exports={TROPHY_PATTERN,validTrophyUrl,displayedTrophy};
