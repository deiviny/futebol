<?php

namespace Model;

/**
 * Relatório do grupo por período: jogos realizados, presença de cada jogador
 * (foi, faltou depois de confirmar, avisou que não ia), desempenho nas partidas
 * e cobrança (cobrado, pago, em aberto).
 *
 * "Foi ao jogo" = chegou (chegada marcada), jogou alguma partida ou entrou na
 * cobrança. Jogo realizado = não cancelado e já em andamento/finalizado, ou com
 * alguém que foi. O nível dos jogadores não entra aqui (só aparece na aba Jogadores).
 */
class Relatorios extends Conect
{
    private $_conexao;

    /** Maior período aceito, em dias (evita consultas enormes por engano). */
    const MAX_DIAS = 1100;

    public function __construct($sess_usuario)
    {
        $this->sess_usuario = $sess_usuario;
        $this->_conexao = $this->conecta();
    }

    /**
     * @param int    $idGrupo
     * @param string $de  AAAA-MM-DD (inclusive)
     * @param string $ate AAAA-MM-DD (inclusive)
     */
    public function periodo($idGrupo, $de, $ate)
    {
        $grupo = $this->grupoDoUsuario($idGrupo);
        $idGrupo = (int) $grupo['id'];

        $de = $this->data($de);
        $ate = $this->data($ate);
        $this->exige($de && $ate, 'Informe as datas do período.');
        $this->exige($de <= $ate, 'A data inicial precisa ser antes da final.');
        $dias = (int) ((strtotime($ate) - strtotime($de)) / 86400) + 1;
        $this->exige($dias <= self::MAX_DIAS, 'Escolha um período de até 3 anos.');

        $agora = date('Y-m-d H:i:s');

        // ---- jogos do período
        $jogos = $this->consulta(
            "SELECT jo.id, jo.data_hora, jo.situacao, jo.motivo_cancelamento, jo.valor_total, jo.valor_por_jogador,
                    jo.goleiros_qtd, jo.goleiros_valor, a.nome AS arena_nome
             FROM jogos jo LEFT JOIN arenas a ON a.id = jo.id_arena
             WHERE jo.id_grupo = ? AND jo.data_hora >= ? AND jo.data_hora <= ?
             ORDER BY jo.data_hora ASC, jo.id ASC",
            [$idGrupo, $de . ' 00:00:00', $ate . ' 23:59:59']
        );

        $ids = array_map(function ($j) {
            return (int) $j['id'];
        }, $jogos);

        // ---- quem foi a cada jogo, respostas, partidas, gols e pagamentos
        $foi = [];         // [id_jogo][id_jogador] = true
        $respostas = [];   // [id_jogo][id_jogador] = 'confirmado' | 'recusado'
        $pagamentos = [];  // [id_jogo][id_jogador] = ['valor' =>, 'pago' =>]
        $partidasJogo = []; // [id_jogo] = ['partidas' =>, 'gols' =>]
        $stats = [];       // [id_jogador] = desempenho nas partidas

        if ($ids) {
            $in = $this->placeholders($ids);

            foreach ($this->consulta("SELECT id_jogo, id_jogador, resposta, chegada_em FROM jogos_presencas WHERE id_jogo IN ($in)", $ids) as $p) {
                $respostas[(int) $p['id_jogo']][(int) $p['id_jogador']] = $p['resposta'];
                if ($p['chegada_em'] !== null) {
                    $foi[(int) $p['id_jogo']][(int) $p['id_jogador']] = true;
                }
            }

            foreach ($this->consulta(
                "SELECT DISTINCT p.id_jogo, pj.id_jogador FROM jogos_partidas_jogadores pj
                 JOIN jogos_partidas p ON p.id = pj.id_partida AND p.situacao <> 'descartada'
                 WHERE p.id_jogo IN ($in)",
                $ids
            ) as $p) {
                $foi[(int) $p['id_jogo']][(int) $p['id_jogador']] = true;
            }

            foreach ($this->consulta("SELECT id_jogo, id_jogador, valor, pago_em FROM jogos_pagamentos WHERE id_jogo IN ($in)", $ids) as $p) {
                $foi[(int) $p['id_jogo']][(int) $p['id_jogador']] = true;
                $pagamentos[(int) $p['id_jogo']][(int) $p['id_jogador']] = ['valor' => (float) $p['valor'], 'pago' => $p['pago_em'] !== null];
            }

            foreach ($this->consulta(
                "SELECT id_jogo, COUNT(*) AS partidas, COALESCE(SUM(gols_a + gols_b), 0) AS gols
                 FROM jogos_partidas WHERE situacao = 'finalizada' AND id_jogo IN ($in) GROUP BY id_jogo",
                $ids
            ) as $p) {
                $partidasJogo[(int) $p['id_jogo']] = ['partidas' => (int) $p['partidas'], 'gols' => (int) $p['gols']];
            }

            $novo = function () {
                return ['partidas' => 0, 'vitorias' => 0, 'empates' => 0, 'derrotas' => 0, 'gols' => 0, 'gols_contra' => 0, 'assistencias' => 0];
            };

            foreach ($this->consulta(
                "SELECT pj.id_jogador,
                        COUNT(*) AS partidas,
                        COALESCE(SUM(p.lado_vencedor = pj.lado), 0) AS vitorias,
                        COALESCE(SUM(p.lado_vencedor IS NULL), 0) AS empates,
                        COALESCE(SUM(p.lado_vencedor IS NOT NULL AND p.lado_vencedor <> pj.lado), 0) AS derrotas
                 FROM jogos_partidas_jogadores pj
                 JOIN jogos_partidas p ON p.id = pj.id_partida AND p.situacao = 'finalizada'
                 WHERE p.id_jogo IN ($in)
                 GROUP BY pj.id_jogador",
                $ids
            ) as $l) {
                $id = (int) $l['id_jogador'];
                $stats[$id] = $novo();
                foreach (['partidas', 'vitorias', 'empates', 'derrotas'] as $c) {
                    $stats[$id][$c] = (int) $l[$c];
                }
            }

            foreach ($this->consulta(
                "SELECT g.id_jogador, COALESCE(SUM(g.contra = 'n'), 0) AS gols, COALESCE(SUM(g.contra = 's'), 0) AS contra
                 FROM jogos_gols g JOIN jogos_partidas p ON p.id = g.id_partida AND p.situacao = 'finalizada'
                 WHERE g.excluido = 'n' AND g.id_jogador IS NOT NULL AND p.id_jogo IN ($in)
                 GROUP BY g.id_jogador",
                $ids
            ) as $l) {
                $id = (int) $l['id_jogador'];
                if (!isset($stats[$id])) {
                    $stats[$id] = $novo();
                }
                $stats[$id]['gols'] = (int) $l['gols'];
                $stats[$id]['gols_contra'] = (int) $l['contra'];
            }

            foreach ($this->consulta(
                "SELECT g.id_assistencia, COUNT(*) AS passes
                 FROM jogos_gols g JOIN jogos_partidas p ON p.id = g.id_partida AND p.situacao = 'finalizada'
                 WHERE g.excluido = 'n' AND g.id_assistencia IS NOT NULL AND p.id_jogo IN ($in)
                 GROUP BY g.id_assistencia",
                $ids
            ) as $l) {
                $id = (int) $l['id_assistencia'];
                if (!isset($stats[$id])) {
                    $stats[$id] = $novo();
                }
                $stats[$id]['assistencias'] = (int) $l['passes'];
            }
        }

        // ---- jogadores do grupo (e quem foi, mesmo que tenha saído do grupo depois)
        $jogadores = [];
        foreach ($this->consulta(
            "SELECT j.id, j.nome, j.whatsapp, gj.ativo, gj.pendente, gj.problematico, gj.problematico_motivo
             FROM grupos_jogadores gj JOIN jogadores j ON j.id = gj.id_jogador
             WHERE gj.id_grupo = ?",
            [$idGrupo]
        ) as $j) {
            $jogadores[(int) $j['id']] = $j;
        }

        // ---- resumo de cada jogo
        $listaJogos = [];
        $realizados = 0;
        $cancelados = 0;
        $agendados = 0;
        $somaPresentes = 0;
        $maxPresentes = 0;
        $tot = ['partidas' => 0, 'gols' => 0, 'quadra' => 0.0, 'goleiros' => 0.0, 'cobrado' => 0.0, 'recebido' => 0.0];

        foreach ($jogos as $jo) {
            $id = (int) $jo['id'];
            $presentes = isset($foi[$id]) ? count($foi[$id]) : 0;
            $realizado = $jo['situacao'] !== 'cancelado'
                && (in_array($jo['situacao'], ['em_andamento', 'finalizado'], true) || $presentes > 0);

            $estado = 'realizado';
            if ($jo['situacao'] === 'cancelado') {
                $estado = 'cancelado';
                $cancelados++;
            } elseif (!$realizado) {
                // Agendado sem ninguém marcado: futuro, ou passou sem uso no app.
                $estado = $jo['data_hora'] > $agora ? 'agendado' : 'sem_registro';
                $agendados += $estado === 'agendado' ? 1 : 0;
            }

            $cobrado = 0.0;
            $recebido = 0.0;
            $pagos = 0;
            if (isset($pagamentos[$id])) {
                foreach ($pagamentos[$id] as $pg) {
                    $cobrado += $pg['valor'];
                    if ($pg['pago']) {
                        $recebido += $pg['valor'];
                        $pagos++;
                    }
                }
            }

            $confirmaram = 0;
            $faltaram = [];
            if (isset($respostas[$id])) {
                foreach ($respostas[$id] as $idJogador => $resp) {
                    if ($resp !== 'confirmado') {
                        continue;
                    }
                    $confirmaram++;
                    if ($realizado && empty($foi[$id][$idJogador])) {
                        $faltaram[] = isset($jogadores[$idJogador]) ? $jogadores[$idJogador]['nome'] : '';
                    }
                }
            }

            $pj = isset($partidasJogo[$id]) ? $partidasJogo[$id] : ['partidas' => 0, 'gols' => 0];
            $goleiros = (int) $jo['goleiros_qtd'] * (float) $jo['goleiros_valor'];

            if ($realizado) {
                $realizados++;
                $somaPresentes += $presentes;
                $maxPresentes = max($maxPresentes, $presentes);
                $tot['partidas'] += $pj['partidas'];
                $tot['gols'] += $pj['gols'];
                if ($jo['situacao'] === 'finalizado') {
                    $tot['quadra'] += (float) $jo['valor_total'];
                    $tot['goleiros'] += $goleiros;
                }
                $tot['cobrado'] += $cobrado;
                $tot['recebido'] += $recebido;
            }

            sort($faltaram, SORT_LOCALE_STRING);
            $listaJogos[] = [
                'id' => $id,
                'data' => substr($jo['data_hora'], 0, 10),
                'data_fmt' => dataHoraBr($jo['data_hora']),
                'arena_nome' => $jo['arena_nome'],
                'situacao' => $jo['situacao'],
                'estado' => $estado,
                'motivo_cancelamento' => $jo['motivo_cancelamento'],
                'presentes' => $presentes,
                'confirmaram' => $confirmaram,
                'faltaram' => array_values(array_filter($faltaram)),
                'partidas' => $pj['partidas'],
                'gols' => $pj['gols'],
                'valor_total' => $jo['valor_total'] !== null ? (float) $jo['valor_total'] : null,
                'goleiros' => $goleiros,
                'valor_por_jogador' => $jo['valor_por_jogador'] !== null ? (float) $jo['valor_por_jogador'] : null,
                'cobrado' => round($cobrado, 2),
                'recebido' => round($recebido, 2),
                'pagos' => $pagos,
                'cobrados' => isset($pagamentos[$id]) ? count($pagamentos[$id]) : 0,
            ];
        }

        // ---- cada jogador
        $porJogador = [];
        $linha = function ($idJogador) use (&$porJogador, $jogadores, $stats) {
            if (!isset($porJogador[$idJogador])) {
                $j = isset($jogadores[$idJogador]) ? $jogadores[$idJogador] : null;
                $s = isset($stats[$idJogador]) ? $stats[$idJogador]
                    : ['partidas' => 0, 'vitorias' => 0, 'empates' => 0, 'derrotas' => 0, 'gols' => 0, 'gols_contra' => 0, 'assistencias' => 0];
                $porJogador[$idJogador] = array_merge([
                    'id_jogador' => $idJogador,
                    'nome' => $j ? $j['nome'] : '',
                    'whatsapp' => $j ? $j['whatsapp'] : null,
                    'ativo' => $j ? $j['ativo'] === 's' : false,
                    'no_grupo' => (bool) $j,
                    'problematico' => $j ? $j['problematico'] === 's' : false,
                    'problematico_motivo' => $j && $j['problematico'] === 's' ? $j['problematico_motivo'] : null,
                    'foi' => 0,
                    'faltou' => 0,
                    'recusou' => 0,
                    'ultimo_jogo' => null,
                    'cobrado' => 0.0,
                    'pago' => 0.0,
                    'em_aberto' => 0.0,
                    'jogos_em_aberto' => [],
                ], $s);
            }

            return $idJogador;
        };

        foreach ($jogadores as $idJogador => $j) {
            if ($j['ativo'] === 's' && $j['pendente'] !== 's') {
                $linha($idJogador);
            }
        }

        foreach ($listaJogos as $jo) {
            if ($jo['estado'] !== 'realizado') {
                continue;
            }
            $id = $jo['id'];
            if (isset($foi[$id])) {
                foreach (array_keys($foi[$id]) as $idJogador) {
                    $linha($idJogador);
                    $porJogador[$idJogador]['foi']++;
                    $porJogador[$idJogador]['ultimo_jogo'] = $jo['data'];
                }
            }
            if (isset($respostas[$id])) {
                foreach ($respostas[$id] as $idJogador => $resp) {
                    if (!empty($foi[$id][$idJogador])) {
                        continue;
                    }
                    $linha($idJogador);
                    $porJogador[$idJogador][$resp === 'confirmado' ? 'faltou' : 'recusou']++;
                }
            }
            if (isset($pagamentos[$id])) {
                foreach ($pagamentos[$id] as $idJogador => $pg) {
                    $linha($idJogador);
                    $porJogador[$idJogador]['cobrado'] += $pg['valor'];
                    if ($pg['pago']) {
                        $porJogador[$idJogador]['pago'] += $pg['valor'];
                    } else {
                        $porJogador[$idJogador]['em_aberto'] += $pg['valor'];
                        $porJogador[$idJogador]['jogos_em_aberto'][] = ['id' => $id, 'data_fmt' => date('d/m', strtotime($jo['data'])), 'valor' => $pg['valor']];
                    }
                }
            }
        }

        foreach ($porJogador as &$p) {
            $p['presenca'] = $realizados ? (int) round($p['foi'] / $realizados * 100) : 0;
            $p['aproveitamento'] = $p['partidas'] ? (int) round(($p['vitorias'] * 3 + $p['empates']) / ($p['partidas'] * 3) * 100) : 0;
            $p['ultimo_jogo_fmt'] = $p['ultimo_jogo'] ? date('d/m/Y', strtotime($p['ultimo_jogo'])) : null;
            foreach (['cobrado', 'pago', 'em_aberto'] as $c) {
                $p[$c] = round($p[$c], 2);
            }
        }
        unset($p);

        $lista = array_values(array_filter($porJogador, function ($p) {
            return $p['nome'] !== '';
        }));
        usort($lista, function ($x, $y) {
            return [$y['foi'], $x['faltou'], $x['nome']] <=> [$x['foi'], $y['faltou'], $y['nome']];
        });

        return [
            'grupo' => ['id' => $idGrupo, 'nome' => $grupo['nome']],
            'periodo' => [
                'de' => $de,
                'ate' => $ate,
                'de_fmt' => date('d/m/Y', strtotime($de)),
                'ate_fmt' => date('d/m/Y', strtotime($ate)),
                'dias' => $dias,
            ],
            'totais' => [
                'jogos' => $realizados,
                'cancelados' => $cancelados,
                'agendados' => $agendados,
                'media_presentes' => $realizados ? round($somaPresentes / $realizados, 1) : 0,
                'max_presentes' => $maxPresentes,
                'jogadores_diferentes' => count(array_filter($lista, function ($p) {
                    return $p['foi'] > 0;
                })),
                'partidas' => $tot['partidas'],
                'gols' => $tot['gols'],
                'quadra' => round($tot['quadra'], 2),
                'goleiros' => round($tot['goleiros'], 2),
                'cobrado' => round($tot['cobrado'], 2),
                'recebido' => round($tot['recebido'], 2),
                'em_aberto' => round($tot['cobrado'] - $tot['recebido'], 2),
            ],
            'jogos' => array_reverse($listaJogos),
            'jogadores' => $lista,
        ];
    }

    /** "AAAA-MM-DD" válida, ou null. */
    private function data($texto)
    {
        $texto = trim((string) $texto);
        $d = \DateTime::createFromFormat('!Y-m-d', $texto);

        return $d && $d->format('Y-m-d') === $texto ? $texto : null;
    }

    private function consulta($sql, array $params)
    {
        $stmt = $this->_conexao->prepare($sql);
        $stmt->execute($params);

        return $stmt->fetchAll();
    }
}
