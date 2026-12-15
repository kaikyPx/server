'use strict';
const path=require('node:path');const {projectSnapshot}=require('./dist/query-state');
let addon;
function getNative(){
 if(addon)return addon;
 const root=__dirname;
 try{const n=require('./native/build/Release/metaduel_ocg.node');n.initialize(path.join(root,'card-data/cards.cdb'),path.join(root,'card-data/CardScripts'));if(!n.health().initialized)throw Error('inicialização retornou falso');addon=n;return addon;}
 catch(e){throw Error('OCGCore indisponível. Execute npm run engine:install no Linux/WSL. '+e.message);}
}
const driver={createDuel(...args){return getNative().createDuel(...args)},respond(id,b){return getNative().respond(id,b)},snapshot(id,seat){return projectSnapshot(getNative().querySnapshot(id),seat)},destroyDuel(id){getNative().destroyDuel(id)}};
function health(){const h=getNative().health();return {version:h.version,ready:h.initialized,cards:Number(h.cardCount),scriptsLoaded:Number(h.scriptsLoaded),lastScriptError:h.lastScriptError||null};}
module.exports={driver,health};
