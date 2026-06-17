# AGENTS.md

Convenções permanentes deste repositório. Válido após o setup inicial (ver [`docs/POST_CLONE.md`](docs/POST_CLONE.md)).

## Stack

- TypeScript 6, build com **tsup** (CJS + ESM + declarações)
- **Biome** (lint/format), **Husky** + **commitlint**, **Jest**
- Publicação no **GitHub Packages** (`publishConfig.registry`)
- Integração **NestJS** opcional via `peerDependencies`

## Estrutura

```
src/
├── domain/              # regras, entities, ports, domain services
├── application/         # orquestração técnica (opcional)
├── infrastructure/      # adapters + módulo NestJS
├── shared/              # erros/types cross-cutting (opcional)
└── index.ts             # API pública — exportar só o necessário
```

Arquitetura detalhada: [`docs/ai/architecture-and-clean-code.md`](docs/ai/architecture-and-clean-code.md)

## Comandos

```bash
yarn dev               # executa src/index.ts com tsx
yarn build             # gera dist/
yarn test              # unit tests (src/**/*.spec.ts)
yarn test:cov          # coverage
yarn validate          # typecheck + lint + test (pre-push)
yarn bump-version patch|minor|major
yarn check-version     # verifica bump vs commit anterior
```

## Convenções (sempre aplicar)

- Arquivos em **kebab-case** com sufixo de papel (`.port.ts`, `.service.ts`, `.error.ts`, `.module.ts`); testes: `*.spec.ts` colocados
- Componentes: classes **PascalCase**; tokens **`SCREAMING_SNAKE_CASE`**; funções **camelCase** — ver [`docs/ai/architecture-and-clean-code.md`](docs/ai/architecture-and-clean-code.md#nomenclatura--arquivos-e-componentes)
- Lint/format: **Biome** — não ESLint/Prettier
- Imports Node: protocolo `node:` (`node:fs`, não `fs`)
- Commits: [Conventional Commits](https://www.conventionalcommits.org/)
- NestJS: `@nestjs/common` e `@nestjs/core` são **peer deps opcionais** — código Nest em `src/infrastructure/nestjs/`
- Public API: exportar apenas de `src/index.ts`
- **SRP/OCP:** use case por fluxo; estender via ports/adapters/middleware — ver [`architecture-and-clean-code.md`](docs/ai/architecture-and-clean-code.md#solid--srp-e-ocp)
- **Coesão/acoplamento:** domain coeso e desacoplado de infra — ver [`#acoplamento-e-coesão`](docs/ai/architecture-and-clean-code.md#acoplamento-e-coesão)
- **Tipagem:** strict, sem `any`, Params explícitos — ver [`#tipagem-typescript`](docs/ai/architecture-and-clean-code.md#tipagem-typescript)
- **Code smells:** evitar god class, anemic model, leaky ports — ver [`#code-smells-a-evitar`](docs/ai/architecture-and-clean-code.md#code-smells-a-evitar)
- Pacotes scoped: registry em `.npmrc` / `.npmrc.example`, token `NODE_AUTH_TOKEN`

## Publicação

1. Bump de versão (`yarn bump-version patch`) no mesmo commit da mudança
2. Merge em `main` → CI publica se versão mudou
3. Secret `GH_PAT` no repositório (perm `write:packages`)

## O que NÃO fazer

- Exportar internals de `domain/` ou paths profundos — só via `index.ts`
- Commitar secrets (`.env`, tokens)
- Publicar sem bump de versão (bloqueado no pre-push para `main` e no CI)
- Testes triviais sem solicitação explícita
