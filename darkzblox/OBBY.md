# DARKZ OBBY

Experi?ncia original de parkour 3D para DARKZBLOX. Usa o asset local `assets/avatar/roblox-bacon-hair.glb` para representar todos os jogadores, com clones esquel?ticos no cliente.

## Jogar com amigos

1. Entre na sua conta DARKZBLOX (DARK LOGIN).
2. Abra `/obby.html` ou clique em DARKZ OBBY na p?gina inicial.
3. Use **Convidar amigo** para copiar/compartilhar o link da sala.
4. Seu amigo abre o link e entra com a pr?pria conta DARKZBLOX.

As salas s?o identificadas por um c?digo na URL e executadas pelo Worker `darkz-game-runtime` com Durable Objects. O servidor autentica tickets de uso ?nico, controla movimento, saltos, checkpoints, conclus?o, presen?a e chat em tempo real.

## Controles

- WASD / setas: mover.
- Espa?o: pular.
- Controle: anal?gico esquerdo move; anal?gico direito orbita a c?mera; bot?o 0 (A/X) pula.
- Tela touch: joystick virtual + bot?o PULAR.
- Barra superior: menu, chat, jogadores e convite.

Chat e estado de jogadores s?o limitados ? sala atual; o chat n?o ? um hist?rico persistente.

## Movimento e c?mera ? Roblox Classic

O controlador segue o padr?o de movimento relativo ? c?mera do Roblox:

```text
WASD / anal?gico esquerdo / joystick touch
                    |
             vetor local 2D
                    |
     base horizontal real da c?mera
           /                    \
       frente                 direita
           \                    /
             vetor no mundo 3D
                    |
       servidor: acelera??o/frenagem
           + gravidade/pulo
                    |
         posi??o + velocidade
               /         \
      avatar AutoRotate   c?mera acompanha
```

- W/S usam frente/tr?s da c?mera projetada no ch?o; A/D usam esquerda/direita da tela.
- A c?mera orbita em yaw/pitch ao redor do peito/cabe?a, com zoom de 3 a 15 unidades; o bot?o direito do mouse arrasta a ?rbita e a roda ajusta o zoom.
- O ?ngulo tamb?m muda pelo anal?gico direito; os dois sticks usam deadzone radial de 0,15.
- O avatar acompanha a dire??o real do deslocamento; mudar de dire??o n?o mant?m in?rcia lateral nem cria raio de curva.
- A dire??o de WASD/anal?gico ? transformada pelo referencial horizontal da c?mera, como no PlayerModule do Roblox.
- playerContainer ? o piv? f?sico: o GLB ? centralizado em X/Z e apoiado em Y=0; posi??o e rota??o pertencem ao container, n?o ? malha.
- A velocidade m?xima de caminhada segue o padr?o Humanoid WalkSpeed de 16 studs/s; a entrada de dire??o muda imediatamente, com acelera??o/frenagem curta.
