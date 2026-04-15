[Build: OK] 质控事件影响传导模拟器

将质控事件（异常指标、缺陷记录、整改通知）建模为因果传导网络，用蒙特卡洛模拟预测「如果该异常不干预，3/6/12周后在哪些科室/指标/管理层级爆发」。

## 核心功能

- **因果图数据模型**：将质控事件、科室、指标、管理层级建模为节点和边
- **蒙特卡洛模拟引擎**：执行多次随机游走模拟，统计各节点被触发的概率和影响评分
- **影响评分计算器**：计算各节点的综合影响评分，支持多时间窗口（3周/6周/12周）
- **HTML 可视化报告**：生成带 SVG 因果图可视化的 HTML 报告，包含传导路径图、科室影响热力图、时间线图
- **CLI 交互工具**：提供 simulate、report、export、interactive 等命令

## 技术栈

- Node.js / TypeScript
- 无外部 CDN 依赖（HTML 包含内联 CSS 和 SVG）

## 安装

```bash
npm install
```

## 构建

```bash
npm run build
```

## 使用方法

### CLI 命令

```bash
# 列出所有可用种子事件
npm start -- list-events

# 运行模拟
npm start -- simulate --event <event-id> --iterations <次数> --windows <3,6,12>

# 生成 HTML 报告
npm start -- report --input <结果文件>

# 导出结果为 CSV
npm start -- export --format csv --output <输出路径>

# 交互模式
npm start -- interactive
```

### CLI 命令详解

#### list-events
列出所有可用的质控事件，显示事件ID、名称、来源科室、严重程度和类型。

```bash
npm start -- list-events
```

#### simulate
运行质控事件影响模拟。

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `-e, --event <id>` | 事件ID（如 `event-infection-spike`）或事件JSON文件路径 | 必需 |
| `-i, --iterations <number>` | 模拟迭代次数 | 1000 |
| `-w, --windows <windows>` | 时间窗口，用逗号分隔 | 3,6,12 |
| `-o, --output <path>` | 结果输出路径（JSON格式） | - |

```bash
# 使用默认事件运行模拟
npm start -- simulate --event event-infection-spike --iterations 500 --windows 3,6,12

# 使用自定义事件文件
npm start -- simulate --event ./data/my-event.json --iterations 1000

# 指定输出路径
npm start -- simulate --event event-infection-spike --iterations 1000 --output data/result.json
```

#### report
从模拟结果（JSON）生成 HTML 报告。

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `-i, --input <path>` | 模拟结果文件路径（JSON） | 必需 |
| `-o, --output <path>` | HTML 报告输出路径 | 必需 |

```bash
npm start -- report --input data/result.json --output data/report.html
```

#### export
导出模拟结果为 CSV 或 JSON 格式。

| 选项 | 说明 | 默认值 |
|------|------|--------|
| `-i, --input <path>` | 模拟结果文件路径（JSON） | 必需 |
| `-f, --format <format>` | 输出格式（csv\|json） | 必需 |
| `-o, --output <path>` | 输出文件路径 | 必需 |

```bash
# 导出为 CSV
npm start -- export --input data/result.json --format csv --output data/result.csv

# 导出为 JSON
npm start -- export --input data/result.json --format json --output data/result.json
```

#### interactive
启动交互式问答模式，逐步引导用户选择事件和参数。

```bash
npm start -- interactive
```

### 作为模块使用

```typescript
import { runSimulation, generateFullReport } from './src/index';

const result = runSimulation(config);
const htmlReport = generateFullReport(config);
```

## 项目结构

```
qc-impact-simulator/
├── data/               # 示例数据和输出目录
├── src/
│   ├── cli/           # CLI 入口
│   ├── data/          # 合成数据生成器
│   ├── loaders/       # 数据加载器
│   ├── models/        # 因果图模型
│   ├── scoring/       # 影响评分计算器
│   ├── simulator/     # 蒙特卡洛模拟引擎
│   ├── reporters/     # HTML 报告生成器
│   └── types/         # TypeScript 类型定义
├── package.json
├── tsconfig.json
└── README.md
```

## 环境配置

项目支持通过环境变量配置，参考 `.env.example` 文件：

```bash
# 复制示例配置
cp .env.example .env

# 编辑配置
# RANDOM_SEED=42      # 随机数种子，留空则使用时间戳
# OUTPUT_DIR=data     # 输出目录
# LOG_LEVEL=info      # 日志级别
```

## 示例数据

示例因果图和种子事件位于 `data/` 目录：
- `data/sample-graph.json` - 示例因果图
- `data/sample-events.json` - 示例种子事件

### 加载自定义因果图数据

如需使用自定义因果图进行模拟，可以创建符合以下格式的 JSON 文件：

**因果图格式（graph.json）**：
```json
{
  "nodes": [
    {
      "id": "dept-internal-medicine",
      "name": "内科",
      "type": "department",
      "impactWeights": { "critical": 1.0, "high": 0.8, "medium": 0.5, "low": 0.2 }
    },
    {
      "id": "indicator-infection-rate",
      "name": "感染率",
      "type": "indicator",
      "deptId": "dept-internal-medicine",
      "impactWeights": { "critical": 1.0, "high": 0.9, "medium": 0.6, "low": 0.3 }
    }
  ],
  "edges": [
    {
      "sourceId": "event-infection-spike",
      "targetId": "dept-internal-medicine",
      "transmissionProb": 0.7,
      "delayWeeks": 2,
      "impactMultiplier": 1.5
    }
  ]
}
```

**事件格式（events.json）**：
```json
[
  {
    "id": "event-infection-spike",
    "name": "感染率飙升",
    "sourceDept": "检验科",
    "severity": "high",
    "type": "indicator_anomaly",
    "createdAt": "2024-01-15T08:00:00Z"
  }
]
```

加载自定义数据：
```bash
# 使用自定义事件文件
npm start -- simulate --event ./data/my-event.json --iterations 1000

# 使用默认图结构 + 自定义事件
npm start -- simulate --event ./data/my-event.json --output ./data/result.json
```

## 输出文件格式说明

### HTML 报告结构

生成的 HTML 报告包含以下主要部分：

| 部分 | 说明 |
|------|------|
| 因果图可视化 | SVG 绘制的节点关系图，节点按类型着色（科室=蓝色、指标=橙色、管理层级=紫色），被触发节点高亮显示 |
| 科室影响热力图 | 各科室受影响程度的可视化，颜色从绿（低）到红（高） |
| 时间线图 | 传导扩散的累计和新增趋势折线图 |
| Top 20 高风险节点 | 按影响评分排序的前20个节点 |
| 各时间窗口聚合评分 | 3周/6周/12周各时间点的风险评分汇总 |
| 节点影响详情 | 所有受影响节点的详细概率和评分数据 |

### CSV 导出字段说明

导出的 CSV 文件包含以下字段：

| 字段 | 说明 |
|------|------|
| nodeId | 节点ID |
| nodeName | 节点名称 |
| nodeType | 节点类型（department/indicator/management） |
| deptId | 所属科室ID（仅指标节点） |
| probability | 触发概率（0-1） |
| severity | 严重程度 |
| week3Score | 第3周评分 |
| week6Score | 第6周评分 |
| week12Score | 第12周评分 |
| cumulativeScore | 累计评分 |
| rank | 风险排名 |

### JSON 结果文件结构

模拟结果保存为 JSON 格式，包含：
- `metadata`：模拟元数据（迭代次数、时间窗口、耗时）
- `config`：模拟配置
- `seedEvent`：种子事件
- `nodeImpacts`：各节点的影响结果
- `timeline`：时间线扩散数据
- `aggregatedScores`：各时间窗口聚合评分

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
