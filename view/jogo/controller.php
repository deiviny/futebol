<?php

if (!defined('ROUTER')) {
    http_response_code(403);
    exit;
}

use Model\Arenas;
use Model\Jogos;
use Model\Pagamentos;
use Model\Partidas;
use Model\Presencas;
use Model\Times;

try {
    $output = [];
    require_once $_SESSION['dir'] . '/model/Init.php';

    $acao = isset($_REQUEST['acao']) ? $_REQUEST['acao'] : '';
    $sess = $_SESSION['sess_usuario'];
    $id = isset($_POST['id']) ? (int) $_POST['id'] : 0;
    $idJogador = isset($_POST['id_jogador']) ? (int) $_POST['id_jogador'] : 0;
    $idPartida = isset($_POST['id_partida']) ? (int) $_POST['id_partida'] : 0;

    $jogos = new Jogos($sess);

    switch ($acao) {
        case 'carregar':
            $output['arenas'] = (new Arenas($sess))->listing();
            break;

        case 'atualizar':
            // A tela se atualiza sozinha durante o jogo (gols marcados pelos jogadores no link ao vivo).
            break;

        case 'editar':
            $jogos->atualizar($_POST);
            $output['mensagem'] = 'Jogo atualizado';
            break;

        case 'cancelar':
            $jogos->cancelar($id, isset($_POST['motivo']) ? $_POST['motivo'] : '');
            $output['mensagem'] = 'Marcado como sem jogo';
            break;

        case 'reativar':
            $jogos->reativar($id);
            $output['mensagem'] = 'Jogo reativado';
            break;

        case 'excluir':
            $jogos->excluir($id);
            $output['excluido'] = true;
            break;

        case 'responder':
            (new Presencas($sess))->responder($id, $idJogador, isset($_POST['resposta']) ? $_POST['resposta'] : '');
            break;

        case 'remover_presenca':
            (new Presencas($sess))->remover($id, $idJogador);
            break;

        case 'chegada':
            (new Presencas($sess))->chegada($id, $idJogador, !empty($_POST['chegou']) && $_POST['chegou'] !== '0');
            break;

        case 'todos_chegaram':
            (new Presencas($sess))->todosChegaram($id);
            break;

        case 'sortear':
            $priorizar = !isset($_POST['priorizar']) || $_POST['priorizar'] !== '0';
            (new Times($sess))->sortear($id, null, $priorizar);
            $output['mensagem'] = $priorizar ? 'Times sorteados' : 'Times sorteados entre todos que chegaram';
            break;

        case 'time_adicionar':
            $posicao = (new Times($sess))->adicionar($id, $idJogador);
            $output['mensagem'] = 'Entrou na lista de espera (' . $posicao . 'º)';
            break;

        case 'fila_mover':
            (new Times($sess))->moverNaFila($id, $idJogador, isset($_POST['direcao']) ? $_POST['direcao'] : '');
            break;

        case 'fila_posicao':
            $onde = (new Times($sess))->moverParaFila($id, $idJogador, isset($_POST['posicao']) ? (int) $_POST['posicao'] : 0);
            $output['mensagem'] = $onde === 'time' ? 'Saiu do time e voltou para a lista (' . (int) $_POST['posicao'] . 'º)' : '';
            break;

        case 'trocar':
            (new Times($sess))->trocar($id, $idJogador, isset($_POST['id_outro']) ? (int) $_POST['id_outro'] : 0);
            $output['mensagem'] = 'Jogadores trocados';
            break;

        case 'mover_para_time':
            (new Times($sess))->moverParaTime($id, $idJogador, isset($_POST['id_time']) ? (int) $_POST['id_time'] : 0);
            $output['mensagem'] = 'Jogador mudou de time';
            break;

        case 'tirar_do_time':
            $entrou = (new Times($sess))->tirarDoTime($id, $idJogador);
            $output['mensagem'] = $entrou ? $entrou . ' entrou no lugar. Quem saiu é o 1º da lista' : 'Saiu do time e é o 1º da lista';
            break;

        case 'contundido':
            $marcar = !empty($_POST['marcar']) && $_POST['marcar'] !== '0';
            $entrou = (new Times($sess))->contundido($id, $idJogador, $marcar);
            $output['mensagem'] = $marcar
                ? ($entrou ? 'Marcado como contundido. ' . $entrou . ' entrou no lugar' : 'Marcado como contundido')
                : 'Voltou a jogar';
            break;

        case 'por_time':
            (new Times($sess))->alterarPorTime($id, isset($_POST['jogadores_por_time']) ? (int) $_POST['jogadores_por_time'] : 0);
            $output['mensagem'] = 'Agora são ' . (int) $_POST['jogadores_por_time'] . ' por time';
            break;

        case 'esvaziar_times':
            (new Times($sess))->esvaziarTimes($id);
            $output['mensagem'] = 'Times vazios. Escolha quem vai para cada time';
            break;

        case 'montar_time_entra':
            (new Times($sess))->montarTimeQueEntra($id);
            break;

        case 'desfazer_time_entra':
            (new Times($sess))->desfazerTimeQueEntra($id);
            $output['mensagem'] = 'O próximo time volta a sair da lista';
            break;

        case 'completar_time':
            $qtd = (new Times($sess))->completarTime($id, isset($_POST['id_time']) ? (int) $_POST['id_time'] : 0);
            $output['mensagem'] = $qtd === 1 ? '1 jogador entrou no time' : $qtd . ' jogadores entraram no time';
            break;

        case 'partida_iniciar':
            (new Partidas($sess))->iniciar($id);
            $output['mensagem'] = 'Partida iniciada';
            break;

        case 'partida_gol':
            (new Partidas($sess))->gol(
                $id,
                $idPartida,
                $idJogador,
                isset($_POST['lado']) ? $_POST['lado'] : '',
                !empty($_POST['contra']) && $_POST['contra'] !== '0',
                isset($_POST['id_assistencia']) ? (int) $_POST['id_assistencia'] : 0
            );
            $output['mensagem'] = 'Gol!';
            break;

        case 'partida_gol_desfazer':
            (new Partidas($sess))->desfazerGol($id, isset($_POST['id_gol']) ? (int) $_POST['id_gol'] : 0);
            $output['mensagem'] = 'Gol desfeito';
            break;

        case 'partida_encerrar':
            $res = (new Partidas($sess))->encerrar(
                $id,
                $idPartida,
                isset($_POST['id_time_saiu']) ? (int) $_POST['id_time_saiu'] : 0,
                isset($_POST['lado_par']) ? (string) $_POST['lado_par'] : '',
                !empty($_POST['saem_os_dois']) && $_POST['saem_os_dois'] !== '0',
                isset($_POST['id_time_primeiro']) ? (int) $_POST['id_time_primeiro'] : 0
            );
            $output['resultado'] = $res;
            $d = $res['desempate'];
            if ($res['saem_os_dois']) {
                $output['mensagem'] = ($d && $d['tipo'] === 'par_impar'
                    ? 'Par ou ímpar: ' . $d['num_a'] . ' + ' . $d['num_b'] . ' = ' . $d['soma'] . ' (' . ($d['resultado'] === 'par' ? 'par' : 'ímpar') . '). '
                    : '') . 'Saíram os dois; o ' . $res['fica'] . ' volta primeiro';
            } elseif ($d && $d['tipo'] === 'par_impar') {
                $output['mensagem'] = 'Par ou ímpar: ' . $d['num_a'] . ' + ' . $d['num_b'] . ' = ' . $d['soma']
                    . ' (' . ($d['resultado'] === 'par' ? 'par' : 'ímpar') . '). Colete ' . $res['colete_fica'] . ' fica na quadra';
            } else {
                $output['mensagem'] = 'Partida encerrada';
            }
            break;

        case 'partida_reabrir':
            (new Partidas($sess))->reabrir($id, $idPartida);
            $output['mensagem'] = 'Partida reaberta';
            break;

        case 'partida_descartar':
            (new Partidas($sess))->descartar($id, $idPartida);
            $output['mensagem'] = 'Partida descartada';
            break;

        case 'goleiros':
            $jogos->salvarGoleiros($id, $_POST);
            $output['mensagem'] = 'Goleiros salvos';
            break;

        case 'finalizar':
            (new Pagamentos($sess))->finalizar(
                $id,
                isset($_POST['valor_total']) ? $_POST['valor_total'] : '',
                isset($_POST['goleiros_qtd']) ? $_POST : null
            );
            $output['mensagem'] = 'Jogo finalizado. Código Pix gerado';
            break;

        case 'pagar':
            (new Pagamentos($sess))->marcarPago($id, $idJogador, !empty($_POST['pago']) && $_POST['pago'] !== '0');
            break;

        default:
            $output['erro'] = "Ação não reconhecida: {$acao}";
            error_log("Controller Jogo: ação inválida '{$acao}'");
            jsonSaida($output);
            return;
    }

    // Toda ação devolve o jogo atualizado, e a tela se redesenha sem novo pedido.
    if (empty($output['excluido'])) {
        $output['jogo'] = $jogos->detalhe($id);
    }

    jsonSaida($output);
} catch (\Throwable $e) {
    jsonErro($e, 'Jogo');
}
