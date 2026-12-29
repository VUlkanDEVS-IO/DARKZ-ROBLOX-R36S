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
- Controle: anal?gico esquerdo + A/B para pular.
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
- A c?mera acompanha a posi??o do personagem, mas caminhar n?o altera o ?ngulo dela.
- O ?ngulo s? muda por gesto manual (arrastar com bot?o direito/toque) ou anal?gico direito.
- O avatar muda a direcao de deslocamento sem inercia lateral prolongada; a rotacao visual e suavizada para nao parecer um giro instantaneo.
- A dire??o de WASD/anal?gico ? transformada pelo referencial horizontal da c?mera, como no PlayerModule do Roblox.
- A c?mera Classic ? reconstru?da diretamente a partir do alvo e da dist?ncia; ela n?o fica atrasada em rela??o ao personagem.
- O servidor acelera ate 6 studs/s (caminhada) ou 10 studs/s (corrida), com aceleracao de 30 studs/s2 e frenagem de 42 studs/s2.
- O pouso valida o cruzamento do plano da plataforma usando a pegada do personagem (raio de 0,42 studs), evitando pousos falsos nas bordas.
- O cliente antecipa somente 45 ms da velocidade autoritativa do proprio jogador para reduzir a sensacao de atraso; o servidor continua decidindo posicao, pulo, checkpoints e respawn.
- A animacao usa o esqueleto do GLB clonado com SkeletonUtils: pose idle, clip de caminhada com cadencia proporcional a velocidade (inclusive na corrida) e clip dedicado de pulo.
