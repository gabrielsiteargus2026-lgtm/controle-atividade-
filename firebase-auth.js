// ================================================================
// 🔐 GERENCIAMENTO DE AUTENTICAÇÃO COM FIREBASE
// ================================================================

let usuarioAtual = null;
const SESSION_EXPIRATION_KEY = 'controleAtividadeSessaoExpiraEm';
let sessionTimeoutId = null;

function getSessionExpiration() {
    const value = localStorage.getItem(SESSION_EXPIRATION_KEY);
    return value ? Number(value) : null;
}

function setSessionExpiration() {
    const now = new Date();
    const expiresAt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 8, 15, 0, 0);
    if (now.getTime() >= expiresAt.getTime()) {
        expiresAt.setDate(expiresAt.getDate() + 1);
    }

    localStorage.setItem(SESSION_EXPIRATION_KEY, String(expiresAt.getTime()));
    console.log('Sessão expira em:', expiresAt.toLocaleString());
}

function clearSessionExpiration() {
    localStorage.removeItem(SESSION_EXPIRATION_KEY);
    if (sessionTimeoutId) {
        clearTimeout(sessionTimeoutId);
        sessionTimeoutId = null;
    }
}

function isSessionExpired() {
    const expiresAt = getSessionExpiration();
    return expiresAt !== null && Date.now() >= expiresAt;
}

function scheduleSessionExpiration() {
    if (sessionTimeoutId) {
        clearTimeout(sessionTimeoutId);
    }

    const expiresAt = getSessionExpiration();
    if (!expiresAt) {
        return;
    }

    const delay = expiresAt - Date.now();
    if (delay <= 0) {
        handleSessionExpired();
        return;
    }

    sessionTimeoutId = setTimeout(handleSessionExpired, delay);
}

function handleSessionExpired() {
    console.log('Sessão expirada às 08:15. Fazendo logout automático.');
    clearSessionExpiration();
    if (window.auth) {
        window.auth.signOut().then(() => {
            window.location.href = 'login.html';
        }).catch(error => {
            console.error('Erro ao encerrar sessão expirada:', error);
            window.location.href = 'login.html';
        });
    } else {
        window.location.href = 'login.html';
    }
}

/**
 * Inicializar autenticação e redirecionar se não estiver logado
 * Use esta função nas páginas que requerem autenticação
 */
function inicializarAutenticacao() {
    if (!window.auth) {
        console.error('Firebase Auth não inicializado');
        return;
    }

    verificarAutenticacao();
}

/**
 * Verificar estado de autenticação do usuário
 */
function verificarAutenticacao() {
    window.auth.onAuthStateChanged(user => {
        if (user) {
            if (isSessionExpired()) {
                console.log('Sessão expirada detectada na verificação de autenticação.');
                handleSessionExpired();
                return;
            }

            usuarioAtual = {
                uid: user.uid,
                email: user.email,
                nome: user.displayName || 'Usuário',
                emailVerificado: user.emailVerified
            };
            
            console.log('Usuário autenticado:', usuarioAtual.email);
            scheduleSessionExpiration();
            
            // Chamar callback se existir
            if (typeof onUsuarioAutenticado === 'function') {
                onUsuarioAutenticado(usuarioAtual);
            }
        } else {
            console.warn('Usuário não autenticado. Redirecionando para login...');
            // Redirecionar para login
            window.location.href = 'login.html';
        }
    });
}

/**
 * Fazer logout do usuário
 */
function fazerLogout() {
    if (confirm('Tem certeza que deseja sair?')) {
        clearSessionExpiration();
        auth.signOut()
            .then(() => {
                console.log('✅ Logout realizado');
                usuarioAtual = null;
                window.location.href = 'login.html';
            })
            .catch(error => {
                console.error('❌ Erro ao fazer logout:', error);
            });
    }
}

/**
 * Obter usuário atualmente autenticado
 */
function obterUsuarioAtual() {
    return usuarioAtual;
}

/**
 * Obter token de autenticação (útil para chamadas de API)
 */
async function obterTokenAutenticacao() {
    if (auth && auth.currentUser) {
        return await auth.currentUser.getIdToken();
    }
    return null;
}

/**
 * Atualizar perfil do usuário
 */
function atualizarPerfilUsuario(dados) {
    if (!auth.currentUser) {
        console.error('❌ Nenhum usuário autenticado');
        return;
    }

    const updates = {};
    
    if (dados.nome) {
        updates.displayName = dados.nome;
    }
    if (dados.fotoPerfil) {
        updates.photoURL = dados.fotoPerfil;
    }

    return auth.currentUser.updateProfile(updates)
        .then(() => {
            if (dados.nome) {
                usuarioAtual.nome = dados.nome;
            }
            console.log('✅ Perfil atualizado');
            return true;
        })
        .catch(error => {
            console.error('❌ Erro ao atualizar perfil:', error);
            return false;
        });
}

/**
 * Mudar senha do usuário
 */
function mudarSenha(senhaAtual, senhaNova) {
    if (!auth.currentUser) {
        console.error('❌ Nenhum usuário autenticado');
        return Promise.reject('Usuário não autenticado');
    }

    // Primeiro, fazer re-autenticação com a senha atual
    const credential = firebase.auth.EmailAuthProvider.credential(
        auth.currentUser.email,
        senhaAtual
    );

    return auth.currentUser.reauthenticateWithCredential(credential)
        .then(() => {
            return auth.currentUser.updatePassword(senhaNova);
        })
        .then(() => {
            console.log('✅ Senha alterada com sucesso');
            return true;
        })
        .catch(error => {
            console.error('❌ Erro ao mudar senha:', error);
            if (error.code === 'auth/wrong-password') {
                throw new Error('Senha atual incorreta');
            }
            throw error;
        });
}

/**
 * Resetar senha por email
 */
function resetarSenhaEmail(email) {
    if (!auth) {
        console.error('❌ Firebase Auth não inicializado');
        return Promise.reject('Firebase não configurado');
    }

    return auth.sendPasswordResetEmail(email)
        .then(() => {
            console.log('✅ Email de resetar senha enviado');
            return true;
        })
        .catch(error => {
            console.error('❌ Erro ao enviar email de reset:', error);
            if (error.code === 'auth/user-not-found') {
                throw new Error('Email não encontrado');
            }
            throw error;
        });
}

/**
 * Adicionar campo rastreamento de usuário em atividade
 * Use ao criar/salvar atividades
 */
function adicionarRastreamentoUsuario(atividade) {
    if (!usuarioAtual) {
        console.warn('⚠️ Usuário não autenticado, não é possível rastrear');
        return atividade;
    }

    return {
        ...atividade,
        usuario_id: usuarioAtual.uid,
        email_usuario: usuarioAtual.email,
        nome_usuario: usuarioAtual.nome,
        data_criacao: new Date().toISOString(),
        data_atualizacao: new Date().toISOString()
    };
}

/**
 * Adicionar widget de usuário no topo da página
 * Use após inicializarAutenticacao()
 */
function criarWidgetUsuario(containerId = 'usuarioWidget', fixo = true) {
    if (!usuarioAtual) {
        console.warn('⚠️ Usuário não autenticado');
        return;
    }

    const container = document.getElementById(containerId);
    if (!container) {
        console.warn('⚠️ Container não encontrado:', containerId);
        return;
    }

    const widget = document.createElement('div');
    widget.innerHTML = `
        <style>
            .usuario-widget {
                position: ${fixo ? 'fixed' : 'absolute'};
                top: 15px;
                right: 20px;
                background: transparent;
                border-radius: 8px;
                padding: 0;
                z-index: 999;
                font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
                display: flex;
                align-items: center;
                gap: 12px;
            }

            .usuario-widget-email {
                font-size: 0.75em;
                color: #666;
                margin: 0;
                padding: 0;
                line-height: 1;
                word-break: break-all;
            }

            .usuario-widget-btn {
                padding: 5px 10px;
                font-size: 0.7em;
                background: transparent;
                color: #5b8ec6;
                border: 1px solid #5b8ec6;
                border-radius: 4px;
                cursor: pointer;
                font-weight: 500;
                transition: all 0.2s ease;
                white-space: nowrap;
            }

            .usuario-widget-btn:hover {
                background: #5b8ec6;
                color: white;
                box-shadow: 0 2px 6px rgba(91, 142, 198, 0.3);
            }

            .usuario-widget-btn:active {
                transform: scale(0.98);
            }

            @media (max-width: 768px) {
                .usuario-widget {
                    top: 10px;
                    right: 15px;
                    gap: 8px;
                }

                .usuario-widget-email {
                    font-size: 0.65em;
                }

                .usuario-widget-btn {
                    padding: 4px 8px;
                    font-size: 0.65em;
                }
            }

            @media (max-width: 480px) {
                .usuario-widget {
                    top: 8px;
                    right: 10px;
                    gap: 6px;
                    flex-direction: column;
                    align-items: flex-end;
                }

                .usuario-widget-email {
                    font-size: 0.6em;
                }

                .usuario-widget-btn {
                    padding: 3px 6px;
                    font-size: 0.6em;
                }
            }
        </style>
        <div class="usuario-widget">
            <p class="usuario-widget-email">${usuarioAtual.email || 'Usuário'}</p>
            <button onclick="fazerLogout()" class="usuario-widget-btn">Sair</button>
        </div>
    `;
    container.appendChild(widget);
}

/**
 * Verificar permissões específicas de usuário (pode ser expandido)
 */
function temPermissao(permissao) {
    if (!usuarioAtual) return false;
    
    // Aqui você pode adicionar lógica de permissões mais complexa
    // Por enquanto, retorna true para todos os usuários autenticados
    return true;
}

/**
 * Listar todos os usuários (apenas para admin)
 * Requer regras de segurança apropriadas no Firebase
 */
async function listarUsuarios() {
    if (!db || !usuarioAtual) {
        console.error('❌ Firebase DB não inicializado');
        return [];
    }

    try {
        const snapshot = await db.ref('usuarios').once('value');
        const usuarios = [];
        snapshot.forEach(child => {
            usuarios.push({
                id: child.key,
                ...child.val()
            });
        });
        return usuarios;
    } catch (error) {
        console.error('❌ Erro ao listar usuários:', error);
        return [];
    }
}

/**
 * Obter dados do usuário no banco de dados
 */
async function obterDadosUsuario(uid = null) {
    if (!db) {
        console.error('❌ Firebase DB não inicializado');
        return null;
    }

    const userId = uid || usuarioAtual?.uid;
    if (!userId) {
        console.error('❌ UID não fornecido e usuário não autenticado');
        return null;
    }

    try {
        const snapshot = await db.ref(`usuarios/${userId}`).once('value');
        return snapshot.val();
    } catch (error) {
        console.error('❌ Erro ao obter dados do usuário:', error);
        return null;
    }
}

/**
 * Atualizar dados do usuário no banco de dados
 */
async function atualizarDadosUsuario(dados) {
    if (!db || !usuarioAtual) {
        console.error('❌ Firebase DB não inicializado ou usuário não autenticado');
        return false;
    }

    try {
        await db.ref(`usuarios/${usuarioAtual.uid}`).update({
            ...dados,
            data_atualizacao: new Date().toISOString()
        });
        console.log('✅ Dados do usuário atualizados');
        return true;
    } catch (error) {
        console.error('❌ Erro ao atualizar dados do usuário:', error);
        return false;
    }
}

/**
 * � Registrar atividade do usuário (disponível globalmente)
 */
function registrarAtividadeUsuario(tipo, ticket, descricao, detalhesAdicionais = {}) {
    if (!usuarioAtual) {
        console.warn('❌ Não é possível registrar atividade: nenhum usuário autenticado');
        return;
    }

    // Remover campos de usuário de detalhesAdicionais para evitar sobrescrita
    const { usuario_id, email_usuario, nome_usuario, ...outrosDetalhes } = detalhesAdicionais;

    const registro = {
        timestamp: new Date().toISOString(),
        usuario_id: usuarioAtual.uid,           // ✅ SEMPRE o usuário logado
        email_usuario: usuarioAtual.email,      // ✅ SEMPRE o usuário logado
        nome_usuario: usuarioAtual.nome,        // ✅ SEMPRE o usuário logado
        tipo: tipo, // INICIOU, FINALIZOU, PAUSOU, RETOMOU, LOGIN, LOGOUT, ACESSOU_PAGINA
        ticket: ticket,
        descricao: descricao,
        ...outrosDetalhes // ✅ Usar apenas os detalhes que não são de usuário
    };

    // Carregar registros existentes
    const registrosJSON = localStorage.getItem('registrosAtividades');
    let registros = registrosJSON ? JSON.parse(registrosJSON) : [];
    
    // Adicionar novo registro
    registros.push(registro);
    
    // Salvar no localStorage
    localStorage.setItem('registrosAtividades', JSON.stringify(registros));

    // Tentar salvar no Firebase se disponível
    if (window.FIREBASE_OK && window.db) {
        window.db.ref('registrosAtividades').push(registro).catch(err => {
            console.warn('Erro ao salvar registro de atividade no Firebase:', err);
        });
    }

    console.log('📊 Atividade registrada:', tipo, ticket);
}

/**
 * 🔍 Detectar página atual e retornar nome legível
 */
function obterNomePaginaAtual() {
    const arquivo = window.location.pathname.split('/').pop() || 'index.html';
    const mapaPaginas = {
        'index.html': 'Controle Principal',
        'historico.html': 'Histórico',
        'admin.html': 'Administrador',
        'atividades-usuarios.html': 'Atividades dos Usuários',
        'dashboard-ranking.html': 'Dashboard Ranking',
        'api-ranking.html': 'API Ranking',
        'login.html': 'Login'
    };
    
    return mapaPaginas[arquivo] || arquivo.replace('.html', '').replace('-', ' ');
}

/**
 * 📊 Registrar acesso à página (em vez de LOGIN genérico)
 */
function registrarAcessoPagina() {
    const nomePagina = obterNomePaginaAtual();
    const acao = nomePagina === 'Login' ? 'LOGIN' : 'ACESSOU_PAGINA';
    const descricao = nomePagina === 'Login' 
        ? 'Usuário conectado ao sistema' 
        : `Acessou a página "${nomePagina}"`;
    
    registrarAtividadeUsuario(acao, '-', descricao, {
        pagina: nomePagina,
        timestamp: new Date().toISOString()
    });
    
    console.log(`📄 Acesso registrado: ${descricao}`);
}

/**
 * ========================================
 * 🔍 SISTEMA COMPLETO DE RASTREIO DO USUÁRIO
 * ========================================
 */

/**
 * Registrar início de atividade com rastreio completo
 * Tipos: INICIO, FIM, PAUSA, EXCLUSAO
 */
function registrarRastreioAtividade(tipoRastreio, ticket, descricao, detalhesAdicionais = {}) {
    if (!usuarioAtual) {
        console.warn('❌ Usuário não autenticado, não é possível rastrear atividade');
        return;
    }

    const tiposValidos = ['INICIO', 'FIM', 'PAUSA', 'EXCLUSAO', 'RETOMOU', 'REABRIU', 'REABRIU_DO_CONCLUIDO'];
    if (!tiposValidos.includes(tipoRastreio)) {
        console.warn(`⚠️ Tipo de rastreio inválido: ${tipoRastreio}`);
        return;
    }

    const registro = {
        timestamp: new Date().toISOString(),
        usuario_id: usuarioAtual.uid,
        email_usuario: usuarioAtual.email,
        nome_usuario: usuarioAtual.nome,
        tipo: tipoRastreio,  // INICIO, FIM, PAUSA, EXCLUSAO, RETOMOU
        ticket: ticket || '-',
        descricao: descricao,
        rastreio: true,  // Marcador para identificar registros de rastreio
        ...detalhesAdicionais
    };

    // Salvar em localStorage
    const registrosJSON = localStorage.getItem('registrosAtividades');
    let registros = registrosJSON ? JSON.parse(registrosJSON) : [];
    registros.push(registro);
    localStorage.setItem('registrosAtividades', JSON.stringify(registros));

    // Salvar em Firebase se disponível
    if (window.FIREBASE_OK && window.db) {
        window.db.ref('registrosAtividades').push(registro).then(() => {
            console.log(`✅ Rastreio ${tipoRastreio} registrado em Firebase`);
        }).catch(err => {
            console.error(`❌ Erro ao registrar rastreio ${tipoRastreio}:`, err);
        });
    }

    console.log(`📌 Rastreio de atividade registrado:`, tipoRastreio, ticket);
}

/**
 * Registrar início de atividade com rastreio
 */
function registrarInicioAtividade(ticket, descricao, detalhes = {}) {
    registrarRastreioAtividade('INICIO', ticket, descricao, {
        status: 'em_andamento',
        ...detalhes
    });
}

/**
 * Registrar fim de atividade com rastreio
 */
function registrarFimAtividade(ticket, descricao, detalhes = {}) {
    registrarRastreioAtividade('FIM', ticket, descricao, {
        status: 'finalizado',
        ...detalhes
    });
}

/**
 * Registrar pausa de atividade com rastreio
 */
function registrarPausaAtividade(ticket, descricao, motivo = '', detalhes = {}) {
    registrarRastreioAtividade('PAUSA', ticket, descricao, {
        status: 'pausado',
        motivo_pausa: motivo,
        ...detalhes
    });
}

/**
 * Registrar exclusão de atividade com rastreio
 */
function registrarExclusaoAtividade(ticket, descricao, motivo = '', detalhes = {}) {
    registrarRastreioAtividade('EXCLUSAO', ticket, descricao, {
        status: 'excluido',
        motivo_exclusao: motivo,
        data_exclusao: new Date().toISOString(),
        ...detalhes
    });
}

/**
 * Obter nome da página atual
 */
function obterNomePaginaAtual() {
    const caminhoAtual = window.location.pathname;
    const nomeArquivo = caminhoAtual.split('/').pop() || 'index.html';
    
    const mapeamento = {
        'index.html': 'Dashboard',
        'login.html': 'Login',
        'atividades-usuarios.html': 'Atividades',
        'admin.html': 'Admin',
        'api-ranking.html': 'Ranking',
        'performance.html': 'Performance',
        'historico.html': 'Histórico',
        'dashboard-ranking.html': 'Dashboard Ranking',
        '': 'Dashboard'
    };
    
    return mapeamento[nomeArquivo] || nomeArquivo.replace('.html', '');
}

/**
 * Configurar rastreio automático de saída da página (antes de unload)
 */
function configurarRastreioSaidaPagina() {
    window.addEventListener('beforeunload', function() {
        if (usuarioAtual) {
            // Registrar saída de forma síncrona antes de descarregar
            const registro = {
                timestamp: new Date().toISOString(),
                usuario_id: usuarioAtual.uid,
                email_usuario: usuarioAtual.email,
                nome_usuario: usuarioAtual.nome,
                tipo: 'SAIDA_PAGINA',
                ticket: '-',
                descricao: `Usuário saiu da página "${obterNomePaginaAtual()}"`,
                pagina: obterNomePaginaAtual(),
                rastreio: true
            };

            // Salvar imediatamente em localStorage
            const registrosJSON = localStorage.getItem('registrosAtividades');
            let registros = registrosJSON ? JSON.parse(registrosJSON) : [];
            registros.push(registro);
            localStorage.setItem('registrosAtividades', JSON.stringify(registros));

            // Tentar salvar em Firebase (pode não completar antes de unload)
            if (window.FIREBASE_OK && window.db) {
                try {
                    window.db.ref('registrosAtividades').push(registro);
                } catch (e) {
                    console.warn('Não foi possível registrar saída em Firebase');
                }
            }
        }
    });
}
