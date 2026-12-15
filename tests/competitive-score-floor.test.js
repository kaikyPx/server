'use strict';
const test=require('node:test');const assert=require('node:assert/strict');const {DatabaseSync}=require('node:sqlite');
const {applyScoreDelta,FLOOR_CTES}=require('../src/game/competitive-score-floor');
const {migrate}=require('../scripts/migrate-competitive-score-floor');
const {rankedPointsForMatch}=require('../src/game/match-rewards');
test('PvP loss consumes at most the available points; win at zero is always +30',()=>{
 for(const before of [0,1,5,19,20,21,800,8001]){const after=applyScoreDelta(before,rankedPointsForMatch(false));assert.equal(after,Math.max(0,before-20));assert.equal(after-before,-Math.min(before,20)||0);assert.equal(applyScoreDelta(after,rankedPointsForMatch(true)),after+30);}
 assert.equal(applyScoreDelta(-20,30),30);assert.equal(applyScoreDelta(0,-20),0);
});
test('SQL floor matches iterative reference for hundreds of mixed historical and future receipts',()=>{
 const db=new DatabaseSync(':memory:');db.function('GREATEST',(a,b)=>Math.max(a,b));db.function('LEAST',(a,b)=>Math.min(a,b));
 db.exec(`CREATE TABLE competitive_score_floor_control(id INT,activated_at TEXT);INSERT INTO competitive_score_floor_control VALUES(1,'2026-12-01');CREATE TABLE receipt(player_id INT,won INT,old_points INT,new_points INT,finished_at TEXT,source_kind INT,event_id INT);`);
 const insert=db.prepare('INSERT INTO receipt VALUES(?,?,?,?,?,?,?)');const expected=new Map();let seed=123;const random=()=>{seed=(seed*1664525+1013904223)>>>0;return seed;};
 try{for(let id=1;id<=80;id++){
  let balance=0;for(let i=0;i<12;i++){const d=(random()%3===0)?30:-20;insert.run(id,d>0?1:0,d,d,'2026-11-30',0,i);balance+=d;}
  balance=Math.max(0,balance);for(let i=0;i<30;i++){const d=[-20,10,30][random()%3];insert.run(id,d>0?1:0,0,d,'2026-12-01',0,i);balance=Math.max(0,balance+d);}
  expected.set(id,balance);
 }const rows=db.prepare(`WITH results AS (SELECT * FROM receipt)${FLOOR_CTES} SELECT player_id,points,games FROM floor_scores ORDER BY player_id`).all();assert.equal(rows.length,80);for(const r of rows){assert.equal(r.points,expected.get(r.player_id));assert.equal(r.games,42);}}
 finally{db.close();}
});
function migrationFixture({fail=false}={}){
 const db=new DatabaseSync(':memory:');let now='2026-12-01 10:00:00';db.function('UTC_TIMESTAMP',()=>now);
 db.exec('CREATE TABLE users(id INT,rating INT);INSERT INTO users VALUES(1,-40),(2,0),(3,25);CREATE TABLE competitive_season_control(id INT,active_season_id INT);INSERT INTO competitive_season_control VALUES(1,10)');
 const c={beginTransaction:async()=>db.exec('BEGIN'),commit:async()=>db.exec('COMMIT'),rollback:async()=>db.exec('ROLLBACK'),release(){},async execute(sql,args=[]){if(fail&&sql.startsWith('UPDATE users'))throw Error('simulated failure');const stmt=db.prepare(sql.replace(' FOR UPDATE','').replace('INSERT IGNORE','INSERT OR IGNORE'));if(sql.startsWith('SELECT'))return [stmt.all(...args)];const r=stmt.run(...args);return [{affectedRows:Number(r.changes)}];}};
 return {db,pool:{async query(sql){assert.match(sql,/CREATE TABLE IF NOT EXISTS competitive_score_floor_control/);db.exec('CREATE TABLE IF NOT EXISTS competitive_score_floor_control(id INT PRIMARY KEY,activated_at TEXT NOT NULL)');},async getConnection(){return c;}},advance:()=>{now='2026-12-02 10:00:00';}};
}
test('migration sets negative current ratings to zero, preserves positives and retains first activation on repeat',async()=>{const f=migrationFixture();try{const first=await migrate(f.pool);assert.equal(first.corrected,1);assert.deepEqual(f.db.prepare('SELECT rating FROM users ORDER BY id').all().map(x=>x.rating),[0,0,25]);f.advance();const second=await migrate(f.pool);assert.equal(second.corrected,0);assert.equal(second.activatedAt,first.activatedAt);}finally{f.db.close();}});
test('failed migration rolls back the cutover and current ratings',async()=>{const f=migrationFixture({fail:true});try{await assert.rejects(migrate(f.pool),/simulated failure/);assert.equal(f.db.prepare('SELECT COUNT(*) n FROM competitive_score_floor_control').get().n,0);assert.equal(f.db.prepare('SELECT rating FROM users WHERE id=1').get().rating,-40);}finally{f.db.close();}});
