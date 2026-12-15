-- MetaDuel 0.16.152 — Missões semanais de clã configuráveis pelo Pegasus.
-- Aditiva e repetível: sem apagar clãs, resgates ou histórico.
CREATE TABLE IF NOT EXISTS clan_mission_definitions (
  mission_key VARCHAR(32) NOT NULL PRIMARY KEY,
  title VARCHAR(100) NOT NULL,
  description VARCHAR(250) NOT NULL,
  metric ENUM('ranked_duels','ranked_wins') NOT NULL,
  target INT UNSIGNED NOT NULL,
  reward_coins INT UNSIGNED NOT NULL,
  sort_order INT NOT NULL DEFAULT 100,
  active TINYINT(1) NOT NULL DEFAULT 1,
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_clan_mission_active_order (active,sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

-- Preserve as três missões originais; não substituir edições de quem já rodou esta migração.
INSERT IGNORE INTO clan_mission_definitions
 (mission_key,title,description,metric,target,reward_coins,sort_order,active) VALUES
 ('ranked_five','Duelistas em ação','Concluam 5 duelos ranqueados nesta semana','ranked_duels',5,500,10,1),
 ('wins_three','Glória da aliança','Conquistem 3 vitórias ranqueadas nesta semana','ranked_wins',3,1000,20,1),
 ('wins_ten','Dominando a arena','Conquistem 10 vitórias ranqueadas nesta semana','ranked_wins',10,2500,30,1);
