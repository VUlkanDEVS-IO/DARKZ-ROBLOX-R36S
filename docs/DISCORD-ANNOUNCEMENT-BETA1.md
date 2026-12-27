# DARKZ ROBLOX R36S — anúncio para Discord (2 partes)

> As duas mensagens abaixo foram separadas para respeitar o limite de caracteres. A capa é arte de apresentação, não screenshot do jogo. A postagem direta ainda não foi feita: o módulo Anúncios do Qreate não está habilitado/disponível neste servidor.

## PARTE 1/2 — Apresentação

🚀 **CHEGOU O DARKZ ROBLOX R36S — v1.0 BETA 1!**

Estamos desenvolvendo um runtime nativo para o R36S com ArkOS, feito para executar scripts Luau em uma sandbox offline e renderizar uma pequena experiência 3D local.

**O que já existe nesta Beta 1:**
• Runtime Luau nativo ARM64.
• Janela SDL2 e renderizador OpenGL ES 2.0.
• Renderização de Parts cúbicos usando CFrame, Size, Color e Transparency.
• Demo offline com movimentação, câmera e pulo.
• Entrada por controle SDL2, launcher para ArkOS Ports e logs de diagnóstico.
• Alvo de tela 640×480.

**Builds:** a Build 004 consolidou a base Luau e a camada inicial de APIs compatíveis. A Build 005 trouxe o runtime nativo SDL2/GLES2 e a demo 3D. Agora a **v1.0 Beta 1** é o primeiro pacote ARM64 preparado para teste no R36S.

⚠️ **É BETA e continua em desenvolvimento.** Os testes de CI passaram, mas ainda precisamos validar a GPU Mali, a tela, os controles, FPS e memória no aparelho físico.

## PARTE 2/2 — Download e próximos passos

📦 **ZIP pronto para extração no cartão SD:**
https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S/actions/runs/52151172186

Na página do Actions, baixe o artefato `darkz-roblox-v1.0-beta1-arkos-arm64` e extraia esse primeiro ZIP no PC. Dentro dele, procure `DARKZ-ROBLOX-v1.0-beta1-arkos-arm64.zip`. É esse segundo ZIP que deve ser extraído na raiz do cartão SD, mantendo a pasta `roms/`.

**Planos futuros:**
1. Testes reais no R36S e correções de compatibilidade Mali/EGL/GLES.
2. Ajustar controles, analógicos, câmera e desempenho.
3. Melhorar colisões, gravidade e física básica.
4. Expandir renderização com materiais, texturas, MeshPart e terreno.
5. Ampliar APIs locais, interface/GUI e suporte de áudio.
6. Melhorar ferramentas para criar e testar experiências offline.

O projeto **não é o cliente oficial Roblox** e não usa login, servidores, multiplayer ou distribuição oficial de assets Roblox. É um runtime experimental e local.

💬 Testou no R36S? Compartilhe logs, fotos reais da tela e bugs no canal de desenvolvimento. Toda ajuda é bem-vinda!

Repositório: https://github.com/VUlkanDEVS-IO/DARKZ-ROBLOX-R36S
