#!/bin/bash
# CoffeeBuddy Lab 本地 agent 钩子
# 仅旧版 POST /api/brew 会触发。当前面板由本地服务执行，不要启用此钩子。
#
# 启用方式：
#   cp bridge/agent-hook.example.sh bridge/agent-hook.sh
#   chmod +x bridge/agent-hook.sh
# 注意：启用钩子后不要再配置定时执行器，二者二选一，
# 同时开启可能导致同一任务被重复消费。

JOB_ID="$1"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

PROMPT="你是 CoffeeBuddy Lab 真机冲煮执行器。本次请求来自 Lab 页面和队列，不是聊天直点。只能消费 bridge/queue.jsonl 中 id 为 ${JOB_ID} 且 phase 为 pending 的 job；找不到或状态不符时不得调用任何咖啡机工具。严格按 docs/executor-prompt.md 的【执行器提示词（仅限旧版 pending 任务）】完成认领、预检、prepare_brew、start_brew、状态回写与终态，展示方案后必须等用户确认杯子及启动，无法交互则保留 pending，不认领。禁止绕过队列直接冲煮。除该 job 外不要执行任何其他任务。"

# 仅在接入支持交互确认的客户端后替换以下提示。未接入时保留 pending。
echo "Legacy hook requires an interactive agent. See docs/executor-prompt.md." >&2
exit 1
