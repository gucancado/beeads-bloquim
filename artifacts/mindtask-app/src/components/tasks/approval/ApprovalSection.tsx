import { useState, useEffect, useRef, useCallback } from "react";
import { X, CheckSquare, Layers, ArrowUpRight } from "lucide-react";
import { useLocation } from "wouter";
import { workspaceRouteBase } from "@/lib/embedBridge";
import { isEmbedded } from "@/lib/embedParent";
import { getStatusLabel } from "@/lib/taskStatusConstants";
import { formatDueDate } from "@/lib/utils";
import { DaysInput } from "@/components/tasks/ActivationDaysField";
import { customFetch } from "@workspace/api-client-react";
import type { WorkspaceMemberResponse } from "@workspace/api-client-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useToast } from "@/hooks/use-toast";
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  DragEndEvent,
  KeyboardSensor,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  horizontalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";

const MAX_APPROVERS = 3;
const APP_BASE = import.meta.env.BASE_URL?.replace(/\/$/, "") ?? "";

interface LinkedTaskSummary {
  id: string;
  title: string;
  status: string;
  dueDate: string | null;
  activationDays: number | null;
  assigneeName?: string | null;
  assigneeAvatarUrl?: string | null;
}

/** GET /tasks/:id/linked — ver linkedTasksService.getLinkedInfo. */
interface LinkedInfo {
  approvalDays: number;
  unfoldingDays: number;
  defaults: { approvalDays: number; unfoldingDays: number };
  canUnfold: boolean;
  unfolding: LinkedTaskSummary | null;
  unfoldedFrom: { id: string; title: string; status: string } | null;
}

interface ApprovalItem {
  id: string;
  title: string;
  status: string;
  approvalOrder: number | null;
  approvalStatus: string | null;
  dueDate: string | null;
  assignedTo: string | null;
  approverName: string | null;
  approverAvatarUrl: string | null;
}

function SortableApproverAvatar({
  approval,
  onRemove,
  selectedId,
  onSelect,
}: {
  approval: ApprovalItem;
  onRemove: (id: string) => void;
  selectedId: string | null;
  onSelect: (id: string | null) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: approval.id });
  const [hovered, setHovered] = useState(false);

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  };

  const isSelected = selectedId === approval.id;

  return (
    <div
      ref={setNodeRef}
      style={style}
      className="relative flex-shrink-0"
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onKeyDown={e => {
        if (e.key === 'Delete' && isSelected) {
          onRemove(approval.id);
        }
      }}
      tabIndex={0}
      onClick={() => onSelect(isSelected ? null : approval.id)}
    >
      <div
        {...attributes}
        {...listeners}
        className={`relative w-9 h-9 rounded-full cursor-grab active:cursor-grabbing ring-2 transition-all ${isSelected ? 'ring-primary' : 'ring-background'}`}
        title={approval.approverName ?? ''}
      >
        {approval.approverAvatarUrl ? (
          <img
            src={approval.approverAvatarUrl}
            alt={approval.approverName ?? ''}
            className="w-full h-full rounded-full object-cover"
          />
        ) : (
          <div className="w-full h-full rounded-full bg-primary/10 flex items-center justify-center text-xs font-semibold text-primary">
            {(approval.approverName ?? '?').charAt(0).toUpperCase()}
          </div>
        )}
      </div>
      {(hovered || isSelected) && (
        <button
          className="absolute -top-1 -right-1 w-4 h-4 bg-destructive text-white rounded-full flex items-center justify-center z-10 hover:scale-110 transition-transform"
          onClick={e => { e.stopPropagation(); onRemove(approval.id); }}
          title="Remover aprovador"
        >
          <X className="w-2.5 h-2.5" />
        </button>
      )}
    </div>
  );
}

export function ApprovalSection({
  workspaceId,
  taskId,
  mapId,
  members,
}: {
  workspaceId: string;
  taskId: string;
  mapId?: string | null;
  members: WorkspaceMemberResponse[] | undefined;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showUserMenu, setShowUserMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const [, navigate] = useLocation();
  const approvalsKey = [`/api/workspaces/${workspaceId}/tasks/${taskId}/approvals`];
  const linkedKey = [`/api/workspaces/${workspaceId}/tasks/${taskId}/linked`];
  const invalidateMap = () => {
    if (mapId) queryClient.invalidateQueries({ queryKey: [`/api/workspaces/${workspaceId}/maps/${mapId}`] });
  };
  const invalidateLinked = () => {
    queryClient.invalidateQueries({ queryKey: linkedKey });
    queryClient.invalidateQueries({ queryKey: approvalsKey });
    invalidateMap();
  };

  const { data: linked } = useQuery<LinkedInfo>({
    queryKey: linkedKey,
    queryFn: () => customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/linked`),
    enabled: !!workspaceId && !!taskId,
  });

  // Abre a tarefa ligada no lugar desta (mesmo padrão do "abrir tarefa
  // original" da tela de aprovação: a página troca o conteúdo do modal).
  const openTask = (id: string) => {
    navigate(
      `${APP_BASE}${workspaceRouteBase(workspaceId, window.location.pathname)}/tasks/${id}`,
      { replace: isEmbedded() },
    );
  };

  const createUnfoldingMut = useMutation({
    mutationFn: () =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/unfolding`, {
        method: "POST",
        body: JSON.stringify({ activationDays: linked?.unfoldingDays }),
      }),
    onSuccess: invalidateLinked,
    onError: () => toast({ title: "Erro ao criar desdobramento", variant: "destructive" }),
  });

  const deleteUnfoldingMut = useMutation({
    mutationFn: () =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/unfolding`, { method: "DELETE" }),
    onSuccess: invalidateLinked,
    onError: () => toast({ title: "Erro ao remover desdobramento", variant: "destructive" }),
  });

  const linkedDaysMut = useMutation({
    mutationFn: (body: { approvalDays?: number; unfoldingDays?: number }) =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/linked-days`, {
        method: "PATCH",
        body: JSON.stringify(body),
      }),
    onSuccess: invalidateLinked,
    onError: () => toast({ title: "Erro ao salvar os dias", variant: "destructive" }),
  });

  const { data: approvalsData, isLoading } = useQuery<{ approvalMode: string; approvals: ApprovalItem[] }>({
    queryKey: approvalsKey,
    queryFn: () => customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/approvals`),
    enabled: !!workspaceId && !!taskId,
  });

  const approvals = approvalsData?.approvals ?? [];
  const approvalMode = approvalsData?.approvalMode ?? "sequential";

  const addApproverMut = useMutation({
    mutationFn: (approverId: string) =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/approvals`, {
        method: "POST",
        body: JSON.stringify({ approverId, activationDays: linked?.approvalDays }),
      }),
    onSuccess: invalidateLinked,
    onError: () => toast({ title: "Erro ao adicionar aprovador", variant: "destructive" }),
  });

  const removeApproverMut = useMutation({
    mutationFn: (approvalTaskId: string) =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/approvals/${approvalTaskId}`, {
        method: "DELETE",
      }),
    onSuccess: invalidateLinked,
    onError: () => toast({ title: "Erro ao remover aprovador", variant: "destructive" }),
  });

  const reorderMut = useMutation({
    mutationFn: (orderedIds: string[]) =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/approvals/reorder`, {
        method: "PUT",
        body: JSON.stringify({ orderedIds }),
      }),
    onSuccess: invalidateLinked,
  });

  const patchModeMut = useMutation({
    mutationFn: (mode: string) =>
      customFetch(`/api/workspaces/${workspaceId}/tasks/${taskId}/approval-mode`, {
        method: "PATCH",
        body: JSON.stringify({ approvalMode: mode }),
      }),
    onSuccess: invalidateLinked,
  });

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event;
    if (over && active.id !== over.id) {
      const oldIndex = approvals.findIndex(a => a.id === active.id);
      const newIndex = approvals.findIndex(a => a.id === over.id);
      if (oldIndex === -1 || newIndex === -1) return;
      const reordered = arrayMove(approvals, oldIndex, newIndex);
      reorderMut.mutate(reordered.map(a => a.id));
    }
  }, [approvals, reorderMut]);

  const alreadySelectedUserIds = new Set(approvals.map(a => a.assignedTo).filter(Boolean));
  const availableMembers = members?.filter(m => !alreadySelectedUserIds.has(m.userId)) ?? [];

  useEffect(() => {
    if (!showUserMenu) return;
    const close = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setShowUserMenu(false);
      }
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [showUserMenu]);

  if (isLoading) return null;

  const unfolding = linked?.unfolding ?? null;
  const canUnfold = !!linked?.canUnfold && !unfolding;

  return (
    <div className="space-y-2">
      {linked?.unfoldedFrom && (
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground lowercase">
          <Layers className="w-3.5 h-3.5" />
          <span>desdobramento de</span>
          <button
            type="button"
            onClick={() => openTask(linked.unfoldedFrom!.id)}
            className="inline-flex items-center gap-0.5 text-foreground hover:text-primary underline-offset-2 hover:underline normal-case truncate max-w-[60%]"
            title="Abrir tarefa original"
          >
            {linked.unfoldedFrom.title}
            <ArrowUpRight className="w-3 h-3 shrink-0" />
          </button>
        </div>
      )}
      <div className="flex items-center gap-2 flex-wrap">
        {approvals.length < MAX_APPROVERS && (
          <div className="relative" ref={menuRef}>
            <button
              onClick={() => setShowUserMenu(v => !v)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors px-2 py-1 rounded-lg hover:bg-muted"
              title="Adicionar aprovador"
            >
              <CheckSquare className="w-3.5 h-3.5" />
              <span className="lowercase">aprovações +</span>
            </button>
            {showUserMenu && (
              <div className="absolute top-8 left-0 z-50 bg-popover border border-border rounded-xl shadow-lg min-w-[200px] py-1.5 overflow-hidden">
                {availableMembers.length === 0 ? (
                  <p className="text-xs text-muted-foreground px-3 py-2 lowercase">Sem membros disponíveis</p>
                ) : (
                  availableMembers.map(m => (
                    <button
                      key={m.userId}
                      className="w-full flex items-center gap-2.5 px-3 py-2 hover:bg-muted/60 text-left transition-colors"
                      onClick={() => {
                        addApproverMut.mutate(m.userId);
                        setShowUserMenu(false);
                      }}
                    >
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex-shrink-0 flex items-center justify-center overflow-hidden">
                        {m.user.avatarUrl ? (
                          <img src={m.user.avatarUrl} alt={m.user.name} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          <span className="text-xs font-semibold text-primary">{m.user.name.charAt(0).toUpperCase()}</span>
                        )}
                      </div>
                      <span className="text-sm text-foreground">{m.user.name}</span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>
        )}
        {canUnfold && (
          <button
            type="button"
            onClick={() => createUnfoldingMut.mutate()}
            disabled={createUnfoldingMut.isPending}
            className="flex items-center gap-1 text-xs text-muted-foreground hover:text-primary transition-colors px-2 py-1 rounded-lg hover:bg-muted disabled:opacity-50"
            title="Criar a tarefa de desdobramento (demais formatos), ligada a esta"
          >
            <Layers className="w-3.5 h-3.5" />
            <span className="lowercase">criar demais formatos +</span>
          </button>
        )}
      </div>

      {approvals.length > 0 && (
        <div className="flex flex-col gap-2">
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext items={approvals.map(a => a.id)} strategy={horizontalListSortingStrategy}>
              <div className="flex items-center gap-2 flex-wrap">
                {approvals.map(approval => (
                  <SortableApproverAvatar
                    key={approval.id}
                    approval={approval}
                    onRemove={(id) => removeApproverMut.mutate(id)}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>

          {approvals.length >= 2 && (
            <div className="flex items-center gap-2">
              <span className="text-[11px] text-muted-foreground lowercase">modo:</span>
              <button
                onClick={() => patchModeMut.mutate("sequential")}
                title="Aprovadores na ordem — cada um só pode aprovar depois do anterior."
                className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-all lowercase ${
                  approvalMode === "sequential"
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background text-muted-foreground border-border hover:border-foreground/40"
                }`}
              >
                sequencial
              </button>
              <button
                onClick={() => patchModeMut.mutate("parallel")}
                title="Aprovadores em paralelo — qualquer um pode aprovar a qualquer momento."
                className={`text-[11px] px-2.5 py-0.5 rounded-full border transition-all lowercase ${
                  approvalMode === "parallel"
                    ? "bg-foreground text-background border-foreground"
                    : "bg-background text-muted-foreground border-border hover:border-foreground/40"
                }`}
              >
                paralelo
              </button>
            </div>
          )}

          <div className="flex items-center gap-2 text-[11px] text-muted-foreground lowercase">
            <span>prazo da aprovação:</span>
            <DaysInput
              value={linked?.approvalDays ?? 2}
              ariaLabel="dias para aprovação"
              disabled={linkedDaysMut.isPending}
              onCommit={(n) => linkedDaysMut.mutate({ approvalDays: n })}
            />
            <span>{(linked?.approvalDays ?? 2) === 1 ? "dia" : "dias"} após ficar pronta para fazer</span>
          </div>
        </div>
      )}

      {unfolding && (
        <div className="rounded-xl border border-border px-3 py-2 space-y-1.5">
          <div className="flex items-center gap-2 text-xs">
            <Layers className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
            <button
              type="button"
              onClick={() => openTask(unfolding.id)}
              className="inline-flex items-center gap-0.5 text-foreground hover:text-primary hover:underline underline-offset-2 truncate text-left min-w-0"
              title="Abrir tarefa de desdobramento"
            >
              <span className="truncate">{unfolding.title}</span>
              <ArrowUpRight className="w-3 h-3 shrink-0" />
            </button>
            <span className="ml-auto text-[11px] text-muted-foreground lowercase shrink-0">
              {getStatusLabel(unfolding.status)}
              {unfolding.dueDate ? ` · até ${formatDueDate(unfolding.dueDate)}` : ""}
            </span>
            <button
              type="button"
              onClick={() => {
                if (window.confirm("Remover a tarefa de desdobramento?")) deleteUnfoldingMut.mutate();
              }}
              className="text-muted-foreground hover:text-destructive shrink-0"
              title="Remover desdobramento"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-2 text-[11px] text-muted-foreground lowercase">
            <span>prazo do desdobramento:</span>
            <DaysInput
              value={linked?.unfoldingDays ?? 2}
              ariaLabel="dias para desdobramento"
              disabled={linkedDaysMut.isPending}
              onCommit={(n) => linkedDaysMut.mutate({ unfoldingDays: n })}
            />
            <span>
              {(linked?.unfoldingDays ?? 2) === 1 ? "dia" : "dias"}
              {approvals.length > 0 ? " após o prazo da aprovação" : " após ficar pronta para fazer"}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
