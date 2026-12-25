# CoffeeBuddy Lab 本机只读状态接口

供同一台 Mac 上可选的 Live Core 读取。只镜像当前 Lab 进程内通过面板确认的杯次，适用于 Codex 和独立 OAuth 两条连接路径。旧版手动队列、其他进程及重启前的任务均不回放。接口没有控制能力。

## 读取

```sh
curl --fail --silent --show-error http://127.0.0.1:7100/api/live/status
```

- 使用 Lab 实际端口。只接受回环客户端和匹配本机端口的 Host。原生客户端可省略 Origin，浏览器须同源。拒绝跨站来源，响应带 `Cache-Control: no-store`，不开放 CORS。
- GET 成功返回 200 和一个平铺 JSON 对象，无需任务编号。携带查询参数返回 400，来源不符合要求返回 403。无任务仍返回 200。接口不鉴别同机进程，保持 Lab 默认绑定 `127.0.0.1`。
- 只复制内存快照。不会连接机器、发起轮询、读取或写入队列、查个人库或保存报文。不会返回设备、任务及方案编号、认证信息、姓名、私人配方原文、错误详情或事件标识。
- 每次先比较 `session`。变化时丢弃旧基线。会话内按 `(cup, revision)` 递增消费，可跳号。相同或更旧的版本忽略。HTTP 断开时展示端应停止使用旧动作，恢复后只取最新快照。快照不保证捕获两个读取时刻之间的短暂切换。

## 字段与可信度

| 字段 | 来源和使用条件 | 验证范围 |
|---|---|---|
| `session`, `cup`, `revision` | 内存随机标识、确认杯次、版本。初始杯次为 0。预览、取消、重复确认不新增杯次。失效也会改变版本 | 本地逻辑已测试 |
| `state` | 以 Lab 确认和 `brew_job.report` 接受的阶段为准。无记录为 null，不能视作 idle | 本地逻辑已测试 |
| `source`, `action` | `lab` 为本地阶段，`command` 为命令回报，`device` 为设备观察。动作仅取已接受的公开枚举。保留旧奶泡提示时不会据此刷新动作 | 模拟回放已测试，真机覆盖率待测 |
| `reported_at`, `received_at` | 上游回报时间、Lab 接受该阶段的本机时间，均为 Unix 秒。使用 `progress.reported_at`、设备 `observed_at`，终态只取命令顶层 `reported_at`。接受秒数或带时区的 ISO 时间，不猜毫秒 | 字段存在性和精度待真机核对 |
| `fresh` | true 才能驱动实时动作。false 表示失效，null 表示证据不足。该值不证明机器空闲或报警解除 | 失效、去重、恢复已模拟 |
| `stale_reason` | 失效原因，见下表。不能单独用于判定动作、结果或设备在线状态 | 离线验证 |
| `last_successful_poll_at` | 本杯最近一次通过 Lab 身份核对的 get_command_result 响应在本机的处理时间，Unix 秒。无记录为 null | 离线验证 |
| `drink_type` | 已核对的公开饮品类型。内置 Lungo 的结构化配方见下文。普通自定义配方或未识别类型为 null | 内置 Lungo 已离线验证，待真机复测 |
| `recipe` | 仅从已确认方案 `execution_steps` 的结构化参数提取。缺少可读步骤时为 null。不会读取摘要、菜单默认值、前端请求或上一杯补齐 | 结构已模拟，菜单及自定义方案均待真机核实 |
| `recipe.grams`, `recipe.method` | 单一 `grind_beans.params.grams`，单位 g，范围 5–14。唯一可识别的萃取步骤映射为 `espresso`、`cold_brew` 或 `drip_coffee`。来源有歧义的字段为 null | 目标值，非实际测量 |
| `recipe.stages[]` | 萃取步骤 `params.stages`，按原顺序保留 1–6 段及重复段。temperature 为目标 °C，pressure 为目标 bar。仅接受有限数值，温度 0–100、压力 1–12，非法项留 null，不压缩段位 | 目标值，非实时温压 |
| `recipe.temperature` | 尚无独立、可信的萃取预热目标，返回 null。第一段温度、锅炉读数及蒸汽预热都不代替该值 | 未确认 |
| `verified_stage` | 当前实际萃取段序号。现阶段恒为 null。禁止用 step、动作次数、进度、时间或温度推算 | 未验证，不能承诺多段同步 |
| `alarms.A01/A02/A03` | 粉渣仓、沥水盘、水箱。true 为异常，false 为明确解除，null 为未知。三个标签是展示端约定。尚无经验证的 X8 报警及解除码，生产路径均返回 null | 仅用测试替身验证独立保持、跨杯及解除 |
| `status`, `device_ack_status` | 仅同杯 `state=done` 且两项均为 `completed` 时给出成功，其他情况两项为 null | 双回执及拒绝单回执已测试 |

`prepared` 从人工确认且任务已写入开始。后续可见 `starting`、`submitted`、`preheating`、`brewing`、`cleaning`、`awaiting_completion`。阶段可能跳过。`uncertain` 表示结果未明，后续仍可能收到回执。`done`、`error`、`aborted` 为终态，清空配方、饮品和动作。终态保留最近一次结果，不表示当前仍在工作。成功判定独立于回报时间是否可用。

动作白名单为 `grind_beans`、`pre_infusion`、`brew_espresso`、`cold_brew`、`brew_cold_brew`、`drip_coffee`、`brew_drip_coffee`、`steam_preheat`、`steaming`、`make_milk_foam`、`dispense_hot_water`、`eject_grounds`。只表示 Lab 已识别的阶段，不保证每个动作都有真机独立回报。

内置 Lungo 使用结构化配方。Lab 核对内置来源、固定请求参数和方案中的研磨、浓缩萃取、排渣步骤，用户确认后才发布 `drink_type="lungo"` 和 `recipe.method="espresso"`。上游省略的目标参数不从本地补齐。未提供执行步骤时不标记为 Lungo。个人配方即使同名同参也不触发此标识。Live Core 仍须等待真实 `brew_espresso` 动作，不能根据饮品类型启动动画。

冷萃与滴滤使用结构化自定义配方，`drink_type` 可为 null，可从已确认步骤取得 `recipe.method`。两种方法的压力段保持 null。滴滤目标水温也不写入预热字段。Lab 仅在收到符合现有回报校验的动作时展示该动作。实际 X8 执行时使用的枚举待真机验证。

### 奶咖动作顺序与命令诊断

仅在已确认方案含明确的单次制奶和单次萃取顺序时使用顺序信息。只校验真实动作，不改变机器配方或根据预计进度产生动作。新增字段均在 `evidence` 内，旧版缺失时按未知处理。

| 字段 | 值与范围 |
|---|---|
| `action_order` | 从首次通过核对的命令查询起，milk_first 表示先奶，coffee_first 表示先咖啡。null 包括非奶咖、尚无命令回报或顺序不明确 |
| `command_action` | 最近一次通过身份核对的命令进度中的原始动作白名单值。无值或不在白名单内返回 null。沿用 command_progress_at 作为对应的上游时间 |
| `command_action_accepted` | true 表示该命令候选被接受为新鲜冲煮动作，false 表示未接受，null 表示尚未判定或本次没有动作判定。它描述上次命令，不随自然过期或设备观察重算 |
| `command_filter_reason` | 未接受的原因枚举。接受或暂无判定时为 null。枚举见下表 |

| 原因枚举 | 含义 |
|---|---|
| `order_unknown` | 方案顺序不足以允许奶后咖啡 |
| `recipe_regression` | 候选与已确认的奶咖顺序冲突 |
| `regression`、`milk_regression` | 候选退回此前的咖啡动作或奶泡子阶段 |
| `duplicate_timestamp`、`older_timestamp` | 回报时间相同或倒序 |
| `missing_timestamp`、`untrusted_time` | 比较所需时间缺失，或时间证据不可信 |
| `inactive`、`unsupported_action` | 缺少活动候选，或动作不受支持 |
| `finishing`、`terminal` | 已收尾，或该响应以终态为准 |

原始命令、归一化动作和当前有效动作可能不同。例如收到 steaming 阶段而没有动作名时，command_action 可为 null。上层 action、state、source 和 fresh 仍是展示依据。诊断在过滤前写入，判定随后写入，可能跨两个版本。不能依据诊断字段恢复旧动作。清洁、终态和执行结果继续独立判定。设备观察共用防倒退保护，不覆盖命令诊断。

### 失效原因

字段始终存在，旧版缺失时按未知处理。应先核对会话、杯次及终态，再读取 fresh 和 stale_reason。新字段只提供诊断，不改变原有有效期和动作判定。

| stale_reason | 判断依据 |
|---|---|
| null | 当前无明确失效原因。包括初始、本地准备与启动、有效回报及无时间戳的正常终态。不能据此认定 fresh=true |
| age_expired | 先前可信的观察达到 20 秒上限，且没有更明确的故障。也覆盖同一可信时间戳重复返回时达到上限。此时 fresh=false 且 action=null，无法证明机器仍在执行 |
| upstream_error | Lab 已有查询异常分支调用 lost。包括查询失败或响应处理异常，无法据此确定设备离线 |
| device_offline | 同杯设备观察明确给出布尔值 state.online=false，且观察有效、没有已知的时间倒退。表示失效时的证据，不是持续在线监控 |
| uncertain | Lab 当前执行结果未明。后续查询失败不覆盖这一判断 |
| missing_evidence | 正在跟踪的上游观察缺时间、时间不可用或首次收到即过期，或明确标记状态不可用。fresh 仍按原逻辑返回 null 或 false |
| unknown | 无法归类的设备错误，或超龄时另有命令错误证据。不可按普通超龄处理 |

`evidence.command_progress_at` 与 `last_successful_poll_at` 成对更新，前者为该次命令响应的 progress.reported_at（Unix 秒），缺失或无法解析时为 null。两者均不包含设备上下文查询、预检或 GET 本身。成功表示收到匹配的命令响应，即使没有新动作或最终报告失败。异常不会更新该时间。诊断更新也可能推进 revision，不能把版本变化当作新动作。命令诊断可能先于 Lab 接受阶段更新。既有 reported_at、received_at 仍只跟随已接受的观察，轮询成功不会为旧动作续期。

换杯清空上述字段。明确故障不能被重复旧回报降级为普通超龄。新鲜回报可恢复，终态独立处理。

### 有效性与核对信息

采用 Lab 面板的 20 秒作为展示上限。这是本地策略，尚未验证机器回报周期。上游时间须不晚于本机接收且相差小于 20 秒。无时间时，仅设备明确标记 fresh 且未提供 observed_at 的观察可短暂使用。只有本机写入时间不能确认为新鲜。重复时间不会续期。失联、明确过期或结果未明时撤下动作。读取不续期，过期版本由读取时计算。终态缺时间时 fresh 可为 null，不应据此伪造实时动作。

`evidence` 用于核对回报来源，只给出字段可用性，不含原始值或错误码。

- `execution_steps` 表示本杯能否读取结构化步骤。`extraction_step_seen` 表示萃取时读到过整数 step。`extraction_step_changed` 仅比较同杯带整数 step 且上游时间严格递增的萃取命令回报。少于两条为 null，比较过且相同为 false，出现过变化后保持 true。诊断可统计已过期回报，但不恢复动作、不改变 fresh，也不证明压力切段。
- `device_observed_at`、`state_available` 取自已有设备检查。`blockers_present`、`device_error_present`、`command_error_present` 只说明是否观察到非空的阻塞列表或错误字段。无证据为 null。空列表或零值不代表 A01–A03 解除。确认前可能已有设备证据。换杯重置本杯核对信息。
- `live_brew.py` 复用 prepare、confirm、check_device、observe_device 和 follow 已有结果。`live_status.py` 只维护内存白名单。`server.py` 提供读取。没有后台采样线程。

## 脱敏合成样例

以下为模拟数据，不能作为 X8 原始回报或字段已可用的证据。多段萃取的完整快照如下。

```json
{
  "session": "000000000000000000000001", "cup": 1, "revision": 12,
  "state": "brewing", "action": "brew_espresso", "source": "command",
  "reported_at": 1800000000, "received_at": 1800000000.3, "fresh": true,
  "stale_reason": null, "last_successful_poll_at": 1800000000.29,
  "drink_type": "espresso",
  "recipe": {
    "method": "espresso", "grams": 10.5, "temperature": null,
    "stages": [
      {"temperature": 92, "pressure": 3},
      {"temperature": 92, "pressure": 9},
      {"temperature": 92, "pressure": 9}
    ]
  },
  "verified_stage": null, "alarms": {"A01": null, "A02": null, "A03": null},
  "status": null, "device_ack_status": null,
  "evidence": {
    "action_order": null, "command_action": "brew_espresso",
    "command_action_accepted": true, "command_filter_reason": null,
    "command_progress_at": 1800000000, "execution_steps": true, "extraction_step_seen": true, "extraction_step_changed": null,
    "blockers_present": null, "device_error_present": null, "command_error_present": null,
    "state_available": null, "device_observed_at": null
  }
}
```

为便于对照，下面仅摘录三个时刻的相关字段。实际 GET 每次返回一个完整对象。

```json
[
  {"cup": 1, "revision": 15, "stale_reason": "age_expired", "state": "brewing", "action": null, "fresh": false},
  {"cup": 1, "revision": 16, "stale_reason": "uncertain", "state": "uncertain", "action": null, "fresh": false, "status": null, "device_ack_status": null},
  {"cup": 1, "revision": 18, "stale_reason": null, "state": "done", "action": null, "fresh": null, "recipe": null, "status": "completed", "device_ack_status": "completed"}
]
```

以下报警片段只来自模拟解码器，可见确认前报警、单独解除和跨杯保持。生产解码路径目前将这些报警保留为 null。

```json
[
  {"cup": 0, "state": null, "alarms": {"A01": true, "A02": null, "A03": true}},
  {"cup": 0, "state": null, "alarms": {"A01": false, "A02": null, "A03": true}},
  {"cup": 1, "state": "prepared", "alarms": {"A01": false, "A02": null, "A03": true}}
]
```

## 验收与真机观察

在 Lab 根目录运行离线测试。

```sh
python3 -B -m unittest discover -s tests -p test_live_status.py
python3 -B -m unittest discover -s tests
```

本地测试使用临时回环服务和模拟客户端，覆盖重复确认、重复回报、跳步、断线、恢复、换杯、双回执、脱敏及来源检查。读取接口不会新增客户端调用或改变队列及状态文件。

现场可在操作员本来要进行的正常冲煮中被动核对方案目标、动作及回报时间。段序、报警语义和实时温度需由可验证的上游字段或明确的现场对照支持。样本缺失时保留未知，勿为取样追加设备查询、重发指令或人为制造故障。
