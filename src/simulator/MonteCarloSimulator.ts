/**
 * 蒙特卡洛模拟引擎
 * 执行随机游走模拟，预测质控事件的传导路径和影响范围
 */

import type {
  SimulationConfig,
  SimulationResult,
  QCCauseEvent,
  QCEdge,
  NodeImpact,
  TimelineEntry,
  AggregatedScore,
  QCNode
} from '../types/index.js';
import { CausalGraph } from '../models/CausalGraph.js';

// 严重程度数值映射
const SEVERITY_VALUES: Record<string, number> = {
  low: 1,
  medium: 2,
  high: 3,
  critical: 4
};

/**
 * 随机数生成器（基于种子）
 * 使用线性同余生成器 (LCG) 实现确定性随机
 */
class SeededRandom {
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  /**
   * 生成 0-1 之间的随机数
   */
  next(): number {
    // LCG 参数 (Numerical Recipes)
    this.seed = (this.seed * 1664525 + 1013904223) & 0xffffffff;
    return (this.seed >>> 0) / 0xffffffff;
  }

  /**
   * 生成指定范围内的随机整数 [min, max]
   */
  nextInt(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
}

/**
 * 单次随机游走结果
 */
interface SingleWalkResult {
  /** 被触发的节点及其首次触发周数 */
  triggeredNodes: Map<string, number>;
  /** 各周新增触发的节点 */
  weeklyNewNodes: Map<number, Set<string>>;
}

export class MonteCarloSimulator {
  private config: SimulationConfig;
  private graph: CausalGraph;
  private rng: SeededRandom;
  private transmissionThreshold: number;

  constructor(config: SimulationConfig) {
    this.config = config;
    this.graph = CausalGraph.fromData(config.causalGraph);
    this.rng = new SeededRandom(config.seed ?? Date.now());
    this.transmissionThreshold = config.transmissionThreshold ?? 0.01;
  }

  /**
   * 执行单次随机游走
   * 从种子事件出发，沿着因果边随机传导
   * @returns 被触发的节点集合及其首次触发周数
   */
  runSingleWalk(seedEvent: QCCauseEvent, maxWeeks: number): SingleWalkResult {
    const triggeredNodes = new Map<string, number>();
    const weeklyNewNodes = new Map<number, Set<string>>();

    // 初始化队列：(nodeId, currentWeek)
    // 种子事件在第0周触发其来源节点
    const sourceNodeId = this.findSourceNode(seedEvent);
    if (sourceNodeId) {
      triggeredNodes.set(sourceNodeId, 0);
      this.addWeeklyNode(weeklyNewNodes, 0, sourceNodeId);
    }

    // BFS/随机游走
    const queue: Array<{ nodeId: string; currentWeek: number }> = [];
    if (sourceNodeId) {
      queue.push({ nodeId: sourceNodeId, currentWeek: 0 });
    }

    while (queue.length > 0) {
      const { nodeId, currentWeek } = queue.shift()!;

      // 获取该节点的出边
      const outEdges = this.graph.getOutEdges(nodeId);

      for (const edge of outEdges) {
        // 检查是否超过最大周数
        const triggerWeek = currentWeek + edge.delayWeeks;
        if (triggerWeek > maxWeeks) {
          continue;
        }

        // 计算传导概率（考虑衰减）
        const transmissionProb = this.getTransmissionProbability(edge, triggerWeek);

        // 随机决定是否传导
        if (this.rng.next() < transmissionProb) {
          // 节点被触发
          if (!triggeredNodes.has(edge.targetId)) {
            // 首次触发
            triggeredNodes.set(edge.targetId, triggerWeek);
            this.addWeeklyNode(weeklyNewNodes, triggerWeek, edge.targetId);

            // 将被触发的节点加入队列继续传播
            queue.push({ nodeId: edge.targetId, currentWeek: triggerWeek });
          }
        }
      }
    }

    return { triggeredNodes, weeklyNewNodes };
  }

  /**
   * 查找种子事件对应的源节点
   * 优先匹配 sourceDept，如果没有则使用第一个科室节点
   */
  private findSourceNode(event: QCCauseEvent): string | undefined {
    // 尝试按科室ID匹配
    const allNodes = this.graph.getAllNodes();
    const deptNode = allNodes.find(
      n => n.type === 'department' && n.deptId === event.sourceDept
    );
    if (deptNode) {
      return deptNode.id;
    }

    // 尝试按节点名称匹配（模糊匹配）
    const matchedNode = allNodes.find(
      n => n.type === 'department' && n.name.includes(event.sourceDept)
    );
    if (matchedNode) {
      return matchedNode.id;
    }

    // 回退到第一个科室节点
    const firstDept = allNodes.find(n => n.type === 'department');
    return firstDept?.id;
  }

  /**
   * 计算边的传导概率（考虑延迟衰减）
   * 延迟越久，衰减越大
   */
  getTransmissionProbability(edge: QCEdge, atWeek: number): number {
    // 基础传导概率
    let prob = edge.transmissionProb;

    // 延迟衰减：每周衰减 10%
    const decayFactor = Math.pow(0.9, atWeek);
    prob *= decayFactor;

    // 最小阈值
    if (prob < this.transmissionThreshold) {
      return 0;
    }

    return prob;
  }

  /**
   * 执行完整模拟
   */
  runSimulation(): SimulationResult {
    const startTime = Date.now();
    const { iterations, timeWindows } = this.config;
    const maxWeeks = Math.max(...timeWindows);

    // 存储所有游走结果
    const allWalkResults: SingleWalkResult[] = [];

    // 节点触发统计
    const nodeTriggerStats = new Map<string, {
      triggeredCount: number;
      totalSeverity: number;
      firstTriggerWeeks: number[];
    }>();

    // 初始化统计
    for (const node of this.graph.getAllNodes()) {
      nodeTriggerStats.set(node.id, {
        triggeredCount: 0,
        totalSeverity: 0,
        firstTriggerWeeks: []
      });
    }

    // 执行多次迭代
    for (let i = 0; i < iterations; i++) {
      // 每个迭代使用不同的随机种子偏移
      const iterationRng = new SeededRandom(
        (this.config.seed ?? Date.now()) + i * 31
      );

      // 临时替换 rng 以便此迭代可重复
      const originalRng = this.rng;
      this.rng = iterationRng;

      const walkResult = this.runSingleWalk(this.config.seedEvent, maxWeeks);
      allWalkResults.push(walkResult);

      // 恢复 rng
      this.rng = originalRng;

      // 更新统计
      for (const [nodeId, triggerWeek] of walkResult.triggeredNodes) {
        const stats = nodeTriggerStats.get(nodeId)!;
        stats.triggeredCount++;
        stats.firstTriggerWeeks.push(triggerWeek);
      }
    }

    // 汇总节点影响
    const nodeImpacts = this.aggregateResults(nodeTriggerStats);

    // 生成时间线
    const timeline = this.getTimelineSpread(allWalkResults, timeWindows);

    // 计算各时间窗口聚合评分
    const aggregatedScores = this.calculateAggregatedScores(
      nodeImpacts,
      timeWindows,
      maxWeeks
    );

    const durationMs = Date.now() - startTime;

    return {
      eventId: this.config.seedEvent.id,
      eventName: this.config.seedEvent.name,
      nodeImpacts,
      timeline,
      aggregatedScores,
      config: this.config,
      metadata: {
        iterationsRun: iterations,
        durationMs,
        timestamp: new Date()
      }
    };
  }

  /**
   * 汇总所有游走结果
   */
  private aggregateResults(
    nodeTriggerStats: Map<string, {
      triggeredCount: number;
      totalSeverity: number;
      firstTriggerWeeks: number[];
    }>
  ): NodeImpact[] {
    const { iterations } = this.config;
    const nodeImpacts: NodeImpact[] = [];

    for (const node of this.graph.getAllNodes()) {
      const stats = nodeTriggerStats.get(node.id)!;

      const avgFirstTriggerWeek = stats.firstTriggerWeeks.length > 0
        ? stats.firstTriggerWeeks.reduce((a, b) => a + b, 0) / stats.firstTriggerWeeks.length
        : 0;

      nodeImpacts.push({
        nodeId: node.id,
        nodeName: node.name,
        nodeType: node.type,
        triggeredCount: stats.triggeredCount,
        probability: stats.triggeredCount / iterations,
        avgSeverity: stats.triggeredCount > 0 ? stats.totalSeverity / stats.triggeredCount : 0,
        avgFirstTriggerWeek
      });
    }

    return nodeImpacts;
  }

  /**
   * 生成各时间窗口的扩散情况
   */
  getTimelineSpread(allWalks: SingleWalkResult[], timeWindows: number[]): TimelineEntry[] {
    const timeline: TimelineEntry[] = [];
    const maxWeek = Math.max(...timeWindows);

    // 统计每周的触发情况
    const weeklyStats = new Map<number, {
      newTriggeredCount: number;
      allTriggered: Set<string>;
    }>();

    for (let w = 0; w <= maxWeek; w++) {
      weeklyStats.set(w, {
        newTriggeredCount: 0,
        allTriggered: new Set()
      });
    }

    for (const walk of allWalks) {
      for (const [nodeId, triggerWeek] of walk.triggeredNodes) {
        const stats = weeklyStats.get(triggerWeek)!;
        if (!stats.allTriggered.has(nodeId)) {
          stats.allTriggered.add(nodeId);
          stats.newTriggeredCount++;
        }
      }
    }

    // 累计计算
    let cumulativeTriggered = new Set<string>();

    for (let week = 0; week <= maxWeek; week++) {
      const stats = weeklyStats.get(week)!;

      for (const nodeId of stats.allTriggered) {
        cumulativeTriggered.add(nodeId);
      }

      // 找出高风险节点（概率 > 0.5）
      const highRiskNodes = Array.from(cumulativeTriggered)
        .map(nodeId => {
          const walkCount = allWalks.filter(w => w.triggeredNodes.has(nodeId)).length;
          return {
            nodeId,
            probability: walkCount / allWalks.length
          };
        })
        .filter(n => n.probability > 0.5)
        .sort((a, b) => b.probability - a.probability);

      timeline.push({
        week,
        newTriggeredCount: stats.newTriggeredCount,
        cumulativeTriggeredCount: cumulativeTriggered.size,
        highRiskNodes
      });
    }

    // 只返回请求的时间窗口
    return timeline.filter(t => timeWindows.includes(t.week));
  }

  /**
   * 计算各时间窗口的聚合评分
   */
  private calculateAggregatedScores(
    nodeImpacts: NodeImpact[],
    timeWindows: number[],
    maxWeek: number
  ): AggregatedScore[] {
    const { iterations } = this.config;
    const aggregatedScores: AggregatedScore[] = [];

    // 使用 timeline 数据计算（因为 timeline 已经有累计信息）
    // 重新计算以获取准确的时间窗口数据
    const weeklyStats = new Map<number, Set<string>>();

    for (let w = 0; w <= maxWeek; w++) {
      weeklyStats.set(w, new Set<string>());
    }

    // 模拟单次游走来获取时间数据
    for (let i = 0; i < iterations; i++) {
      const iterationRng = new SeededRandom(
        (this.config.seed ?? Date.now()) + i * 31
      );
      const originalRng = this.rng;
      this.rng = iterationRng;

      const walkResult = this.runSingleWalk(this.config.seedEvent, maxWeek);

      for (const [nodeId, triggerWeek] of walkResult.triggeredNodes) {
        weeklyStats.get(triggerWeek)?.add(nodeId);
      }

      this.rng = originalRng;
    }

    // 累计节点
    let cumulativeNodes = new Set<string>();
    const nodeWeekMap = new Map<string, number>();

    for (let week = 0; week <= maxWeek; week++) {
      const nodesThisWeek = weeklyStats.get(week)!;
      for (const nodeId of nodesThisWeek) {
        if (!nodeWeekMap.has(nodeId)) {
          nodeWeekMap.set(nodeId, week);
        }
        cumulativeNodes.add(nodeId);
      }

      if (timeWindows.includes(week)) {
        // 计算风险等级
        const affectedNodes = cumulativeNodes.size;
        const totalNodes = this.graph.getNodeCount();
        const impactRatio = affectedNodes / totalNodes;

        // 综合评分：考虑受影响比例和时间窗口
        const timeBonus = Math.log2(week + 1) * 5;
        const score = Math.min(100, Math.round(impactRatio * 100 + timeBonus));

        // 统计受影响的科室数
        const affectedDepts = new Set<string>();
        for (const nodeId of cumulativeNodes) {
          const node = this.graph.getNode(nodeId);
          if (node?.deptId) {
            affectedDepts.add(node.deptId);
          }
        }

        aggregatedScores.push({
          timeWindow: week,
          score,
          riskLevel: this.getRiskLevel(score),
          affectedNodes,
          affectedDepts: affectedDepts.size
        });
      }
    }

    return aggregatedScores;
  }

  /**
   * 根据评分获取风险等级
   */
  private getRiskLevel(score: number): 'low' | 'medium' | 'high' | 'critical' {
    if (score >= 80) return 'critical';
    if (score >= 60) return 'high';
    if (score >= 40) return 'medium';
    return 'low';
  }

  /**
   * 添加节点到周统计
   */
  private addWeeklyNode(
    weeklyNewNodes: Map<number, Set<string>>,
    week: number,
    nodeId: string
  ): void {
    if (!weeklyNewNodes.has(week)) {
      weeklyNewNodes.set(week, new Set());
    }
    weeklyNewNodes.get(week)!.add(nodeId);
  }

  /**
   * 获取图的引用（用于其他模块）
   */
  getGraph(): CausalGraph {
    return this.graph;
  }
}