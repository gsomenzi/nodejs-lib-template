# Node.js Library Template

Template pronto para criação de bibliotecas Node.js/NestJS com TypeScript, incluindo tooling moderno para lint, formatação, testes, build e publicação no GitHub Packages.

## Funcionalidades

- **TypeScript** com build via [tsup](https://tsup.egoist.dev/) (output CJS + ESM + declarações de tipo)
- **Biome.js** para lint e formatação de código
- **Jest** para testes unitários (colocados em `src/**/*.spec.ts`)
- **NestJS** — módulo de exemplo + peer dependencies opcionais
- **Commitlint** com Conventional Commits
- **Husky** — lint-staged no commit, validação completa no push
- **GitHub Actions** — CI + publish unificado
- **Publicação** no GitHub Packages (npm registry)
- **Scripts de versionamento** para bump semântico
- **Contexto para IA** — `AGENTS.md`, `.cursor/rules/`, `docs/ai/`

## Estrutura do Projeto

```
├── .cursor/rules/          # Regras para assistentes de IA
├── .github/workflows/
│   └── ci.yml              # CI + publish no GitHub Packages
├── .husky/
│   ├── pre-commit          # lint-staged (Biome)
│   ├── pre-push            # validate + check-version (main)
│   └── commit-msg          # commitlint
├── docs/
│   ├── POST_CLONE.md       # Checklist pós-clone
│   └── ai/                 # Convenções para IA
├── scripts/
│   ├── bump-version.sh     # Bump de versão semântica
│   ├── check-setup.mjs     # Bloqueia commit sem setup
│   └── check-version-bump.sh
├── src/
│   ├── domain/             # Lógica pura
│   ├── infrastructure/     # Adapters (ex.: NestJS module)
│   └── index.ts            # API pública
├── AGENTS.md               # Convenções permanentes (IA)
├── biome.json
├── commitlint.config.ts
├── jest.config.ts
├── tsconfig.json
├── tsup.config.ts
└── package.json
```

## Pré-requisitos

- Node.js >= 22
- Yarn

## Início Rápido

1. Crie um novo repositório usando este template (botão "Use this template" no GitHub)
2. Clone o repositório criado
3. Execute o script de setup:

```bash
node scripts/setup.mjs
```

O script pede nome da lib, descrição, URL do repositório e autor — atualiza `package.json`, gera `.npmrc.example`, atualiza `LICENSE` e se auto-remove.

4. Configure o registry e instale dependências:

```bash
cp .npmrc.example .npmrc
export NODE_AUTH_TOKEN=<github-pat>   # se instalar pacotes scoped
yarn install
```

5. Leia [`docs/POST_CLONE.md`](docs/POST_CLONE.md) e comece a desenvolver em `src/`

## Scripts Disponíveis

| Script | Descrição |
|--------|-----------|
| `yarn dev` | Executa `src/index.ts` com tsx |
| `yarn build` | Gera o build de produção (CJS + ESM) |
| `yarn start` | Executa o build compilado |
| `yarn test` | Roda os testes unitários |
| `yarn test:watch` | Testes em modo watch |
| `yarn test:cov` | Testes com coverage |
| `yarn typecheck` | Verifica tipos sem emitir arquivos |
| `yarn lint` | Executa o linter (Biome) |
| `yarn format` | Formata o código (Biome) |
| `yarn check` | Lint + format com auto-fix (Biome) |
| `yarn validate` | Typecheck + lint + testes (pre-push) |
| `yarn bump-version` | Bump semântico (`patch`, `minor`, `major`) |
| `yarn check-version` | Verifica bump vs commit anterior |

## Biome.js

O template usa [Biome.js](https://biomejs.dev/) como linter e formatter unificado, substituindo ESLint + Prettier.

### Configurações principais

- **Indentação:** espaços (4)
- **Largura de linha:** 140 caracteres
- **Aspas:** simples
- **Semicolons:** sempre
- **Trailing commas:** sempre
- **Nomes de arquivo:** kebab-case obrigatório
- **Decorators NestJS:** habilitados (`unsafeParameterDecoratorsEnabled`)

### Regras destacadas

- `noUnusedImports`: erro
- `noUnusedVariables`: warning
- `noExplicitAny`: warning
- `noConsole`: warning
- `useNodejsImportProtocol`: erro (usar `node:fs` ao invés de `fs`)
- `noExcessiveCognitiveComplexity`: warning (máx. 15)

> Em arquivos de teste (`*.spec.ts`, `*.test.ts`), `noExplicitAny` e `noConsole` são desabilitados.

## Commitlint

Mensagens de commit devem seguir o padrão [Conventional Commits](https://www.conventionalcommits.org/):

```
feat: adiciona nova funcionalidade
fix: corrige bug
docs: atualiza documentação
chore: tarefas de manutenção
```

O hook `commit-msg` do Husky valida automaticamente a mensagem.

## Git Hooks (Husky)

| Hook | Ação |
|------|------|
| `pre-commit` | Verifica setup + `lint-staged` (Biome nos arquivos staged) |
| `pre-push` | `yarn validate` + `check-version` ao push para `main` |
| `commit-msg` | Valida mensagem com commitlint |

Para pular a verificação de setup no repo do template: `SKIP_SETUP_CHECK=1 git commit ...`

## Build

O build é feito com [tsup](https://tsup.egoist.dev/) e gera:

- `dist/index.js` — CommonJS
- `dist/index.mjs` — ES Modules
- `dist/index.d.ts` / `dist/index.d.mts` — Declarações de tipo
- Source maps incluídos

O `package.json` está configurado com `exports`, `sideEffects: false` e `engines.node >= 22`.

## Integração NestJS

A lib inclui um módulo de exemplo em `src/infrastructure/nestjs/`. NestJS é peer dependency **opcional**:

```typescript
import { ExampleLibModule, sum } from '@org/minha-lib';

@Module({
  imports: [ExampleLibModule.forRoot({ isGlobal: true })],
})
export class AppModule {}
```

Remova o módulo NestJS e os peers se a lib não precisar de integração com Nest.

## CI/CD

### CI + Publish (`.github/workflows/ci.yml`)

Em **pull requests** e push para `main`:

1. Lint → Typecheck → Test → Build

Em **push para `main`** (após CI passar):

1. Verifica bump de versão
2. Build + publish no GitHub Packages

Configure o secret **`GH_PAT`** (token com `write:packages`).

> Só publica se a versão no `package.json` for diferente do commit anterior.

## Versionamento

```bash
yarn bump-version patch   # 0.1.0 → 0.1.1
yarn bump-version minor   # 0.1.0 → 0.2.0
yarn bump-version major   # 0.1.0 → 1.0.0
```

Inclua o bump no mesmo commit da feature. O hook `pre-push` e o CI bloqueiam push para `main` sem bump.

Atualize [`CHANGELOG.md`](CHANGELOG.md) em releases relevantes.

## Publicação no GitHub Packages

### Consumindo a lib

Configure o registry do escopo (gerado no setup em `.npmrc.example`):

```
@seu-org:registry=https://npm.pkg.github.com
//npm.pkg.github.com/:_authToken=${NODE_AUTH_TOKEN}
```

```bash
yarn add @seu-org/sua-lib
```

### Testar localmente antes de publicar

```bash
yarn build
yarn link
# no app consumidor:
yarn link @seu-org/sua-lib
```

## Documentação adicional

| Documento | Conteúdo |
|-----------|----------|
| [`docs/POST_CLONE.md`](docs/POST_CLONE.md) | Checklist pós-clone |
| [`AGENTS.md`](AGENTS.md) | Convenções para assistentes de IA |
| [`docs/ai/lib-conventions.md`](docs/ai/lib-conventions.md) | Estrutura e API pública |
| [`docs/ai/architecture-and-clean-code.md`](docs/ai/architecture-and-clean-code.md) | Hexagonal, SOLID, coesão, tipagem, code smells |
| [`docs/ai/testing-conventions.md`](docs/ai/testing-conventions.md) | Testes e hooks |

## Licença

MIT — ver [`LICENSE`](LICENSE)
