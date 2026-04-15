/**
 * 质控事件影响传导模拟器 - 核心类型定义
 */

// 质控事件类型
export type QCSeverity = 'low' | 'medium' | 'high' | 'critical';
export type QCEventType = 'indicator_anomaly' | 'defect_record' | 'rectification_notice' | 'complaint' | 'adverse_event';

/**
 * 质控事件（种子事件）
 * 代表一个初始的质控异常，可触发因果传导
 */
export interface QCCauseEvent {
  id: string;
  name: string;
  /** 事件来源科室 */
  sourceDept: string;
  /** 严重程度 */
  severity: QCSeverity;
  /** 事件类型 */
  type: QCEventType;
  /** 创建时间 */
  createdAt: Date;
  /** 事件描述 */
  description?: string;
}

// 节点类型
export type QCNodeType = 'department' | 'indicator' | 'management';

/**
 * 质控因果图节点
 * 代表因果图中的一个节点（科室、指标或管理层级）
 */
export interface QCNode {
  id: string;
  name: string;
  /** 节点类型 */
  type: QCNodeType;
  /** 所属科室ID（如果是科室类型节点） */
  deptId?: string;
  /** 影响权重（用于计算影响评分） */
  impactWeights: {
    /** 基础权重 */
    base: number;
    /** 科室敏感度系数 */
    sensitivity: number;
    /** 传播衰减系数 */
    decay: number;
  };
  /** 节点描述 */
  description?: string;
}

/**
 * 传导边
 * 代表两个节点之间的因果传导关系
 */
export interface QCEdge {
  /** 源节点ID */
  sourceId: string;
  /** 目标节点ID */
  targetId: string;
  /** 传导概率 (0-1) */
  transmissionProb: number;
  /** 传导延迟（周） */
  delayWeeks: number;
  /** 影响乘数 */
  impactMultiplier: number;
  /** 边描述 */
  description?: string;
}

/**
 * 节点被触发的影响统计
 */
export interface NodeImpact {
  nodeId: string;
  nodeName: string;
  nodeType: QCNodeType;
  /** 被触发的次数 */
  triggeredCount: number;
  /** 触发概率 */
  probability: number;
  /** 平均影响严重程度 */
  avgSeverity: number;
  /** 首次被触发的平均周数 */
  avgFirstTriggerWeek: number;
}

/**
 * 时间线条目
 */
export interface TimelineEntry {
  week: number;
  /** 该周新增触发的节点数 */
  newTriggeredCount: number;
  /** 该周累计触发的节点数 */
  cumulativeTriggeredCount: number;
  /** 该周触发概率超过阈值的节点 */
  highRiskNodes: Array<{ nodeId: string; probability: number }>;
}

/**
 * 聚合评分
 */
export interface AggregatedScore {
  timeWindow: number;
  /** 综合影响评分 (0-100) */
  score: number;
  /** 风险等级 */
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  /** 受影响节点数 */
  affectedNodes: number;
  /** 受影响科室数 */
  affectedDepts: number;
}

/**
 * 模拟配置
 */
export interface SimulationConfig {
  /** 模拟迭代次数 */
  iterations: number;
  /** 时间窗口（周） */
  timeWindows: number[];
  /** 因果图数据 */
  causalGraph: {
    nodes: QCNode[];
    edges: QCEdge[];
  };
  /** 种子事件 */
  seedEvent: QCCauseEvent;
  /** 随机种子（用于可重复性） */
  seed?: number;
  /** 传导概率阈值（低于此值不传导） */
  transmissionThreshold?: number;
}

/**
 * 单次模拟结果
 */
export interface SimulationResult {
  /** 种子事件ID */
  eventId: string;
  /** 事件名称 */
  eventName: string;
  /** 各节点影响统计 */
  nodeImpacts: NodeImpact[];
  /** 时间线扩散情况 */
  timeline: TimelineEntry[];
  /** 各时间窗口聚合评分 */
  aggregatedScores: AggregatedScore[];
  /** 模拟配置 */
  config: SimulationConfig;
  /** 模拟元数据 */
  metadata: {
    /** 实际迭代次数 */
    iterationsRun: number;
    /** 模拟耗时（毫秒） */
    durationMs: number;
    /** 模拟时间戳 */
    timestamp: Date;
  };
}

/**
 * 影响评分
 */
export interface ImpactScore {
  nodeId: string;
  /** 触发概率 */
  probability: number;
  /** 严重程度 */
  severity: number;
  /** 时间窗口 */
  timeWindow: number;
  /** 累积评分 */
  cumulativeScore: number;
}

/**
 * 排名节点
 */
export interface RankedNode {
  rank: number;
  nodeId: string;
  nodeName: string;
  nodeType: QCNodeType;
  score: number;
  probability: number;
  deptId?: string;
}

/**
 * 科室汇总
 */
export interface DeptSummary {
  deptId: string;
  deptName: string;
  /** 该科室下受影响节点数 */
  affectedNodes: number;
  /** 该科室综合影响评分 */
  score: number;
  /** 风险等级 */
  riskLevel: 'low' | 'medium' | 'high' | 'critical';
  /** 该科室下各节点详情 */
  nodeDetails: Array<{
    nodeId: string;
    nodeName: string;
    probability: number;
    score: number;
  }>;
}

/**
 * 图验证结果
 */
export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
}

// 边的邻接表表示
export interface AdjacencyList {
  outEdges: QCEdge[];
  inEdges: QCEdge[];
}

export type AdjacencyListMap = Map<string, AdjacencyList>;
