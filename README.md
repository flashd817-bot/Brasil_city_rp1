# BRASIL CITY RP — Bot para grupos de WhatsApp

Primeira versão funcional (MVP) do jogo multiplayer. Cada grupo tem uma cidade/economia separada. O bot só responde a comandos em grupos.

## Requisitos

- Computador ou servidor ligado enquanto o bot estiver em uso.
- Node.js 20 ou superior.
- Uma conta WhatsApp para conectar como dispositivo vinculado.

## Instalação

1. Instale Node.js 20+.
2. Extraia a pasta do projeto.
3. Abra o terminal dentro da pasta.
4. Execute:

```bash
npm install
npm start
```

5. O QR Code aparecerá no terminal. No WhatsApp do telefone que será usado pelo bot, abra **Configurações > Aparelhos conectados > Conectar aparelho** e escaneie o QR.
6. Adicione essa conta ao grupo do jogo.
7. No grupo, envie `!menu`.

## Comandos disponíveis

- `!menu`
- `!criar`
- `!perfil`
- `!saldo` ou `!banco`
- `!diario`
- `!trabalhar`
- `!depositar valor`
- `!sacar valor`
- `!roubar @membro`
- `!comprarfazenda`
- `!fazenda`
- `!plantar milho 2` (também `feijao` e `tomate`)
- `!colher`
- `!compraranimal galinha` (também `vaca` e `porco`)
- `!animais`
- `!alimentar`
- `!estoque`
- `!venderproducao milho 2`
- `!comprarmineradora basica` (ou `avancada`)
- `!ligarmineradora basica`
- `!desligarmineradora basica`
- `!bitcoin`
- `!sacarbtc`

## Regras importantes desta versão

- O jogo é inteiramente fictício: dinheiro e BTC não têm valor real, não há conexão com bancos ou corretoras.
- O comando `!roubar` é apenas uma mecânica de jogo, não realiza ações fora do WhatsApp.
- O roubo só transfere dinheiro virtual da carteira; saldo bancário fica protegido. Há tempo de espera entre tentativas.
- Cada grupo possui economia independente.
- Dados ficam em `data/brasil-city.sqlite`. Faça cópia de segurança dessa pasta.
- A sessão do WhatsApp fica em `auth_info/`. Não compartilhe essa pasta nem o QR Code.
- Esta integração usa uma biblioteca comunitária de conexão ao WhatsApp Web, não uma API oficial do WhatsApp. Pode parar de funcionar se o WhatsApp mudar o protocolo; evite spam e respeite as regras da plataforma.

## Próximas etapas sugeridas

1. Painel de administração com permissões de administrador do grupo.
2. Empregos, veículos, casas e concessionária.
3. Mercado entre jogadores e empresas.
4. Melhorias de fazenda, alimentação periódica e produção mais detalhada.
5. Balanceamento econômico, logs e proteção contra exploração de comandos.