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
- O avatar vira pelo piv? f?sico playerContainer, com rota??o angular suavizada e sem raio de curva; o GLB fica centralizado em X/Z e apoiado em Y=0.
- A dire??o de WASD/anal?gico ? transformada pelo referencial horizontal da c?mera, com diagonais normalizadas.
- O servidor acelera at? 6 studs/s (caminhada) ou 10 studs/s (corrida), aplica gravidade e decide pulo, pouso, checkpoints e respawn.
- O cliente antecipa somente 45 ms da velocidade autoritativa do pr?prio jogador para reduzir a sensa??o de atraso.
- A anima??o usa o esqueleto do GLB clonado: idle, caminhada com cad?ncia proporcional ? velocidade e clip dedicado de pulo.
