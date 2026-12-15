-- MetaDuel v0.16.33: catálogo administrável de cosméticos.
-- Exige a migração 056 aplicada previamente. Não altera inventários e saldos existentes.
CREATE TABLE IF NOT EXISTS game_cosmetic_catalog (
 item_key VARCHAR(64) NOT NULL PRIMARY KEY,
 type ENUM('deckbox','sleeve','playmat','frame','color') NOT NULL,
 name VARCHAR(100) NOT NULL,
 price_coins INT UNSIGNED NOT NULL DEFAULT 0,
 price_diamonds INT UNSIGNED NOT NULL DEFAULT 0,
 preview VARCHAR(12) NOT NULL DEFAULT '✦',
 image_url VARCHAR(250) DEFAULT NULL,
 color_hex CHAR(7) DEFAULT NULL,
 is_active TINYINT(1) NOT NULL DEFAULT 1,
 sort_order INT NOT NULL DEFAULT 100,
 created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
 updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
 INDEX idx_cosmetic_catalog_live (is_active,sort_order)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
INSERT IGNORE INTO game_cosmetic_catalog
(item_key,type,name,price_coins,price_diamonds,preview,image_url,color_hex,is_active,sort_order) VALUES
('deckbox_obsidian','deckbox','Deck Box Obsidiana',5000,0,'▣','/assets/cosmetics/deckbox_obsidian.png',NULL,1,10),
('deckbox_pharaoh','deckbox','Deck Box do Faraó',9000,0,'𓂀','/assets/cosmetics/deckbox_pharaoh.png',NULL,1,20),
('sleeve_silver','sleeve','Sleeves Prata',4500,0,'✧','/assets/cosmetics/sleeve_silver.svg',NULL,1,30),
('sleeve_violet','sleeve','Sleeves Ametista',6500,0,'✦','/assets/cosmetics/sleeve_violet.svg',NULL,1,40),
('playmat_temple','playmat','Playmat Templo',12000,0,'𓆣','/assets/cosmetics/playmat_temple.svg',NULL,1,50),
('playmat_nebula','playmat','Playmat Nebulosa',12000,0,'◈','/assets/cosmetics/playmat_nebula.svg',NULL,1,60),
('frame_silver','frame','Moldura Prateada',5000,0,'◇',NULL,NULL,1,70),
('frame_violet','frame','Moldura Imperial',7500,0,'⬡',NULL,NULL,1,80),
('color_silver','color','Nickname Prata',4000,0,'A',NULL,'#e0e9ff',1,90),
('color_violet','color','Nickname Ametista',5000,0,'A',NULL,'#cb9cff',1,100),
('color_cyan','color','Nickname Ciano',5000,0,'A',NULL,'#83e7ff',1,110),
('color_gold','color','Nickname Dourado',6000,0,'A',NULL,'#f9d582',1,120);
