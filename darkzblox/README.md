# DARKZBLOX Web — primeira prévia

Frontend estático para GitHub Pages, desenvolvido em uma branch separada e sem modificar o runtime Luau da Build 005.

## Site público

**https://vulkandevs-io.github.io/DARKZ-HRZ-STORE/darkzblox/**

O site está publicado como seção independente dentro do projeto GitHub Pages já ativo do DARKZ HRZ STORE. A pasta principal do HRZ STORE foi preservada. O repositório DARKZ ROBLOX mantém a cópia-fonte em `darkzblox/`; a publicação atual usa um espelho no repositório de Pages existente.

## Incluído nesta prévia

- Página inicial e navegação responsiva.
- Descobrir experiências, amigos, criadores, perfil e biblioteca.
- Perfil de prévia local: nome de exibição, nome de usuário, bio, foto PNG/JPG/WebP até 700 KB e cor do avatar.
- Edição do perfil e sessão de demonstração no mesmo navegador.
- Adaptador frontend preparado para autenticação/perfil via API HTTPS.
- Validação automatizada de JavaScript e HTML.

## Limite importante

O site público está no ar, mas GitHub Pages hospeda somente arquivos estáticos. Sem a API DARKZ, o site usa **modo de prévia local**: o perfil fica apenas no armazenamento deste navegador; não existe autenticação online, não há sincronização entre dispositivos e não é autenticação segura. Nenhuma senha é armazenada nesse modo.

O catálogo, a biblioteca, a área de amigos e o portal de upload são estruturas de interface nesta prévia. Não publicam nem distribuem jogos ainda.

## Contrato inicial da API

Defina API_BASE_URL em config.js com o endereço HTTPS da API. Não coloque segredos nesse arquivo.

| Método | Endpoint | Entrada/saída esperada |
|---|---|---|
| POST | /v1/auth/register | Entrada: email, username, displayName, password. Saída: accessToken, user |
| POST | /v1/auth/login | Entrada: email, password. Saída: accessToken, user |
| POST | /v1/auth/logout | Encerra sessão atual |
| GET | /v1/me | Retorna o usuário autenticado |
| PATCH | /v1/me/profile | Atualiza username, displayName, bio, avatarColor e avatarUrl |
| POST | /v1/me/avatar | Multipart com campo avatar; retorna avatarUrl |

O backend deverá usar HTTPS, hash de senha moderno (Argon2id ou bcrypt), validação no servidor, limites contra tentativas abusivas, CORS restrito ao domínio do site, validação de uploads e expiração/revogação de tokens. O frontend guarda access token em sessionStorage; o backend ainda precisa implementar renovação e encerramento seguro de sessões.

## Próximas etapas

1. Implementar DARKZ Auth/Profile API e banco de dados.
2. Criar armazenamento de avatares.
3. Implementar portal de upload para experiências e capas.
4. Implementar catálogo pesquisável e controle de publicação.
5. Sincronizar catálogo e pacotes com o R36S.
