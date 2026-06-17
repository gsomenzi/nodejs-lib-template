# Convenções de testes

## Configuração

- Jest + ts-jest
- Testes unitários: `src/**/*.spec.ts` (colocados ao lado do código)
- Coverage: `yarn test:cov` → pasta `coverage/`

## O que testar

- Lógica de domínio (`domain/`)
- Comportamento de módulos NestJS (`infrastructure/nestjs/*.spec.ts`)
- Adapters com mocks de ports externos

## O que evitar

- Testes que só assertam getters/setters triviais
- Testes adicionados sem solicitação explícita quando não agregam valor

## NestJS

```typescript
const moduleRef = await Test.createTestingModule({
  imports: [ExampleLibModule.forRoot()],
}).compile();
```

## CI

Pipeline em `.github/workflows/ci.yml` roda `yarn test` + `yarn build` em PRs e push para `main`.

## Hooks locais

| Hook | Escopo |
|------|--------|
| `pre-commit` | `lint-staged` (Biome nos arquivos staged) |
| `pre-push` | `yarn validate` + `check-version` ao push para `main` |

Para pular check de setup no repo do template: `SKIP_SETUP_CHECK=1 git commit ...`
