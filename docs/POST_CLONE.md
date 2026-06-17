# Pós-clone — configurar uma nova lib

Este repositório é um **template**. Depois de criar o repo a partir dele, execute este checklist **uma vez** antes de desenvolver ou publicar.

Arquivos de contexto para IA ([`AGENTS.md`](../AGENTS.md), [`.cursor/rules/`](../.cursor/rules/), [`docs/ai/`](ai/)) **não precisam ser alterados** após o setup — descrevem convenções do template.

---

## 1. Setup interativo

```bash
node scripts/setup.mjs
```

O script atualiza `package.json`, gera `.npmrc.example` com o scope correto e se auto-remove.

---

## 2. Ambiente local

```bash
cp .npmrc.example .npmrc   # ou configure ~/.npmrc
export NODE_AUTH_TOKEN=<github-pat>   # para instalar peers de outras libs @org/*
yarn install
yarn validate
```

Validar:

- `yarn build` → gera `dist/`
- `yarn test` → testes passam

---

## 3. GitHub

- [ ] Secret **`GH_PAT`** (Personal Access Token com `write:packages`)
- [ ] Repositório criado a partir do template (não fork direto do template em produção)

O workflow `.github/workflows/ci.yml` já inclui **CI + publish** em push para `main` (quando a versão mudou).

---

## 4. Identidade da lib

| O quê | Onde |
|-------|------|
| Nome npm | `package.json` → `name` (feito no setup) |
| Descrição / autor | `package.json` (feito no setup) |
| Registry do scope | `.npmrc.example` → copiar para `.npmrc` |
| Changelog | `CHANGELOG.md` |
| Licença | `LICENSE` (ajustar copyright se necessário) |

---

## 5. Limpeza do código de exemplo

O template inclui artefatos **só para demonstrar padrões**. Remova ou substitua ao iniciar a lib real:

| Artefato | Ação sugerida |
|----------|----------------|
| `src/domain/math/sum.ts` | Substituir pelo domínio real |
| `src/infrastructure/nestjs/example-lib.module.ts` | Renomear/adaptar ou remover se não usar NestJS |
| `peerDependencies` NestJS | Remover do `package.json` se a lib não integrar com Nest |

**Manter:** tooling (Biome, Husky, CI), scripts de versionamento, estrutura de pastas.

---

## 6. Desenvolvimento contínuo

| Preciso de… | Documento |
|-------------|-----------|
| Convenções da lib | [`docs/ai/lib-conventions.md`](ai/lib-conventions.md) |
| Arquitetura e clean code | [`docs/ai/architecture-and-clean-code.md`](ai/architecture-and-clean-code.md) |
| Testes | [`docs/ai/testing-conventions.md`](ai/testing-conventions.md) |
| Assistente de IA | [`AGENTS.md`](../AGENTS.md) |

---

## Ordem sugerida

```
1. node scripts/setup.mjs
2. .npmrc + yarn install + yarn validate
3. GH_PAT no GitHub
4. Desenvolver em src/ — remover exemplos quando souber o domínio
5. yarn bump-version patch + merge main → primeira publicação
```

## Testar localmente antes de publicar

```bash
yarn build
yarn link                    # na pasta da lib
cd ../meu-app && yarn link @org/minha-lib
# ou: npx yalc publish --push
```
