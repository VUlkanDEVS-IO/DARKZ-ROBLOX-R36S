# DARKZ R36S — Evidence-based technical profile

**Profile status:** documented reference, not a live measurement.
**Target:** R36S / ArkOS4Clone, for the DARKZ ROBLOX PORT feasibility investigation.

## Classification rules

1. **Confirmed by documentation/source code** — supported by a primary silicon datasheet or reliable public technical documentation. This confirms the platform family, not necessarily the exact handheld revision.
2. **Probable, not measured on this unit** — common R36S configuration reported by community firmware and hardware references. Treat as a working assumption only.
3. **Requires physical diagnostic** — varies by clone, panel, firmware image, kernel configuration or installed driver; must be read from the actual device.

## 1. Confirmed by documentation or source code

| Property | Evidence-based value | Confidence / caveat |
|---|---|---|
| SoC family | Rockchip RK3326 / RK3326-S family | High for platform family; exact chip marking/revision is not read from this unit. |
| CPU IP | Quad-core 64-bit ARM Cortex-A35 | High; documented by Rockchip and R36S technical references. |
| GPU IP | ARM Mali-G31 / G31-2EE family | High as SoC graphics IP; does not establish installed driver support. |
| Device class | R36S Linux handheld | High as device family. |

Primary silicon reference: [Rockchip RK3326-S datasheet](https://rockchip.fr/RK3326-S%20datasheet%20V1.1.pdf). The datasheet identifies Cortex-A35 quad-core and G31-2EE graphics IP. It describes silicon capabilities, not the exact software stack shipped on this handheld.

Additional references:
- [R36S programming repository](https://github.com/dov/r36s-programming) — common hardware and Linux development notes.
- [ArkOS4Clone device profiles](https://github.com/MesaRestrepo/arkos4clone) — demonstrates multiple clone types and panel profiles.
- [HippOS RK3326 notes](https://hippos-linux.org/docs/devices/rk3326/) — notes that R36S and clone screens differ.
- [TreeOS R36S project](https://github.com/metahubaifeel/treeos) — documents a commonly reported vendor baseline and an alternative mainline stack.

## 2. Provável — não medido neste R36S

| Propriedade | Hipótese de trabalho | Por que é provisória |
|---|---|---|
| RAM | 1 GiB | Especificação comum; memória utilizável é menor e pode variar. |
| Tela | 3,5 polegadas, 640×480 | Especificação comum; painel/controlador varia entre revisões e clones. |
| Sistema | ArkOS / ArkOS4Clone | Setup informado pelo usuário; imagem/build exata ainda não capturada. |
| Kernel | 4.4.189 | Base comum do kernel vendor; confirmar com uname -r. |
| glibc | 2.30 | Base comum do userspace legado; confirmar no rootfs instalado. |
| ABI de userspace | AArch64 provável | SoC é 64-bit, mas o OS pode incluir componentes 32-bit. |
| GPU | Mali-G31 MP2 | Variante comum em referências; driver funcional ainda não verificado. |

Esses valores orientam builds preliminares, mas não contam como resultados de testes de aceitação.

## 3. Necessita diagnóstico físico

- Revisão exata da placa e strings compatible do device tree.
- Painel LCD/controlador exato e configuração ativa.
- Versão e configuração do kernel em execução.
- Arquitetura do userspace, dynamic loader e versão da glibc.
- RAM total, disponível e reservada no ArkOS4Clone atual.
- Módulos Mali carregados e bibliotecas gráficas userspace instaladas.
- EGL vendor/renderer e versão OpenGL ES obtidos por uma sonda real.
- Loader Vulkan, ICD e enumeração do dispositivo; Vulkan deve ser considerado indisponível até consulta real bem-sucedida.
- Nós gráficos, input, áudio e vídeo em /dev.
- Mapeamento evdev de botões/eixos e orientação dos analógicos.
- Chipset/driver Wi-Fi USB, caso rede seja necessária.
- Clocks sustentados, throttling térmico, frame pacing e pressão de memória.

## Regras de desenvolvimento

1. Compilar as primeiras ferramentas nativamente para AArch64 Linux, mas inspecionar ELF interpreter e requisitos de símbolos GLIBC antes de declarar compatibilidade.
2. Manter a sonda Rust somente leitura. Ela deve reportar fatos e desconhecidos, nunca deduzir API gráfica pelo nome de um device node.
3. Tratar GLES/EGL e Vulkan como capacidades distintas. O datasheet do SoC não prova que existe driver userspace utilizável.
4. Separar compatibilidade Android: Bionic, ART e serviços do framework Android não vêm junto com o fato de a CPU ser ARM64.
5. Não declarar compatibilidade do cliente Roblox com base apenas no ABI. Autenticação, serviços de plataforma, gráficos, input, áudio, memória e requisitos de integridade são barreiras independentes.
6. Manter rótulos separados: **documentado**, **host-tested**, **QEMU-tested**, **Android-tested** e **R36S-verified**. Não promover um status sem executar o teste correspondente.

## Estado atual

- Perfil baseado em evidências criado: sim.
- Sonda real recebida do R36S: não.
- OS/kernel/glibc/driver GPU exatos confirmados: não.
- R36S-verified: **não**.
- Compatibilidade Roblox: **não verificada**.

Este perfil é conservador de propósito: permite continuar o desenvolvimento com evidências públicas sem inventar medições do aparelho.