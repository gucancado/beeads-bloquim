Você vai testar no Bloquim de produção (https://bloquim.beeads.com.br, já logado como Gustavo) a feature nova "aprovação + desdobramento (criar demais formatos) + prazo ativação + dias". Trabalhe SOMENTE no workspace "teste-whatsapp" (só o Gustavo é membro). Prefixe toda tarefa que criar com "[smoke]" e apague tudo no final. Não toque em nenhum outro workspace.

Regras esperadas (compare cada passo com elas e anote divergências):
- Status: "pronta e aguardando" = pending, "pronta para fazer" = in_progress.
- Tarefa ligada (aprovação e desdobramento) segue a original: original rascunho -> ligadas rascunho; original pronta e aguardando -> ligadas pronta e aguardando; original pronta para fazer -> ligadas pronta e aguardando; original concluída -> 1º aprovador e desdobramento pronta para fazer; original cancelada -> ligadas canceladas. Reprovar a aprovação devolve a original a "pronta para fazer" e o desdobramento a "pronta e aguardando".
- Prazo antes de ativar: aprovação = prazo da original + dias de aprovação; desdobramento = prazo da aprovação + dias de desdobramento (sem aprovação: prazo da original + dias).
- Prazo ao ativar (ficar pronta para fazer): hoje + dias (desdobramento: hoje + dias de aprovação + dias de desdobramento).
- Os campos de dias vêm com o último valor que você usou naquele workspace (primeira vez: 2).
- Desdobramento em rascunho NÃO aparece nas listas.

Roteiro (tire um print a cada verificação importante):

A. Lista do workspace (fora de plano)
1. Workspaces > teste-whatsapp > aba Tarefas > nova tarefa "[smoke] A original". Prazo "fazer até" daqui a 4 dias.
2. No modal: "aprovações +" > escolha Gustavo. Confira o campo "prazo da aprovação: 2 dias". Mude para 3 e saia do campo.
3. "criar demais formatos +". Confira a caixa do desdobramento: título "fazer os outros formatos: [smoke] A original", status rascunho, "até <prazo original + 3 + 2>".
4. Mude o prazo da original para outra data e confira se o "até" do desdobramento acompanha.
5. Clique no título do desdobramento: deve abrir a tarefa dele, com "desdobramento de [smoke] A original" (clicável, volta à original), modalidade "ativação + dias", "+ 3 da aprovação".
6. Volte à original. Passe por: pronta e aguardando, pronta para fazer, concluir. Depois de cada clique, confira status e prazo do desdobramento (e da aprovação, abrindo a lista).
7. Abra a aprovação (lista do workspace ou Minhas Tarefas) e REPROVE com comentário. Confira original = pronta para fazer e desdobramento = pronta e aguardando.
8. Na original, cancele. Confira ligadas canceladas.
9. Na lista do workspace, filtre rascunho: o desdobramento de uma tarefa em rascunho não pode aparecer.

B. Minhas Tarefas (fora de workspace)
10. Minhas Tarefas > nova tarefa "[smoke] B pessoal" SEM workspace. Confira que "aprovações +" e "criar demais formatos +" NÃO aparecem (só valem em workspace).
11. Troque o prazo para "ativação + dias", coloque 1 dia, mude para "pronta para fazer": o prazo deve virar amanhã. Volte para "pronta e aguardando", mude para 0 dias, e de novo "pronta para fazer": prazo = hoje.
12. Associe essa tarefa ao workspace teste-whatsapp (chip do workspace no topo do modal) e confira que os botões de aprovação/desdobramento aparecem.

C. Mapa / plano de ação
13. Em teste-whatsapp crie um plano "[smoke] plano". Crie 3 cards: "[smoke] C1", "[smoke] C2 arte", "[smoke] C3 subir anúncio". Ligue C1 -> C2 -> C3.
14. Abra C2, dê prazo, adicione aprovação e "criar demais formatos +". Feche o modal e confira no canvas: card de aprovação ligado ao C2, card do desdobramento ao lado do C2 (sem seta), a seta C2 -> C3 continua saindo do lugar certo (depois da aprovação).
15. Arraste C2: aprovação acompanha; o desdobramento é livre. Recarregue a página e confira posições e setas.
16. Mude o status do C2 pelo próprio card no canvas (não pelo modal): pronta para fazer, depois concluir. Confira cores/status do card de aprovação e do desdobramento, e que C3 NÃO destrava antes da aprovação.
17. Aprove pela tarefa de aprovação. Confira que C3 destravou (pronta para fazer).
18. Edite título/prazo do desdobramento direto no card do canvas e confira que salvou (recarregue).
19. Duplique C2 (botão duplicar no modal): a cópia deve vir com aprovação e com desdobramento próprio, cada um apontando para a cópia.
20. Exclua o card do desdobramento da cópia pelo canvas e reabra a cópia: o bloco do desdobramento some e o botão "criar demais formatos +" volta.
21. Exclua o C2 original: confira o que acontece com o desdobramento dele (esperado: continua existindo, sem o link "desdobramento de").

D. Limpeza
22. Apague tudo que tem "[smoke]" (tarefas, plano). Confira na lista do workspace que não sobrou nada.

Entregue no final: uma tabela passo | esperado | observado | ok/falhou, os prints das falhas e o console do navegador (erros vermelhos) de cada falha.
