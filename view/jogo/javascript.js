/* Tela do jogo: confirmações, chegada, sorteio, partidas (coletes, lista de espera, gols, par ou ímpar), fechamento e Pix */
$(function () {
    var J = null;        // jogo carregado
    var ARENAS = [];
    var timerId = null;  // cronômetro da partida
    var T0 = 0;          // instante (ms) em que a partida começou, no relógio do navegador
    var golLado = 'a';   // lado que vai ganhar o gol aberto na folha
    var moverJogador = 0;
    var SANFONAS = {};   // seções abertas/fechadas: {chave: true|false}
    try { SANFONAS = JSON.parse(localStorage.getItem('jogo_sanfonas') || '{}') || {}; } catch (e) { SANFONAS = {}; }
    var modoDesempate = 'par_impar'; // como decidir o empate na folha de encerrar
    var saemOsDois = false;          // empate: saem os dois times (com dois times completos esperando)
    var arrasto = null;  // jogador sendo arrastado (ver "arrastar e soltar")

    // ---------- chamadas ----------
    function chama(acao, dados, aoConcluir) {
        var corpo = $.extend({ id: JOGO_ID }, dados || {});
        return api('jogo', acao, corpo).done(function (res) {
            if (res.jogo) { J = res.jogo; render(); }
            if (aoConcluir) { aoConcluir(res); }
        });
    }
    // Durante o jogo os jogadores marcam gols pelo link ao vivo: a tela busca o jogo de novo
    // a cada 10 s (só com a aba visível e nenhuma folha aberta) e redesenha se algo mudou.
    var atualizando = false;
    function semTempo(jogo) {
        return JSON.stringify(jogo, function (k, v) { return k === 'segundos' ? undefined : v; });
    }
    function atualizaSozinho() {
        if (atualizando || arrasto || document.hidden || !J || !J.aberto || !J.sorteado || $('.modal.show').length) { return; }
        atualizando = true;
        api('jogo', 'atualizar', { id: JOGO_ID }, { silencioso: true }).done(function (res) {
            if (res.jogo && !arrasto && !$('.modal.show').length && semTempo(res.jogo) !== semTempo(J)) { J = res.jogo; render(); }
        }).always(function () { atualizando = false; });
    }
    function aviso(r) { if (r && r.mensagem) { alertTop('success', r.mensagem); } }

    api('jogo', 'carregar', { id: JOGO_ID }).done(function (res) {
        ARENAS = res.arenas;
        J = res.jogo;
        render();
        setInterval(atualizaSozinho, 10000);
        document.addEventListener('visibilitychange', function () { if (!document.hidden) { atualizaSozinho(); } });
    }).fail(function () {
        $('#jogoConteudo').html('<div class="empty"><h3>Jogo não encontrado</h3><p>Ele pode ter sido excluído.</p><a class="btn-ios" href="?tela=grupos">Voltar aos grupos</a></div>');
    });

    // ---------- utilidades de desenho ----------
    function nomeTime(n) { return n === 1 ? '1 jogador' : n + ' jogadores'; }
    function virgula(n) { return String(n).replace('.', ','); }
    function fmtTempo(s) { var m = Math.floor(s / 60), r = s % 60; return ('0' + m).slice(-2) + ':' + ('0' + r).slice(-2); }
    function duracao(s) { return Math.max(1, Math.round(s / 60)) + ' min'; }
    function dot(cor) { return '<span class="team-dot" style="--team:' + esc(cor) + '"></span>'; }

    function jogadoresEmTimes() {
        var n = J.fila.length;
        J.times.forEach(function (t) { n += t.jogadores.length; });
        return n;
    }

    function textoConvite() {
        return '⚽ ' + J.grupo_nome + ' — ' + J.data_fmt +
            (J.arena ? '\n📍 ' + J.arena.nome : '') +
            '\n\nConfirme sua presença (leva 5 segundos):\n' + J.link_publico;
    }

    function iniciaTimer() {
        if (timerId) { clearInterval(timerId); timerId = null; }
        if (!J || !J.partida_atual) { return; }
        T0 = Date.now() - J.partida_atual.segundos * 1000;
        var tick = function () { $('#timerPartida').text(fmtTempo(Math.max(0, Math.floor((Date.now() - T0) / 1000)))); };
        tick();
        timerId = setInterval(tick, 1000);
    }

    // ---------- desenho ----------
    function render() {
        document.title = J.grupo_nome + ' · ' + J.data_fmt + ' · Futebol';
        $('.nav-back').attr('href', '?tela=grupo&id=' + J.id_grupo).find('span').text(J.grupo_nome);
        $('#btnEditarJogo').toggleClass('hidden', !J.aberto || J.situacao !== 'agendado');

        var h = '<h1 class="large-title">' + esc(J.data_fmt) + '</h1>' +
            '<p class="subtitle">' + chipSituacao(J.situacao) + ' &nbsp;' + esc(J.grupo_nome) + '</p>';

        if (J.arena) {
            h += '<div class="inset-list"><div class="row-item">' +
                '<div class="row-icon laranja">' + ICONES.pin + '</div>' +
                '<div class="row-main"><div class="row-title">' + esc(J.arena.nome) + '</div><div class="row-sub wrap">' + esc(J.arena.endereco) + '</div></div>' +
                '<div class="row-end">' + (J.arena.url_mapa ? '<a class="btn-ios sec peq" href="' + esc(J.arena.url_mapa) + '" target="_blank" rel="noopener">Mapa</a>' : '') + '</div></div></div>';
        }

        if (J.situacao === 'cancelado') {
            h += blocoCancelado();
        } else if (J.situacao === 'finalizado') {
            h += blocoFinalizado();
        } else {
            h += blocoAberto();
        }

        $('#jogoConteudo').html(h);
        iniciaTimer();
    }

    function blocoCancelado() {
        return '<div class="banner erro"><div><b>Sem jogo neste dia.</b>' + (J.motivo_cancelamento ? '<br>' + esc(J.motivo_cancelamento) : '') +
            '<br>Quem abrir o link de confirmação verá este aviso.</div></div>' +
            '<button class="btn-ios bloco mt-3" data-act="reativar">Reativar jogo</button>' +
            '<button class="btn-ios perigo bloco mt-2" data-act="excluir-cancelado">Excluir este dia</button>';
    }

    // ----- jogo aberto: confirmar, chegar, sortear, jogar -----
    function hojeLocal() {
        var d = new Date();
        return d.getFullYear() + '-' + ('0' + (d.getMonth() + 1)).slice(-2) + '-' + ('0' + d.getDate()).slice(-2);
    }

    // Depois do sorteio o que importa é a partida e os times; antes dele, no dia do jogo
    // vem a chegada e nos dias anteriores o link de confirmação.
    function blocoAberto() {
        if (J.sorteado) {
            // Durante o jogo a partida fica sempre à vista; o resto abre e fecha com um toque.
            var antes = !J.tem_partidas && !J.partida_atual;
            var esperando = J.fila.length;
            return partPartida() +
                sanfona('times', antes ? 'Times e lista de espera' : 'Lista de espera',
                    esperando ? esperando + (esperando === 1 ? ' esperando' : ' esperando') : 'ninguém esperando', partTimes(), true) +
                (J.aberto && !J.partida_atual ? sanfona('ajustes', 'Ajustar times', J.jogadores_por_time + ' por time', partAjustes(), false) : '') +
                (J.historico.length ? sanfona('historico', 'Histórico da noite', J.historico.length + (J.historico.length === 1 ? ' partida' : ' partidas'), partHistorico(), false) : '') +
                sanfona('chegada', 'Chegada e confirmados', J.chegaram + ' chegaram', partListas(), false) +
                sanfona('aovivo', 'Link do jogo ao vivo', 'para os jogadores', partLinkAoVivo(), !J.tem_partidas) +
                sanfona('link', 'Link de confirmação', '', partLink(), false) +
                partFechar();
        }
        var noDia = J.data <= hojeLocal();
        return noDia
            ? partSorteio() + partListas() + '<div class="sec-head-lg">Jogo ao vivo</div>' + partLinkAoVivo() + partLink()
            : partLink() + partListas() + partSorteio();
    }

    function partSorteio() {
        var h = '<div class="sec-head-lg">Sorteio</div>' +
            '<div class="card-ios"><h3>Sorteio dos times</h3><p>Marque “Chegou” para cada jogador na ordem em que chegam. ' +
            'Os times saem equilibrados na defesa e no ataque (o sorteio vale só para a primeira formação). ' +
            'Se chegarem mais de ' + (J.jogadores_por_time * 2) + ', o app pergunta se os ' + (J.jogadores_por_time * 2) + ' primeiros a chegar têm prioridade para jogar primeiro ou se o sorteio é entre todos. ' +
            'Com gente para 3 ou 4 times completos (até ' + (J.jogadores_por_time * 4) + '), os times de fora também saem sorteados e esperam inteiros na lista. ' +
            'Cada time veste um dos coletes do grupo (' + esc(J.coletes[0].nome) + ' e ' + esc(J.coletes[1].nome) + '). ' +
            'Quem chegou depois entra na lista de espera, na ordem de chegada, e a lista manda nas próximas partidas.</p></div>' +
            '<button class="btn-ios bloco mt-2" data-act="sortear"' + (J.chegaram < 2 ? ' disabled' : '') + '>Sortear times (' + J.chegaram + ' chegaram)</button>';
        if (J.chegaram >= 2) {
            h += '<button class="btn-ios cinza bloco mt-2" data-act="fechar">Fechar jogo sem sorteio</button>';
        }
        return h;
    }

    // ----- partida: ao vivo ou próxima -----
    function partPartida() {
        if (J.partida_atual) { return blocoAoVivo(J.partida_atual); }
        if (J.proxima) { return blocoProxima(J.proxima); }
        return '';
    }

    function ladoPlacar(P, l, comBotao) {
        var L = P[l];
        return '<div class="placar-lado" style="--team:' + esc(L.cor) + '">' +
            '<div class="placar-colete"><span class="team-dot"></span><span>' + esc(L.colete_nome) + '</span></div>' +
            '<div class="placar-time">' + esc(L.nome) + '</div>' +
            '<div class="placar-gols">' + L.gols + '</div>' +
            (comBotao ? '<button type="button" class="btn-ios peq sec" data-act="gol" data-lado="' + l + '">+ Gol</button>' : '') + '</div>';
    }

    function ladoPreview(L) {
        return '<div class="placar-lado" style="--team:' + esc(L.cor) + '">' +
            '<div class="placar-colete"><span class="team-dot"></span><span>' + esc(L.colete_nome) + '</span></div>' +
            '<div class="placar-time">' + esc(L.nome) + '</div></div>';
    }

    // Com a partida rolando (mexe), tocar no nome abre as opções do jogador (ex.: contundido).
    function elencoCol(L, mexe) {
        var h = '<div class="elenco-col" style="--team:' + esc(L.cor) + '">';
        L.jogadores.forEach(function (p) {
            var nome = esc(p.nome) + (p.emprestado ? '<span class="emp" title="Veio do ' + esc(p.origem || '') + '">emprestado</span>' : '');
            h += mexe
                ? '<div><button type="button" class="btn-plain elenco-btn" data-act="mover" data-id="' + p.id_jogador + '" data-nome="' + esc(p.nome) + '" aria-label="Opções de ' + esc(p.nome) + '">' + nome + '</button></div>'
                : '<div>' + nome + '</div>';
        });
        (L.contundidos || []).forEach(function (p) {
            h += '<div style="color:var(--label-2);text-decoration:line-through">' + esc(p.nome) + '</div>';
        });
        return h + '</div>';
    }

    function blocoAoVivo(P) {
        var h = '<div class="sec-head-lg"><span>Partida ' + P.numero + '</span><span class="chip laranja">Ao vivo</span></div>' +
            '<div class="placar-card"><div class="placar">' + ladoPlacar(P, 'a', true) +
            '<div class="placar-meio"><div class="placar-tempo" id="timerPartida">00:00</div><div class="placar-x">×</div></div>' +
            ladoPlacar(P, 'b', true) + '</div>' +
            '<div class="elencos">' + elencoCol(P.a, J.aberto) + elencoCol(P.b, J.aberto) + '</div></div>' +
            (J.aberto ? '<div class="sec-foot">Alguém se machucou? Toque no nome dele para tirar da partida; o 1º da lista entra no lugar.</div>' : '');

        h += '<div class="sec-title">Gols</div><div class="inset-list">';
        if (P.gols.length) {
            P.gols.forEach(function (g) {
                var cor = P[g.lado].cor;
                var titulo = g.nome ? esc(g.nome) : '<span style="color:var(--label-2)">Autor não informado</span>';
                var sub = g.contra ? 'Gol contra · vale para o colete ' + esc(P[g.lado].colete_nome) : 'Colete ' + esc(P[g.lado].colete_nome);
                if (g.assistencia_nome) { sub += ' · assistência de ' + esc(g.assistencia_nome); }
                if (g.registrou_nome) { sub += ' · marcado por ' + esc(g.registrou_nome) + ' pelo link'; }
                h += '<div class="row-item"><div class="min-gol">' + g.minuto + '\'</div>' + dot(cor) +
                    '<div class="row-main"><div class="row-title">' + titulo + '</div><div class="row-sub wrap">' + sub + '</div></div>' +
                    '<div class="row-end"><button type="button" class="btn-plain perigo" data-act="gol-desfazer" data-gol="' + g.id + '" aria-label="Desfazer este gol">' + ICONES.x + '</button></div></div>';
            });
        } else {
            h += '<div class="row-empty">Nenhum gol ainda. Toque em “+ Gol” no colete que marcou.</div>';
        }
        h += '</div>';

        h += '<button type="button" class="btn-ios verde bloco mt-3" data-act="encerrar">Encerrar partida</button>' +
            '<button type="button" class="btn-ios perigo bloco mt-2" data-act="descartar">Descartar partida</button>' +
            '<div class="sec-foot">Descartar apaga a partida (iniciada por engano) e devolve os times como estavam.</div>';
        return h;
    }

    // Alça para arrastar (segurar na alça arrasta na hora; segurar no nome arrasta depois de meio segundo).
    var ALCA = '<span class="arrasta-alca" aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><rect x="4" y="6" width="16" height="2" rx="1"/><rect x="4" y="11" width="16" height="2" rx="1"/><rect x="4" y="16" width="16" height="2" rx="1"/></svg></span>';
    function posNaFila(idJogador) {
        for (var i = 0; i < J.fila.length; i++) { if (J.fila[i].id_jogador === idJogador) { return i + 1; } }
        return 0;
    }
    // Atributos da linha arrastável: 'fila' (muda de lugar na lista) ou 'time' (volta para a lista).
    function attrArrasta(p, origem) {
        var pos = origem === 'fila' ? posNaFila(p.id_jogador) : 0;
        if (origem === 'fila' && !pos) { return ''; }
        return ' data-arr="' + origem + '" data-id="' + p.id_jogador + '" data-nome="' + esc(p.nome) + '"' + (pos ? ' data-pos="' + pos + '"' : '');
    }

    function btnMover(p, mexe) {
        return mexe ? '<button type="button" class="btn-plain" data-act="mover" data-id="' + p.id_jogador + '" data-nome="' + esc(p.nome) + '" aria-label="Opções de ' + esc(p.nome) + '">' + ICONES.mais3 + '</button>' : '';
    }

    // Time em quadra com menos jogadores que o jogo pede (ex.: passou de 5 para 6 por time).
    function avisoIncompleto(t) {
        if (!J.aberto || J.partida_atual || !t.id) { return ''; }
        var falta = J.jogadores_por_time - t.jogadores.length;
        if (falta <= 0) { return ''; }
        return '<div class="banner aviso mt-2">' + ICONES.alerta + '<div>O ' + esc(t.nome) + ' está com ' + t.jogadores.length + ' de ' + J.jogadores_por_time + '. ' +
            (J.fila.length
                ? 'Complete com os primeiros da lista ou toque em ⋯ em quem deve entrar e escolha “Colocar no ' + esc(t.nome) + '”.' +
                  '<div class="mt-2"><button type="button" class="btn-ios peq sec" data-act="completar" data-time="' + t.id + '">Completar com ' + (falta === 1 ? 'o primeiro' : 'os ' + falta + ' primeiros') + ' da lista</button></div>'
                : 'Não há ninguém na lista de espera para completar.') + '</div></div>';
    }

    function cardLado(t, papel, mexe, daFila) {
        var h = '<div><div class="tag-papel" style="padding:0 4px 6px">' + esc(papel) + '</div>' +
            '<div class="team-card" style="--team:' + esc(t.cor) + '"><div class="team-head"><span class="team-dot"></span><b>' + esc(t.nome) + '</b>' +
            (t.colete_nome ? '<span class="chip">Colete ' + esc(t.colete_nome) + '</span>' : '') +
            '</div>';
        t.jogadores.forEach(function (p) {
            var tag = p.veio_do_saiu ? '<span class="emp" title="Estava no ' + esc(p.origem || '') + '">veio do ' + esc(p.origem || 'time que saiu') + '</span>'
                : (p.veio_do_saiu === false ? '<span class="emp cinza">de fora</span>' : '');
            var arr = mexe ? attrArrasta(p, daFila ? 'fila' : 'time') : '';
            h += '<div class="row-item"' + arr + '>' + (arr ? ALCA : '') + '<div class="row-main"><div class="row-title">' + esc(p.nome) + tag + '</div></div>' +
                '<div class="row-end">' + btnMover(p, mexe) + '</div></div>';
        });
        return h + '</div>' + avisoIncompleto(t) + '</div>';
    }

    // Como o empate foi decidido, em linhas curtas (histórico) ou no cartão grande (resultado da última).
    function nomeLado(P, l) { return esc(P['colete_nome_' + l] || P[l].colete_nome); }

    function textoDesempateCurto(D, nomes, dois) {
        if (!D) { return ''; }
        if (D.tipo === 'manual') {
            return dois ? 'Empate · saíram os dois; o administrador escolheu quem voltou primeiro' : 'Empate · quem saiu foi escolhido pelo administrador';
        }
        return 'Par ou ímpar: ' + nomes.a + ' (' + (D.lado_par === 'a' ? 'par' : 'ímpar') + ') ' + D.num_a + ' + ' + nomes.b + ' (' + (D.lado_par === 'b' ? 'par' : 'ímpar') + ') ' + D.num_b +
            ' = ' + D.soma + ', deu ' + (D.resultado === 'par' ? 'par' : 'ímpar') + ' · ' +
            (dois ? 'saíram os dois; ' + nomes[D.lado_ganhou] + ' voltou primeiro' : nomes[D.lado_ganhou] + ' ficou');
    }

    function cartaoDesempate(U) {
        var D = U.desempate;
        if (!D) { return ''; }
        if (D.tipo === 'manual') {
            return '<div class="desempate"><div class="des-txt">' + (U.saem_os_dois
                ? 'Empate: saíram os dois times e o administrador escolheu quem volta primeiro (<b>' + esc(U.saiu_primeiro) + '</b>).'
                : 'Empate: o administrador escolheu quem saiu (<b>' + esc(U.saiu) + '</b>).') + '</div></div>';
        }
        var nome = { a: esc(U.colete_nome_a), b: esc(U.colete_nome_b) };
        var cor = { a: U.cor_a, b: U.cor_b };
        var lado = function (l, num) {
            return '<div class="des-lado' + (D.lado_ganhou === l ? ' ganhou' : '') + '" style="--team:' + esc(cor[l]) + '"><small>' + nome[l] + ' · ' + (D.lado_par === l ? 'PAR' : 'ÍMPAR') + '</small><b>' + num + '</b></div>';
        };
        return '<div class="desempate"><div class="des-titulo">Par ou ímpar</div><div class="des-nums">' + lado('a', D.num_a) + '<span class="des-op">+</span>' + lado('b', D.num_b) +
            '<span class="des-op">=</span><div class="des-soma"><small>soma</small><b>' + D.soma + '</b></div></div>' +
            '<div class="des-txt">Deu <b>' + (D.resultado === 'par' ? 'par' : 'ímpar') + '</b>: o colete <b>' + nome[D.lado_ganhou] + '</b> ganhou e ' +
            (U.saem_os_dois ? 'volta primeiro (saíram os dois times).' : 'fica na quadra.') + '</div></div>';
    }

    function blocoProxima(X) {
        var h = '', U = X.ultima;
        var mexe = J.aberto;

        if (X.primeira) {
            h += '<div class="sec-head-lg">Primeira partida</div>' +
                '<div class="placar-card"><div class="placar">' + ladoPreview(X.lado_a) + '<div class="placar-meio"><div class="placar-x">×</div></div>' + ladoPreview(X.lado_b) + '</div>' +
                '<div class="elencos">' + elencoCol(X.lado_a) + elencoCol(X.lado_b) + '</div></div>' +
                '<button type="button" class="btn-ios verde bloco" data-act="iniciar">Iniciar partida</button>' +
                '<div class="sec-foot">Quem ganha fica com o colete. Quem perde sai e vai para o fim da lista de espera; o próximo time sai dos primeiros da lista e entra com o colete de quem saiu.</div>';
            return h;
        }

        h += '<div class="sec-head-lg">Próxima partida</div>' +
            '<div class="card-ios resultado-ultima"><div>Partida ' + U.numero + ': ' + esc(U.nome_a) + ' <b>' + U.gols_a + ' × ' + U.gols_b + '</b> ' + esc(U.nome_b) + '</div>' +
            '<span class="chip ' + (U.empate ? 'laranja' : 'verde') + '">' + (U.saem_os_dois ? 'Saíram os dois' : esc(U.saiu) + ' saiu') + '</span></div>';
        if (U.desempate) { h += cartaoDesempate(U); }
        if (J.partida_reabrivel) {
            h += '<div style="padding:0 4px 8px"><button type="button" class="btn-plain" style="font-size:15px" data-act="reabrir" data-partida="' + J.partida_reabrivel + '">Encerrei sem querer: reabrir a partida ' + U.numero + '</button></div>';
        }

        if (X.erro) {
            return h + '<div class="banner aviso">' + ICONES.alerta + '<div>' + esc(X.erro) + '</div></div>';
        }

        if (X.ambos) {
            var papel = function (t, i) { return t.manual ? 'Entra (montado à mão)' : 'Entra (' + i + 'º time da lista)'; };
            h += '<div class="versus">' + cardLado(X.lado_a, papel(X.lado_a, 1), mexe, !X.lado_a.manual) +
                cardLado(X.lado_b, papel(X.lado_b, X.lado_a.manual ? 1 : 2), mexe, !X.lado_b.manual) + '</div>' +
                '<div class="sec-foot" style="padding-top:0">Saíram os dois times. Entram os primeiros da lista: o 1º time com o colete ' + esc(X.lado_a.colete_nome) +
                ' e o 2º com o colete ' + esc(X.lado_b.colete_nome) + '. Quem ganhar fica, como sempre.</div>';
            if (X.faltam > 0) {
                h += '<div class="banner aviso mt-2">' + ICONES.alerta + '<div>Faltam ' + X.faltam + ' jogador' + (X.faltam === 1 ? '' : 'es') + ' para os dois times ficarem com ' + X.por_time + ' e não há mais ninguém na lista.</div></div>';
            }
            return h + '<button type="button" class="btn-ios verde bloco mt-3" data-act="iniciar">Iniciar partida</button>';
        }

        h += '<div class="versus">' + cardLado(X.fica, 'Fica na quadra', mexe, false) +
            cardLado(X.entra, X.manual ? 'Entra (montado à mão)' : (X.revanche ? 'Revanche: entra de novo' : 'Entra com o colete de quem saiu'), mexe, !X.manual) + '</div>';

        if (X.manual) {
            return h + '<div class="sec-foot" style="padding-top:0">O time que entra foi montado à mão; a lista de espera continua igual para as próximas partidas. Para mudar, use “Montar times à mão”.</div>' +
                '<button type="button" class="btn-ios verde bloco mt-3" data-act="iniciar">Iniciar partida</button>';
        }

        var partes = [];
        if (X.de_fora) { partes.push('<b>' + X.de_fora + '</b> de fora, na ordem da lista'); }
        if (X.do_saiu) { partes.push('<b>' + X.do_saiu + '</b> do ' + esc(X.saiu.nome) + ', que acabou de sair'); }
        h += '<div class="sec-foot" style="padding-top:0">Entram os primeiros da lista: ' + partes.join(' e ') + '.</div>';
        if (X.faltam > 0) {
            h += '<div class="banner aviso mt-2">' + ICONES.alerta + '<div>O ' + esc(X.entra.nome) + ' tem ' + nomeTime(X.entra.jogadores.length) + ' (o normal são ' + X.por_time + ') e não há mais ninguém na lista.</div></div>';
        }

        h += '<button type="button" class="btn-ios verde bloco mt-3" data-act="iniciar">Iniciar partida</button>';
        return h;
    }

    // ----- times e lista de espera -----
    function cardTime(t) {
        var mexe = J.aberto && !J.partida_atual;

        var h = '<div class="team-card" style="--team:' + esc(t.cor) + '"><div class="team-head"><span class="team-dot"></span><b>' + esc(t.nome) + '</b>' +
            '<span class="chip">Colete ' + esc(t.colete_nome) + '</span></div>';
        t.jogadores.forEach(function (p) {
            var arr = mexe ? attrArrasta(p, 'time') : '';
            h += '<div class="row-item"' + arr + '>' + (arr ? ALCA : '') + '<div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div>' +
                '<div class="row-end">' + btnMover(p, mexe) + '</div></div>';
        });
        return h + '</div>' + avisoIncompleto(t);
    }

    function linhaFila(p, mexe) {
        var arr = mexe ? attrArrasta(p, 'fila') : '';
        return '<div class="row-item' + (p.posicao > 1 && (p.posicao - 1) % J.jogadores_por_time === 0 ? ' bloco-ini' : '') + '"' + arr + '>' +
            (arr ? ALCA : '') + '<div class="num-chegada fila-pos">' + p.posicao + '</div>' +
            '<div class="row-main"><div class="row-title">' + esc(p.nome) + '</div>' +
            (p.saiu_partida ? '<div class="row-sub">Saiu na partida ' + p.saiu_partida + '</div>' : '') + '</div>' +
            '<div class="row-end">' + btnMover(p, mexe) + '</div></div>';
    }

    function partTimes() {
        var aoVivo = !!J.partida_atual;
        var antes = !J.tem_partidas && !aoVivo;
        var mexe = J.aberto;
        var h = '';

        if (J.contundidos.length) {
            h += '<div class="sec-title">Contundidos</div><div class="inset-list">';
            J.contundidos.forEach(function (p) {
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(p.nome) + '<span class="emp cinza">contundido</span></div></div>' +
                    '<div class="row-end">' + (mexe ? '<button type="button" class="btn-ios peq sec" data-act="contundido-volta" data-id="' + p.id_jogador + '">Voltou a jogar</button>' : '') + '</div></div>';
            });
            h += '</div><div class="sec-foot">Ficam fora do sorteio e da lista de espera. Ao desmarcar, o jogador volta para o fim da lista.</div>';
        }

        if (J.sem_time.length) {
            h += '<div class="sec-title">Chegaram depois do sorteio</div><div class="inset-list">';
            J.sem_time.forEach(function (p) {
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div>' +
                    '<div class="row-end">' +
                    '<button type="button" class="btn-ios peq sec" data-act="time-add" data-id="' + p.id_jogador + '">Entrar na lista</button></div></div>';
            });
            h += '</div><div class="sec-foot">Entram no fim da lista de espera. Quem não entrar na lista nem em um time não é cobrado.</div>';
        }

        if (antes) {
            J.times.forEach(function (t) { h += cardTime(t); });
        }

        // Entre uma partida e outra os primeiros da lista já aparecem no cartão "Entra"; aqui fica o resto.
        var X = J.proxima;
        var pulo = (X && !X.primeira && !X.erro && X.ambos) ? X.da_lista
            : ((X && !X.primeira && !X.erro && !X.manual) ? X.entra.jogadores.length : 0);
        var lista = J.fila.slice(pulo);

        // Dentro da seção "Lista de espera" o título só aparece quando há algo antes (cartões dos times) ou quando é o resto da lista.
        if (pulo || (antes && J.times.length)) {
            h += '<div class="sec-title">' + (pulo ? 'Depois deles na lista' : 'Lista de espera') + '</div>';
        } else if (lista.length || antes) {
            h += '<div style="height:10px"></div>';
        }
        if (lista.length) {
            h += '<div class="inset-list">';
            lista.forEach(function (p) { h += linhaFila(p, mexe); });
            h += '</div>';
        } else if (antes || !pulo) {
            h += '<div class="inset-list"><div class="row-empty"' + (mexe && !J.fila.length ? ' data-pos="1" data-vazia="1"' : '') + '>' + (aoVivo || pulo === 0
                ? 'Ninguém esperando. Quem perder volta para a quadra (revanche).'
                : '') + '</div></div>';
        }
        if (J.fila.length) {
            h += '<div class="sec-foot">Quem perde vai para o <b>fim</b> da lista. O próximo time sai dos <b>primeiros</b> da lista, do primeiro para o último; ' +
                'se faltar gente, completa com quem acabou de sair. Segure o jogador e arraste para mudar a ordem (ou para tirar alguém do time e devolver para a lista); o ⋯ tem as outras opções.</div>';
        }


        return h;
    }

    // Jogadores por time, montar à mão e sortear de novo (entre uma partida e outra).
    function partAjustes() {
        var h = '<div class="inset-list"><div class="row-item"><div class="row-main"><div class="row-title">Jogadores por time</div>' +
            '<div class="row-sub wrap">Chegou mais gente? Vale para os próximos times que saírem da lista.</div></div>' +
            '<div class="row-end"><button type="button" class="btn-ios peq sec" data-act="por-time" data-n="' + (J.jogadores_por_time - 1) + '"' + (J.jogadores_por_time <= 2 ? ' disabled' : '') + ' aria-label="Menos um por time">−</button>' +
            '<b style="min-width:24px;text-align:center">' + J.jogadores_por_time + '</b>' +
            '<button type="button" class="btn-ios peq sec" data-act="por-time" data-n="' + (J.jogadores_por_time + 1) + '"' + (J.jogadores_por_time >= 11 ? ' disabled' : '') + ' aria-label="Mais um por time">+</button></div></div></div>';
        if (J.times.length || (J.tem_partidas && !J.partida_atual)) {
            h += '<button type="button" class="btn-ios sec bloco mt-2" data-act="montar">Montar times à mão</button>' +
                '<div class="sec-foot">Esvazie os times e escolha, um por um, quem vai para cada colete.</div>';
        }
        if (!J.tem_partidas) {
            h += '<button type="button" class="btn-ios cinza bloco mt-2" data-act="sortear">Sortear novamente</button>';
        } else {
            h += '<div class="sec-foot">Para sortear de novo, descarte as partidas.</div>';
        }
        return h;
    }

    function partFechar() {
        return '<button type="button" class="btn-ios bloco mt-4" data-act="fechar">Fechar jogo e cobrar</button>';
    }

    // Seção que abre e fecha. O estado fica guardado (a tela é redesenhada a cada ação).
    function sanfona(chave, titulo, resumo, conteudo, abertoPadrao) {
        var aberto = SANFONAS.hasOwnProperty(chave) ? SANFONAS[chave] : abertoPadrao;
        return '<details class="sanfona" data-sanfona="' + chave + '"' + (aberto ? ' open' : '') + '>' +
            '<summary><span class="sanfona-titulo">' + esc(titulo) + '</span>' +
            (resumo ? '<span class="sanfona-resumo">' + esc(resumo) + '</span>' : '') + '</summary>' +
            '<div class="sanfona-corpo">' + conteudo + '</div></details>';
    }

    // ----- histórico da noite -----
    function golTag(g, p) {
        var cor = p[g.lado].cor;
        var nome = g.nome ? esc(g.nome) : 'Gol sem autor';
        return '<span class="gol-tag" style="--team:' + esc(cor) + '">⚽ ' + nome + (g.contra ? ' (contra)' : '') +
            (g.assistencia_nome ? ' (assist. ' + esc(g.assistencia_nome) + ')' : '') + ' ' + g.minuto + '\'</span>';
    }

    function histLado(L, venceu, saiu, direita) {
        return '<div class="hist-lado' + (direita ? ' dir' : '') + (venceu ? ' venceu' : '') + '" style="--team:' + esc(L.cor) + '">' +
            '<span class="team-dot"></span><div class="nome"><span>' + esc(L.nome) + '</span><small>' + esc(L.colete_nome) + (saiu ? ' · saiu' : '') + '</small></div></div>';
    }

    function cardHistorico(p) {
        var nomes = { a: p.a.colete_nome, b: p.b.colete_nome };
        var h = '<div class="hist-card"><div class="hist-top"><b>Partida ' + p.numero + '</b><span>' + esc(p.hora) + ' · ' + duracao(p.segundos) + (p.lado_vencedor ? '' : ' · empate') + '</span></div>' +
            '<div class="hist-placar">' + histLado(p.a, p.lado_vencedor === 'a', p.saem_os_dois || p.id_time_saiu === p.a.id_time, false) +
            '<div class="hist-nums">' + p.a.gols + ' × ' + p.b.gols + '</div>' +
            histLado(p.b, p.lado_vencedor === 'b', p.saem_os_dois || p.id_time_saiu === p.b.id_time, true) + '</div>';
        if (p.desempate) {
            h += '<div class="hist-sub">🎲 ' + esc(textoDesempateCurto(p.desempate, nomes, p.saem_os_dois)) + '</div>';
        }
        if (p.gols.length) {
            h += '<div class="hist-sub">' + p.gols.map(function (g) { return golTag(g, p); }).join('') + '</div>';
        }
        var emp = [];
        ['a', 'b'].forEach(function (l) {
            p[l].jogadores.forEach(function (j) { if (j.emprestado) { emp.push(esc(j.nome) + ' (do ' + esc(j.origem || 'time que saiu') + ')'); } });
        });
        if (emp.length) { h += '<div class="hist-sub">Vieram do time que saiu: ' + emp.join(', ') + '</div>'; }
        return h + '</div>';
    }

    function btnRelatorio() {
        return '<a class="btn-ios sec bloco mt-2" href="?tela=relatorio&id=' + J.id + '">Relatório completo: todas as partidas e cada jogador</a>';
    }

    function subArtilheiro(a) {
        var p = [];
        if (a.assistencias) { p.push(a.assistencias + (a.assistencias === 1 ? ' assistência' : ' assistências')); }
        if (a.contra) { p.push(a.contra + ' contra'); }
        return p.length ? '<div class="row-sub">' + p.join(' · ') + '</div>' : '';
    }

    function partHistorico() {
        if (!J.historico.length) { return ''; }
        var h = btnRelatorio();

        if (J.artilheiros.length) {
            h += '<div class="sec-title">Artilheiros e assistências</div><div class="inset-list">';
            J.artilheiros.forEach(function (a, i) {
                h += '<div class="row-item"><div class="rank-pos' + (i < 3 ? ' top' : '') + '">' + (i + 1) + '</div>' +
                    '<div class="row-main"><div class="row-title">' + esc(a.nome) + '</div>' + subArtilheiro(a) + '</div>' +
                    '<div class="rank-gols">' + a.gols + '<small>gol' + (a.gols === 1 ? '' : 's') + '</small></div></div>';
            });
            h += '</div>';
        }

        h += '<div class="sec-title">Partidas</div>';
        J.historico.forEach(function (p) { h += cardHistorico(p); });
        return h;
    }

    // ----- chegada e confirmações -----
    function partLink() {
        var h = '';
        h += (J.sorteado ? '' : '<div class="sec-head-lg">Confirmação</div>') +
            '<div class="card-ios"><h3>Link para o grupo do WhatsApp</h3><p class="mb-2">Cada jogador abre, informa o WhatsApp e confirma.</p>' +
            '<div class="link-box"><span style="flex:1">' + esc(J.link_publico) + '</span></div>' +
            '<div class="btn-row mt-3"><button class="btn-ios sec" data-act="copiar-link">Copiar link</button>' +
            '<a class="btn-ios verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(textoConvite())) + '">Enviar no WhatsApp</a></div></div>';

        return h;
    }

    function textoAoVivo() {
        return '⚽ ' + J.grupo_nome + ' — ' + J.data_fmt +
            '\n\nAcompanhe o jogo e marque os gols e as assistências (entra só com o seu telefone):\n' + J.link_aovivo;
    }

    function partLinkAoVivo() {
        return '<div class="card-ios"><h3>Link do jogo ao vivo</h3><p class="mb-2">Para mandar no grupo no dia do jogo. O jogador entra só com o telefone cadastrado, ' +
            'vê a partida, o próximo time e a lista de espera, e marca quem fez o gol e quem deu a assistência. ' +
            'Sortear, encerrar partida, par ou ímpar e fechar o jogo continuam só aqui.</p>' +
            '<div class="link-box"><span style="flex:1">' + esc(J.link_aovivo) + '</span></div>' +
            '<div class="btn-row mt-3"><button class="btn-ios sec" data-act="copiar-aovivo">Copiar link</button>' +
            '<a class="btn-ios verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(textoAoVivo())) + '">Enviar no WhatsApp</a></div></div>';
    }

    function cardGoleiros() {
        var g = J.goleiros;
        var resumo = g.qtd
            ? g.qtd + (g.qtd === 1 ? ' goleiro' : ' goleiros') + ' · ' + moeda(g.valor) + ' cada (' + moeda(g.total) + ')'
            : 'Nenhum goleiro contratado';
        return '<div class="sec-title">Goleiros contratados</div><div class="inset-list"><div class="row-item">' +
            '<div class="row-main"><div class="row-title">' + esc(resumo) + '</div>' +
            (g.nomes.length ? '<div class="row-sub wrap">' + esc(g.nomes.join(', ')) + '</div>' : '') + '</div>' +
            '<div class="row-end"><button class="btn-ios peq sec" data-act="goleiros">' + (g.qtd ? 'Alterar' : 'Informar') + '</button></div></div></div>' +
            '<div class="sec-foot">O valor dos goleiros entra junto com a quadra na divisão do fechamento.</div>';
    }

    function partListas() {
        var h = '';
        h += '<div class="btn-row mt-3"><button class="btn-ios sec" data-act="copiar-lista">Copiar lista</button>' +
            '<a class="btn-ios verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(J.texto_lista)) + '">Enviar lista no WhatsApp</a></div>';
        h += '<div class="stat-row mt-3">' +
            '<div class="stat"><b>' + J.confirmados.length + '</b><small>Confirmados</small></div>' +
            '<div class="stat"><b>' + J.chegaram + '</b><small>Chegaram</small></div>' +
            '<div class="stat"><b>' + J.pendentes.length + '</b><small>Sem resposta</small></div></div>';

        // Confirmados
        h += '<div class="sec-title">Confirmados' + (J.confirmados.length ? '<button class="acao" data-act="todos-chegaram">Todos chegaram</button>' : '') + '</div>';
        if (J.confirmados.length) {
            h += '<div class="inset-list">';
            J.confirmados.forEach(function (p) {
                h += '<div class="row-item">' +
                    '<div class="num-chegada' + (p.chegou ? '' : ' vazio') + '">' + (p.chegou ? p.ordem_chegada : '–') + '</div>' +
                    '<div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div>' +
                    '<div class="row-end">' +
                    '<button class="btn-ios peq ' + (p.chegou ? 'verde' : 'sec') + '" data-act="chegada" data-id="' + p.id_jogador + '" data-chegou="' + (p.chegou ? 0 : 1) + '" aria-pressed="' + p.chegou + '">' +
                    (p.chegou ? 'Chegou ✓' : 'Chegou') + '</button>' +
                    (J.situacao === 'agendado' ? '<button class="btn-plain perigo" data-act="remover" data-id="' + p.id_jogador + '" aria-label="Tirar ' + esc(p.nome) + ' da lista">' + ICONES.x + '</button>' : '') +
                    '</div></div>';
            });
            h += '</div>';
        } else {
            h += '<div class="inset-list"><div class="row-empty">Ninguém confirmou ainda. Envie o link no grupo.</div></div>';
        }

        // Pendentes (podem chegar sem confirmar)
        if (J.pendentes.length) {
            h += '<div class="sec-title">Sem resposta</div><div class="inset-list">';
            J.pendentes.forEach(function (p) {
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div>' +
                    '<div class="row-end"><button class="btn-ios peq sec" data-act="resp" data-resp="confirmado" data-id="' + p.id_jogador + '">Vai</button>' +
                    '<button class="btn-ios peq cinza" data-act="resp" data-resp="recusado" data-id="' + p.id_jogador + '">Não vai</button></div></div>';
            });
            h += '</div><div class="sec-foot">Quem chegar sem ter confirmado: toque em “Vai” e depois em “Chegou”.</div>';
        }

        h += cardGoleiros();

        // Recusados
        if (J.recusados.length) {
            h += '<div class="sec-title">Não vão</div><div class="inset-list">';
            J.recusados.forEach(function (p) {
                h += '<div class="row-item"><div class="row-main"><div class="row-title" style="opacity:.6">' + esc(p.nome) + '</div></div>' +
                    '<div class="row-end"><button class="btn-ios peq cinza" data-act="resp" data-resp="confirmado" data-id="' + p.id_jogador + '">Vai jogar</button></div></div>';
            });
            h += '</div>';
        }

        return h;
    }

    // Mensagem de cobrança de um jogador: o jogo do dia, o valor dele e o Pix copia e cola.
    function mensagemCobranca(p, f) {
        return 'Oi, ' + p.nome.split(' ')[0] + '! Tudo bem?\n\n' +
            'Segue a cobrança do futebol de *' + J.data_fmt + '* (' + J.grupo_nome + ').\n' +
            'Valor: *' + moeda(p.valor) + '*\n\n' +
            'Pix copia e cola:\n' + f.codigo_pix + '\n\n' +
            'Depois de pagar, se puder, me mande o comprovante. Obrigado!';
    }

    // ----- jogo finalizado: Pix e pagamentos -----
    function blocoFinalizado() {
        var f = J.fechamento;
        var h = '<div class="sec-head-lg">Cobrança</div>' +
            '<div class="card-ios text-center"><p>Cada jogador paga</p><div class="valor-grande">' + moeda(f.valor_por_jogador) + '</div>' +
            '<p class="mt-1">Quadra ' + moeda(f.valor_total) + (J.goleiros.qtd ? ' + ' + J.goleiros.qtd + (J.goleiros.qtd === 1 ? ' goleiro ' : ' goleiros ') + moeda(J.goleiros.total) : '') + ' · ' + nomeTime(f.total) + '</p>' +
            '<div class="mt-2"><span class="chip ' + (f.pagos === f.total ? 'verde' : 'laranja') + '">' + f.pagos + ' de ' + f.total + ' pagaram</span></div></div>';

        h += '<div class="sec-title">Pix copia e cola</div><div class="card-ios"><div class="pix-box" id="pixCodigo">' + esc(f.codigo_pix) + '</div>' +
            '<div class="btn-row mt-3"><button class="btn-ios sec" data-act="copiar-pix">Copiar código</button>' +
            '<a class="btn-ios verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(f.mensagem_whatsapp)) + '">Enviar no WhatsApp</a></div></div>' +
            '<div class="sec-foot">O WhatsApp abre para você escolher o grupo (ou o contato). O mesmo código serve para todos.</div>';

        h += '<div class="sec-title">Quem já pagou</div><div class="inset-list">';
        f.pagamentos.forEach(function (p) {
            var msg = mensagemCobranca(p, f);
            var link = esc(whatsappLink(msg, p.whatsapp));
            var nome = p.pago || !p.whatsapp ? esc(p.nome)
                : '<a target="_blank" rel="noopener" href="' + link + '" title="Cobrar pelo WhatsApp" style="color:inherit">' + esc(p.nome) + ' <span style="color:var(--green, #34C759);font-size:13px">· cobrar no WhatsApp</span></a>';
            h += '<div class="row-item"><div class="row-main"><div class="row-title">' + nome + '</div><div class="row-sub">' + moeda(p.valor) + '</div></div>' +
                '<div class="row-end">' +
                '<label class="ios-switch" title="Marcar como pago"><input type="checkbox" data-act="pago" data-id="' + p.id_jogador + '"' + (p.pago ? ' checked' : '') + ' aria-label="Pago por ' + esc(p.nome) + '"><span></span></label>' +
                '</div></div>';
        });
        h += '</div>';

        if (f.pagos === 0) {
            h += '<button class="btn-ios cinza bloco mt-3" data-act="fechar">Corrigir o valor</button>';
        }

        h += partHistorico();

        if (!J.pix_configurado) {
            h += '<div class="banner aviso mt-2">A chave Pix do grupo foi removida. O código acima continua válido.</div>';
        }
        return h;
    }

    // ---------- ações da tela ----------
    function iniciarPartida() {
        var X = J.proxima;
        var enviar = function () { chama('partida_iniciar', {}, aviso); };

        if (X && X.ambos && X.faltam > 0) {
            confirmar('Os times vão jogar incompletos (faltam ' + X.faltam + ' de ' + (X.por_time * 2) + ' jogadores). Iniciar assim mesmo?', 'Iniciar partida', false, enviar);
            return;
        }
        if (X && !X.primeira && X.faltam > 0) {
            confirmar('O ' + X.entra.nome + ' vai jogar com ' + X.entra.jogadores.length + ' de ' + X.por_time + ' jogadores. Iniciar assim mesmo?', 'Iniciar partida', false, enviar);
            return;
        }
        enviar();
    }

    $('#jogoConteudo').on('click', '[data-act]', function (e) {
        var $b = $(this);
        var act = $b.data('act');
        var id = $b.data('id');

        switch (act) {
            case 'chegada':
                chama('chegada', { id_jogador: id, chegou: $b.data('chegou') });
                break;
            case 'todos-chegaram':
                chama('todos_chegaram');
                break;
            case 'remover':
                chama('remover_presenca', { id_jogador: id });
                break;
            case 'resp':
                chama('responder', { id_jogador: id, resposta: $b.data('resp') });
                break;
            case 'sortear':
                if (J.sorteado) {
                    confirmar('Sortear de novo substitui os times e a lista de espera atuais.', 'Sortear novamente', false, function () { perguntaPrioridade(null); });
                } else {
                    perguntaPrioridade($b);
                }
                break;
            case 'iniciar':
                iniciarPartida();
                break;
            case 'gol':
                abreGol(String($b.data('lado')));
                break;
            case 'gol-desfazer':
                chama('partida_gol_desfazer', { id_gol: $b.data('gol') }, aviso);
                break;
            case 'encerrar':
                abreEncerrar();
                break;
            case 'descartar':
                confirmar('Descartar a partida ' + J.partida_atual.numero + '? Os gols dela são ignorados e a lista de espera volta como estava antes de ela começar.', 'Descartar partida', true, function () {
                    chama('partida_descartar', { id_partida: J.partida_atual.id }, aviso);
                });
                break;
            case 'reabrir':
                confirmar('Reabrir a partida? O time que saiu volta para a quadra com o colete que tinha e sai da lista de espera.', 'Reabrir partida', false, function () {
                    chama('partida_reabrir', { id_partida: $b.data('partida') }, aviso);
                });
                break;
            case 'contundido-volta':
                chama('contundido', { id_jogador: id, marcar: 0 }, aviso);
                break;
            case 'time-add':
                chama('time_adicionar', { id_jogador: id }, aviso);
                break;
            case 'mover':
                abreMover(id, String($b.data('nome')));
                break;
            case 'montar':
                desenhaMontar();
                abrirFolha('#modalMontar');
                break;
            case 'por-time':
                chama('por_time', { jogadores_por_time: $b.data('n') }, aviso);
                break;
            case 'completar':
                chama('completar_time', { id_time: $b.data('time') }, aviso);
                break;
            case 'fechar':
                if (J.partida_atual) {
                    alertTop('error', 'Encerre ou descarte a partida em andamento antes de fechar o jogo.');
                } else {
                    abreFinalizar();
                }
                break;
            case 'copiar-lista':
                copiar(J.texto_lista, 'Lista copiada. É só colar no grupo');
                break;
            case 'goleiros':
                abreGoleiros();
                break;
            case 'copiar-aovivo':
                copiar(J.link_aovivo, 'Link do jogo ao vivo copiado');
                break;
            case 'copiar-link':
                copiar(J.link_publico, 'Link copiado');
                break;
            case 'copiar-pix':
                copiar(J.fechamento.codigo_pix, 'Código Pix copiado');
                break;
            case 'reativar':
                chama('reativar', {}, function (r) { alertTop('success', r.mensagem); });
                break;
            case 'excluir-cancelado':
                confirmar('Excluir este dia da agenda? Em grupos com jogo fixo, prefira manter como "sem jogo".', 'Excluir', true, excluirJogo);
                break;
        }
        e.stopPropagation();
    });

    // "toggle" não sobe pelo DOM: escuta na fase de captura.
    document.getElementById('jogoConteudo').addEventListener('toggle', function (e) {
        var el = e.target;
        if (!el.classList || !el.classList.contains('sanfona')) { return; }
        SANFONAS[el.getAttribute('data-sanfona')] = el.open;
        try { localStorage.setItem('jogo_sanfonas', JSON.stringify(SANFONAS)); } catch (err) { /* sem armazenamento: só nesta visita */ }
    }, true);

    $('#jogoConteudo').on('change', 'input[data-act=pago]', function () {
        chama('pagar', { id_jogador: $(this).data('id'), pago: this.checked ? 1 : 0 });
    });

    function excluirJogo() {
        api('jogo', 'excluir', { id: JOGO_ID }).done(function () { window.location.href = '?tela=grupo&id=' + J.id_grupo; });
    }

    // ---------- gol ----------
    function abreGol(lado) {
        golLado = lado;
        $('#tituloGol').text('Gol do colete ' + J.partida_atual[lado].colete_nome);
        $('#segGol').removeClass('hidden').find('button').removeClass('ativo').first().addClass('ativo');
        golDados = null;
        desenhaListaGol('normal');
        abrirFolha('#modalGol');
    }

    function desenhaListaGol(modo) {
        var P = J.partida_atual;
        if (!P) { return; }
        var contra = modo === 'contra';
        var ladoJog = contra ? (golLado === 'a' ? 'b' : 'a') : golLado;
        var h = '<div class="inset-list">';
        P[ladoJog].jogadores.forEach(function (p) {
            h += '<button type="button" class="row-item tappable" data-gol-jog="' + p.id_jogador + '" data-contra="' + (contra ? 1 : 0) + '">' +
                dot(P[ladoJog].cor) + '<div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div></button>';
        });
        if (!contra) {
            h += '<button type="button" class="row-item tappable" data-gol-jog="0" data-contra="0"><div class="row-main"><div class="row-title" style="color:var(--label-2)">Não sei quem fez</div></div></button>';
        }
        h += '</div>';
        h += contra
            ? '<div class="sec-foot">Escolha quem do colete ' + esc(P[ladoJog].colete_nome) + ' fez o gol contra. O gol vale para o colete ' + esc(P[golLado].colete_nome) + '.</div>'
            : '<div class="sec-foot">Quem fez o gol para o colete ' + esc(P[golLado].colete_nome) + '?</div>';
        $('#listaGol').html(h);
    }

    $('#segGol').on('click', 'button', function () {
        $('#segGol button').removeClass('ativo');
        $(this).addClass('ativo');
        desenhaListaGol(String($(this).data('valor')));
    });

    var golDados = null; // gol escolhido, esperando a assistência

    $('#listaGol').on('click', '[data-gol-jog]', function () {
        var $b = $(this);
        golDados = {
            id_partida: J.partida_atual.id,
            id_jogador: Number($b.data('gol-jog')),
            lado: golLado,
            contra: Number($b.data('contra'))
        };
        if (golDados.contra) { enviaGol(0); return; }
        desenhaAssistencia();
    });

    // Segundo passo do gol: quem deu a assistência (alguém do mesmo colete, menos quem fez).
    function desenhaAssistencia() {
        var P = J.partida_atual;
        var autor = null;
        P[golLado].jogadores.forEach(function (p) { if (p.id_jogador === golDados.id_jogador) { autor = p.nome; } });
        $('#segGol').addClass('hidden');
        var h = '<div class="sec-foot" style="padding-top:0">Gol de <b>' + esc(autor || 'autor não informado') + '</b>. Quem deu a assistência?</div><div class="inset-list">';
        P[golLado].jogadores.forEach(function (p) {
            if (p.id_jogador === golDados.id_jogador) { return; }
            h += '<button type="button" class="row-item tappable" data-assist="' + p.id_jogador + '">' + dot(P[golLado].cor) +
                '<div class="row-main"><div class="row-title">' + esc(p.nome) + '</div></div></button>';
        });
        h += '<button type="button" class="row-item tappable" data-assist="0"><div class="row-main"><div class="row-title" style="color:var(--label-2)">Sem assistência / não sei</div></div></button></div>';
        $('#listaGol').html(h);
    }

    $('#listaGol').on('click', '[data-assist]', function () { enviaGol(Number($(this).data('assist'))); });

    function enviaGol(idAssist) {
        var dados = $.extend({}, golDados, { id_assistencia: idAssist });
        golDados = null;
        $('#modalGol').modal('hide');
        chama('partida_gol', dados, aviso);
    }

    // ---------- encerrar partida ----------
    function abreEncerrar() {
        var P = J.partida_atual;
        var empate = P.a.gols === P.b.gols;
        var h = '<div class="placar-card"><div class="placar">' + ladoPlacar(P, 'a', false) +
            '<div class="placar-meio"><div class="placar-tempo">' + fmtTempo(Math.max(0, Math.floor((Date.now() - T0) / 1000))) + '</div><div class="placar-x">×</div></div>' +
            ladoPlacar(P, 'b', false) + '</div></div>';

        if (empate) {
            modoDesempate = 'par_impar';
            saemOsDois = false;
            if (P.pode_sair_os_dois) {
                h += '<div class="banner aviso">' + ICONES.alerta + '<div>Deu empate e há dois times completos esperando. Quem sai da quadra?</div></div>' +
                    '<div class="segmented mb-3" id="segQuemSai"><button type="button" class="ativo" data-dois="0">Sai um time</button><button type="button" data-dois="1">Saem os dois</button></div>';
            } else {
                h += '<div class="banner aviso">' + ICONES.alerta + '<div>Deu empate. Como decidir quem sai da quadra?</div></div>';
            }
            h += '<div class="segmented mb-3" id="segDesempate"><button type="button" class="ativo" data-modo="par_impar">Par ou ímpar</button><button type="button" data-modo="manual">Escolher</button></div>' +
                '<div id="painelDesempate"></div>';
                } else {
            var v = P.a.gols > P.b.gols ? P.a : P.b, p = v === P.a ? P.b : P.a;
            h += '<div class="sec-foot" style="font-size:15px">O <b>' + esc(v.nome) + '</b> (colete ' + esc(v.colete_nome) + ') ganhou e fica. ' +
                'O <b>' + esc(p.nome) + '</b> sai e vai para o fim da lista; o próximo time sai dos primeiros da lista e veste o colete ' + esc(p.colete_nome) + '.</div>';
        }
        $('#encerrarCorpo').html(h);
        if (empate) { desenhaDesempate(); }
        $('#btnEncerrarOk').text(empate ? 'Sortear' : 'Encerrar').prop('disabled', false);
        abrirFolha('#modalEncerrar');
    }

    // Painel do empate: par ou ímpar ou escolha manual; saindo um time (quem ganha fica) ou os dois
    // (quem ganha volta primeiro: vai para a lista antes do outro).
    function desenhaDesempate() {
        var P = J.partida_atual;
        var h = '';
        if (modoDesempate === 'par_impar') {
            h += '<div class="sec-title" style="margin-top:0">Quem fica com o par?</div><div class="inset-list">';
            ['a', 'b'].forEach(function (l, i) {
                var L = P[l], O = P[l === 'a' ? 'b' : 'a'];
                h += '<label class="row-item tappable">' + dot(L.cor) +
                    '<div class="row-main"><div class="row-title">' + esc(L.colete_nome) + ' · ' + esc(L.nome) + '</div>' +
                    '<div class="row-sub">o ' + esc(O.colete_nome) + ' fica com o ímpar</div></div>' +
                    '<input type="radio" name="lado_par" value="' + l + '"' + (i === 0 ? ' checked' : '') + ' style="width:22px;height:22px;accent-color:var(--tint)"></label>';
            });
            h += '</div><div class="sec-foot">O app sorteia um número de 0 a 5 (os dedos) para cada time. Soma par: ganha quem ficou com o par. Soma ímpar: ganha o ímpar. ' +
                (saemOsDois
                    ? '<b>Os dois times saem</b> e vão para o fim da lista; <b>quem ganha vai na frente</b> e volta primeiro nas próximas partidas. Entram os dois primeiros times da lista.'
                    : '<b>Quem ganha fica na quadra</b>; quem perde sai e vai para o fim da lista.') +
                ' O resultado fica no histórico.</div>';
        } else {
            var campo = saemOsDois ? 'id_time_primeiro' : 'id_time_saiu';
            h += '<div class="inset-list">';
            ['a', 'b'].forEach(function (l) {
                var L = P[l];
                var marcado = !saemOsDois && P.sai_padrao === l;
                h += '<label class="row-item tappable">' + dot(L.cor) +
                    '<div class="row-main"><div class="row-title">' + (saemOsDois ? 'Volta primeiro: ' : 'Sai: ') + esc(L.nome) + ' · ' + esc(L.colete_nome) + '</div>' +
                    '<div class="row-sub">' + (L.sequencia ? L.sequencia + ' partida' + (L.sequencia === 1 ? '' : 's') + ' seguida' + (L.sequencia === 1 ? '' : 's') + ' na quadra' : 'acabou de entrar') + '</div></div>' +
                    '<input type="radio" name="' + campo + '" value="' + L.id_time + '"' + (marcado ? ' checked' : '') + ' style="width:22px;height:22px;accent-color:var(--tint)"></label>';
            });
            h += '</div><div class="sec-foot">' + (saemOsDois
                ? 'Os dois times saem e vão para o fim da lista; o escolhido vai na frente e volta primeiro. Entram os dois primeiros times da lista.'
                : 'Sugestão: sai quem está há mais partidas na quadra.') + '</div>';
        }
        $('#painelDesempate').html(h);
        $('#btnEncerrarOk').text(modoDesempate === 'par_impar' ? 'Sortear' : 'Encerrar')
            .prop('disabled', modoDesempate === 'manual' && !$('#painelDesempate input[type=radio]:checked').length);
    }

    $('#encerrarCorpo').on('click', '#segDesempate button', function () {
        modoDesempate = String($(this).data('modo'));
        $('#segDesempate button').removeClass('ativo');
        $(this).addClass('ativo');
        desenhaDesempate();
    });
    $('#encerrarCorpo').on('click', '#segQuemSai button', function () {
        saemOsDois = String($(this).data('dois')) === '1';
        $('#segQuemSai button').removeClass('ativo');
        $(this).addClass('ativo');
        desenhaDesempate();
    });
    $('#encerrarCorpo').on('change', '#painelDesempate input[type=radio]', function () { $('#btnEncerrarOk').prop('disabled', false); });

    $('#formEncerrar').on('submit', function (e) {
        e.preventDefault();
        var P = J.partida_atual;
        if (!P) { return; }
        var empate = P.a.gols === P.b.gols;
        var dados = { id_partida: P.id };
        if (empate && saemOsDois) { dados.saem_os_dois = 1; }
        if (empate && modoDesempate === 'par_impar') {
            dados.lado_par = $('input[name=lado_par]:checked').val() || 'a';
        } else if (empate && saemOsDois) {
            dados.id_time_primeiro = $('input[name=id_time_primeiro]:checked').val() || 0;
        } else if (empate) {
            dados.id_time_saiu = $('input[name=id_time_saiu]:checked').val() || 0;
        }
        comTrava($('#btnEncerrarOk'), chama('partida_encerrar', dados, function (r) {
            $('#modalEncerrar').modal('hide');
            aviso(r);
            window.scrollTo({ top: 0, behavior: 'smooth' });
        }));
    });

    // ---------- sorteio: prioridade para quem chegou primeiro ----------
    // Com mais gente do que cabe nos dois primeiros times, pergunta se os primeiros a chegar jogam primeiro.
    function sortear(priorizar, $b) {
        var req = chama('sortear', { priorizar: priorizar ? 1 : 0 }, aviso);
        if ($b) { comTrava($b, req); }
    }
    function perguntaPrioridade($b) {
        var vaga = J.jogadores_por_time * 2;
        var aptos = J.confirmados.filter(function (p) { return p.chegou && !p.contundido; }).length;
        if (aptos <= vaga) { sortear(true, $b); return; }
        $('#sortearTexto').html('Chegaram <b>' + aptos + '</b> e os dois primeiros times têm <b>' + vaga + '</b> lugares.');
        $('#sortearSim .row-title').text('Sim, priorizar os ' + vaga + ' primeiros');
        $('#sortearSim .row-sub').text('Os ' + vaga + ' que chegaram primeiro formam os dois primeiros times; os outros esperam na lista.');
        $('#sortearNao .row-title').text('Não, sortear entre todos os ' + aptos);
        $('#sortearNao .row-sub').text('Todos entram no sorteio, sem olhar a ordem de chegada; quem começa jogando sai ao acaso.');
        $('#modalSortear').modal('show');
    }
    $('#modalSortear').on('click', '[data-priorizar]', function () {
        var priorizar = $(this).data('priorizar') === 1;
        $('#modalSortear').one('hidden.bs.modal', function () { sortear(priorizar, null); }).modal('hide');
    });

    // ---------- arrastar e soltar (lista de espera e times) ----------
    // Segurar a alça ≡ arrasta na hora; segurar no nome arrasta depois de meio segundo (assim a
    // rolagem da tela continua normal). Soltar na lista de espera põe o jogador naquela posição:
    // quem estava na lista muda de lugar; quem estava em um time sai dele e volta para a lista.
    (function () {
        var raiz = document.getElementById('jogoConteudo');
        var ESPERA = 450;      // ms segurando o nome até começar a arrastar
        var FOLGA = 10;        // px que o dedo pode mexer antes (mais que isso é rolagem)
        var espera = null;     // {linha, x, y, timer}
        var fantasma = null, marca = null, rolagem = 0;

        function linhaDe(el) {
            if (!el || !el.closest || el.closest('button, a, input, label, select')) { return null; }
            var l = el.closest('[data-arr]');
            return l && raiz.contains(l) ? l : null;
        }
        function ponto(e) {
            var t = e.touches && e.touches.length ? e.touches[0] : (e.changedTouches && e.changedTouches.length ? e.changedTouches[0] : e);
            return { x: t.clientX, y: t.clientY };
        }

        function comeca(linha, p) {
            cancelaEspera();
            var r = linha.getBoundingClientRect();
            arrasto = {
                linha: linha, id: Number(linha.getAttribute('data-id')), nome: linha.getAttribute('data-nome'),
                origem: linha.getAttribute('data-arr'), pos: Number(linha.getAttribute('data-pos')) || 0,
                dy: p.y - r.top, x: p.x, y: p.y, destino: 0
            };
            fantasma = linha.cloneNode(true);
            fantasma.className += ' arrasta-fantasma';
            fantasma.removeAttribute('data-arr');
            fantasma.style.width = r.width + 'px';
            fantasma.style.left = r.left + 'px';
            fantasma.style.top = r.top + 'px';
            document.body.appendChild(fantasma);
            marca = document.createElement('div');
            marca.className = 'arrasta-marca';
            document.body.appendChild(marca);
            linha.classList.add('arrastando');
            document.body.classList.add('arrastando-algo');
            if (navigator.vibrate) { try { navigator.vibrate(15); } catch (e) { /* sem vibração */ } }
            move(p);
            rolaSozinho();
        }

        function move(p) {
            arrasto.x = p.x; arrasto.y = p.y;
            fantasma.style.top = (p.y - arrasto.dy) + 'px';
            procuraDestino();
        }

        // Onde vai cair: em cima ou embaixo de qual linha da lista de espera.
        function procuraDestino() {
            var el = document.elementFromPoint(arrasto.x, arrasto.y);
            var alvo = el && el.closest ? el.closest('[data-pos]') : null;
            arrasto.destino = 0;
            marca.style.display = 'none';
            if (!alvo || !raiz.contains(alvo) || alvo === fantasma) { return; }
            var r = alvo.getBoundingClientRect();
            var pos = Number(alvo.getAttribute('data-pos'));
            var embaixo = !alvo.hasAttribute('data-vazia') && arrasto.y > r.top + r.height / 2;
            var antesDe = embaixo ? pos + 1 : pos; // entra antes de quem está nesta posição
            // Quem já está na lista: tirar ele do lugar antigo desloca os de baixo.
            var final = arrasto.origem === 'fila' && antesDe > arrasto.pos ? antesDe - 1 : antesDe;
            if (arrasto.origem === 'fila' && final === arrasto.pos) { return; }
            arrasto.destino = final;
            marca.style.display = 'block';
            marca.style.left = (r.left + 8) + 'px';
            marca.style.width = (r.width - 16) + 'px';
            marca.style.top = ((alvo.hasAttribute('data-vazia') ? r.top + r.height / 2 : (embaixo ? r.bottom : r.top)) - 1.5) + 'px';
        }

        // Perto da borda de cima ou de baixo da tela, a página rola sozinha.
        function rolaSozinho() {
            if (!arrasto) { return; }
            // As barras fixas de cima e de baixo (abas) contam como borda.
            var cima = document.querySelector('.nav-bar'), baixo = document.querySelector('.tab-bar');
            var topo = cima ? Math.max(0, cima.getBoundingClientRect().bottom) : 0;
            var fundo = baixo && baixo.getClientRects().length ? Math.min(window.innerHeight, baixo.getBoundingClientRect().top) : window.innerHeight;
            var borda = 60, v = 0;
            if (arrasto.y < topo + borda) { v = -Math.min(18, Math.ceil((topo + borda - arrasto.y) / 4)); }
            else if (arrasto.y > fundo - borda) { v = Math.min(18, Math.ceil((arrasto.y - (fundo - borda)) / 4)); }
            if (v) { window.scrollBy(0, v); procuraDestino(); }
            rolagem = requestAnimationFrame(rolaSozinho);
        }

        function termina(soltou) {
            if (!arrasto) { return; }
            cancelAnimationFrame(rolagem);
            var a = arrasto;
            arrasto = null;
            if (fantasma) { fantasma.remove(); fantasma = null; }
            if (marca) { marca.remove(); marca = null; }
            a.linha.classList.remove('arrastando');
            document.body.classList.remove('arrastando-algo');
            if (!soltou || !a.destino) { return; }
            if (a.origem === 'time' && J.partida_atual) { alertTop('error', 'Há uma partida em andamento. Encerre-a antes de tirar alguém do time.'); return; }
            chama('fila_posicao', { id_jogador: a.id, posicao: a.destino }, aviso);
        }

        function cancelaEspera() {
            if (espera) { clearTimeout(espera.timer); espera = null; }
        }

        // ----- toque (celular) -----
        raiz.addEventListener('touchstart', function (e) {
            if (arrasto || e.touches.length > 1) { return; }
            var linha = linhaDe(e.target);
            if (!linha) { return; }
            var p = ponto(e);
            if (e.target.closest('.arrasta-alca')) { e.preventDefault(); comeca(linha, p); return; }
            espera = { linha: linha, x: p.x, y: p.y, x0: p.x, y0: p.y, timer: setTimeout(function () { comeca(linha, { x: espera.x, y: espera.y }); }, ESPERA) };
        }, { passive: false });

        document.addEventListener('touchmove', function (e) {
            var p = ponto(e);
            if (arrasto) { e.preventDefault(); move(p); return; }
            if (espera) {
                espera.x = p.x; espera.y = p.y;
                if (Math.abs(p.x - espera.x0) > FOLGA || Math.abs(p.y - espera.y0) > FOLGA) { cancelaEspera(); }
            }
        }, { passive: false });

        document.addEventListener('touchend', function (e) {
            cancelaEspera();
            if (arrasto) { e.preventDefault(); termina(true); }
        }, { passive: false });
        document.addEventListener('touchcancel', function () { cancelaEspera(); termina(false); });

        // Segurar o dedo no Android abre o menu do navegador: aqui não.
        raiz.addEventListener('contextmenu', function (e) { if (linhaDe(e.target) || arrasto) { e.preventDefault(); } });

        // ----- mouse (computador): arrasta pela alça ou segurando o nome -----
        raiz.addEventListener('mousedown', function (e) {
            if (e.button !== 0 || arrasto) { return; }
            var linha = linhaDe(e.target);
            if (!linha) { return; }
            e.preventDefault();
            var p = ponto(e);
            if (e.target.closest('.arrasta-alca')) { comeca(linha, p); return; }
            espera = { linha: linha, x: p.x, y: p.y, x0: p.x, y0: p.y, timer: setTimeout(function () { comeca(linha, { x: espera.x, y: espera.y }); }, 250) };
        });
        document.addEventListener('mousemove', function (e) {
            var p = ponto(e);
            if (arrasto) { move(p); return; }
            if (espera) {
                espera.x = p.x; espera.y = p.y;
                if (Math.abs(p.x - espera.x0) > 4 || Math.abs(p.y - espera.y0) > 4) { var l = espera.linha; comeca(l, p); }
            }
        });
        document.addEventListener('mouseup', function () { cancelaEspera(); termina(true); });
        document.addEventListener('keydown', function (e) { if (e.key === 'Escape') { cancelaEspera(); termina(false); } });
    })();

    // ---------- mexer nos times e na lista de espera ----------
    function opcaoMover(attrs, titulo, sub, desligado) {
        return '<button type="button" class="row-item tappable" ' + attrs + (desligado ? ' disabled style="opacity:.35"' : '') + '>' +
            '<div class="row-main"><div class="row-title">' + titulo + '</div>' + (sub ? '<div class="row-sub">' + sub + '</div>' : '') + '</div></button>';
    }

    function timeDoJogador(idJogador) {
        var achou = null;
        J.times.forEach(function (t) {
            t.jogadores.forEach(function (p) { if (p.id_jogador === idJogador) { achou = t; } });
        });
        return achou;
    }

    function abreMover(idJogador, nome) {
        moverJogador = idJogador;
        $('#tituloMover').text(nome.split(' ')[0]);

        var h = '<div class="inset-list">';
        var idx = -1;
        J.fila.forEach(function (p, i) { if (p.id_jogador === idJogador) { idx = i; } });
        var meuTime = idx >= 0 ? null : timeDoJogador(idJogador);
        var livre = !J.partida_atual; // com partida em andamento, só a lista de espera muda

        if (idx >= 0) {
            var ultimo = idx === J.fila.length - 1;
            h += opcaoMover('data-dir="inicio"', 'Primeiro da lista', 'entra no próximo time', idx === 0) +
                opcaoMover('data-dir="subir"', 'Subir uma posição', idx > 0 ? 'passa para ' + (idx) + 'º' : '', idx === 0) +
                opcaoMover('data-dir="descer"', 'Descer uma posição', !ultimo ? 'passa para ' + (idx + 2) + 'º' : '', ultimo) +
                opcaoMover('data-dir="fim"', 'Último da lista', '', ultimo);
        } else if (livre) {
            h += opcaoMover('data-tirar="1"', 'Não vai jogar: tirar do time',
                J.fila.length ? esc(J.fila[0].nome) + ' (1º da lista) entra no lugar e ele passa a ser o 1º da lista' : 'ele passa a ser o 1º da lista', false);
            h += opcaoMover('data-dir="fila"', 'Tirar da quadra', 'vai para o fim da lista de espera', false);
        }
        if (J.aberto && (idx >= 0 || meuTime)) {
            var subLes = idx >= 0 ? 'sai da lista até ser desmarcado'
                : (J.fila.length ? esc(J.fila[0].nome) + ' (1º da lista) entra no lugar' : 'sai do time (a lista está vazia)') + '; fica fora até ser desmarcado';
            h += opcaoMover('data-contundido="1"', 'Contundido (machucou)', subLes, false);
        }
        if (livre) {
            J.times.forEach(function (t) {
                if (meuTime && meuTime.id === t.id) { return; }
                h += opcaoMover('data-time="' + t.id + '"', (meuTime ? 'Passar para o ' : 'Colocar no ') + esc(t.nome),
                    'colete ' + esc(t.colete_nome) + ', fica com ' + nomeTime(t.jogadores.length + 1), false);
            });
        }
        if (!(meuTime && J.partida_atual)) {
            h += opcaoMover('data-trocar="1"', 'Trocar de lugar com…', 'cada um fica no lugar do outro', false);
        }
        h += '</div>';
        $('#listaMover').html(h);
        abrirFolha('#modalMover');
    }

    // Segunda tela da folha: com quem trocar (outros times e a lista de espera).
    function listaTroca() {
        var h = '';
        var meuTime = timeDoJogador(moverJogador);
        var linha = function (p, sub) {
            return opcaoMover('data-com="' + p.id_jogador + '"', esc(p.nome), sub, false);
        };

        if (!J.partida_atual) {
            J.times.forEach(function (t) {
                if (meuTime && meuTime.id === t.id) { return; }
                var itens = t.jogadores.filter(function (p) { return p.id_jogador !== moverJogador; });
                if (!itens.length) { return; }
                h += '<div class="sec-title">' + esc(t.nome) + ' · colete ' + esc(t.colete_nome) + '</div><div class="inset-list">';
                itens.forEach(function (p) { h += linha(p, ''); });
                h += '</div>';
            });
        }

        var fila = J.fila.filter(function (p) { return p.id_jogador !== moverJogador; });
        if (fila.length && !(meuTime && J.partida_atual)) {
            h += '<div class="sec-title">Lista de espera</div><div class="inset-list">';
            fila.forEach(function (p) { h += linha(p, p.posicao + 'º da lista'); });
            h += '</div>';
        }

        if (!h) {
            h = '<div class="inset-list"><div class="row-empty">Não há com quem trocar agora.</div></div>';
        }
        if (J.partida_atual) {
            h += '<div class="sec-foot">Com a partida em andamento, só dá para trocar com quem está na lista de espera.</div>';
        }
        $('#listaMover').html(h);
    }

    $('#listaMover').on('click', '[data-dir]:not([disabled])', function () {
        var dir = String($(this).data('dir'));
        $('#modalMover').modal('hide');
        chama('fila_mover', { id_jogador: moverJogador, direcao: dir });
    });

    $('#listaMover').on('click', '[data-time]:not([disabled])', function () {
        var idTime = $(this).data('time');
        $('#modalMover').modal('hide');
        chama('mover_para_time', { id_jogador: moverJogador, id_time: idTime }, aviso);
    });

    $('#listaMover').on('click', '[data-trocar]', listaTroca);

    $('#listaMover').on('click', '[data-tirar]', function () {
        $('#modalMover').modal('hide');
        chama('tirar_do_time', { id_jogador: moverJogador }, aviso);
    });

    $('#listaMover').on('click', '[data-contundido]', function () {
        $('#modalMover').modal('hide');
        chama('contundido', { id_jogador: moverJogador, marcar: 1 }, aviso);
    });

    $('#listaMover').on('click', '[data-com]', function () {
        var outro = $(this).data('com');
        $('#modalMover').modal('hide');
        chama('trocar', { id_jogador: moverJogador, id_outro: outro }, aviso);
    });

    // ---------- montar os times à mão ----------
    function desenhaMontar() {
        var times = J.times;
        var h = '<div class="sec-foot" style="padding-top:0">Toque no colete de cada jogador. Quem não for para um time fica na lista de espera, na ordem em que está.</div>';

        h += '<div class="inset-list">';
        times.forEach(function (t) {
            var n = t.jogadores.length;
            h += '<div class="row-item">' + dot(t.cor) + '<div class="row-main"><div class="row-title">' + esc(t.colete_nome) + '</div></div>' +
                '<div class="row-end"><span class="chip' + (n === J.jogadores_por_time ? ' verde' : (n > J.jogadores_por_time ? ' laranja' : '')) + '">' + n + ' de ' + J.jogadores_por_time + '</span></div></div>';
        });
        h += '</div>';

        var botoes = function (p, ondeEsta) {
            var b = '';
            times.forEach(function (t) {
                var aqui = ondeEsta === t.id;
                b += '<button type="button" class="btn-ios peq' + (aqui ? '' : ' sec') + '"' +
                    (aqui ? ' style="background:' + esc(t.cor) + ';border-color:' + esc(t.cor) + ';color:#fff" aria-pressed="true"' : ' aria-pressed="false"') +
                    ' data-montar="' + p.id_jogador + '" data-para="' + t.id + '">' + esc(t.colete_nome) + '</button>';
            });
            b += '<button type="button" class="btn-ios peq' + (ondeEsta === 0 ? ' cinza' : ' sec') + '" aria-pressed="' + (ondeEsta === 0) + '"' +
                ' data-montar="' + p.id_jogador + '" data-para="0">Lista</button>';
            return '<div class="btn-row" style="gap:6px;flex-wrap:wrap;justify-content:flex-end">' + b + '</div>';
        };
        var linha = function (p, ondeEsta, sub) {
            return '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(p.nome) + '</div>' +
                (sub ? '<div class="row-sub">' + sub + '</div>' : '') + '</div><div class="row-end">' + botoes(p, ondeEsta) + '</div></div>';
        };

        times.forEach(function (t) {
            h += '<div class="sec-title">' + esc(t.nome) + ' · colete ' + esc(t.colete_nome) + '</div><div class="inset-list">';
            if (t.jogadores.length) {
                t.jogadores.forEach(function (p) { h += linha(p, t.id, ''); });
            } else {
                h += '<div class="row-empty">Ninguém ainda.</div>';
            }
            h += '</div>';
        });

        h += '<div class="sec-title">Lista de espera</div><div class="inset-list">';
        if (J.fila.length) {
            J.fila.forEach(function (p) { h += linha(p, 0, p.posicao + 'º da lista'); });
        } else {
            h += '<div class="row-empty">Ninguém na lista.</div>';
        }
        h += '</div>';

        var doisSairam = J.proxima && J.proxima.ultima && J.proxima.ultima.saem_os_dois;
        if (times.length < 2 && !J.partida_atual) {
            h += doisSairam
                ? '<button type="button" class="btn-ios sec bloco mt-3" data-montar-entra="1">Montar os dois times que entram</button>' +
                  '<div class="sec-foot">Saíram os dois times, e os próximos saem dos primeiros da lista. Com isso eles ficam vazios, cada um com um colete, e você escolhe quem entra.</div>'
                : '<button type="button" class="btn-ios sec bloco mt-3" data-montar-entra="1">Montar também o time que entra</button>' +
                  '<div class="sec-foot">Hoje o próximo time sai dos primeiros da lista. Com isso ele fica vazio, com o colete livre, e você escolhe quem entra.</div>';
        }

        if (J.tem_partidas && !J.partida_atual && (times.length === 2 || (doisSairam && times.length))) {
            h += '<button type="button" class="btn-ios sec bloco mt-3" data-desfazer-entra="1">' + (doisSairam ? 'Próximos times voltam a sair da lista' : 'Próximo time volta a sair da lista') + '</button>' +
                '<div class="sec-foot">Desfaz ' + (doisSairam ? 'os times montados' : 'o time montado') + ' à mão: quem estava ' + (doisSairam ? 'neles' : 'nele') + ' volta para o começo da lista.</div>';
        }

        var temGente = times.some(function (t) { return t.jogadores.length > 0; });
        if (temGente) {
            h += '<button type="button" class="btn-ios perigo bloco mt-3" data-esvaziar="1">Esvaziar os times</button>' +
                '<div class="sec-foot">Todos os jogadores dos times voltam para o começo da lista, e você escolhe de novo.</div>';
        }
        $('#listaMontar').html(h);
    }

    function chamaMontar(acao, dados) {
        chama(acao, dados, function () {
            if (J.partida_atual) { $('#modalMontar').modal('hide'); return; }
            desenhaMontar();
        });
    }

    $('#listaMontar').on('click', '[data-montar][aria-pressed=false]', function () {
        var idJogador = $(this).data('montar');
        var para = parseInt($(this).data('para'), 10);
        if (para) {
            chamaMontar('mover_para_time', { id_jogador: idJogador, id_time: para });
        } else {
            chamaMontar('fila_mover', { id_jogador: idJogador, direcao: 'fila' });
        }
    });

    $('#listaMontar').on('click', '[data-montar-entra]', function () {
        chamaMontar('montar_time_entra', {});
    });

    $('#listaMontar').on('click', '[data-desfazer-entra]', function () {
        chamaMontar('desfazer_time_entra', {});
    });

    $('#listaMontar').on('click', '[data-esvaziar]', function () {
        confirmar('Esvaziar os times? Todos voltam para o começo da lista de espera e você monta os times de novo.', 'Esvaziar', true, function () {
            chamaMontar('esvaziar_times', {});
        });
    });

    // ---------- fechar jogo ----------
    function quantosPagam() {
        var n = jogadoresEmTimes();
        return n > 0 ? n : J.chegaram;
    }

    function atualizaPreview() {
        var qtd = Math.max(0, parseInt($('#fGolQtd').val(), 10) || 0);
        $('#linhaFGolValor').toggleClass('hidden', !qtd);
        var goleiros = qtd * lerMoeda($('#fGolValor').val());
        var v = lerMoeda($('#fValor').val()) + goleiros;
        var n = quantosPagam();
        if (!v || v <= 0 || !n) { $('#fPreview').html('Dividido igualmente entre quem jogou (' + nomeTime(n) + ').'); return; }
        var por = Math.ceil(Math.round(v * 100) / n) / 100;
        $('#fPreview').html('<b>' + moeda(por) + '</b> por jogador (' + nomeTime(n) + ')' +
            (goleiros ? ', total ' + moeda(v) + ' com os goleiros' : '') + '. Arredonda para cima para a quadra não ficar no prejuízo.');
    }

    function abreFinalizar() {
        var atual = J.fechamento ? J.fechamento.valor_total : (J.arena && J.arena.valor > 0 ? J.arena.valor : '');
        $('#fValor').val(valorCampoMoeda(atual));
        $('#fGolQtd').val(J.goleiros.qtd || '');
        $('#fGolValor').val(valorCampoMoeda(J.goleiros.valor));
        $('#tituloFinalizar').text(J.fechamento ? 'Corrigir valor' : 'Fechar jogo');
        atualizaPreview();
        var semTime = J.sem_time ? J.sem_time.length : 0;
        $('#fAviso').text(semTime ? semTime + (semTime === 1 ? ' jogador chegou' : ' jogadores chegaram') + ' e não entrou em nenhum time, por isso não será cobrado.' : '');
        abrirFolha('#modalFinalizar');
        if (!J.pix_configurado) { $('#erroFinalizar').text('Cadastre a chave Pix do grupo (Grupo › Ajustes) antes de gerar o código.'); }
    }

    // Delegado (depois do de app.js): roda com a máscara já aplicada.
    $(document).on('input', '#fValor, #fGolQtd, #fGolValor', atualizaPreview);
    $('#modalFinalizar').on('shown.bs.modal', function () { $('#fValor').trigger('focus').select(); });

    $('#formFinalizar').on('submit', function (e) {
        e.preventDefault();
        $('#erroFinalizar').text('');
        comTrava($('#formFinalizar button[type=submit]'),
            api('jogo', 'finalizar', {
                id: JOGO_ID, valor_total: $('#fValor').val(), goleiros_qtd: $('#fGolQtd').val() || 0,
                goleiros_valor: $('#fGolValor').val(), goleiros_nomes: J.goleiros.nomes.join(', ')
            }, { silencioso: true }))
            .done(function (res) {
                J = res.jogo;
                $('#modalFinalizar').modal('hide');
                alertTop('success', res.mensagem);
                render();
                window.scrollTo({ top: 0, behavior: 'smooth' });
            })
            .fail(function (xhr) { $('#erroFinalizar').text((xhr.responseJSON || {}).error || 'Não foi possível fechar o jogo.'); });
    });

    // ---------- goleiros contratados ----------
    function abreGoleiros() {
        $('#gQtd').val(J.goleiros.qtd);
        $('#gValor').val(valorCampoMoeda(J.goleiros.valor));
        $('#gNomes').val(J.goleiros.nomes.join(', '));
        $('#erroGoleiros').text('');
        abrirFolha('#modalGoleiros');
    }

    $('#formGoleiros').on('submit', function (e) {
        e.preventDefault();
        $('#erroGoleiros').text('');
        var dados = Object.fromEntries(new FormData(this));
        dados.id = JOGO_ID;
        comTrava($('#formGoleiros button[type=submit]'), api('jogo', 'goleiros', dados, { silencioso: true }))
            .done(function (res) {
                J = res.jogo;
                $('#modalGoleiros').modal('hide');
                alertTop('success', res.mensagem);
                render();
            })
            .fail(function (xhr) { $('#erroGoleiros').text((xhr.responseJSON || {}).error || 'Não foi possível salvar.'); });
    });

    // ---------- editar / sem jogo ----------
    $('#btnEditarJogo').on('click', function () {
        $('#eData').val(J.data);
        $('#eHora').val(J.hora);
        $('#ePorTime').val(J.jogadores_por_time);
        var h = '<option value="">Sem arena</option>';
        ARENAS.forEach(function (a) {
            h += '<option value="' + a.id + '"' + (J.id_arena === a.id ? ' selected' : '') + '>' + esc(a.nome) + '</option>';
        });
        $('#eArena').html(h);
        $('#btnExcluirJogo').toggleClass('hidden', J.situacao !== 'agendado');
        abrirFolha('#modalEditar');
    });

    $('#formEditar').on('submit', function (e) {
        e.preventDefault();
        $('#erroEditar').text('');
        var dados = Object.fromEntries(new FormData(this));
        dados.id = JOGO_ID;
        comTrava($('#formEditar button[type=submit]'), api('jogo', 'editar', dados, { silencioso: true }))
            .done(function (res) { J = res.jogo; $('#modalEditar').modal('hide'); alertTop('success', res.mensagem); render(); })
            .fail(function (xhr) { $('#erroEditar').text((xhr.responseJSON || {}).error || 'Não foi possível salvar.'); });
    });

    $('#btnSemJogo').on('click', function () {
        $('#modalEditar').one('hidden.bs.modal', function () { $('#sMotivo').val(''); abrirFolha('#modalSemJogo'); }).modal('hide');
    });
    $('#modalSemJogo').on('shown.bs.modal', function () { $('#sMotivo').trigger('focus'); });
    $('#formSemJogo').on('submit', function (e) {
        e.preventDefault();
        $('#modalSemJogo').modal('hide');
        chama('cancelar', { motivo: $('#sMotivo').val() }, function (r) { alertTop('success', r.mensagem); });
    });

    $('#btnExcluirJogo').on('click', function () {
        $('#modalEditar').one('hidden.bs.modal', function () {
            confirmar('Excluir este jogo e as confirmações dele?', 'Excluir jogo', true, excluirJogo);
        }).modal('hide');
    });
});
