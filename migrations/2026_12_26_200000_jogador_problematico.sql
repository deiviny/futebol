-- Jogador problemático: o admin marca para evitar chamar (fica destacado na tela do jogo e no relatório).
-- Só acrescenta colunas; nenhum dado existente muda.
ALTER TABLE grupos_jogadores
    ADD COLUMN problematico ENUM('s','n') NOT NULL DEFAULT 'n' COMMENT 's = admin marcou para evitar chamar',
    ADD COLUMN problematico_motivo VARCHAR(200) NULL COMMENT 'Por que foi marcado (só os admins veem)',
    ADD COLUMN problematico_em DATETIME NULL COMMENT 'Quando foi marcado';
