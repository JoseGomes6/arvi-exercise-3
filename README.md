# Exercício 3: Locomoção

José Pedro Rodrigues Gomes - 2025171142

Ambientes de Realidade Virtual Interativos

## Como iniciar

Na pasta do projeto:

```bash
python3 serve.py
```

Abrir <http://localhost:8000> e escolher o modo no painel do canto superior esquerdo: **PC mode** ou **VR mode**.

## PC mode

| Ação | Controlo |
| --- | --- |
| Olhar | arrastar com o rato |
| Rodar | teclas **Q** / **E** |
| Teletransportar | apontar para o chão e clicar |
| Carregar num botão | clicar |

## VR mode

**Com o emulador:** no Chrome, instalar a extensão **Immersive Web Emulator**, ativá-la na página, recarregar e carregar em **VR mode**. Os controladores estão nos painéis **Controller [L]** (esquerdo) e **Controller [R]** (direito): *Stick* é o manípulo e *Trig* o gatilho.

**Com um Meta Quest** (na mesma rede Wi-Fi que o computador):

```bash
python3 serve.py --https
```

Abrir no browser do Quest o endereço que aparece no terminal, aceitar o aviso do certificado e carregar em **VR mode**.

| Ação | Controlo |
| --- | --- |
| Olhar para os lados | manípulo **esquerdo** |
| Teletransportar | manípulo **direito**: frente avança o arco, trás recua, largar salta |
| Carregar num botão | apontar e puxar o gatilho |
| Com as mãos | pinch para apontar o teletransporte e para carregar |
