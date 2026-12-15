import React from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {MemoryRouter} from 'react-router';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {strict as assert} from 'node:assert';
import {test} from 'node:test';
import SecretMissionsTab from '../src/features/admin/tabs/SecretMissionsTab';
import {PEGASUS_TABS} from '../src/features/admin/types/admin.types';
function render(missions:object[]){const q=new QueryClient({defaultOptions:{queries:{retry:false}}});q.setQueryData(['admin','reward-mail','options'],{cosmetics:[{key:'frame_gold',name:'Moldura Dourada',type:'frame'}],cards:[{id:1,name:'Dragão Branco'}],packs:[{slug:'metal-raiders',name:'Metal Raiders'}],structures:[{slug:'kaiba',name:'Deck de Kaiba'}]});q.setQueryData(['admin','secret-missions'],{missions});try{return renderToStaticMarkup(<QueryClientProvider client={q}><MemoryRouter><SecretMissionsTab/></MemoryRouter></QueryClientProvider>);}finally{q.clear();}}
test('menu registrado e painel visível, tipos, meta, períodos e catálogo de prêmios',()=>{assert.ok(PEGASUS_TABS.some(t=>t.id==='secret-missions'));const h=render([]);assert.match(h,/class="panel active md-mail-admin"/);for(const t of ['Missões Secretas','Duelos concluídos','Vitórias ranqueadas','Histórico acumulado','A partir da criação','Moldura Dourada','Metal Raiders','Deck de Kaiba','Dragão Branco','Criar missão secreta','Nenhuma missão cadastrada'])assert.ok(h.includes(t),t);});
test('histórico privado mostra vencedor e correio, e só missão ativa pode cancelar',()=>{const base={metric:'duels',target:1000,scope:'lifetime',rewards:[{coins:500}],structures:[]};const h=render([{...base,id:1,title:'Missão ativa',status:'active'},{...base,id:2,title:'Missão premiada',status:'awarded',winner_user_id:7,winner_name:'Duelista',mail_id:99},{...base,id:3,title:'Missão cancelada',status:'cancelled'}]);for(const t of ['Missão ativa','Missão premiada','Missão cancelada','Duelista','Correio #99','Prêmios:'])assert.ok(h.includes(t),t);assert.equal((h.match(/>Cancelar<\/button>/g)||[]).length,1);});
