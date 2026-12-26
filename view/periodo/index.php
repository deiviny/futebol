<?php
if (!defined('APP')) {
    exit;
}
$idGrupo = isset($_GET['id']) ? (int) $_GET['id'] : 0;
$tituloPagina = 'Relatório por período';
$voltarUrl = '?tela=grupo&id=' . $idGrupo;
$voltarTexto = 'Grupo';
$acoesNav = '<button type="button" class="nav-btn" id="btnImprimir">Imprimir</button>';
?>
<script>var GRUPO_ID = <?= (int) $idGrupo ?>;</script>

<h1 class="large-title">Relatório por período</h1>
<p class="subtitle" id="perSub">&nbsp;</p>

<div class="per-filtro">
    <div class="segmented mb-2" id="segAtalho" role="tablist" aria-label="Período">
        <button type="button" class="ativo" data-valor="mes">Este mês</button>
        <button type="button" data-valor="mes_passado">Mês passado</button>
        <button type="button" data-valor="3m">3 meses</button>
        <button type="button" data-valor="ano">Este ano</button>
    </div>
    <div class="inset-list">
        <div class="field-row"><label for="perDe">De</label><input id="perDe" type="date" required></div>
        <div class="field-row"><label for="perAte">Até</label><input id="perAte" type="date" required></div>
    </div>
    <div class="field-note">Escolha um atalho ou as datas. O relatório muda na hora.</div>
</div>

<div id="perConteudo"><div class="carregando"><span class="spin"></span>Carregando…</div></div>
