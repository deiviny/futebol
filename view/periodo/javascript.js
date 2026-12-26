/* Relatório do grupo por período: presença, desempenho, jogos e cobrança */
$(function () {
    var R = null;
    var aba = 'presenca';
    var pedido = 0;

    function plural(n, um, varios) { return n + ' ' + (n === 1 ? um : varios); }
    function virgula(n) { return String(n).replace('.', ','); }
    function iso(d) {
        return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    }

    function atalho(tipo) {
        var hoje = new Date(), de, ate;
        if (tipo === 'mes_passado') {
            de = new Date(hoje.getFullYear(), hoje.getMonth() - 1, 1);
            ate = new Date(hoje.getFullYear(), hoje.getMonth(), 0);
        } else if (tipo === '3m') {
            de = new Date(hoje.getFullYear(), hoje.getMonth() - 2, 1);
            ate = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        } else if (tipo === 'ano') {
            de = new Date(hoje.getFullYear(), 0, 1);
            ate = new Date(hoje.getFullYear(), 11, 31);
        } else {
            de = new Date(hoje.getFullYear(), hoje.getMonth(), 1);
            ate = new Date(hoje.getFullYear(), hoje.getMonth() + 1, 0);
        }
        $('#perDe').val(iso(de));
        $('#perAte').val(iso(ate));
    }

    function carregar() {
        var de = $('#perDe').val(), ate = $('#perAte').val();
        if (!de || !ate) { return; }
        var meu = ++pedido;
        $('#perConteudo').html('<div class="carregando"><span class="spin"></span>Carregando…</div>');
        api('periodo', 'carregar', { id_grupo: GRUPO_ID, de: de, ate: ate }, { silencioso: true }).done(function (res) {
            if (meu !== pedido) { return; }
            R = res.relatorio;
            document.title = 'Relatório · ' + R.grupo.nome + ' · Futebol';
            $('#perSub').text(R.grupo.nome + ' · ' + R.periodo.de_fmt + ' a ' + R.periodo.ate_fmt);
            render();
        }).fail(function (xhr) {
            if (meu !== pedido) { return; }
            var msg = (xhr.responseJSON || {}).error || 'Não foi possível carregar o relatório.';
            $('#perConteudo').html('<div class="empty"><h3>Relatório indisponível</h3><p>' + esc(msg) + '</p></div>');
        });
    }

    // ---------- desenho ----------
    function render() {
        var T = R.totais;
        var h = '<div class="stat-row mt-3">' +
            '<div class="stat"><b>' + T.jogos + '</b><small>Jogos</small></div>' +
            '<div class="stat"><b>' + virgula(T.media_presentes) + '</b><small>Média por jogo</small></div>' +
            '<div class="stat"><b>' + T.jogadores_diferentes + '</b><small>Jogadores</small></div></div>' +
            '<div class="stat-row">' +
            '<div class="stat"><b>' + T.partidas + '</b><small>Partidas</small></div>' +
            '<div class="stat"><b>' + T.gols + '</b><small>Gols</small></div>' +
            '<div class="stat"><b>' + T.cancelados + '</b><small>Sem jogo</small></div></div>';

        if (!T.jogos) {
            $('#perConteudo').html(h + '<div class="empty"><h3>Nenhum jogo realizado no período</h3><p>Escolha outro período. Contam os jogos em que alguém chegou, jogou ou foi cobrado.</p></div>' + secJogos());
            return;
        }

        h += '<div class="segmented mt-3 rel-abas" id="perAbas">' +
            ['presenca:Presença', 'desempenho:Desempenho', 'jogos:Jogos', 'cobranca:Cobrança', 'texto:Texto'].map(function (x) {
                var p = x.split(':');
                return '<button type="button" data-aba="' + p[0] + '" class="' + (aba === p[0] ? 'ativo' : '') + '">' + p[1] + '</button>';
            }).join('') + '</div>';

        h += secao('presenca', secPresenca()) + secao('desempenho', secDesempenho()) + secao('jogos', secJogos()) +
            secao('cobranca', secCobranca()) + secao('texto', secTexto());
        $('#perConteudo').html(h);
    }

    function secao(nome, html) {
        return '<section class="rel-sec" data-sec="' + nome + '"' + (aba === nome ? '' : ' hidden') + '>' + html + '</section>';
    }

    function chipProb(j) {
        return j.problematico ? ' <span class="chip vermelho" title="' + esc(j.problematico_motivo || 'Marcado pelos admins') + '">Problemático</span>' : '';
    }

    // ----- presença -----
    function secPresenca() {
        var foram = R.jogadores.filter(function (j) { return j.foi > 0; });
        var nunca = R.jogadores.filter(function (j) { return j.foi === 0; });
        var faltosos = R.jogadores.filter(function (j) { return j.faltou > 0; })
            .sort(function (a, b) { return b.faltou - a.faltou || a.nome.localeCompare(b.nome, 'pt-BR'); });

        var h = '<div class="sec-title">Quem foi (' + foram.length + ')</div><div class="inset-list">';
        foram.forEach(function (j) {
            var partes = [plural(j.foi, 'jogo', 'jogos') + ' de ' + R.totais.jogos];
            if (j.faltou) { partes.push('faltou ' + plural(j.faltou, 'vez', 'vezes') + ' depois de confirmar'); }
            if (j.recusou) { partes.push('avisou que não ia ' + plural(j.recusou, 'vez', 'vezes')); }
            if (j.ultimo_jogo_fmt) { partes.push('último: ' + j.ultimo_jogo_fmt); }
            h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(j.nome) + chipProb(j) + (j.ativo ? '' : ' <span class="chip">Inativo</span>') + '</div>' +
                '<div class="row-sub wrap">' + esc(partes.join(' · ')) + '</div>' +
                '<div class="per-barra"><i style="width:' + j.presenca + '%"></i></div></div>' +
                '<div class="per-num">' + j.presenca + '%<small>presença</small></div></div>';
        });
        h += '</div><div class="sec-foot">Foi = chegou, jogou alguma partida ou entrou na cobrança. Presença = jogos em que foi sobre os ' + plural(R.totais.jogos, 'jogo realizado', 'jogos realizados') + ' no período.</div>';

        if (faltosos.length) {
            h += '<div class="sec-title">Confirmaram e não foram</div><div class="inset-list">';
            faltosos.forEach(function (j) {
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(j.nome) + chipProb(j) + '</div>' +
                    '<div class="row-sub">Foi a ' + plural(j.foi, 'jogo', 'jogos') + '</div></div>' +
                    '<div class="per-num" style="color:var(--red)">' + j.faltou + '<small>' + (j.faltou === 1 ? 'falta' : 'faltas') + '</small></div></div>';
            });
            h += '</div>';
        }

        if (nunca.length) {
            h += '<div class="sec-title">Ativos que não foram nenhuma vez (' + nunca.length + ')</div><div class="inset-list">';
            nunca.forEach(function (j) {
                var partes = [];
                if (j.faltou) { partes.push('confirmou e faltou ' + plural(j.faltou, 'vez', 'vezes')); }
                if (j.recusou) { partes.push('avisou que não ia ' + plural(j.recusou, 'vez', 'vezes')); }
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(j.nome) + chipProb(j) + '</div>' +
                    (partes.length ? '<div class="row-sub">' + esc(partes.join(' · ')) + '</div>' : '<div class="row-sub">Não respondeu</div>') + '</div></div>';
            });
            h += '</div>';
        }
        return h;
    }

    // ----- desempenho -----
    function secDesempenho() {
        var lista = R.jogadores.filter(function (j) { return j.partidas > 0; }).sort(function (a, b) {
            return b.gols - a.gols || b.assistencias - a.assistencias || b.vitorias - a.vitorias || a.nome.localeCompare(b.nome, 'pt-BR');
        });
        if (!lista.length) {
            return '<div class="empty"><h3>Sem partidas encerradas</h3><p>O desempenho aparece quando as partidas têm placar marcado.</p></div>';
        }
        var h = '<div class="inset-list mt-3">';
        lista.forEach(function (j, i) {
            h += '<div class="row-item"><div class="rank-pos' + (i < 3 && j.gols > 0 ? ' top' : '') + '">' + (i + 1) + '</div>' +
                '<div class="row-main"><div class="row-title">' + esc(j.nome) + '</div>' +
                '<div class="row-sub wrap">' + plural(j.partidas, 'partida', 'partidas') + ' · ' + j.vitorias + 'V ' + j.empates + 'E ' + j.derrotas + 'D · ' + j.aproveitamento + '%' +
                (j.assistencias ? ' · ' + plural(j.assistencias, 'assistência', 'assistências') : '') +
                (j.gols_contra ? ' · ' + plural(j.gols_contra, 'gol contra', 'gols contra') : '') + '</div></div>' +
                '<div class="rank-gols">' + j.gols + '<small>gol' + (j.gols === 1 ? '' : 's') + '</small></div></div>';
        });
        return h + '</div><div class="sec-foot">Ordenado por gols, assistências e vitórias. Aproveitamento = pontos (vitória 3, empate 1) sobre o total possível.</div>';
    }

    // ----- jogos -----
    function secJogos() {
        if (!R.jogos.length) { return ''; }
        var rotulo = { realizado: '', cancelado: 'Sem jogo', agendado: 'Agendado', sem_registro: 'Sem registro no app' };
        var h = '<div class="sec-title">Jogos do período (' + R.jogos.length + ')</div><div class="inset-list">';
        R.jogos.forEach(function (g) {
            var sub;
            if (g.estado === 'realizado') {
                var partes = [plural(g.presentes, 'jogador', 'jogadores')];
                if (g.partidas) { partes.push(plural(g.partidas, 'partida', 'partidas') + ' · ' + plural(g.gols, 'gol', 'gols')); }
                if (g.cobrados) { partes.push(moeda(g.valor_por_jogador) + ' cada · ' + g.pagos + ' de ' + g.cobrados + ' pagaram'); }
                if (g.faltaram.length) { partes.push('confirmaram e faltaram: ' + g.faltaram.join(', ')); }
                sub = partes.join(' · ');
            } else {
                sub = rotulo[g.estado] + (g.motivo_cancelamento ? ' · ' + g.motivo_cancelamento : '');
            }
            var link = g.partidas ? '?tela=relatorio&id=' + g.id : '?tela=jogo&id=' + g.id;
            h += '<a class="row-item tappable" href="' + link + '" style="color:inherit;text-decoration:none' + (g.estado === 'realizado' ? '' : ';opacity:.6') + '">' +
                '<div class="row-main"><div class="row-title">' + esc(g.data_fmt) + (g.arena_nome ? ' · ' + esc(g.arena_nome) : '') + '</div>' +
                '<div class="row-sub wrap">' + esc(sub) + '</div></div>' +
                '<div class="row-end">' + (g.estado === 'realizado' ? '<span class="per-num">' + g.presentes + '<small>foram</small></span>' : chipSituacao(g.situacao)) + ICONES.seta + '</div></a>';
        });
        return h + '</div>';
    }

    // ----- cobrança -----
    function secCobranca() {
        var T = R.totais;
        var h = '<div class="stat-row mt-3">' +
            '<div class="stat"><b style="font-size:22px">' + moeda(T.cobrado) + '</b><small>Cobrado</small></div>' +
            '<div class="stat"><b style="font-size:22px">' + moeda(T.recebido) + '</b><small>Recebido</small></div>' +
            '<div class="stat"><b style="font-size:22px;' + (T.em_aberto > 0 ? 'color:var(--red)' : '') + '">' + moeda(T.em_aberto) + '</b><small>Em aberto</small></div></div>' +
            '<div class="sec-foot">Quadra ' + moeda(T.quadra) + (T.goleiros ? ' + goleiros ' + moeda(T.goleiros) : '') + ' nos jogos fechados do período.</div>';

        var devendo = R.jogadores.filter(function (j) { return j.em_aberto > 0; })
            .sort(function (a, b) { return b.em_aberto - a.em_aberto || a.nome.localeCompare(b.nome, 'pt-BR'); });
        if (devendo.length) {
            h += '<div class="sec-title">Pagamentos em aberto (' + devendo.length + ')</div><div class="inset-list">';
            devendo.forEach(function (j) {
                var jogos = j.jogos_em_aberto.map(function (g) { return g.data_fmt; }).join(', ');
                h += '<div class="row-item"><div class="row-main"><div class="row-title">' + esc(j.nome) + chipProb(j) + '</div>' +
                    '<div class="row-sub wrap">' + esc(plural(j.jogos_em_aberto.length, 'jogo', 'jogos') + ': ' + jogos) + '</div></div>' +
                    '<div class="row-end"><b style="color:var(--red)">' + moeda(j.em_aberto) + '</b>' +
                    (j.whatsapp ? '<a class="btn-ios peq verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(mensagemCobranca(j), j.whatsapp)) + '">Cobrar</a>' : '') +
                    '</div></div>';
            });
            h += '</div><div class="sec-foot">“Cobrar” abre o WhatsApp do jogador com os jogos e o total. Para marcar como pago, abra o jogo.</div>';
        } else if (T.cobrado > 0) {
            h += '<div class="empty"><h3>Tudo pago</h3><p>Ninguém está devendo nos jogos do período.</p></div>';
        }
        return h;
    }

    function mensagemCobranca(j) {
        var linhas = j.jogos_em_aberto.map(function (g) { return '• ' + g.data_fmt + ': ' + moeda(g.valor); });
        return 'Oi, ' + j.nome.split(' ')[0] + '! Tudo bem?\n\n' +
            'Ficou em aberto o futebol (' + R.grupo.nome + '):\n' + linhas.join('\n') + '\n' +
            'Total: *' + moeda(j.em_aberto) + '*\n\n' +
            'Quando puder, me mande o comprovante. Obrigado!';
    }

    // ----- texto para WhatsApp -----
    function textoRelatorio() {
        var T = R.totais;
        var t = ['⚽ *' + R.grupo.nome + '* — ' + R.periodo.de_fmt + ' a ' + R.periodo.ate_fmt, ''];
        t.push(plural(T.jogos, 'jogo', 'jogos') + ' · média de ' + virgula(T.media_presentes) + ' por jogo · ' + plural(T.partidas, 'partida', 'partidas') + ' · ' + plural(T.gols, 'gol', 'gols'));

        var foram = R.jogadores.filter(function (j) { return j.foi > 0; });
        if (foram.length) {
            t.push('');
            t.push('*Presença* (jogos de ' + T.jogos + ')');
            foram.forEach(function (j) { t.push(j.nome + ' — ' + j.foi + (j.faltou ? ' (faltou ' + j.faltou + ' depois de confirmar)' : '')); });
        }

        var art = R.jogadores.filter(function (j) { return j.gols > 0; })
            .sort(function (a, b) { return b.gols - a.gols || a.nome.localeCompare(b.nome, 'pt-BR'); });
        if (art.length) {
            t.push('');
            t.push('*Artilheiros*');
            art.forEach(function (j) { t.push(j.nome + ' — ' + plural(j.gols, 'gol', 'gols')); });
        }

        var garcons = R.jogadores.filter(function (j) { return j.assistencias > 0; })
            .sort(function (a, b) { return b.assistencias - a.assistencias || a.nome.localeCompare(b.nome, 'pt-BR'); });
        if (garcons.length) {
            t.push('');
            t.push('*Assistências*');
            garcons.forEach(function (j) { t.push(j.nome + ' — ' + j.assistencias); });
        }
        return t.join('\n');
    }

    function secTexto() {
        return '<div class="card-ios mt-3"><div class="pix-box" style="max-height:none;user-select:text;font-family:inherit;font-size:14px;white-space:pre-wrap">' + esc(textoRelatorio()) + '</div>' +
            '<div class="btn-row mt-3"><button type="button" class="btn-ios sec" id="btnCopiarPer">Copiar texto</button>' +
            '<a class="btn-ios verde" target="_blank" rel="noopener" href="' + esc(whatsappLink(textoRelatorio())) + '">Enviar no WhatsApp</a></div></div>' +
            '<div class="sec-foot">O texto não mostra cobranças nem quem foi marcado como problemático.</div>';
    }

    // ---------- eventos ----------
    $('#segAtalho').on('click', 'button', function () {
        $('#segAtalho button').removeClass('ativo');
        $(this).addClass('ativo');
        atalho(String($(this).data('valor')));
        carregar();
    });
    $('#perDe, #perAte').on('change', function () {
        $('#segAtalho button').removeClass('ativo');
        carregar();
    });
    $('#perConteudo').on('click', '#perAbas button', function () {
        aba = String($(this).data('aba'));
        $('#perAbas button').removeClass('ativo');
        $(this).addClass('ativo');
        $('.rel-sec').each(function () { $(this).prop('hidden', $(this).data('sec') !== aba); });
    });
    $('#perConteudo').on('click', '#btnCopiarPer', function () { copiar(textoRelatorio(), 'Texto copiado'); });
    $('#btnImprimir').on('click', function () { window.print(); });

    atalho('mes');
    carregar();
});
