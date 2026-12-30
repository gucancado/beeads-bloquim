# MindTask — Guia para Agentes

## Visão Geral

MindTask é uma plataforma web de planejamento e gestão de tarefas baseada em mapas mentais. Equipes criam planos de ação visualmente em um canvas estilo mapa mental (ReactFlow) e transformam cards em tarefas atribuídas a usuários. Suporta aprovações, subtarefas, recorrência, templates, anexos, comentários, busca global e integração com Google Calendar.

## Stack Tecnológica

| Camada | Tecnologia |
|--------|-----------|
| Monorepo | pnpm workspaces |
| Runtime | Node.js 24 |
| Linguagem | TypeScript 5.9 |
| Frontend | React 19 + Vite 7 + Tailwind CSS 4 + ReactFlow |
| Backend | Express 5 (async handlers nativos) |
| Banco | PostgreSQL + Drizzle ORM |
| Validação | Zod v4 (`import { z } from "zod/v4"`), drizzle-zod |
| Auth | JWT via jsonwebtoken + bcryptjs (cookie HttpOnly `token`) |
| Estado | Zustand + React Query (TanStack Query v5) |
| Canvas | ReactFlow (custom nodes: MindMapNode, TextNode, ShapeNode, ApprovalNode, ApprovalJoinNode) |
| Gráficos | Recharts |
| API codegen | Orval (OpenAPI → React Query hooks + Zod schemas) |
| Build | esbuild (CJS bundle para api-server) |
| Realtime | WebSocket (presença de usuários no mapa) |
| Object Storage | Cloudflare R2 (S3-compatible, presigned URLs via `lib/storage`) |
| Rich Text | Tiptap (editor de texto nos TextNodes e descrições) |

## Estrutura do Monorepo

```
artifacts/
  api-server/               # Express 5 API (porta definida por PORT, rota /api)
    src/
      routes/
        index.ts             # Montagem de todas as rotas
        auth.ts              # register, login, logout, me, me/workspaces
        workspaces.ts        # CRUD workspaces, membros, dashboard, sugestões
        maps.ts              # CRUD mapas
        cards.ts             # CRUD cards + task por card + aprovações
        connections.ts       # Conexões entre cards
        myTasks.ts           # Minhas tarefas (CRUD, subtasks, comments, attachments, activities)
        workspaceTasks.ts    # Tarefas do workspace (counts, aprovações, approve/reject)
        tasksSearch.ts       # Busca global de tarefas
        taskTemplates.ts     # CRUD templates + subtasks de template + apply + from-task
        planTemplates.ts     # Modelos de plano de ação do usuário (listar/renomear/excluir)
        mapPlanTemplates.ts  # Capturar/aplicar modelo de plano num mapa
        comments.ts          # Comentários em cards e tarefas
        textElements.ts      # Elementos de texto livre no mapa
        shapes.ts            # Formas desenhadas no mapa (rect, ellipse, line, image)
        storage.ts           # Upload presigned URL + serve de objetos
        sidebar.ts           # Ordem/estado da sidebar
        recentMaps.ts        # Mapas recentes
        health.ts            # Health check
        integrations/
          google-calendar.ts # OAuth + eventos do Google Calendar
      services/
        approvalActionService.ts    # Aprovar/reprovar tarefas
        approvalChainService.ts     # Cadeia de aprovação sequencial/paralela
        approvalCrudService.ts      # CRUD de aprovadores
        taskActivation.ts           # Ativação de tarefas recorrentes
        taskAttachmentsService.ts   # Lógica de anexos
        taskDuplicateService.ts     # Duplicação de tarefas
        taskStatusService.ts        # Transições de status
        taskSubtasksService.ts      # Lógica de subtarefas
        taskTemplatesService.ts     # Lógica de templates
        planTemplates/
          types.ts                  # Formato do snapshot do modelo de plano
          capture.ts                # Seleção do mapa → snapshot
          apply.ts                  # Snapshot → novos cards/textos/formas/conexões
          service.ts                # CRUD + orquestração (privado por usuário)
        taskVisualSyncService.ts    # Sincronização task.status → card.statusVisual
        googleCalendarService.ts    # Integração Google Calendar
      middlewares/
        auth.ts              # JWT middleware + signToken()
        permissions.ts       # requireWorkspaceRole()
        errorHandler.ts      # Error handler global
        rateLimit.ts         # Rate limiting
        requestLogger.ts     # Logger de requisições
      realtime/
        presenceServer.ts    # Servidor WebSocket de presença
        presenceRoom.ts      # Salas de presença por mapa
        presenceTypes.ts     # Tipos de presença

  mindtask-app/              # React + Vite (frontend, porta definida por PORT, rota /)
    src/
      pages/
        login.tsx, register.tsx
        workspaces/index.tsx     # Lista de workspaces
        workspaces/detail.tsx    # Detalhe com tabs: Mapas, Dashboard, Membros
        maps/canvas.tsx          # Canvas ReactFlow com todos os tipos de nodes
        my-tasks.tsx             # Minhas Tarefas com filtros
        templates.tsx            # Gerenciamento de templates de tarefa
        settings/integrations.tsx # Configuração de integrações (Google Calendar)
        not-found.tsx
      components/
        layout/
          AppLayout.tsx          # Sidebar + auth redirect
          GlobalTaskSearch.tsx   # Busca global de tarefas
          SidebarWorkspaceList.tsx # Lista de workspaces na sidebar
          PageBreadcrumb.tsx     # Breadcrumbs
          ThemeToggle.tsx        # Toggle dark/light mode
        maps/
          MindMapNode.tsx        # Node de card com cor por status
          TextNode.tsx           # Node de texto livre (Tiptap)
          TextNodeEditor.tsx     # Editor inline do TextNode
          ShapeNode.tsx          # Node de forma (rect, ellipse, line, image)
          PlanTemplateMenu.tsx   # Menu do canvas: salvar seleção / aplicar modelo de plano
          ApprovalNode.tsx       # Node de aprovação (violeta)
          ApprovalJoinNode.tsx   # Ponto de convergência de aprovações
          ApprovalEdge.tsx       # Edge tracejada (aprovação)
          DeletableEdge.tsx      # Edge com botão de deletar
          CommentsSection.tsx    # Seção de comentários inline
          layerOrder.ts          # Ordenação de camadas no canvas
        tasks/
          TaskDetailModal.tsx    # Modal completo de edição de tarefa
          TaskListItem.tsx       # Item de lista de tarefas
          TaskHeaderActions.tsx  # Ações do cabeçalho da tarefa
          TaskDeleteDialog.tsx   # Diálogo de exclusão
          TaskApplyTemplateButton.tsx # Aplicar template à tarefa
          ApprovalTaskView.tsx   # Tela de aprovação (aprovar/reprovar)
          DescriptionEditor.tsx  # Editor de descrição rich text
          PriorityBadge.tsx      # Badge de prioridade
          RecurrencePanel.tsx    # Painel de recorrência
          RecurrencePopover.tsx  # Popover de configuração de recorrência
          AssigneeAvatarPicker.tsx # Seletor de responsável com avatar
          AssigneeFilterPills.tsx  # Filtro por responsável
          AttachmentsSection.tsx   # Seção de anexos
          approval/              # Componentes de aprovação
          subtasks/              # Componentes de subtarefas
          attachments/           # Viewer, thumbnail, tipos de anexo
          association/           # Chips de associação tarefa-card
        templates/
          TemplateDetailModal.tsx # Modal de edição de template
          PlanTemplatesTab.tsx   # Aba "planos de ação" da página de modelos
        profile/
          ProfileSheet.tsx       # Sheet de perfil do usuário
      hooks/
        useComments.ts, useGoogleCalendar.ts, useProfile.ts,
        usePositionHistory.ts, useHidden.ts, use-toast.ts
      lib/
        planTemplates.ts         # Tipos/contrato dos modelos de plano (rotas fora do OpenAPI)
        apiErrorMessage.ts       # Mensagem exibível de erro da API (byStatus)
      stores/                   # Zustand stores

  mockup-sandbox/              # Design preview server (rota /__mockup)

lib/
  api-spec/
    openapi.yaml               # Contrato OpenAPI 3.1 completo
    orval.config.ts             # Configuração do Orval
  api-client-react/
    src/
      custom-fetch.ts           # Injeta credentials: "include" em todas as requests
      generated/                # Hooks React Query gerados pelo Orval (NÃO editar)
      index.ts                  # Re-exporta hooks gerados
  api-zod/
    src/
      generated/                # Schemas Zod gerados pelo Orval (NÃO editar)
      index.ts
  db/
    src/schema/
      users.ts                  # users
      workspaces.ts             # workspaces, workspace_members
      maps.ts                   # maps, user_map_access (recentes)
      cards.ts                  # cards, card_connections
      tasks.ts                  # tasks, task_approvals, task_activities, task_subtasks
      comments.ts               # task_comments
      textElements.ts           # map_text_elements
      attachments.ts            # attachments (unificado)
      shapes.ts                 # map_shapes
      planTemplates.ts          # plan_templates
      integrations.ts           # user_google_calendar_accounts, user_calendar_preferences
  object-storage-web/
    src/
      ObjectUploader.tsx         # Componente de upload
      use-upload.ts              # Hook de upload
      index.ts

scripts/                        # Scripts auxiliares
```

## Comandos Essenciais

```bash
# Dev servers
pnpm --filter @workspace/api-server run dev        # API (Express)
pnpm --filter @workspace/mindtask-app run dev      # Frontend (Vite)

# Banco de dados
pnpm --filter @workspace/db run push               # Aplicar schema ao PostgreSQL

# Codegen (após alterar openapi.yaml)
pnpm --filter @workspace/api-spec run codegen      # Gera hooks e schemas

# Build
pnpm --filter @workspace/api-server run build      # Build de produção do API server
```

## Fluxo de Codegen (OpenAPI → Código Gerado)

1. Editar `lib/api-spec/openapi.yaml` com a nova rota/schema
2. Rodar `pnpm --filter @workspace/api-spec run codegen`
3. O Orval gera automaticamente:
   - Hooks React Query em `lib/api-client-react/src/generated/`
   - Schemas Zod em `lib/api-zod/src/generated/`
4. Implementar a rota no backend (`artifacts/api-server/src/routes/`)
5. Frontend consome via hooks gerados (`import { useXxx } from "@workspace/api-client-react"`)

## Entidades do Banco

| Tabela | Descrição |
|--------|-----------|
| users | Usuários (name, email, passwordHash, avatarUrl) |
| workspaces | Espaços de trabalho |
| workspace_members | Membros com papel (admin/editor/executor) |
| maps | Mapas mentais de um workspace |
| user_map_access | Registro de mapas visitados recentemente |
| cards | Cards no mapa (posição, título, statusVisual) |
| card_connections | Conexões (edges) entre cards |
| tasks | Tarefas vinculadas a cards (status, prioridade, prazo, recorrência, aprovações, created_by) |
| task_approvals | Aprovadores de uma tarefa (ordem, status, modo sequencial/paralelo) |
| task_activities | Log de atividades (mudanças de status, atribuições, etc.) |
| task_subtasks | Subtarefas de uma tarefa |
| task_comments | Comentários em tarefas |
| attachments | Arquivos anexados (unificado — task/card/comment/shape via `entity_kind`+`entity_id`) |
| map_text_elements | Elementos de texto livre no mapa (Tiptap) |
| task_templates | Templates reutilizáveis de tarefa |
| task_template_subtasks | Subtarefas de um template |
| plan_templates | Modelos de plano de ação (snapshot jsonb de cards/textos/formas/conexões), privados por usuário |
| map_shapes | Formas desenhadas (rect, ellipse, line, image) |
| user_google_calendar_accounts | Contas Google Calendar vinculadas |
| user_calendar_preferences | Preferências de calendário |

**Enums relevantes**: task_status (pending, in_progress, completed, overdue, blocked, draft), task_priority (low, medium, high, critical), card_visual_status, workspace_role (admin, editor, executor), approval_status, approval_mode (sequential, parallel), schedule_mode (ate, entre, em, sem_prazo, urgente), attachment_kind (standard, deliverable), task_activity_type (task_created, assignee_changed, owner_changed, status_changed, priority_changed, due_date_changed, approval_comment, task_approved, task_rejected, task_duplicated, checklist_items_added, task_moved)

### Modalidades de prazo (`schedule_mode`)
- `ate` — só `dueDate` (fazer até).
- `entre` — janela `[startAt, dueDate]` (fazer entre).
- `em` — dia pontual (`startAt === dueDate`).
- `sem_prazo` — tarefa sem datas; default em INSERTs.
- `urgente` — sem datas, mas **pinada no topo da lista** quando o filtro de status é um subconjunto de `{draft, pending, in_progress}` (trabalho ativo) em `GET /api/workspaces/:wId/tasks` e `GET /api/my-tasks`. Em filtros de `completed`/`blocked`/`overdue`, ou sem filtro de status, o pin não se aplica — o usuário está em modo revisão, não execução. Quando ativo, o sort fica: `urgente` primeiro → `dueDate ASC NULLS LAST` → `priority` → `createdAt`. Use pra tarefas que precisam atenção imediata independente de prazo.

- `ativacao` — "ativação + dias": sem datas no wire; quando a tarefa entra em `in_progress` ("pronta para fazer") o prazo vira dia da ativação + `activation_days` (+ `activation_offset_days`). Quem calcula é o **trigger Postgres `tasks_activation_due`** (migrations `0042` e `0043`, aplicadas à mão — `drizzle-kit push` não cria trigger; em banco de teste, rodar `lib/db/scripts/apply-triggers.mjs` depois do push, como o CI faz), então vale em todo caminho que muda status. Voltar para rascunho/pending limpa o prazo (menos em aprovação/desdobramento, que voltam ao prazo projetado) e reativar recalcula; mudar os dias com a tarefa ativa recalcula a partir da mesma ativação (`activated_at`).

### Aprovação + desdobramento ("criar demais formatos")
Desde 2026-12-14. Serviço central: `services/linkedTasksService.ts`; regra de status em `lib/linkedStatus.ts`.
- **Desdobramento** = tarefa nova ligada à original por `tasks.unfolded_from_task_id` (independe de plano; no plano ganha card ao lado, sem conexão). Título `fazer os outros formatos: <título>`, responsável = o da original, modelo copiado das tarefas que o Lucas manda para a Milena. Rotas: `GET /tasks/:id/linked`, `PATCH /tasks/:id/linked-days`, `POST|DELETE /tasks/:id/unfolding` (workspace scope).
- **Status das ligadas** (aprovações e desdobramento) seguem a original: rascunho→rascunho, pronta e aguardando→pronta e aguardando, pronta para fazer→pending (aguardando), concluída→in_progress (em sequencial só o 1º aprovador), cancelada→cancelada. Reprovar devolve a original a in_progress → desdobramento pending.
- **Prazos**: ligadas usam sempre `ativacao`. Antes de ativar, o serviço PROJETA a partir do prazo da original (aprovação = original + dias; em sequência cada aprovador conta do anterior; desdobramento = fim das aprovações + dias). O desdobramento guarda em `activation_offset_days` o comprimento da cadeia de aprovação, para o trigger acertar o prazo quando ativa junto com o 1º aprovador.
- **Dias padrão**: último valor usado pelo membro no workspace (`workspace_members.last_approval_days` / `last_unfolding_days`), default 2.
- Listas escondem aprovação **e desdobramento** em rascunho (`lib/linkedFilters.ts`).

## Rotas de API

### Auth
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | /api/auth/register | Cadastro |
| POST | /api/auth/login | Login |
| POST | /api/auth/logout | Logout |
| GET | /api/auth/me | Usuário atual |
| PATCH | /api/auth/me | Atualizar perfil (nome, avatar) |
| POST | /api/auth/me/password | Trocar a própria senha (body `{ currentPassword, newPassword }`) |
| GET | /api/auth/me/workspaces | Workspaces do usuário |

### Workspaces
| Método | Rota | Descrição |
|--------|------|-----------|
| GET/POST | /api/workspaces | Listar/criar workspaces |
| GET/PUT/DELETE | /api/workspaces/:id | CRUD workspace |
| PATCH | /api/workspaces/:id/color | Alterar cor |
| PATCH | /api/workspaces/:id/hidden | Ocultar/mostrar |
| GET/POST | /api/workspaces/:id/members | Listar/adicionar membros |
| GET | /api/workspaces/:id/members/suggestions | Sugestões de membros |
| PATCH/PUT/DELETE | /api/workspaces/:id/members/:mId | Atualizar papel/remover membro |
| GET | /api/workspaces/:id/dashboard | Dashboard resumo |

### Mapas
| Método | Rota | Descrição |
|--------|------|-----------|
| GET/POST | /api/workspaces/:wId/maps | Listar/criar mapas |
| GET/PUT/DELETE | /api/workspaces/:wId/maps/:mId | CRUD mapa (GET retorna cards + conexões + shapes + textElements) |
| GET | /api/maps/recent | Mapas recentes |

### Cards & Connections
| Método | Rota | Descrição |
|--------|------|-----------|
| POST | /api/workspaces/:wId/maps/:mId/cards | Criar card |
| GET/PUT/DELETE | /api/workspaces/:wId/maps/:mId/cards/:cId | CRUD card |
| POST/DELETE | /api/workspaces/:wId/maps/:mId/cards/:cId/task | Criar/desvincular tarefa |
| PATCH | /api/.../cards/:cId/task/status | Atualizar status (sincroniza card.statusVisual) |
| PATCH | /api/.../cards/:cId/task/details | Atualizar detalhes da tarefa |
| POST/DELETE | /api/workspaces/:wId/maps/:mId/connections | Criar/remover conexão |

### Tarefas (workspace scope)
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | /api/workspaces/:wId/tasks | Listar tarefas do workspace |
| POST | /api/workspaces/:wId/tasks | Criar tarefa (grava `created_by = caller`) |
| GET/PATCH | /api/workspaces/:wId/tasks/:tId | Detalhes / editar tarefa |
| DELETE | /api/workspaces/:wId/tasks/:tId | Excluir tarefa (apenas criador OU admin do workspace; rejeita se `created_by` é NULL) |
| PATCH | /api/workspaces/:wId/tasks/:tId/status | Mudar status |
| POST | /api/workspaces/:wId/tasks/:tId/duplicate | Duplicar tarefa |
| GET | /api/workspaces/:wId/tasks/counts | Contadores por status |
| GET | /api/workspaces/:wId/tasks/:tId/activities | Activity log |
| GET | /api/workspaces/:wId/tasks/:tId/subtasks | Listar checklist |
| POST | /api/workspaces/:wId/tasks/:tId/subtasks | Adicionar 1..50 itens (body `{ items: [...] }`, activity batch `checklist_items_added`) |
| PUT | /api/workspaces/:wId/tasks/:tId/subtasks | Replace bulk |
| PATCH | /api/workspaces/:wId/tasks/:tId/subtasks/:sId | Editar item |
| DELETE | /api/workspaces/:wId/tasks/:tId/subtasks/:sId | Remover item |
| GET | /api/workspaces/:wId/tasks/:tId/approvals | Aprovadores |
| POST | /api/workspaces/:wId/tasks/:tId/approvals | Adicionar aprovador |
| DELETE | /api/workspaces/:wId/tasks/:tId/approvals/:aId | Remover aprovador |
| PUT | /api/workspaces/:wId/tasks/:tId/approvals/reorder | Reordenar aprovadores |
| PATCH | /api/workspaces/:wId/tasks/:tId/approval-mode | Mudar modo (sequential/parallel) |
| POST | /api/workspaces/:wId/tasks/:tId/approve | Aprovar |
| POST | /api/workspaces/:wId/tasks/:tId/reject | Reprovar |
| GET | /api/workspaces/:wId/tasks/:tId/consolidated-activities | Histórico consolidado de aprovação |
| GET/POST | /api/workspaces/:wId/tasks/:tId/comments | Comentários da tarefa |

### Minhas Tarefas
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | /api/my-tasks | Listar minhas tarefas (filtro por status, workspace) |
| POST | /api/my-tasks | Criar tarefa standalone |
| GET | /api/my-tasks/:tId | Detalhes da tarefa |
| PATCH | /api/my-tasks/:tId | Atualizar tarefa |
| PATCH | /api/my-tasks/:tId/status | Atualizar status |
| DELETE | /api/my-tasks/:tId | Excluir tarefa (apenas criador — fallback assignee se created_by NULL) |
| PATCH | /api/my-tasks/:tId/association | Associar/desassociar a card/workspace (sem activity log) |
| POST | /api/my-tasks/:tId/move-to-workspace | Mover standalone → workspace (one-way, com activity `task_moved`) |
| GET | /api/my-tasks/:tId/activities | Atividades da tarefa |
| GET | /api/my-tasks/:tId/meta | Metadados da tarefa |
| GET/POST | /api/my-tasks/:tId/comments | Comentários |
| GET/PUT | /api/my-tasks/:tId/subtasks | Listar / replace bulk de subtarefas |
| POST | /api/my-tasks/:tId/subtasks | Adicionar 1..50 itens de checklist (body `{ items: [...] }`) |
| PATCH | /api/my-tasks/:tId/subtasks/:sId | Editar item de checklist |
| DELETE | /api/my-tasks/:tId/subtasks/:sId | Remover item de checklist |
| GET/POST | /api/my-tasks/:tId/attachments | Listar/criar anexos |
| DELETE | /api/my-tasks/:tId/attachments/:aId | Excluir anexo |
| GET | /api/my-tasks/:tId/attachments/:aId/download | Download de anexo |
| GET | /api/my-tasks/members | Membros para filtro |
| GET | /api/my-tasks/counts | Contadores |

### Shapes & Text Elements
| Método | Rota | Descrição |
|--------|------|-----------|
| GET/POST | /api/.../maps/:mId/shapes | Listar/criar formas |
| PUT/DELETE | /api/.../maps/:mId/shapes/:sId | Atualizar/excluir forma |
| GET | /api/.../maps/:mId/shapes/:sId/download | Download de imagem da forma |
| POST | /api/.../maps/:mId/shapes/uploads | Upload de imagem para forma |
| POST | /api/.../maps/:mId/text-elements | Criar texto |
| PUT/DELETE | /api/.../maps/:mId/text-elements/:eId | Atualizar/excluir texto |

### Templates
| Método | Rota | Descrição |
|--------|------|-----------|
| GET/POST | /api/task-templates | Listar/criar templates |
| GET/PATCH/DELETE | /api/task-templates/:tId | CRUD template |
| POST | /api/task-templates/:tId/subtasks | Adicionar subtask ao template |
| PATCH/DELETE | /api/task-templates/:tId/subtasks/:sId | Atualizar/excluir subtask do template |
| PUT | /api/task-templates/:tId/subtasks/reorder | Reordenar subtasks |
| POST | /api/task-templates/:tId/apply | Aplicar template a uma tarefa |
| POST | /api/task-templates/from-task | Criar template a partir de uma tarefa existente |

### Modelos de plano de ação

Modelos são privados por usuário (cada um só vê/edita os seus).

| Método | Rota | Descrição |
|--------|------|-----------|
| GET | /api/plan-templates | Listar meus modelos de plano |
| PATCH | /api/plan-templates/:id | Renomear modelo |
| DELETE | /api/plan-templates/:id | Excluir modelo |
| POST | /api/workspaces/:wId/maps/:mId/plan-templates/capture | Salvar a seleção do mapa como modelo (qualquer membro) |
| POST | /api/workspaces/:wId/maps/:mId/plan-templates/:templateId/apply | Aplicar modelo no mapa, criando elementos novos (admin/editor) |

### Anexos de Tarefas (workspace scope)
| Método | Rota | Descrição |
|--------|------|-----------|
| GET/POST | /api/workspaces/:wId/tasks/:tId/attachments | Listar/criar anexos |
| PATCH | /api/.../attachments/:aId | Atualizar kind (standard/deliverable) |
| DELETE | /api/.../attachments/:aId | Excluir anexo |

### Busca, Storage, Sidebar, Calendar
| Método | Rota | Descrição |
|--------|------|-----------|
| GET | /api/tasks/search | Busca global de tarefas |
| POST | /api/storage/uploads/request-url | URL presigned para upload |
| GET | /api/storage/objects/* | Servir objeto |
| GET | /api/storage/public-objects/* | Servir objeto público |
| GET | /api/sidebar/workspaces | Dados da sidebar |
| PUT | /api/sidebar/order | Reordenar sidebar |
| PATCH | /api/sidebar/workspaces/:wId/expanded | Toggle expandido |
| GET/POST/DELETE | /api/integrations/google-calendar/* | OAuth e eventos do Google Calendar |

## WebSocket / Presença

O backend expõe um servidor WebSocket para presença em tempo real nos mapas:
- `presenceServer.ts` gerencia conexões WebSocket
- `presenceRoom.ts` mantém salas por mapa (quem está online, cursores)
- Autenticação via token JWT no handshake
- Frontend conecta ao entrar no canvas de um mapa

## Convenções de Código

### Zod v4
O projeto usa Zod v4. Os schemas do banco (`lib/db/src/schema/`) importam de `zod/v4` explicitamente. As rotas do backend importam de `zod` (que resolve para v4 pela versão do pacote). Ambas as formas funcionam — ao criar novos arquivos, prefira `zod/v4` para ser explícito:
```typescript
import { z } from "zod/v4";
```

### Express 5
Handlers são async nativamente — não é necessário wrapper try/catch para erros:
```typescript
router.get("/", requireAuth, async (req: AuthRequest, res) => {
  const data = await db.query.xxx.findMany();
  res.json(data);
});
```

### Autenticação
- JWT em cookie HttpOnly `token` (SameSite=Lax, Secure em prod, 7 dias)
- Frontend usa `credentials: "include"` em todas as chamadas via `customFetch` — o cookie é enviado automaticamente, sem header Authorization manual
- Backend aceita cookie `token` (primário) ou header `Authorization: Bearer` (compatibilidade legada)
- `requireAuth` middleware extrai userId do cookie/header e anexa em `req.userId`
- `requireWorkspaceRole(["admin", "editor"])` verifica papel no workspace

### Troca de senha
Desde 2026-12-30. `POST /api/auth/me/password` (`routes/auth.ts`), tela em `components/profile/ChangePasswordSection.tsx` (perfil → senha), regras e mensagens em `lib/passwordChange.ts` (+ teste), hook `useChangePassword` em `hooks/useProfile.ts`.
- Exige a senha atual, mesmo com sessão válida. Senha nova: 8 caracteres no mínimo, 72 bytes no máximo (o bcrypt corta o resto em silêncio), diferente da atual. As mesmas regras rodam na tela e no servidor.
- Respostas: `200 { success: true }`; `400` com `error` = `validation_error` | `password_too_short` | `password_too_long` | `same_password`; `403 invalid_current_password` (**não 401**: 401 quer dizer "sem sessão" para os apps do SSO); `429` depois de 5 senhas atuais erradas em 15 min, **por usuário** (`passwordChangeLimiter`, roda depois do `requireAuth`).
- A senha é a mesma do SSO: vale para o painel e os demais apps que confiam no cookie do Bloquim.
- **Trocar a senha não derruba sessões já abertas** (nem a atual, nem as de outros aparelhos): o JWT é sem estado, dura 7 dias e é validado localmente por cada app. Derrubar sessões pediria uma marca de "senha trocada em" conferida em todos os apps do SSO.
- Nada de senha em log: o `requestLogger` não registra corpo e as mensagens de erro da rota são fixas (não repassam o texto do Zod). Manter assim.
- Não existe "esqueci minha senha" (não há envio de e-mail no app). Quem perde a senha depende de alguém gravar um hash novo no banco.

### Proxy de Rotas (Coolify)
- `/api/*` → `bloquim-api` (Express, porta `API_PORT`)
- `/*` → `bloquim-web` (Vite SPA, porta `WEB_PORT`)
- Reverse proxy gerenciado pelo Coolify; ambos sobem como containers separados no projeto `bloquim`.

### Embed do modal de tarefa no painel (`/embed/task`)
Desde 2026-09-15 o painel (`painel.beeads.com.br`, repo `beeads-central-de-dados`) embute o `TaskDetailModal` deste app num iframe em tela cheia (botão "nova tarefa" do header). É **contrato entre repos**:
- `artifacts/mindtask-app/src/pages/embed/task.tsx` — rota sem AppLayout; posta `ready` ao montar, abre o modal com `open {workspaceId, taskId}`, posta `closed` ao fechar. A cópia duplicada só reabre depois do `open=false` commitado (`pendingReopen` + effect) — senão fechar a cópia **apaga a original** intocada (o reset do `useAutoCreateTask` só roda num `!open` commitado).
- `artifacts/mindtask-app/src/lib/embedBridge.ts` (+ `.test.ts`) — protocolo e allowlist de origem; **espelho** de `web/src/lib/task-embed-bridge.ts` do painel, com as mesmas fixtures. Mudar um lado exige mudar o outro.
- `App.tsx` força o tema em `/embed/*` a partir de `?theme=` (`forcedTheme`, não grava a preferência); `index.css` tem `html.embed-transparent` (fundo transparente).
- `deploy/mindtask-app/nginx.conf` — `location ^~ /embed/` com `rewrite ^ /index.html break` e `Content-Security-Policy: frame-ancestors 'self' https://painel.beeads.com.br`. **Não trocar por `try_files`**: o fallback reentra em `location /` e herda o `X-Frame-Options: SAMEORIGIN`.
- Ao mexer nos callbacks do `TaskDetailModal` (`onClose`/`onAutoCreated`/`onDuplicated`, e a ordem em que o duplicar os chama) ou em navegação interna do modal (ex.: `navigate` em `components/tasks/approval/ApprovalTaskView.tsx`), conferir o embed: dentro do iframe, navegar renderiza o app inteiro e nunca manda `closed`. O painel nunca desmonta o iframe ao fechar (o save do título no fechamento não é aguardado).

### Embed da lista de tarefas e do canvas no painel (`/embed/workspaces/...`)
Desde 2026-10-28 o painel embute também a aba de tarefas e o canvas do plano (barra direita). Mais três rotas sem AppLayout, servidas pelo mesmo `location ^~ /embed/` do nginx:
- `/embed/workspaces/:wsId/tasks` e `/embed/workspaces/:wsId/tasks/:taskId` → `pages/embed/workspaceTasks.tsx` (`WorkspaceTasksPanel embedded`, extraído da página do workspace).
- `/embed/workspaces/:wsId/maps/:mapId` → `pages/embed/canvas.tsx` (`CanvasInner embedded`, exportado de `pages/maps/canvas.tsx`): sem botão de voltar, breadcrumb sem link; `?cardId=` abre a tarefa.
- `components/embed/EmbedShell.tsx` — casca comum: raiz transparente, posta `ready`, gate de sessão (sessão expirada → link "entrar de novo" com `target="_top"` e o `returnUrl` do `init`).
- Protocolo (`lib/embedBridge.ts`, mesma allowlist de origem): pai→filho `init {returnUrl}` (o filho guarda a origem do pai em `lib/embedParent.ts`) e `navigate {path}` (só caminhos `/embed/`, sempre `replace`); filho→pai `navigate {target: "tasks" | "map", mapId}` (trocar de tela é decisão do painel) e `changed {what: "plans" | "tasks"}` (o painel refaz a leitura da barra; o canvas posta `changed tasks` ao fechar o modal de tarefa).
- Regras: prefixo de rota **só** por `workspaceRouteBase(workspaceId, location)` (nunca literal `/workspaces/...` — tiraria o iframe do embed e renderizaria o app inteiro com sidebar); entre telas (lista ↔ canvas) **só** por mensagem ao pai; dentro do embed todo `navigate` é `{ replace: true }` (o iframe não empilha histórico no painel).
- Guarda: `components/tasks/embedLinks.test.ts` varre os arquivos que rodam sob `/embed/*` e falha com prefixo literal. Arquivo novo que renderize dentro do embed entra na lista `FILES`.

### Seletor de data
Padrão único, igual ao filtro de período do painel: `components/ui/date-picker-popover.tsx`, ou `components/ui/calendar.tsx` quando o popover é próprio (`SchedulePopover`). Não usar `<input type="date">` nem o `Calendar` do `@beeads/ui` direto: o `index.css` redefine `primary`/`accent` e muda as cores de hoje e do dia escolhido.

### Sincronização Visual
Ao atualizar `task.status`, o `taskVisualSyncService` atualiza automaticamente `card.statusVisual`. Cores: pending=azul, in_progress=âmbar, completed=esmeralda, overdue=vermelho, blocked=cinza, draft=slate.

### Autoria e exclusão de tarefas (`tasks.created_by`)
Toda tarefa criada após a migration `0027_add_task_created_by` carrega o `created_by` do usuário que disparou o POST. Os DELETE de tarefa usam essa coluna como regra de autorização:

- **Standalone (`DELETE /api/my-tasks/:tId`)**: só o criador apaga. Fallback em `assigned_to` quando `created_by` é NULL (rows pré-migration — em standalone os dois apontam pra mesma pessoa).
- **Workspace (`DELETE /api/workspaces/:wId/tasks/:tId`)**: o criador apaga, ou um admin do workspace (bypass para limpeza de tarefas de ex-membros). Rows com `created_by = NULL` (workspace antigas sem activity `task_created`) são rejeitadas via API — apague pela UI como admin.

A migration faz backfill: standalone → copia de `assigned_to`; workspace → busca o `actor_id` da primeira activity `task_created` da tarefa. Tasks sem essa activity ficam NULL.

### Activity log de checklist e move
Duas operações novas emitem activities dedicadas:

- `checklist_items_added` — uma entrada por chamada de `POST /:tId/subtasks`, com `metadata.itemCount` (string) e `metadata.sampleText` (texto do primeiro item, truncado em 80 chars). Independe de quantos itens foram inseridos: o log fica enxuto mesmo quando o agent dispara batches grandes.
- `task_moved` — uma entrada por chamada de `POST /my-tasks/:tId/move-to-workspace`, com `metadata.toWorkspaceId`, `metadata.fromAssigneeId` e `metadata.toAssigneeId`. `fromWorkspaceId` é implícito null (só standalone → workspace é suportado).

## Regras para Trabalho Multi-Agente

1. **Após alterar `openapi.yaml`**, sempre rodar: `pnpm --filter @workspace/api-spec run codegen`
2. **Nunca editar arquivos gerados** em `lib/api-client-react/src/generated/` ou `lib/api-zod/src/generated/`
3. **Após alterar schema do banco** em `lib/db/src/schema/`, rodar: `pnpm --filter @workspace/db run push`
4. **Hooks customizados** (não gerados pelo Orval) ficam diretamente em `lib/api-client-react/src/` (ex: `text-elements.ts`)
5. **Componentes de UI** usam shadcn/ui em `artifacts/mindtask-app/src/components/ui/`
6. **Manter imports consistentes**: `@workspace/db`, `@workspace/api-client-react`, `@workspace/api-zod`, `@workspace/object-storage-web`
