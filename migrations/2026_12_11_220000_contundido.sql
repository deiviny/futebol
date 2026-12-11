-- Jogador contundido (machucou): sai do time, fica fora do sorteio e da lista de espera até ser desmarcado.
-- Só acrescenta colunas; nenhum dado existente muda.
ALTER TABLE jogos_presencas
    ADD COLUMN contundido_em DATETIME NULL COMMENT 'Quando foi marcado como contundido (NULL = pode jogar)';

-- Na foto da partida, quem saiu machucado no meio dela (continua contando como quem jogou).
ALTER TABLE jogos_partidas_jogadores
    ADD COLUMN saiu_contundido ENUM('s','n') NOT NULL DEFAULT 'n' COMMENT 's = saiu machucado no meio da partida';
