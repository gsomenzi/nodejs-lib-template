# Arquitetura e clean code

Guia de arquitetura hexagonal (Ports & Adapters) usado no ecossistema **online-catalog** e nas libs `@gsomenzi/*`. Este documento orienta assistentes de IA e desenvolvedores ao estruturar código nesta lib.

> Referências no ecossistema: `online-catalog-backend` (serviço NestJS por features), `@gsomenzi/nodejs-messaging` (lib com domain/application/infrastructure).

---

## Princípios fundamentais

1. **Domínio no centro** — regras de negócio não dependem de framework, banco, fila ou HTTP.
2. **Dependências apontam para dentro** — `infrastructure` → `application` → `domain`. Nunca o contrário.
3. **Abstração via ports** — o domínio define *o que* precisa; adapters implementam *como*.
4. **API pública mínima** — exportar só o necessário em `src/index.ts`.
5. **Testabilidade** — lógica testável sem Nest, AWS ou banco; adapters testados com mocks ou integração.
6. **Baixo acoplamento, alta coesão** — módulos focados; dependências via ports, não implementações concretas.

---

## Visão geral — lib vs serviço

```mermaid
flowchart TB
  subgraph lib [Biblioteca — este template]
    PublicAPI[index.ts]
    AppLayer[application/]
    DomainLayer[domain/]
    InfraLayer[infrastructure/]
    SharedLayer[shared/]

    PublicAPI --> AppLayer
    PublicAPI --> DomainLayer
    AppLayer --> DomainLayer
    InfraLayer --> DomainLayer
    InfraLayer --> AppLayer
    DomainLayer --> SharedLayer
  end

  subgraph service [Serviço — ex. online-catalog-backend]
    Presentation[presentation/ resolvers]
    UseCases[use-cases/]
    Entities[entities/]
    Ports[ports/]
    Adapters[infrastructure/persistence/]

    Presentation --> UseCases
    UseCases --> Entities
    UseCases --> Ports
    Ports -.->|implements| Adapters
  end
```

| Conceito | Em uma **lib** | Em um **serviço** (online-catalog-backend) |
|----------|----------------|--------------------------------------------|
| Regras puras | `domain/` — entities, value objects, domain services | `features/*/entities/` |
| Orquestração | `application/` — services que coordenam ports | `features/*/use-cases/` — `execute(...)` |
| Contratos | `domain/**/ports/` — interfaces | `features/*/ports/` — interface + token DI |
| Adapters | `infrastructure/adapters/` | `infrastructure/persistence/`, storage, etc. |
| Entrada/saída HTTP/GraphQL | N/A (consumidor faz) | `features/*/presentation/` |
| Erros tipados | `shared/errors/` ou `domain/**/errors/` | `features/*/errors/` extends `ApplicationError` |
| NestJS DI | `infrastructure/nestjs/` — módulo opcional | `@Injectable()` use cases + wiring em modules |

---

## Estrutura recomendada desta lib

```
src/
├── domain/
│   └── <context>/              # ex.: messaging, billing, math
│       ├── entities/           # ou classes de domínio na raiz do context
│       ├── value-objects/
│       ├── ports/              # interfaces — sem implementação
│       ├── services/           # domain services (orquestram entidades/ports)
│       └── errors/             # erros específicos do contexto
├── application/                # opcional — serviços de aplicação
│   └── services/
├── infrastructure/
│   ├── adapters/               # implementações concretas dos ports
│   └── nestjs/                 # DynamicModule, providers, tokens
├── shared/                     # opcional — erros/types cross-cutting
│   └── errors/
└── index.ts                    # barrel — única API pública
```

Comece simples (`domain/` + `infrastructure/nestjs/`). Adicione `application/` e `shared/` quando a lib crescer — padrão do `@gsomenzi/nodejs-messaging`.

---

## Camadas em detalhe

### Domain (`src/domain/`)

**Responsabilidade:** invariantes, regras, modelos ricos, contratos (ports).

**Pode conter:**
- Entidades com comportamento (`cart.addItem()`, não só getters)
- Value objects imutáveis (`EventMetadata`, `Money`)
- Domain services que coordenam entidades
- Interfaces de ports (`EventPublisherPort`, `CartRepository`)
- Validadores de regras de negócio

**Não pode conter:**
- `@nestjs/common`, TypeORM, AWS SDK, `fetch`, `fs`
- DTOs GraphQL, decorators de ORM
- Detalhes de serialização JSON, HTTP status codes

**Exemplo (online-catalog-backend — entidade rica):**

```typescript
// features/cart/entities/cart.ts — equivalente em domain/<context>/
export class Cart {
    addItem(productId: string, quantity: number): void {
        const existing = this.items.find((i) => i.productId === productId);
        if (existing) existing.incrementQuantity(quantity);
        else this.items.push(CartItem.create(productId, quantity));
    }
}
```

**Factory em entidades:** preferir `static create(...)` para validar invariantes na construção (como `CartItem.create`).

---

### Application (`src/application/`) — quando necessário

**Responsabilidade:** orquestrar fluxos que cruzam ports e domain services, sem regra de negócio nova.

Exemplos: `EventSerializer`, coordenação de pipelines, mapeamento técnico (não de apresentação).

**Regra:** se a lógica é regra de negócio, vai para `domain/`. Se é coordenação técnica entre ports, vai para `application/`.

---

### Infrastructure (`src/infrastructure/`)

**Responsabilidade:** implementar ports com tecnologia concreta.

```
infrastructure/
├── adapters/
│   ├── event-bridge/     # implements EventPublisherPort
│   └── sqs/              # implements EventConsumerPort
└── nestjs/
    ├── *.module.ts       # wiring DI
    └── *.constants.ts    # injection tokens
```

**Adapter implementa port:**

```typescript
// infrastructure/adapters/sqs/sqs-event-consumer.ts
export class SqsEventConsumer implements EventConsumerPort {
    async startConsuming(): Promise<void> { /* AWS SDK */ }
}
```

**Persistência em serviços (referência online-catalog):**

- Domain entity: `Cart` (sem TypeORM)
- ORM entry: `CartItemEntry` com `@Entity` em `infrastructure/persistence/`
- Repository: `DBCartRepository implements CartRepository` — traduz entry ↔ entity

```typescript
// db-cart.repository.ts — padrão adapter
async findBySessionAndStore(sessionId: string, storeId: string): Promise<Cart | null> {
    const entries = await this.datasource.getRepository(CartItemEntry).find(/* ... */);
    return entries.length ? new Cart(sessionId, storeId, items) : null;
}
```

**NestJS nesta lib:** apenas em `infrastructure/nestjs/`. Peers opcionais; consumidor injeta adapters via `forRoot()` / `forRootAsync()`.

---

### Shared (`src/shared/`) — opcional

Erros e tipos reutilizados entre camadas:

```typescript
export abstract class ApplicationError extends Error {
    abstract readonly code: string;
}
```

Hierarquias específicas (ex. messaging): `TransientError`, `PermanentError` extends base de domínio.

---

## Ports & Adapters

### Definir um port

```typescript
// domain/<context>/ports/event-publisher.port.ts
export interface EventPublisherPort {
    publish(serializedEvent: string): Promise<void>;
}
```

Em serviços NestJS, incluir token para DI:

```typescript
export const CART_REPOSITORY = 'CartRepository';
export interface CartRepository {
    save(cart: Cart): Promise<void>;
}
```

### Regras

| Regra | Motivo |
|-------|--------|
| Port retorna/recebe tipos de domínio | Adapter traduz detalhes externos |
| Um port = uma responsabilidade | Interface segregation |
| Domain depende do port, não do adapter | Inversão de dependência |
| Adapter pode depender de SDKs | Isolamento de infra |

---

## Use cases (serviço) vs domain services (lib)

**Serviço (online-catalog-backend):**

```typescript
@Injectable()
export class AddToCartUseCase {
    constructor(
        @Inject(CART_REPOSITORY) private cartRepository: CartRepository,
        @Inject(PRODUCT_REPOSITORY) private productRepository: ProductRepository,
    ) {}

    async execute(params: AddToCartParams): Promise<Cart> {
        // valida via ports, muta entidade, persiste
        throw new MaxQuantityExceededError(); // erro de domínio
    }
}
```

**Lib:** equivalente é um **domain service** ou **application service** sem `@Injectable` no core — Nest wrapper opcional em `infrastructure/nestjs/`.

**Presentation (resolver) — fina, só delega:**

```typescript
async addToCart(@Args('input') input: AddToCartInput): Promise<CartOutput> {
    await this.addToCartUseCase.execute({ ... });
    return CartOutput.fromUseCase(await this.getCartUseCase.execute({ ... }));
}
```

---

## Tratamento de erros

### Hierarquia

```
Error
├── ApplicationError (code: string)     # validação, regras de negócio
└── <Domain>Error                       # erros específicos do contexto
    ├── TransientError                  # retry candidato
    └── PermanentError                  # não retentar
```

### Regras

- **Domain/lib:** lançar erros tipados com `code` único (`SCREAMING_SNAKE_CASE`)
- **Nunca** `HttpException` ou status HTTP no domain
- **Serviço:** `ApplicationError.toHttpException()` ou filter GraphQL converte para resposta
- Encapsular falhas de infra: `BrokerDeliveryError` wrapping cause original

```typescript
export class MaxQuantityExceededError extends ApplicationError {
    readonly code = 'MAX_QUANTITY_EXCEEDED';
    constructor() {
        super('Maximum quantity per item exceeded (max: 999)');
    }
}
```

---

## Nomenclatura — arquivos e componentes

Convenções alinhadas ao **Biome** (`useFilenamingConvention`: kebab-case) e ao ecossistema **online-catalog** / `@gsomenzi/*`. O sufixo do arquivo indica o **papel** do componente — facilita navegação e revisão.

### Regra geral de arquivos

| Regra | Detalhe |
|-------|---------|
| Formato | **kebab-case** obrigatório (`cart-item.ts`, não `CartItem.ts`) |
| Idioma | Inglês para código, pastas e arquivos |
| Um export principal | Preferir uma classe/função principal por arquivo |
| Testes colocados | Mesmo diretório: `sum.spec.ts` ao lado de `sum.ts` |
| Barrels | `index.ts` só para re-export; sem lógica de negócio |

### Sufixos de arquivo — lib

| Sufixo | Conteúdo | Exemplo de path |
|--------|----------|-----------------|
| *(sem sufixo)* | Entidade ou value object puro | `domain/cart/entities/cart.ts` |
| `.port.ts` | Interface de port + token DI (opcional) | `domain/messaging/ports/event-publisher.port.ts` |
| `.service.ts` | Domain ou application service | `domain/messaging/services/messaging-service.ts` |
| `.validator.ts` | Validador de regras | `domain/messaging/validators/event-name.validator.ts` |
| `.middleware.ts` | Middleware de pipeline | `domain/messaging/middleware/publish/validation.middleware.ts` |
| `.error.ts` | Classe de erro tipada | `domain/cart/errors/max-quantity-exceeded.error.ts` |
| `.module.ts` | Módulo NestJS | `infrastructure/nestjs/example-lib.module.ts` |
| `.constants.ts` | Tokens e constantes de DI | `infrastructure/nestjs/messaging.constants.ts` |
| `.options.ts` | Tipos de configuração de módulo | `infrastructure/nestjs/messaging-module.options.ts` |
| `.spec.ts` | Teste unitário | `domain/math/sum.spec.ts` |
| `.config.ts` | Configuração (serviços) | `config/database.config.ts` |

### Sufixos de arquivo — serviço (online-catalog-backend)

Use estes sufixos quando a lib expuser padrões consumidos por serviços Nest, ou ao documentar integração:

| Sufixo | Conteúdo | Exemplo |
|--------|----------|---------|
| `.use-case.ts` | Caso de uso — `execute(...)` | `add-to-cart.use-case.ts` |
| `.repository.ts` | Port de persistência | `cart.repository.ts` |
| `.resolver.ts` | GraphQL resolver | `cart.resolver.ts` |
| `.controller.ts` | REST controller | `app.controller.ts` |
| `.input.ts` | DTO GraphQL input | `add-to-cart.input.ts` |
| `.output.ts` | DTO GraphQL output | `cart.output.ts` |
| `.entry.ts` | Entidade ORM (TypeORM) | `cart-item.entry.ts` |
| `db-*.repository.ts` | Adapter de banco | `db-cart.repository.ts` |
| `.decorator.ts` | Decorator Nest custom | `current-user.decorator.ts` |
| `.guard.ts` | Auth guard | `jwt-auth.guard.ts` |
| `.filter.ts` | Exception filter | `gql-application-error.filter.ts` |
| `.e2e-spec.ts` | Teste e2e | `app.e2e-spec.ts` |

### Pastas e contextos

| Pasta | Convenção | Exemplo |
|-------|-----------|---------|
| Contexto de domínio | Singular ou substantivo coletivo | `domain/messaging/`, `domain/cart/` |
| Subpastas fixas | Plural em inglês | `entities/`, `ports/`, `services/`, `errors/`, `validators/` |
| Adapter por tecnologia | Nome do broker/storage | `infrastructure/adapters/event-bridge/`, `adapters/sqs/` |
| Feature (serviço) | Singular | `features/cart/`, `features/product/` |
| Presentation | Sempre `presentation/dto/` | inputs e outputs separados |

**Evitar:** pastas genéricas (`utils/`, `helpers/`, `misc/`) — preferir contexto de domínio ou camada explícita.

### Nomenclatura de componentes (código)

Enforced parcialmente pelo Biome (`useNamingConvention`).

| Componente | Formato | Exemplos |
|------------|---------|----------|
| Classes | `PascalCase` | `Cart`, `MessagingService`, `SqsEventConsumer` |
| Interfaces / types | `PascalCase` | `CartRepository`, `PublishEventInput` |
| Ports | `PascalCase` + sufixo descritivo | `EventPublisherPort`, `TraceContextPropagatorPort` |
| Repositories (port) | `PascalCase` + `Repository` | `CartRepository`, `ProductRepository` |
| Adapters DB | `DB` + entidade + `Repository` | `DBCartRepository` |
| Adapters externos | Tecnologia + papel | `EventBridgeEventPublisher`, `SqsEventConsumer` |
| Use cases | Verbo + substantivo + `UseCase` | `AddToCartUseCase`, `GetCartUseCase` |
| Domain services | Substantivo + `Service` | `MessagingService`, `PasswordService` |
| Erros | Substantivo + `Error` | `MaxQuantityExceededError`, `BrokerDeliveryError` |
| Error `code` | `SCREAMING_SNAKE_CASE` | `'MAX_QUANTITY_EXCEEDED'` |
| Tokens DI | `SCREAMING_SNAKE_CASE` | `CART_REPOSITORY`, `MESSAGING_SERVICE` |
| Funções | `camelCase` | `sum`, `compose`, `createValidationMiddleware` |
| Constantes | `SCREAMING_SNAKE_CASE` ou `camelCase` | `EVENT_PUBLISHER_PORT` |
| Params de use case | Ação + `Params` | `AddToCartParams`, `GetCartParams` |
| Enum | `PascalCase` | `StorageType` |
| Enum members | `CONSTANT_CASE` ou `PascalCase` | `LOCAL`, `S3` |
| GraphQL types (serviço) | `@ObjectType('Cart')` + classe `CartOutput` | |
| GraphQL inputs | `*Input` | `AddToCartInput` |
| GraphQL outputs | `*Output` | `CartOutput`, `PaginatedOutput` |
| Nest modules | Substantivo + `Module` | `ExampleLibModule`, `CartModule` |
| Nest options | Substantivo + `ModuleOptions` | `ExampleLibModuleOptions` |

### Padrões de nome por responsabilidade

**Port + token no mesmo arquivo (serviço e lib):**

```typescript
// cart.repository.ts ou event-publisher.port.ts
export const CART_REPOSITORY = 'CartRepository';

export interface CartRepository {
    save(cart: Cart): Promise<void>;
}
```

**Classe alinhada ao arquivo:**

| Arquivo | Export principal |
|---------|------------------|
| `messaging-service.ts` | `class MessagingService` |
| `event-publisher.port.ts` | `interface EventPublisherPort` |
| `db-cart.repository.ts` | `class DBCartRepository` |
| `max-quantity-exceeded.error.ts` | `class MaxQuantityExceededError` |

**Middleware:** factory `create*Middleware` ou classe `*Middleware` — arquivo `validation.middleware.ts`.

**Extractors / strategies:** `EventNameDetailTypeExtractor`, `OtelTraceContextPropagator` — substantivo que descreve a estratégia.

### Mapeamento lib ↔ serviço

| Lib | Serviço equivalente |
|-----|---------------------|
| `domain/.../services/messaging-service.ts` | `features/*/use-cases/*.use-case.ts` |
| `domain/.../ports/*.port.ts` | `features/*/ports/*.repository.ts` |
| `infrastructure/adapters/` | `infrastructure/persistence/db-*.repository.ts` |
| `infrastructure/nestjs/*.module.ts` | `features/*/*.module.ts` |
| — | `features/*/presentation/*.resolver.ts` |

### O que evitar na nomenclatura

| Evitar | Usar |
|--------|------|
| `utils.ts`, `helpers.ts` | Nome do domínio ou camada |
| `IManager`, prefixo `I` em interfaces | `CartRepository`, `EventPublisherPort` |
| `cartRepo.ts`, abreviações obscuras | `cart.repository.ts`, `DBCartRepository` |
| `data.ts`, `models.ts` | `entities/`, `value-objects/` |
| `service.ts` genérico na raiz | `messaging-service.ts` com contexto |
| Arquivo ≠ classe principal | Renomear arquivo ou classe para coincidir |
| `SCREAMING_SNAKE` em nomes de arquivo | kebab-case sempre |

---

## Clean code — regras práticas

> Tipagem detalhada e code smells: seções [**Tipagem TypeScript**](#tipagem-typescript) e [**Code smells a evitar**](#code-smells-a-evitar).

### Funções e classes

- **Uma responsabilidade** por classe/arquivo
- **Métodos pequenos** — extrair quando passar de ~15 de complexidade cognitiva (Biome alerta em 15)
- **Parâmetros explícitos** — preferir objeto `Params` quando > 3 args (`AddToCartParams`)
- **Sem `any`** — tipar ports e payloads; generics quando necessário (`DomainEvent<T>`)
- **Imutabilidade** em value objects; entidades mutáveis com métodos que enforcem invariantes

### Dependências

```typescript
// ✅ domain importa domain
import { CartItem } from '../entities/cart-item';

// ✅ infrastructure importa domain
import type { CartRepository } from '@/domain/cart/ports/cart.repository';

// ❌ domain importa infrastructure
import { DBCartRepository } from '../../infrastructure/...';
```

### O que evitar

| Anti-pattern | Alternativa |
|--------------|-------------|
| Anemic model (só dados, lógica no service) | Métodos na entidade |
| God class / service de 500 linhas | Dividir por use case ou domain service |
| Lógica no resolver/controller | Use case / domain service |
| ORM decorators na entidade de domínio | Entry separada + mapper no adapter |
| Exportar paths internos | Barrel em `index.ts` |
| `console.log` em produção | Logger injetável no adapter (serviço) |
| Catch genérico sem re-throw tipado | Erros de domínio ou wrap com cause |

---

## SOLID — SRP e OCP

Princípios que orientam **onde** colocar código e **como** estender comportamento sem reescrever o existente. A arquitetura hexagonal do ecossistema existe, em grande parte, para torná-los naturais no dia a dia.

### SRP — Single Responsibility Principle

> Cada módulo/classe deve ter **uma única razão para mudar**.

Não significa “uma linha por método” — significa que mudanças distintas (regra de negócio, GraphQL, SQL, AWS) não devem viver no mesmo lugar.

#### Como aplicamos no ecossistema

| Responsabilidade | Onde fica | Razão de mudar |
|------------------|-----------|----------------|
| Invariantes do carrinho | `Cart`, `CartItem` (entity) | Regra de quantidade, itens |
| Fluxo “adicionar ao carrinho” | `AddToCartUseCase` | Ordem dos passos da operação |
| Persistência do carrinho | `DBCartRepository` | Schema SQL, TypeORM |
| Contrato de persistência | `CartRepository` (port) | Raramente — só se a operação mudar |
| Exposição GraphQL | `CartResolver` + DTOs | Schema, campos, auth |
| Publicação de eventos | `EventBridgeEventPublisher` | API AWS EventBridge |
| Orquestração de messaging | `MessagingService` | Fluxo publish/consume |
| Validação de evento | `EventNameValidator`, chain | Regras de formato |
| Serialização JSON | `EventSerializer` (application) | Formato técnico |
| Wiring NestJS | `MessagingModule`, `CartModule` | DI, configuração |

#### Decisões de design que reforçam SRP

1. **Um use case por operação** — `AddToCartUseCase`, `RemoveFromCartUseCase`, não `CartService` com 15 métodos públicos misturando fluxos.
2. **Entidade rica, use case fino** — regras de `CartItem` (1–999) ficam na entidade; use case orquestra ports e lança erros de domínio.
3. **Resolver/controller sem regra** — só traduz input → `execute()` → output.
4. **Port estreito** — `CartRepository` expõe `save`, `findBySessionAndStore`, não “qualquer query SQL”.
5. **Erro por situação** — `MaxQuantityExceededError` separado de `ProductUnavailableError`; cada um muda por motivo diferente.
6. **Application vs domain** — `EventSerializer` serializa; `MessagingService` orquestra; validators validam — três razões de mudar, três lugares.

```typescript
// ✅ SRP — use case orquestra; entidade aplica regra local; port persiste
async execute(params: AddToCartParams): Promise<Cart> {
    const result = await this.productRepository.findByIdWithStore(productId);
    if (!result?.product.isAvailable()) throw new ProductUnavailableError();

    let cart = await this.cartRepository.findBySessionAndStore(sessionId, storeId) ?? new Cart(sessionId, storeId);
    cart.addItem(productId, 1); // regra de item na entidade
    await this.cartRepository.save(cart);
    return cart;
}

// ❌ violação — resolver com SQL, validação e regra de negócio no mesmo método
```

#### Sinais de violação de SRP

- Classe `*Service` ou `*Manager` que cresce sem limite
- Adapter de banco que valida regra de negócio
- Domain importando `@nestjs/common` ou AWS SDK
- DTO GraphQL usado dentro do use case como modelo de domínio
- Arquivo `utils.ts` acumulando funções não relacionadas

**Correção:** extrair use case, mover regra para entidade, criar port ou validator dedicado.

---

### OCP — Open/Closed Principle

> Aberto para **extensão**, fechado para **modificação**.

Comportamento novo deve ser adicionado via novos tipos/adapters/middlewares — sem alterar código estável e testado no core.

#### Como aplicamos no ecossistema

| Mecanismo | Extensão (novo) | Core fechado |
|-----------|-----------------|--------------|
| **Ports & adapters** | Novo `SqsEventConsumer` | `MessagingService` inalterado |
| **Strategy** | Novo `DetailTypeExtractor` | `EventBridgeEventPublisher` recebe extractor injetado |
| **Chain of Responsibility** | Novo `EventValidator` na chain | `EventValidatorChain.create()` compõe sem editar validators existentes |
| **Middleware pipeline** | `messaging.use('publish', customMw)` | Pipeline default intacta; opt-out via `defaults` |
| **Trace propagator** | `DatadogTracePropagator implements TraceContextPropagatorPort` | `MessagingService` usa port genérico |
| **Storage (serviço)** | `S3StorageService` / `LocalStorageService` | Port `StorageService` |
| **Novo broker** | Adapter em `infrastructure/adapters/` | Domain ports e services |

#### Exemplos concretos

**Novo adapter sem tocar no domain (OCP + DIP):**

```typescript
// Novo broker: só infrastructure/
export class KafkaEventPublisher implements EventPublisherPort {
    async publish(serializedEvent: string): Promise<void> {
        /* Kafka SDK */
    }
}

// MessagingService — sem alteração
const messaging = new MessagingService(kafkaPublisher, consumer, serializer, config);
```

**Nova validação na chain:**

```typescript
class CustomPayloadValidator extends EventValidator {
    protected check(event: DomainEvent): void {
        /* nova regra */
    }
}

// Estender chain na factory — validators existentes intactos
```

**Middleware customizado (nodejs-messaging):**

```typescript
messaging.use('publish', async (ctx, next) => {
    ctx.metadata.auditUser = 'system';
    await next();
});
// Defaults (validation, serialization, trace) não foram editados
```

**Novo use case no serviço (online-catalog):**

Adicionar `TransferCartUseCase` = novo arquivo + registro no module — **não** editar `AddToCartUseCase`.

#### Decisões de design que reforçam OCP

| Decisão | Benefício OCP |
|---------|---------------|
| Depender de **interface** (port), não de classe concreta | Trocar/ adicionar adapter |
| **Compor** validators/middlewares em listas | Inserir passo no meio/fim sem rewrite |
| **Injetar** strategies (`DetailTypeExtractor`) | Novo algoritmo sem fork do publisher |
| **Opt-out** de defaults (`defaults.validation: false`) | Comportamento alternativo sem deletar código |
| **Feature modules** isolados (`cart.module.ts`) | Nova feature = novo módulo |
| Evitar `switch (brokerType)` no domain | Cada case vira adapter registrado na infra |
| Export mínimo em `index.ts` | Internals podem evoluir; API pública estável |

#### Quando **modificar** o core é aceitável

OCP não proíbe mudanças — proíbe **editar código estável** para cada variação. Modifique o domain quando:

- A **regra de negócio** em si mudou (não só o broker ou o ORM)
- Um port precisa de **nova operação** que é conceito de domínio (ex.: `CartRepository.transferItems` — já modelado no online-catalog)
- Correção de bug em invariante de entidade

Nesses casos, alterar `Cart` ou `CartRepository` é correto — a responsabilidade do domínio evoluiu.

#### Sinais de violação de OCP

- `if (storageType === 's3')` espalhado em use cases
- Editar `MessagingService.publish()` para cada novo broker
- Copiar/colar use case para variar um passo
- Enum `BrokerType` no domain crescendo a cada integração

**Correção:** extrair port, strategy ou middleware; registrar implementação na infra.

---

### SRP + OCP juntos — guia rápido de decisão

```mermaid
flowchart TD
    Q1{Nova funcionalidade?}
    Q1 -->|Nova regra de negócio| D[Domain: entity, error ou validator]
    Q1 -->|Novo fluxo/operacao| U[Use case ou domain service dedicado]
    Q1 -->|Nova integracao externa| A[Adapter + port se necessario]
    Q1 -->|Passo opcional no pipeline| M[Middleware ou validator na chain]
    Q1 -->|Novo formato de entrada| P[Presentation DTO ou serializer]

    D --> SRP1[Uma razao de mudar por arquivo]
    U --> SRP1
    A --> OCP1[Core inalterado — nova classe]
    M --> OCP1
    P --> SRP1
```

| Pergunta | Preferir |
|----------|----------|
| Onde colocar lógica nova de negócio? | Entity ou use case **novo** (SRP) |
| Como integrar novo broker/DB? | Novo adapter no port existente (OCP) |
| Como adicionar passo antes do publish? | Middleware `use('publish', ...)` (OCP) |
| Como adicionar validação? | Novo `EventValidator` na chain (OCP) |
| Como expor nova operação GraphQL? | Novo use case + mutation no resolver (SRP) |
| Precisa alterar 5 arquivos estáveis? | Repensar: provável violação de OCP |

---

### Princípios relacionados (resumo)

| Princípio | Relação com SRP/OCP no ecossistema |
|-----------|-------------------------------------|
| **DIP** (Dependency Inversion) | Use cases dependem de ports — habilita OCP nos adapters |
| **ISP** (Interface Segregation) | Ports pequenos (`EventPublisherPort.publish`) — evita “god port” |
| **LSP** (Liskov Substitution) | Qualquer `CartRepository` ou `EventPublisherPort` substituível nos testes e prod |

---

## Acoplamento e coesão

Complementam SRP e OCP: **SRP** tende a aumentar coesão; **ports/DIP** tendem a reduzir acoplamento. Objetivo prático — **baixo acoplamento entre módulos, alta coesão dentro de cada módulo**.

| Conceito | Definição | Objetivo |
|----------|-----------|----------|
| **Acoplamento** | Grau em que um módulo depende de detalhes de outro | **Baixo** — mudar AWS não quebra domain |
| **Coesão** | Grau em que elementos de um módulo pertencem juntos | **Alta** — tudo em `Cart` fala de carrinho |

### Relação com a arquitetura hexagonal

```
Alta coesão (dentro)          Baixo acoplamento (entre)
─────────────────────         ──────────────────────────
Cart + CartItem               Cart ──► CartRepository (port)
AddToCartUseCase               UseCase ──► ports (interfaces)
EventValidatorChain            Domain ──X── EventBridge SDK
DBCartRepository               Infra ──► Domain (só tipos/contratos)
```

A regra **“dependências apontam para dentro”** existe para **reduzir acoplamento** do core com infraestrutura. Pastas por **contexto** (`cart/`, `messaging/`) existem para **aumentar coesão**.

---

### Acoplamento — tipos e como evitamos

| Tipo | O que é | Risco | Como evitamos no ecossistema |
|------|---------|-------|------------------------------|
| **Content** (conteúdo) | Acessa internals de outro módulo | Quebra ao refatorar | API pública só via `index.ts`; `import type` de ports |
| **Stamp** (marca) | Compartilha estrutura rígida desnecessária | Mudança em DTO quebra domain | DTO GraphQL ≠ entity; mapper `CartOutput.fromUseCase()` |
| **Control** (controle) | Um módulo dita fluxo interno do outro | Difícil substituir | Use case orquestra; não chama métodos internos de adapter |
| **External** (externo) | Depende de SDK/API de terceiros | Vendor lock-in no core | SDK só em `infrastructure/adapters/` |
| **Common** (comum) | Estado global compartilhado | Efeitos colaterais | Evitar singletons; correlationId via serviço, não global |
| **Data** (dados) | Troca dados via interface estável | Aceitável | Ports recebem/devolvem tipos de domínio |

#### Acoplamento aceitável vs problemático

```typescript
// ✅ Baixo acoplamento — use case depende do port (abstração)
constructor(@Inject(CART_REPOSITORY) private cartRepository: CartRepository) {}

// ✅ Baixo acoplamento — lib publica interface; consumidor escolhe adapter
export type { EventPublisherPort } from './domain/messaging/ports';

// ⚠️ Acoplamento moderado — use case usa outro contexto via port (ok se conceito de domínio)
constructor(@Inject(PRODUCT_REPOSITORY) private productRepository: ProductRepository) {}

// ❌ Alto acoplamento — domain importa implementação concreta
import { DBCartRepository } from '../../infrastructure/persistence/cart/db-cart.repository';

// ❌ Alto acoplamento — use case conhece TypeORM / GraphQL / AWS
import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { CartOutput } from '../presentation/dto/cart.output';
```

#### Decisões que **reduzem** acoplamento

| Decisão | Efeito |
|---------|--------|
| **Ports** em vez de classes concretas | Domain não sabe se persistência é MySQL ou SQLite |
| **`import type`** nos contratos | Sem dependência de runtime do adapter |
| **DTOs na presentation** | GraphQL muda sem alterar `Cart` |
| **Entry ORM separada** | Schema SQL muda sem alterar entity |
| **Peer deps opcionais** (Nest, OTel) | Lib core funciona sem framework |
| **Export mínimo** em `index.ts` | Internals refatoráveis |
| **Injeção via token** | Substituir implementação no module |
| **Domain event como string** no port | Publisher não acoplado ao shape interno do evento |

#### Sinais de **alto acoplamento**

- Mudar coluna no banco exige editar use case e resolver
- Teste unitário de domain precisa mockar Nest ou AWS
- Import de `infrastructure/` dentro de `domain/`
- Feature A importa entities internas da feature B (não via port público)
- Lib exporta classes de adapter que consumidor não deveria instanciar diretamente

**Correção:** introduzir port, DTO ou facade; mover SDK para adapter; re-exportar só abstrações.

---

### Coesão — tipos e como reforçamos

| Tipo de coesão | Qualidade | Exemplo no ecossistema |
|----------------|-----------|------------------------|
| **Funcional** | ★★★ Ideal | `AddToCartUseCase` — só “adicionar ao carrinho” |
| **Sequencial** | ★★ Boa | Middleware pipeline — saída de um passo alimenta o próximo |
| **Comunicacional** | ★★ Aceitável | `domain/messaging/validators/` — tudo valida eventos |
| **Temporal** | ★ Fraca | “Roda no startup” — evitar agrupar só por timing |
| **Lógica** | ★ Fraca | `utils.ts` com funções não relacionadas |
| **Coincidencial** | ✗ Evitar | Arquivo com código colado sem relação |

#### O que tende a ser **coeso** no ecossistema

| Módulo | Elementos que pertencem juntos |
|--------|--------------------------------|
| `features/cart/` | entities, errors, ports, use cases, resolver, module |
| `domain/messaging/validators/` | validators de evento + chain factory |
| `domain/messaging/middleware/publish/` | middlewares só do fluxo publish |
| `infrastructure/adapters/sqs/` | config + consumer SQS |
| `CartItem` + `CartItem.create()` | invariantes de quantidade no mesmo lugar |
| `EventValidatorChain` | composição de validators de um único propósito |

#### Decisões que **aumentam** coesão

| Decisão | Efeito |
|---------|--------|
| **Feature/context folder** | Tudo de “cart” junto — fácil navegar e revisar |
| **Um use case por arquivo** | Arquivo = um fluxo de negócio |
| **Erro dedicado por regra** | `MaxQuantityExceededError` coeso com sua regra |
| **Subpastas por papel** | `entities/`, `ports/`, `errors/` — agrupamento lógico |
| **Value object** | `EventMetadata` encapsula metadados relacionados |
| **Validator único por regra** | `EventNameValidator` — uma responsabilidade |

#### Sinais de **baixa coesão**

- `CartService` com add, remove, checkout, email, report
- `helpers.ts` com formatDate + validateCart + hashPassword
- Port com 20 métodos de domínios diferentes
- Module Nest que registra providers de features unrelated
- Classe que mapeia DTO **e** executa SQL **e** publica evento

**Correção:** split por use case, extrair value objects, dividir ports (ISP), mover infra para adapter.

---

### Acoplamento × coesão — trade-offs práticos

| Situação | Preferir | Por quê |
|----------|----------|---------|
| Use case precisa de produto **e** carrinho | Dois ports injetados | Coesão por fluxo; acoplamento só via contratos |
| Validar nome **e** payload do evento | Dois validators na chain | Cada um coeso; composição desacoplada |
| Resolver retorna cart | `CartOutput.fromUseCase(result)` | Presentation coesa; domain não conhece GraphQL |
| Novo storage S3/local | Dois adapters, um port | OCP + baixo acoplamento ao vendor |
| Shared `ApplicationError` | Pasta `shared/errors/` | Coesão transversal **controlada** — não virar “god shared” |

**Cuidado:** extrair `shared/` demais cria **acoplamento comum** — use só para erros/tipos realmente transversais; preferir coesão dentro do contexto (`domain/cart/errors/`).

---

### Exemplo integrado (online-catalog — cart)

| Aspecto | Avaliação | Motivo |
|---------|-----------|--------|
| `Cart.addItem()` | Alta coesão | Regra de item no lugar certo |
| `AddToCartUseCase` | Alta coesão | Um fluxo por classe |
| `CartRepository` port | Baixo acoplamento | Use case não conhece SQL |
| `DBCartRepository` | Coeso com infra | Só persistência de cart |
| `CartResolver` | Coeso na presentation | Só GraphQL + delegação |
| `CartOutput.fromUseCase()` | Desacopla camadas | Domain não depende de `@Field()` |

---

### Exemplo integrado (nodejs-messaging)

| Aspecto | Avaliação | Motivo |
|---------|-----------|--------|
| `MessagingService` | Coeso | Orquestra publish/consume de messaging |
| `EventPublisherPort.publish(string)` | Baixo acoplamento | Domain não conhece EventBridge |
| `EventBridgeEventPublisher` | Coeso | Só entrega ao broker |
| Middleware pipeline | Coesão sequencial + extensão desacoplada | Passos relacionados; custom via `use()` |
| `EventSerializer` em application | Coeso + SRP | Serialização separada de regra de evento |

---

### Guia rápido — pergunta antes de commitar

| Pergunta | Se “não” → repensar |
|----------|---------------------|
| Este arquivo tem **um** propósito claro? | Baixa coesão — dividir |
| Posso testar sem Nest/AWS/DB real? | Alto acoplamento — introduzir port |
| Mudança de ORM afeta entity? | Acoplamento content — separar entry |
| Nova integração exige editar domain? | Violou OCP/acoplamento — novo adapter |
| `shared/` está virando depósito genérico? | Baixa coesão — mover para contexto |

---

### Ligação com SRP, OCP e DIP

| Princípio | Coesão | Acoplamento |
|-----------|--------|-------------|
| **SRP** | ↑ divide responsabilidades misturadas | ↓ menos motivos cruzados para mudar |
| **OCP** | ↑ extensões em módulos focados | ↓ core não depende de variantes |
| **DIP** | — | ↓ depende de abstração, não de detalhe |
| **ISP** | ↑ port pequeno e focado | ↓ cliente não arrasta métodos irrelevantes |

---

## Tipagem TypeScript

O template usa **`strict: true`** no `tsconfig.json` e Biome com `noExplicitAny: warn`. Tipagem forte protege contratos entre camadas — especialmente ports, payloads de eventos e API pública da lib.

### Princípios

| Princípio | Aplicação |
|-----------|-----------|
| **Strict everywhere** | Sem `@ts-ignore` silencioso; corrigir na origem |
| **Sem `any`** | Usar genéricos, `unknown` ou tipos explícitos |
| **`unknown` na fronteira** | JSON externo, fila, HTTP — narrow antes de usar |
| **`import type`** | Ports e DTOs importados só como tipo — zero acoplamento runtime |
| **Tipos na API pública** | Exportar interfaces/types usados pelo consumidor em `index.ts` |
| **DTO ≠ domain** | GraphQL Input/Output nunca substituem entity |

### Onde tipar com rigor

| Camada | O que tipar | Exemplo |
|--------|-------------|---------|
| **Port** | Args, retornos, generics | `EventHandler<T>`, `CartRepository.save(cart: Cart)` |
| **Use case** | `*Params`, retorno explícito | `execute(params: AddToCartParams): Promise<Cart>` |
| **Entity / VO** | Campos e factories | `static create(...): CartItem` |
| **Error** | `readonly code` literal | `readonly code = 'MAX_QUANTITY_EXCEEDED'` |
| **Middleware** | Context dedicado | `PublishContext`, `ConsumeContext` |
| **Module options** | Interface de config | `ExampleLibModuleOptions`, `MessagingServiceConfig` |
| **Adapter** | Tipos do SDK mapeados para domain | Entry → Entity no repository |

### Padrões recomendados

**Params object (evita listas longas de parâmetros):**

```typescript
export interface AddToCartParams {
    sessionId: string;
    storeId: string;
    productId: string;
}

async execute(params: AddToCartParams): Promise<Cart> { /* ... */ }
```

**Genéricos para payloads reutilizáveis:**

```typescript
export interface PublishEventInput<T = unknown> {
    name: string;
    payload: T;
}

export type EventHandler<T = unknown> = (event: DomainEvent<T>) => Promise<void>;

// Consumidor ganha inferência:
messaging.subscribe<{ orderId: string }>('OrderCreated', async (event) => {
    event.payload.orderId; // typed
});
```

**Port com `import type`:**

```typescript
import type { CartRepository } from '../ports/cart.repository';
// ou no consumidor de contrato:
import type { EventPublisherPort } from '@org/messaging';
```

**Erro com `code` literal (consumidor pode discriminar):**

```typescript
export class MaxQuantityExceededError extends ApplicationError {
    readonly code = 'MAX_QUANTITY_EXCEEDED' as const;
}
```

**`unknown` + narrow na fronteira (deserialização, filas):**

```typescript
function parsePayload(raw: string): unknown {
    return JSON.parse(raw);
}

function assertOrderPayload(value: unknown): asserts value is { orderId: string } {
    if (typeof value !== 'object' || value === null || !('orderId' in value)) {
        throw new ApplicationError('Invalid payload');
    }
}
```

**Retorno explícito em API pública e use cases** — facilita refatoração e documentação `.d.ts`.

### O que evitar na tipagem

| Evitar | Preferir |
|--------|----------|
| `any` | Genérico `<T>` ou tipo concreto |
| `as SomeType` sem validação | Type guard / validator / `asserts` |
| `!` non-null assertion | Checagem explícita ou early return |
| `@ts-expect-error` permanente | Corrigir tipo ou wrapper tipado |
| Objeto literal “solto” em API pública | Interface exportada |
| `Record<string, any>` | `Record<string, unknown>` + narrow |
| Reusar DTO GraphQL no domain | Mapper `CartOutput.fromUseCase()` |
| Tipos inline duplicados | Extrair `type`/`interface` nomeado |
| Enum TS grande para erros | Classes de erro com `code` string |
| Omitir retorno em funções públicas | `: Promise<Cart>` explícito |

### Tipagem e camadas

```typescript
// ✅ Presentation — DTO mapeia resultado tipado do use case
static fromUseCase(result: GetCartResult): CartOutput { /* ... */ }

// ✅ Application — serializer com codes tipados
throw new ApplicationError('...', 'CANNOT_SERIALIZE_NULL');

// ❌ Domain — payload como any vindo da fila
subscribe(eventName: string, handler: (payload: any) => void)
```

### Ferramentas do template

- `yarn typecheck` — `tsc --noEmit` em CI e pre-push
- Biome `noExplicitAny: warn` — desligado só em `*.spec.ts` se necessário
- Build gera `.d.ts` — tipos exportados devem estar corretos para consumidores

---

## Code smells a evitar

Code smells são sintomas de design frágil — não são bugs, mas indicam onde refatorar. Lista alinhada ao ecossistema hexagonal/Nest.

### Bloaters (código inchado)

| Smell | Sintoma | Correção no ecossistema |
|-------|---------|-------------------------|
| **God class / god service** | `CartService` com 20+ métodos | Um **use case** por operação |
| **Long method** | `execute()` com 100+ linhas | Extrair steps privados ou domain service |
| **Long parameter list** | 6+ args em função pública | Interface `*Params` |
| **Data clump** | `sessionId`, `storeId` sempre juntos | Value object ou `Params` |
| **Large module** | `app.module.ts` importa tudo | Feature modules isolados |

### Object-orientation abusers

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **Switch on type** | `switch (brokerType)` no domain | Strategy + adapter registrado na infra |
| **Alternative classes with different interfaces** | Adapters sem port comum | Unificar contrato no port |
| **Refused bequest** | Subclass que ignora métodos da base | Composição ou split de hierarquia |

### Change preventers

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **Divergent change** | Uma classe muda por motivos diferentes | SRP — split por responsabilidade |
| **Shotgun surgery** | Uma feature exige editar 10 arquivos não relacionados | Cohesão por feature folder; revisar acoplamento |
| **Parallel inheritance** | Cada adapter exige nova subclass em cadeia | Composição, middleware, ports |

### Dispensables (descartáveis)

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **Dead code** | Métodos/exports nunca usados | Remover; Biome `noUnusedImports` |
| **Speculative generality** | Abstração “para um dia” | YAGNI — implementar quando necessário |
| **Duplicate code** | Mesma validação em 3 use cases | Validator, entity method ou domain service |
| **Comments explaining bad code** | “// hack porque…” | Refatorar; comentário só para *por quê* não óbvio |
| **Magic numbers/strings** | `if (qty > 999)` espalhado | Constante nomeada ou invariante na entity |

### Couplers (acopladores)

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **Feature envy** | Use case manipula internals de outra entity | Mover método para entity correta |
| **Inappropriate intimacy** | Adapter acessa campos privados de outro módulo | Port + métodos públicos do domain |
| **Message chain** | `a.getB().getC().getD()` | Tell, don't ask — método no objeto certo |
| **Middle man** | Classe só repassa 100% das chamadas | Remover camada ou justificar (facade fina ok) |
| **Insider trading** | Domain conhece detalhe de infra | Inverter via port |

### Smells de domínio e arquitetura

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **Anemic domain model** | Entity só getters; lógica no service | `cart.addItem()`, `CartItem.create()` |
| **Primitive obsession** | `string` para email, money, id sem VO | Value object quando há regras |
| **Leaky abstraction** | Port expõe detalhe SQL/AWS | Port fala linguagem de domínio |
| **Exception swallowing** | `catch (e) {}` ou log sem re-throw | Erro tipado ou wrap com `cause` |
| **Boolean flag argument** | `save(cart, sendEmail: true)` | Use case separado ou strategy |
| **Train wreck no resolver** | Lógica + SQL + map no resolver | Delegar ao use case |
| **Shared mutable state** | Variável global de correlationId | `setCorrelationId` no serviço ou contexto explícito |
| **Stringly typed** | `'MAX_QTY'` solto sem classe/`code` | `MaxQuantityExceededError` |
| **Over-export** | `index.ts` exporta adapters internos | Export mínimo — só API estável |

### Smells de tipagem

| Smell | Sintoma | Correção |
|-------|---------|----------|
| **`any` creep** | `payload: any` em handler | Genérico `EventHandler<T>` |
| **Type assertion habit** | `as Cart` em todo parse | Validator + narrow |
| **Nullable soup** | `string \| null \| undefined` sem regra | Optional explícito; `@Field nullable` no DTO |
| **Implicit any** | Parâmetro sem tipo em função pública | Tipar args e retorno |

### Prioridade de refatoração

```
1. Corrigir smell que quebra camadas (domain → infra, lógica no resolver)
2. God class / shotgun surgery (impacto em manutenção)
3. Duplicação e anemic model
4. Magic values e tipagem fraca
5. Middle man / speculative generality (avaliar caso a caso)
```

### Checagem rápida (code review / IA)

| Pergunta | Smell provável |
|----------|----------------|
| Precisei de `any` ou `as`? | Tipagem fraca / leaky boundary |
| Editei 5+ arquivos para uma variação? | Shotgun surgery / OCP violado |
| Classe cresce a cada PR? | God class |
| Teste precisa de DB real para regra de negócio? | Lógica no adapter |
| Mesmo `if` copiado 3 vezes? | Duplicate code |
| Comentário explica *o quê* o código faz? | Long method / nomes ruins |

---

## Padrões de design úteis

| Padrão | Quando usar | Exemplo no ecossistema | SRP / OCP |
|--------|-------------|------------------------|-----------|
| **Ports & Adapters** | Sempre | EventBridge, SQS, DB repos | OCP: novo adapter; SRP: infra separada |
| **Factory Method** | Criação com validação | `DomainEvent.create()`, `CartItem.create()` | SRP: invariantes na factory |
| **Chain of Responsibility** | Validações encadeadas | `EventValidatorChain` | OCP: novo validator na chain |
| **Strategy** | Algoritmo intercambiável | `DetailTypeExtractor`, trace propagators | OCP: nova strategy injetada |
| **Middleware pipeline** | Fluxos composáveis | Publish/consume em nodejs-messaging | OCP: `use()` sem editar core |
| **Template Method** | Esqueleto com hooks | `EventValidator` base class | OCP: subclass com `check()` |

Padrões reduzem acoplamento (ports, strategy) e aumentam coesão (validator único, middleware por fluxo).

---

## Checklist — nova funcionalidade na lib

### 1. Domain

- [ ] Entidades/value objects com invariantes
- [ ] Port(s) se houver dependência externa
- [ ] Erros tipados com `code`
- [ ] Domain service se orquestrar múltiplas entidades/ports
- [ ] Testes unitários colocados (`*.spec.ts`)
- [ ] Arquivos kebab-case com sufixo correto (`.port.ts`, `.service.ts`, `.error.ts`)
- [ ] **SRP:** uma razão de mudar por classe; regras na entidade, não no adapter
- [ ] **OCP:** extensão via validator/middleware/strategy — evitar editar services estáveis
- [ ] **Coesão:** módulo focado no contexto; sem `utils` genérico
- [ ] **Acoplamento:** domain sem imports de infra/SDK/presentation
- [ ] **Tipagem:** sem `any`; Params/retornos explícitos; `import type` em ports
- [ ] **Smells:** sem god class, lógica no adapter/resolver, duplicação de validação

### 2. Application (se necessário)

- [ ] Serviço de orquestração sem regra de negócio nova
- [ ] Depende de ports, não de adapters concretos

### 3. Infrastructure

- [ ] Adapter implementa port
- [ ] Módulo NestJS (se expor DI) em `infrastructure/nestjs/`
- [ ] Token string + `@Inject(TOKEN)` no wiring
- [ ] **OCP:** novo broker/storage = novo adapter, sem alterar domain

### 4. API pública

- [ ] Export em `src/index.ts`
- [ ] Documentar no README
- [ ] Peers/dependencies corretos no `package.json`

---

## Fluxo de dependências (resumo)

```
Consumidor da lib
       │
       ▼
  src/index.ts  ──────────────────────────────┐
       │                                       │
       ├── domain/          (sem deps externas) │
       ├── application/     → domain            │
       └── infrastructure/ → domain, application
                              │
                              └── adapters (AWS, Nest, etc.)
```

Em **online-catalog-backend**, o fluxo equivalente é:

```
GraphQL Client → Resolver → UseCase → Entity + Port → DBRepository → TypeORM Entry
```

---

## Referências de código

| Projeto | O que estudar |
|---------|---------------|
| `online-catalog-backend` | `src/features/cart/` — entidade, use case, port, resolver, DB adapter |
| `@gsomenzi/nodejs-messaging` | `src/domain/messaging/` — ports, validators, middleware |
| `@gsomenzi/nodejs-messaging` | `docs/architecture.md` — diagramas e fluxos |
| Este template | `src/domain/math/`, `src/infrastructure/nestjs/` — mínimo viável |

---

## O que NÃO fazer (resumo)

- Lógica de negócio em adapters ou resolvers
- Framework/ORM no `domain/`
- Acoplar lib a um broker/banco específico no core
- Expor implementações internas na API pública
- Erros genéricos sem `code` para consumidores tratarem
- Ignorar a regra de dependência entre camadas
- Alta coesão de coincidência (`utils.ts`, god service) ou acoplamento domain → infra
- `any`, type assertions sem validação, ou DTO vazando para o domain
- Code smells de camada: anemic model, exception swallowing, switch de broker no core
