-- Empate com dois times completos esperando: podem sair os dois times da quadra e entrar outros dois.
-- Os dois que saem tiram par ou ímpar: quem ganha vai para a lista antes do outro (entra primeiro).
-- Só acrescenta colunas; nenhum dado existente muda.
ALTER TABLE jogos_partidas
    ADD COLUMN id_time_saiu_primeiro INT UNSIGNED NULL COMMENT 'Saíram os dois: time que ganhou o par ou ímpar e foi para a lista antes do outro (id_time_saiu)',
    ADD COLUMN id_time_entrou_2 INT UNSIGNED NULL COMMENT 'Segundo time que entrou na quadra (quando os dois times entraram juntos)';

-- De qual time o jogador saiu para a lista (para reabrir a partida quando saíram os dois).
ALTER TABLE jogos_fila
    ADD COLUMN id_time_saiu INT UNSIGNED NULL COMMENT 'Time de onde o jogador saiu para a lista';
