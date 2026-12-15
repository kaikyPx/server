-- MetaDuel 0.16.125: mídias de decks estruturais.
-- Aplicável manualmente se a conta MySQL do app não tiver ALTER TABLE.
-- Seguro para reexecução: só adiciona as colunas que ainda não existem.
SET @struct_cover_125=(SELECT IF(COUNT(*)=0,'ALTER TABLE shop_structure_decks ADD COLUMN cover_image_url VARCHAR(250) NULL DEFAULT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='shop_structure_decks' AND column_name='cover_image_url');
PREPARE st125 FROM @struct_cover_125; EXECUTE st125; DEALLOCATE PREPARE st125;
SET @struct_deckbox_125=(SELECT IF(COUNT(*)=0,'ALTER TABLE shop_structure_decks ADD COLUMN deckbox_image_url VARCHAR(250) NULL DEFAULT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='shop_structure_decks' AND column_name='deckbox_image_url');
PREPARE st125 FROM @struct_deckbox_125; EXECUTE st125; DEALLOCATE PREPARE st125;
SET @struct_sleeve_125=(SELECT IF(COUNT(*)=0,'ALTER TABLE shop_structure_decks ADD COLUMN sleeve_image_url VARCHAR(250) NULL DEFAULT NULL','SELECT 1') FROM information_schema.columns WHERE table_schema=DATABASE() AND table_name='shop_structure_decks' AND column_name='sleeve_image_url');
PREPARE st125 FROM @struct_sleeve_125; EXECUTE st125; DEALLOCATE PREPARE st125;
