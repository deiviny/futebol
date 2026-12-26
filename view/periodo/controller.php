<?php

if (!defined('ROUTER')) {
    http_response_code(403);
    exit;
}

use Model\Relatorios;

try {
    $output = [];
    require_once $_SESSION['dir'] . '/model/Init.php';

    $acao = isset($_REQUEST['acao']) ? $_REQUEST['acao'] : '';
    $sess = $_SESSION['sess_usuario'];
    $idGrupo = isset($_POST['id_grupo']) ? (int) $_POST['id_grupo'] : 0;

    switch ($acao) {
        case 'carregar':
            $output['relatorio'] = (new Relatorios($sess))->periodo(
                $idGrupo,
                isset($_POST['de']) ? $_POST['de'] : '',
                isset($_POST['ate']) ? $_POST['ate'] : ''
            );
            break;

        default:
            $output['erro'] = "Ação não reconhecida: {$acao}";
            error_log("Controller Periodo: ação inválida '{$acao}'");
    }

    jsonSaida($output);
} catch (\Throwable $e) {
    jsonErro($e, 'Periodo');
}
