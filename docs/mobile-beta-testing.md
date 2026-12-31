# Guia de Testes Beta Android (HTEasy Mobile)

Este guia orienta fundador e cofundador sobre como baixar, instalar e validar o aplicativo nativo Android **HTEasy Beta** (`HTEasy-beta.apk`) em aparelhos reais, conectado diretamente a API em producao na Render (`https://hteasy-api.onrender.com/api`).

---

## 1. Como baixar e instalar o APK no celular Android

1. No navegador do celular Android (Chrome ou similar), abra a aba **Releases** do repositorio:
   `https://github.com/jeanzinho509/HTeasy.com/releases`
2. Localize a pre-release mais recente marcada como **Pre-release** (exemplo: `HTEasy Android Beta v1.0.0-beta.1`).
3. Role ate a secao **Assets** e toque em **`HTEasy-beta.apk`** para iniciar o download.
4. Apos concluir o download, toque no arquivo na barra de notificacoes ou no gerenciador de arquivos (**Downloads**).
5. Caso o Android bloqueie a instalacao por ser fora da Play Store:
   - Toque em **Configuracoes** no alerta exibido.
   - Ative **Permitir desta fonte** (opcao *Instalar apps desconhecidos* para o navegador ou gerenciador de arquivos usado).
   - Volte uma tela e toque em **Instalar**.
6. Abra o aplicativo **HTEasy**, va ate a aba **Perfil** e confirme no rodape a versao instalada (exemplo: `HTEasy v1.0.0-beta.1`).

> **Nota sobre cold start (Render):** no plano gratuito da Render, a primeira requisicao apos alguns minutos de inatividade pode levar entre 20 e 50 segundos para despertar o servidor. O app esta configurado com timeout de 60 segundos para aguardar a resposta sem erro prematuro.

---

## 2. Contas e Credenciais para Teste

Por seguranca, senhas reais nao sao armazenadas no repositorio. Utilize:
- **Conta Comprador:** crie uma conta nova pelo proprio app para validar o fluxo completo de cadastro, verificacao de e-mail por codigo de 6 digitos e aceite dos Termos + confirmacao de 18+.
- **Conta Vendedor / Admin:** utilize as contas de fundador ou cofundador ja cadastradas em producao (com 2FA TOTP configurado no app autenticador).
- **Meios de pagamento:** enquanto os gateways reais estiverem em modo sandbox, utilize os metodos de simulacao disponiveis no checkout para validar o ciclo completo do pedido.

---

## 3. Roteiro de Validacao dos Fluxos Principais

Marque cada item ao testar em um aparelho real (preferencialmente alternando entre Wi-Fi e dados moveis 3G/4G):

### A. Autenticacao, Seguranca e Preferencias
- [ ] Cadastro de nova conta com validacao de senha (min. 8 caracteres), aceite dos Termos e confirmacao de 18+.
- [ ] Verificacao de e-mail com codigo de 6 digitos.
- [ ] Login e retomada de sessao apos fechar e reabrir o aplicativo (tokens salvos no `expo-secure-store`).
- [ ] Login de conta Vendedor/Admin com verificacao 2FA (codigo de 6 digitos do autenticador).
- [ ] Na aba **Perfil**, confirmar troca de idioma (Kreyol, Frances, Ingles, Portugues) e moeda (`USD`, `HTG`, `USD + HTG`).
- [ ] Confirmar no rodape da aba **Perfil** a exibicao discreta da versao Beta (`HTEasy v1.0.0-beta...`).

### B. Catalogo, Busca e Detalhe do Produto
- [ ] Carregamento da vitrine com imagens WebP leves (variantes `list` / `thumb`) sem quebra de layout.
- [ ] Busca por palavra-chave no topo e filtro por categoria.
- [ ] Abertura do detalhe do produto com galeria de fotos/videos e exibicao correta do preco na moeda selecionada.

### C. Carrinho e Checkout Diaspora
- [ ] Adicionar e ajustar quantidades no carrinho, confirmando calculo vindo do servidor.
- [ ] Aplicar um cupom de desconto valido e verificar atualizacao do total.
- [ ] Testar os dois modos do fluxo Diaspora:
  - **Entrega no Haiti (`DELIVERY`):** preencher/selecionar endereco e dados do recebedor.
  - **Retirada gratuita (`PICKUP`):** gerar pedido com codigo de retirada `HTE-XXXXXX`.
- [ ] Verificar exibicao do aviso da politica de reembolso, entrega e disputa acima do botao de confirmar pedido.
- [ ] Concluir pagamento e testar recuperacao de status ao fechar e reabrir o app na tela de pagamento.

### D. Pedidos, Notificacoes e Reembolso
- [ ] Conferir pedido listado na aba **Pedidos** com status atualizado e codigo `HTE-XXXXXX` (quando `PICKUP`).
- [ ] Testar abertura da central de **Notificacoes** e filtros.
- [ ] Testar cancelamento pre-envio (reembolso automatico) e solicitacao de reembolso pos-envio (em analise).
- [ ] Testar confirmacao de recebimento pelo comprador.

### E. Painel do Vendedor
- [ ] Acessar **Painel do Vendedor** pela aba **Perfil**.
- [ ] Publicar produto tirando foto ou gravando video pela camera do celular, verificando barra de progresso real de upload.
- [ ] Validar codigo de retirada `HTE-XXXXXX` no validador do vendedor.
- [ ] Conferir aba **Carteira / Saque** (saldo retido em Escrow, saldo disponivel, cadastro de conta MonCash/NatCash/Bancaria com feedback de erro/sucesso e trava de seguranca de 48h).

---

## 4. Como Disparar uma Nova Release Beta pelo GitHub

O workflow [`.github/workflows/mobile-beta-apk.yml`](../.github/workflows/mobile-beta-apk.yml) compila o APK diretamente no runner Ubuntu do GitHub Actions (gratuito e sem fila do EAS) e publica a Pre-release automaticamente:

### Opcao 1: Disparo manual pela interface do GitHub (mais simples)
1. Acesse a aba **Actions** do repositorio no GitHub.
2. Selecione o workflow **Mobile Beta APK Release**.
3. Clique em **Run workflow**.
4. Informe a tag desejada (exemplo: `v1.0.0-beta.1`) e confirme a URL da API (`https://hteasy-api.onrender.com/api`).
5. Clique em **Run workflow** e aguarde a conclusao. Ao finalizar, o arquivo `HTEasy-beta.apk` aparecera automaticamente na aba **Releases**.

### Opcao 2: Disparo automatico por tag Git
```bash
git tag mobile-beta-1
git push origin mobile-beta-1
```

---

## 5. Como Configurar Secrets no GitHub

Para assinar todos os APKs Beta com a mesma chave persistente (permitindo atualizar o app no celular sem precisar desinstalar a versao anterior), configure os 4 secrets abaixo em **Settings > Secrets and variables > Actions > New repository secret**:

| Secret | Descricao |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Conteudo do arquivo `.jks` / `.keystore` convertido em Base64 (uma unica linha) |
| `ANDROID_KEYSTORE_PASSWORD` | Senha da keystore |
| `ANDROID_KEY_ALIAS` | Alias da chave de assinatura (ex.: `hteasy-beta`) |
| `ANDROID_KEY_PASSWORD` | Senha da chave |

### Como gerar uma keystore dedicada para Beta (no seu computador, nunca no Git)
```bash
keytool -genkeypair -v -storetype PKCS12 \
  -keystore hteasy-beta.keystore \
  -alias hteasy-beta \
  -keyalg RSA -keysize 2048 -validity 10000

# Converter para Base64 sem quebras de linha para colar no Secret ANDROID_KEYSTORE_BASE64:
base64 -w 0 hteasy-beta.keystore
```

> **Importante:** nunca faca commit de arquivos `.keystore` ou `.jks` no repositorio. Caso os secrets acima ainda nao estejam configurados, o workflow ainda consegue gerar o primeiro APK de teste usando a keystore padrao do prebuild.

### Alternativa opcional via EAS Build (`EXPO_TOKEN`)
Se preferir gerar builds pela nuvem da Expo usando o perfil `preview` ja configurado em `mobile/eas.json`:
1. Crie um Access Token na conta Expo (`jeanzinho509`) e salve como secret `EXPO_TOKEN` no GitHub (ou faca login local com `npx eas-cli login`).
2. Execute dentro da pasta `mobile/`:
```bash
npx eas-cli build --platform android --profile preview --non-interactive --wait
```
