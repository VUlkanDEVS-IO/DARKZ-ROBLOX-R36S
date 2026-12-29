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
- O avatar acompanha a dire??o real do deslocamento; mudar de dire??o n?o mant?m in?rcia lateral nem cria raio de curva.
- A acelera??o suaviza apenas a intensidade da velocidade; o novo vetor direcional do controle entra imediatamente.
- A dire??o horizontal vem do yaw intencional do rig da c?mera; o atraso visual do acompanhamento nunca altera o vetor de movimento.
