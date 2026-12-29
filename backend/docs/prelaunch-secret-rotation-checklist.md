# Checklist Pré-Lançamento: Auditoria de Histórico Git e Rotação de Segredos

Este documento consolida a auditoria de histórico do Git executada no Bloco 7 de pré-lançamento do **HTEasy.com**. Por política de segurança, **nenhum valor de segredo** é registrado aqui, apenas os nomes de variáveis e os commits históricos identificados.

## 1. Achados na Auditoria do Histórico do Git

| Commit Histórico | Arquivo | Variáveis Identificadas (somente nomes) | Ação Recomendada |
|---|---|---|---|
| `deda07c39e30acbf7dcc782e6e7e736ea93d8b89` (removido em `82dcf894665126fb777398a4f94ad2583e6ae26a`) | `.env` (raiz) | `DB_HOST`, `DB_NAME`, `DB_PASSWORD`, `DB_USER`, `JWT_SECRET`, `NODE_ENV`, `PORT` | Rotacionar credenciais de banco (`DB_PASSWORD` / `DATABASE_URL` / `DIRECT_URL`) e `JWT_SECRET` caso qualquer valor legado ainda esteja em uso. |
| `80de0dd3e241b0a27cabbd9fbdd343f39c4f2ebb` | `frontend/.env` | `VITE_API_URL` | Variável pública de cliente (não é segredo); manter gerenciada exclusivamente na Vercel e fora do Git. |

> **Observação:** Todos os demais commits listados no histórico alteraram apenas arquivos modelo `*.env.example` (sem credenciais reais).

## 2. Rotação Obrigatória Antes do Go-Live (Render, Neon, Supabase, Cloudinary, Brevo, Cloudflare)

Antes da virada para produção oficial, confirme a rotação ou validação independente de cada segredo abaixo diretamente nos painéis dos provedores (nunca commitar em Git):

- [ ] **Banco PostgreSQL (Neon):** rotacionar senha do papel de banco e atualizar `DATABASE_URL` e `DIRECT_URL` na Render. Ativar papel runtime restrito (`NOBYPASSRLS`) conforme `backend/docs/neon-rls-role-setup.sql`.
- [ ] **Assinatura e Sessão (`JWT_SECRET`):** gerar novo segredo aleatório de alta entropia (`openssl rand -hex 64`) na Render (caso qualquer fluxo legado ou fallback ainda dependa dele).
- [ ] **Supabase Auth:** validar que `SUPABASE_SERVICE_ROLE_KEY` nunca foi exposta no cliente (`frontend/` ou `mobile/`) e rotacionar se compartilhada em ambiente local antigo.
- [ ] **Criptografia e Hashes da Aplicação:** definir valores distintos e de alta entropia na Render para:
  - `DOCUMENT_HASH_SECRET`
  - `PAYOUT_ENCRYPTION_KEY`
  - `WEBHOOK_HMAC_SECRET`
  - `AUDIT_IP_SALT`
- [ ] **Mídia (Cloudinary):** revisar e rotacionar `CLOUDINARY_API_SECRET` caso tenha sido usado em testes locais antigos.
- [ ] **E-mail Transacional (Brevo / SMTP Plano B):** gerar chaves dedicadas de produção para `BREVO_API_KEY` e `SMTP_PASS` com teto diário configurado (`EMAIL_DAILY_LIMIT`).
- [ ] **Anti-bot (Cloudflare Turnstile):** configurar `TURNSTILE_SECRET_KEY` na Render com `TURNSTILE_REQUIRED="true"` e `VITE_TURNSTILE_SITE_KEY` na Vercel.
- [ ] **Gateways de Pagamento Reais:** ao sair de `PAYMENT_MODE=sandbox`, usar chaves exclusivas de produção e configurar webhooks HMAC assinados.

## 3. Higiene Adicional de Repositório

- [ ] Confirmar que `.env`, `backend/.env`, `frontend/.env` e `mobile/.env` permanecem cobertos pelo `.gitignore`.
- [ ] (Opcional, caso o repositório venha a se tornar público) Executar limpeza de histórico com `git filter-repo --invert-paths --path .env --path frontend/.env` seguida de `git push --force` coordenado entre todos os colaboradores e invalidação de caches no GitHub.
