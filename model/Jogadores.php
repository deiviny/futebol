<?php

namespace Model;

/**
 * Jogadores de um grupo. O cadastro da pessoa (nome, WhatsApp...) é único por
 * WhatsApp e pode estar em vários grupos; score, "quem convidou" e situação
 * são do vínculo com cada grupo.
 */
class Jogadores extends Conect
{
    private $_conexao;

    public function __construct($sess_usuario)
    {
        $this->sess_usuario = $sess_usuario;
        $this->_conexao = $this->conecta();
    }

    /** @return array[] */
    public function listing($idGrupo)
    {
        $this->grupoDoUsuario($idGrupo);

        $stmt = $this->_conexao->prepare(
            'SELECT j.id, j.nome, j.whatsapp, j.instagram, j.data_nascimento,
                    gj.score, gj.defesa, gj.ataque, gj.ativo, gj.pendente, gj.id_convidado_por, c.nome AS convidado_por,
                    gj.problematico, gj.problematico_motivo, gj.problematico_em
             FROM grupos_jogadores gj
             JOIN jogadores j ON j.id = gj.id_jogador
             LEFT JOIN jogadores c ON c.id = gj.id_convidado_por
             WHERE gj.id_grupo = ?
             ORDER BY gj.pendente DESC, gj.ativo DESC, j.nome ASC'
        );
        $stmt->execute([(int) $idGrupo]);

        $lista = $stmt->fetchAll();
        foreach ($lista as &$j) {
            $j['id'] = (int) $j['id'];
            $j['score'] = (float) $j['score'];
            $j['defesa'] = (float) $j['defesa'];
            $j['ataque'] = (float) $j['ataque'];
            $j['id_convidado_por'] = $j['id_convidado_por'] ? (int) $j['id_convidado_por'] : null;
            $j['problematico_em_fmt'] = $j['problematico_em'] ? date('d/m/Y', strtotime($j['problematico_em'])) : null;
        }

        return $lista;
    }

    /** @return int id do jogador */
    public function salvar(array $dados)
    {
        $idGrupo = isset($dados['id_grupo']) ? (int) $dados['id_grupo'] : 0;
        $this->grupoDoUsuario($idGrupo);

        $idJogador = isset($dados['id']) ? (int) $dados['id'] : 0;
        $nome = trim(isset($dados['nome']) ? $dados['nome'] : '');
        $whatsapp = self::normalizaWhatsapp(isset($dados['whatsapp']) ? $dados['whatsapp'] : '');
        $instagram = ltrim(trim(isset($dados['instagram']) ? $dados['instagram'] : ''), '@');
        $nascimento = trim(isset($dados['data_nascimento']) ? $dados['data_nascimento'] : '');
        // Nível de defesa e de ataque (0 a 10). Sem eles (chamadas antigas), os dois valem o score.
        $score = isset($dados['score']) ? $dados['score'] : '5';
        $defesa = $this->decimal(isset($dados['defesa']) && $dados['defesa'] !== '' ? $dados['defesa'] : $score);
        $ataque = $this->decimal(isset($dados['ataque']) && $dados['ataque'] !== '' ? $dados['ataque'] : $score);
        $ativo = (isset($dados['ativo']) && $dados['ativo'] === 'n') ? 'n' : 's';
        $idConvidou = isset($dados['id_convidado_por']) ? (int) $dados['id_convidado_por'] : 0;
        // Problemático (evitar chamar). Sem o campo (chamadas antigas), não mexe no que já está marcado.
        $mexeProblematico = isset($dados['problematico']);
        $problematico = $mexeProblematico && $dados['problematico'] === 's' ? 's' : 'n';
        $motivo = trim(isset($dados['problematico_motivo']) ? (string) $dados['problematico_motivo'] : '');

        $this->exige($nome !== '' && mb_strlen($nome) <= 120, 'Informe o nome do jogador.');
        $this->exige($whatsapp !== null, 'WhatsApp inválido. Use DDD + número (ex.: 62 99999-8888).');
        $this->exige(mb_strlen($instagram) <= 60 && preg_match('/^[A-Za-z0-9._]*$/', $instagram), 'Instagram inválido.');
        $this->exige($defesa !== null && $defesa >= 0 && $defesa <= 10, 'O nível de defesa vai de 0 a 10.');
        $this->exige($ataque !== null && $ataque >= 0 && $ataque <= 10, 'O nível de ataque vai de 0 a 10.');
        $this->exige(mb_strlen($motivo) <= 200, 'O motivo pode ter até 200 letras.');
        $defesa = round($defesa * 2) / 2; // passos de 0,5
        $ataque = round($ataque * 2) / 2;
        $score = round(($defesa + $ataque) / 2, 1); // média, usada no histórico dos times

        if ($nascimento !== '') {
            $d = \DateTime::createFromFormat('Y-m-d', $nascimento);
            $this->exige($d && $d->format('Y-m-d') === $nascimento && $nascimento <= date('Y-m-d'), 'Data de nascimento inválida.');
        }

        if ($idConvidou > 0) {
            $this->exige($idConvidou !== $idJogador, 'O jogador não pode convidar a si mesmo.');
            $this->jogadorDoGrupo($idGrupo, $idConvidou);
        }

        $this->_conexao->beginTransaction();
        try {
            if ($idJogador > 0) {
                // Edição: o jogador precisa estar neste grupo.
                $this->jogadorDoGrupo($idGrupo, $idJogador);
                $this->exige($this->semConflitoWhatsapp($idJogador, $whatsapp), 'Já existe outro jogador com esse WhatsApp.');
                $this->atualizaPessoa($idJogador, $nome, $whatsapp, $instagram, $nascimento);
            } else {
                $idJogador = $this->pessoaPorWhatsapp($whatsapp);

                if ($idJogador) {
                    // Pessoa já cadastrada (talvez em outro grupo): só vincula, sem sobrescrever dados dela.
                    $stmt = $this->_conexao->prepare('SELECT 1 FROM grupos_jogadores WHERE id_grupo = ? AND id_jogador = ?');
                    $stmt->execute([$idGrupo, $idJogador]);
                    $this->exige(!$stmt->fetch(), 'Esse jogador já está neste grupo.');
                } else {
                    $stmt = $this->_conexao->prepare(
                        'INSERT INTO jogadores (nome, whatsapp, instagram, data_nascimento) VALUES (?, ?, ?, ?)'
                    );
                    $stmt->execute([$nome, $whatsapp, $instagram !== '' ? $instagram : null, $nascimento !== '' ? $nascimento : null]);
                    $idJogador = (int) $this->_conexao->lastInsertId();
                }
            }

            // Admin salvou o jogador: se ele estava pendente (veio pelo link), fica aprovado.
            $stmt = $this->_conexao->prepare(
                "INSERT INTO grupos_jogadores (id_grupo, id_jogador, score, defesa, ataque, id_convidado_por, ativo)
                 VALUES (?, ?, ?, ?, ?, ?, ?)
                 ON DUPLICATE KEY UPDATE score = VALUES(score), defesa = VALUES(defesa), ataque = VALUES(ataque),
                                         id_convidado_por = VALUES(id_convidado_por), ativo = VALUES(ativo),
                                         pendente = 'n'"
            );
            $stmt->execute([$idGrupo, $idJogador, $score, $defesa, $ataque, $idConvidou > 0 ? $idConvidou : null, $ativo]);

            if ($mexeProblematico) {
                // A data só muda quando a marcação muda; o motivo some quando desmarca.
                $stmt = $this->_conexao->prepare(
                    "UPDATE grupos_jogadores
                     SET problematico_em = CASE WHEN ? = 's' THEN COALESCE(IF(problematico = 's', problematico_em, NULL), NOW()) ELSE NULL END,
                         problematico = ?, problematico_motivo = ?
                     WHERE id_grupo = ? AND id_jogador = ?"
                );
                $stmt->execute([$problematico, $problematico, $problematico === 's' && $motivo !== '' ? $motivo : null, $idGrupo, $idJogador]);
            }

            $this->_conexao->commit();
        } catch (\Exception $e) {
            $this->_conexao->rollBack();
            throw $e;
        }

        return $idJogador;
    }

    /**
     * Tira o jogador do grupo. Com histórico (presença em jogos), apenas inativa
     * para não perder estatísticas e cobranças.
     *
     * @return string 'removido' | 'inativado'
     */
    public function remover($idGrupo, $idJogador)
    {
        $this->grupoDoUsuario($idGrupo);
        $this->jogadorDoGrupo($idGrupo, $idJogador);

        $stmt = $this->_conexao->prepare(
            'SELECT 1 FROM jogos_presencas p JOIN jogos jo ON jo.id = p.id_jogo
             WHERE jo.id_grupo = ? AND p.id_jogador = ? LIMIT 1'
        );
        $stmt->execute([(int) $idGrupo, (int) $idJogador]);

        if ($stmt->fetch()) {
            $stmt = $this->_conexao->prepare(
                "UPDATE grupos_jogadores SET ativo = 'n' WHERE id_grupo = ? AND id_jogador = ?"
            );
            $stmt->execute([(int) $idGrupo, (int) $idJogador]);

            return 'inativado';
        }

        $stmt = $this->_conexao->prepare('DELETE FROM grupos_jogadores WHERE id_grupo = ? AND id_jogador = ?');
        $stmt->execute([(int) $idGrupo, (int) $idJogador]);

        return 'removido';
    }

    /** Só dígitos com DDI. null se inválido. "62 99999-8888" => "5562999998888". */
    public static function normalizaWhatsapp($texto)
    {
        $n = soNumero($texto);
        if ($n === '') {
            return null;
        }
        if (strlen($n) <= 11) {
            $n = '55' . $n;
        }

        return (strlen($n) >= 12 && strlen($n) <= 15) ? $n : null;
    }

    /** id da pessoa com esse WhatsApp (qualquer grupo) ou 0. */
    public function pessoaPorWhatsapp($whatsapp)
    {
        $stmt = $this->_conexao->prepare('SELECT id FROM jogadores WHERE whatsapp = ?');
        $stmt->execute([$whatsapp]);
        $linha = $stmt->fetch();

        return $linha ? (int) $linha['id'] : 0;
    }

    private function semConflitoWhatsapp($idJogador, $whatsapp)
    {
        $existente = $this->pessoaPorWhatsapp($whatsapp);

        return $existente === 0 || $existente === (int) $idJogador;
    }

    /**
     * Dados pessoais são compartilhados entre grupos. Só altera se a pessoa não
     * estiver em grupos que o usuário não administra — senão cada admin só mexe no
     * que é do vínculo dele (score, convite, situação).
     */
    private function atualizaPessoa($idJogador, $nome, $whatsapp, $instagram, $nascimento)
    {
        $stmt = $this->_conexao->prepare(
            'SELECT 1 FROM grupos_jogadores gj JOIN grupos g ON g.id = gj.id_grupo
             WHERE gj.id_jogador = ? AND NOT ' . $this->sqlAdminDoGrupo('g') . ' LIMIT 1'
        );
        $stmt->execute([(int) $idJogador, $this->idUsuario(), $this->idUsuario()]);

        if ($stmt->fetch()) {
            return;
        }

        $stmt = $this->_conexao->prepare(
            'UPDATE jogadores SET nome = ?, whatsapp = ?, instagram = ?, data_nascimento = ? WHERE id = ?'
        );
        $stmt->execute([
            $nome, $whatsapp, $instagram !== '' ? $instagram : null, $nascimento !== '' ? $nascimento : null, (int) $idJogador,
        ]);
    }
}
