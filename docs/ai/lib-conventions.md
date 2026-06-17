# Convenções da lib

## API pública

- Tudo consumível externamente deve ser exportado em `src/index.ts`.
- Não documente paths internos (`src/domain/...`) como API estável.

## Camadas

| Camada | Responsabilidade |
|--------|------------------|
| `domain/` | Lógica pura, ports, entities — sem frameworks |
| `application/` | Orquestração técnica (opcional) |
| `infrastructure/` | Adapters concretos + NestJS module |
| `shared/` | Erros/types reutilizados (opcional) |

Dependência: `infrastructure` → `application` → `domain`. Nunca o contrário.

Guia completo: [`architecture-and-clean-code.md`](architecture-and-clean-code.md)

## Nomenclatura

Resumo — detalhes no guia de arquitetura.

### Arquivos (kebab-case)

| Sufixo | Uso |
|--------|-----|
| `.port.ts` | Interface de port |
| `.service.ts` | Domain/application service |
| `.error.ts` | Erro tipado |
| `.module.ts` | Módulo NestJS |
| `.constants.ts` | Tokens DI |
| `.spec.ts` | Teste unitário |

Serviços Nest (referência): `.use-case.ts`, `.repository.ts`, `.entry.ts`, `db-*.repository.ts`, `.input.ts`, `.output.ts`

### Componentes

- Classes/interfaces: **PascalCase**
- Ports: `EventPublisherPort`, `CartRepository`
- Adapters: `SqsEventConsumer`, `DBCartRepository`
- Tokens: `CART_REPOSITORY`, `MESSAGING_SERVICE`
- Error codes: `MAX_QUANTITY_EXCEEDED`
- Params: `AddToCartParams`

## NestJS

- Módulos dinâmicos em `src/infrastructure/nestjs/`.
- `@nestjs/common` e `@nestjs/core` são peer deps **opcionais**.
- Testes de módulo com `@nestjs/testing` (devDependency).

Exemplo mínimo:

```typescript
import { ExampleLibModule } from '@org/minha-lib';

@Module({
  imports: [ExampleLibModule.forRoot({ isGlobal: true })],
})
export class AppModule {}
```

## Dependências

- **Runtime** em `dependencies` — o que o consumidor precisa junto com a lib.
- **Peers** para integrações opcionais (NestJS, OpenTelemetry, etc.).
- **Dev** para build, testes e tooling.

## Versionamento

- Semver via `yarn bump-version patch|minor|major`.
- Atualize `CHANGELOG.md` em releases relevantes.

## SOLID, acoplamento, tipagem e smells

- **SRP:** uma razão de mudar por classe — use case por operação, entidade com invariantes, adapter só infra
- **OCP:** estender via novo adapter/port, middleware (`use()`), validator na chain ou strategy
- **Coesão alta:** agrupar por contexto (`cart/`, `messaging/`); um fluxo por use case; evitar god service / `utils.ts`
- **Acoplamento baixo:** domain → ports (abstração); DTO ≠ entity; SDK/ORM só em infrastructure
- **Tipagem:** `strict`; sem `any`; `*Params` e retornos explícitos; genéricos (`DomainEvent<T>`); `import type`
- **Code smells:** god class, anemic model, switch no domain, duplicate code, exception swallowing, magic numbers
- Guia: [`architecture-and-clean-code.md`](architecture-and-clean-code.md) — SOLID, acoplamento, [**tipagem**](architecture-and-clean-code.md#tipagem-typescript), [**smells**](architecture-and-clean-code.md#code-smells-a-evitar)
